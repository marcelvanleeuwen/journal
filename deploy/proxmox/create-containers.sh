#!/usr/bin/env bash
# Creates the two LXC containers of the journal app on this Proxmox node and sets them up:
#   journal-db   PostgreSQL 18, only reachable from the app container, daily pg_dump
#   journal-app  Node.js 24, systemd service, builds from Git like Flux Orbit
# Usage (as root on a Proxmox node):  ./create-containers.sh   (reads proxmox.env next to it)
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
[ -f "$HERE/proxmox.env" ] || { echo "Copy proxmox.env.example to proxmox.env and fill it in first."; exit 1; }
# shellcheck source=/dev/null
. "$HERE/proxmox.env"
command -v pct >/dev/null || { echo "Run this on a Proxmox VE node."; exit 1; }
[ "$(id -u)" = 0 ] || { echo "Run this as root."; exit 1; }

for id in "$APP_CTID" "$DB_CTID"; do
  if pct status "$id" >/dev/null 2>&1 || qm status "$id" >/dev/null 2>&1; then
    echo "ID $id is already in use. Choose another one in proxmox.env."; exit 1
  fi
done

echo "==> Debian 13 template"
pveam update >/dev/null
TEMPLATE=$(pveam available --section system | awk '{print $2}' | grep '^debian-13-standard_' | sort -V | tail -1)
[ -n "$TEMPLATE" ] || { echo "No Debian 13 template found."; exit 1; }
pveam list "$TEMPLATE_STORAGE" | grep -q "$TEMPLATE" || pveam download "$TEMPLATE_STORAGE" "$TEMPLATE"

net() { # $1 = ip setting
  local n="name=eth0,bridge=$BRIDGE,ip=$1"
  [ "$1" != dhcp ] && [ -n "$GATEWAY" ] && n="$n,gw=$GATEWAY"
  [ -n "${VLAN:-}" ] && n="$n,tag=$VLAN"
  echo "$n"
}

create() { # id hostname cores memory disk ip
  local extra=()
  [ -n "${SSH_PUBLIC_KEYS:-}" ] && extra+=(--ssh-public-keys "$SSH_PUBLIC_KEYS")
  pct create "$1" "$TEMPLATE_STORAGE:vztmpl/$TEMPLATE" \
    --hostname "$2" --cores "$3" --memory "$4" --swap 512 --rootfs "$STORAGE:$5" \
    --net0 "$(net "$6")" --unprivileged 1 --features nesting=1 --onboot 1 \
    --tags journal --description "BTC-USDC journal app" "${extra[@]}"
  pct start "$1"
}

wait_for_network() {
  for _ in $(seq 1 30); do
    pct exec "$1" -- sh -c 'ip -4 -o addr show eth0 | grep -q inet && getent hosts deb.debian.org >/dev/null' && return 0
    sleep 2
  done
  echo "Container $1 has no network."; exit 1
}

ip_of() { pct exec "$1" -- sh -c "ip -4 -o addr show eth0 | awk '{print \$4}' | cut -d/ -f1 | head -1"; }

# A secret goes in a file with mode 600, not on the command line.
push_env() { # id file content
  local tmp; tmp=$(mktemp); chmod 600 "$tmp"; printf '%s\n' "$3" > "$tmp"
  pct push "$1" "$tmp" "$2" --perms 600; rm -f "$tmp"
}

echo "==> Creating containers"
create "$DB_CTID" journal-db 1 1024 8 "$DB_IP"
create "$APP_CTID" journal-app 2 2048 12 "$APP_IP"
wait_for_network "$DB_CTID"
wait_for_network "$APP_CTID"
DB_ADDR=$(ip_of "$DB_CTID")
APP_ADDR=$(ip_of "$APP_CTID")
DB_PASSWORD=$(openssl rand -hex 24)

echo "==> Setting up journal-db ($DB_ADDR)"
pct push "$DB_CTID" "$HERE/setup-db.sh" /root/setup-db.sh --perms 700
push_env "$DB_CTID" /root/journal-db.env "APP_IP=$APP_ADDR
DB_PASSWORD=$DB_PASSWORD"
pct exec "$DB_CTID" -- bash /root/setup-db.sh

echo "==> Setting up journal-app ($APP_ADDR)"
for f in setup-app.sh journal-deploy journal.service journal-deploy.service journal-deploy.timer; do
  pct push "$APP_CTID" "$HERE/$f" "/root/$f"
done
push_env "$APP_CTID" /root/journal-app.env "DATABASE_URL=postgresql://journal:$DB_PASSWORD@$DB_ADDR:5432/journal?sslmode=require
GIT_REPO_URL=$GIT_REPO_URL
GIT_BRANCH=$GIT_BRANCH"
pct exec "$APP_CTID" -- bash /root/setup-app.sh

cat <<DONE

Done. journal-db = CT $DB_CTID ($DB_ADDR), journal-app = CT $APP_CTID ($APP_ADDR).

Next steps (see deploy/proxmox/README.md):
  1. pct enter $APP_CTID
  2. Fill in APP_PASSWORD_HASH and the OKX_* values in /etc/journal/journal.env
  3. journal-deploy            (builds the app and starts it on port 3000)
  4. Point your reverse proxy to http://$APP_ADDR:3000
DONE
