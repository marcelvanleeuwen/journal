#!/usr/bin/env bash
# Installs the BTC-USDC journal on Proxmox VE, in the style of the Proxmox VE helper scripts.
#
# On a Proxmox node, as root:
#   bash -c "$(curl -fsSL https://raw.githubusercontent.com/marcelvanleeuwen/journalapp/main/deploy/proxmox/journal.sh)"
#
# It creates two unprivileged Debian 13 LXC containers:
#   journal-db   PostgreSQL 18, only reachable from the app container, daily pg_dump
#   journal-app  Node.js 24, systemd service on port 3000, builds from Git like Flux Orbit
# Run the same command inside journal-app (or type: update) to install the latest version.
set -Eeuo pipefail

REPO="marcelvanleeuwen/journalapp"
BRANCH="${JOURNAL_BRANCH:-main}"
RAW="https://raw.githubusercontent.com/$REPO/$BRANCH/deploy/proxmox"
BACKTITLE="JournalApp · BTC-USDC order journal for OKX"
LOG="/tmp/journal-install-$(date +%Y%m%d-%H%M%S).log"

RD=$'\033[01;31m' GN=$'\033[1;92m' YW=$'\033[33m' BL=$'\033[36m' BD=$'\033[1m' CL=$'\033[m'

header() {
  clear
  cat <<ART
${BL}       __                             __
      / /___  __  ___________  ____ _/ /
 __  / / __ \\/ / / / ___/ __ \\/ __ \`/ /
/ /_/ / /_/ / /_/ / /  / / / / /_/ / /
\\____/\\____/\\__,_/_/  /_/ /_/\\__,_/_/
${CL}
   BTC-USDC order journal for OKX · read-only API · github.com/$REPO

ART
}

msg_info() { printf " %s◌%s %s..." "$YW" "$CL" "$1"; }
msg_ok() { printf "\r\033[K %s✔%s %s\n" "$GN" "$CL" "$1"; }
msg_error() { printf "\r\033[K %s✖%s %s\n" "$RD" "$CL" "$1" >&2; }
run() { "$@" >>"$LOG" 2>&1; }

CREATED=()
created_hint() {
  if [ ${#CREATED[@]} -gt 0 ]; then
    echo "   Containers made so far: ${CREATED[*]}. Remove them with: pct stop <id> && pct destroy <id>" >&2
  fi
}
# Exit codes: 130 = cancelled, 3 = stopped with a message (also from inside $(...)).
die() { msg_error "$1"; created_hint; exit 3; }
cancelled() { clear >&2; echo "Cancelled. Nothing was changed." >&2; exit 130; }
on_error() {
  case $1 in
    130) exit 0 ;;
    3) exit 3 ;;
  esac
  msg_error "Something went wrong (line $2). Details: $LOG"
  created_hint
  exit 1
}
trap 'on_error $? $LINENO' ERR

# ---------- Inside the app container: update ----------

if ! command -v pct >/dev/null 2>&1; then
  [ -x /usr/local/bin/journal-deploy ] || die "Run this on a Proxmox VE node, or inside the journal-app container to update."
  exec /usr/local/bin/journal-deploy "$@"
fi

# ---------- Checks ----------

header
[ "$(id -u)" = 0 ] || die "Run this as root."
ARCH=$(dpkg --print-architecture)
[ "$ARCH" = amd64 ] || die "Only amd64 is supported."
command -v whiptail >/dev/null || die "whiptail is missing."
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

w() { whiptail --backtitle "$BACKTITLE" "$@" 3>&1 1>&2 2>&3; }
ask() { w --title "$1" --inputbox "$2" 10 72 "$3" || cancelled; }   # title text default
secret() { w --title "$1" --passwordbox "$2" 10 72 || cancelled; }  # title text

id_free() { pvesh get /cluster/nextid --vmid "$1" >/dev/null 2>&1; }
next_free_id() { local id=$1; until id_free "$id"; do id=$((id + 1)); done; echo "$id"; }
valid_ip() { [ "$1" = dhcp ] || [[ $1 =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}/[0-9]{1,2}$ ]]; }
no_quote() { [[ $1 != *"'"* ]]; }

pick_storage() { # content label
  local rows=() name type avail
  while read -r name type _ _ _ avail _; do
    rows+=("$name" "$type, $((avail / 1024 / 1024)) GB free")
  done < <(pvesm status -content "$1" | awk 'NR > 1 && $3 == "active"')
  [ ${#rows[@]} -gt 0 ] || die "No active storage for $2."
  if [ ${#rows[@]} -eq 2 ]; then echo "${rows[0]}"; return; fi
  w --title "Storage" --menu "Where should the $2 go?" 16 72 6 "${rows[@]}" || cancelled
}

# ---------- Settings ----------

APP_CTID=$(next_free_id "$(pvesh get /cluster/nextid)")
DB_CTID=$(next_free_id $((APP_CTID + 1)))
APP_HOST=journal-app DB_HOST=journal-db
APP_CORES=2 APP_RAM=2048 APP_DISK=12
DB_CORES=1 DB_RAM=1024 DB_DISK=8
BRIDGE=vmbr0 VLAN="" APP_IP=dhcp DB_IP=dhcp GATEWAY=""

MODE=$(w --title "Settings" --menu "Choose an option:" 12 72 2 \
  default "Default settings (DHCP, IDs $APP_CTID and $DB_CTID)" \
  advanced "Advanced settings (IDs, size, network)") || cancelled

if [ "$MODE" = advanced ]; then
  while :; do
    APP_CTID=$(ask "App container" "Container ID of journal-app" "$APP_CTID")
    DB_CTID=$(ask "Database container" "Container ID of journal-db" "$DB_CTID")
    if [ "$APP_CTID" != "$DB_CTID" ] && id_free "$APP_CTID" && id_free "$DB_CTID"; then break; fi
    w --title "Container ID" --msgbox "One of these IDs is already in use. Choose two free IDs." 8 72 || true
  done
  APP_CORES=$(ask "App container" "CPU cores of journal-app" "$APP_CORES")
  APP_RAM=$(ask "App container" "Memory of journal-app in MB (building the app needs about 2 GB)" "$APP_RAM")
  APP_DISK=$(ask "App container" "Disk of journal-app in GB" "$APP_DISK")
  DB_RAM=$(ask "Database container" "Memory of journal-db in MB" "$DB_RAM")
  DB_DISK=$(ask "Database container" "Disk of journal-db in GB" "$DB_DISK")
  BRIDGE=$(ask "Network" "Bridge" "$BRIDGE")
  VLAN=$(ask "Network" "VLAN tag (empty for none)" "$VLAN")
  while :; do
    APP_IP=$(ask "Network" "IP address of journal-app: dhcp, or fixed like 192.168.1.50/24" "$APP_IP")
    DB_IP=$(ask "Network" "IP address of journal-db: dhcp, or fixed like 192.168.1.51/24" "$DB_IP")
    valid_ip "$APP_IP" && valid_ip "$DB_IP" && break
    w --title "Network" --msgbox "Use dhcp or an address with a prefix, like 192.168.1.50/24." 8 72 || true
  done
  if [ "$APP_IP" != dhcp ] || [ "$DB_IP" != dhcp ]; then
    GATEWAY=$(ask "Network" "Gateway, like 192.168.1.1" "$GATEWAY")
  fi
fi

STORAGE=$(pick_storage rootdir "container disks")
TEMPLATE_STORAGE=$(pick_storage vztmpl "Debian 13 template")

while :; do
  APP_USERNAME=$(ask "Login" "Username to log in to the journal" "${APP_USERNAME:-}")
  [[ $APP_USERNAME =~ ^[^[:space:]\']{1,64}$ ]] && break
  w --title "Login" --msgbox "Use 1 to 64 characters, without spaces or single quotes." 8 72 || true
done
while :; do
  APP_PASSWORD=$(secret "Login" "Password to log in to the journal (at least 12 characters)")
  CHECK=$(secret "Login" "Type the password again")
  if [ "$APP_PASSWORD" != "$CHECK" ]; then MSG="The passwords are not the same."
  elif [ ${#APP_PASSWORD} -lt 12 ]; then MSG="Use at least 12 characters."
  elif ! no_quote "$APP_PASSWORD"; then MSG="Do not use a single quote (')."
  else break; fi
  w --title "Login" --msgbox "$MSG" 8 72 || true
done

OKX_API_KEY="" OKX_API_SECRET="" OKX_API_PASSPHRASE="" OKX_BASE_URL="https://eea.okx.com"
REGION=$(w --title "OKX" --menu "Where is your OKX account?" 12 72 2 \
  eea "my.okx.com (Europe)" \
  global "www.okx.com (global)") || cancelled
[ "$REGION" = global ] && OKX_BASE_URL="https://www.okx.com"
if w --title "OKX" --yesno "Do you want to enter your OKX API key now?\n\nUse a key with ONLY the Read permission. The app refuses any other key.\nYou can also add it later in /etc/journal/journal.env." 12 72; then
  while :; do
    OKX_API_KEY=$(ask "OKX" "API key" "$OKX_API_KEY")
    OKX_API_SECRET=$(secret "OKX" "Secret key")
    OKX_API_PASSPHRASE=$(secret "OKX" "Passphrase")
    no_quote "$OKX_API_KEY$OKX_API_SECRET$OKX_API_PASSPHRASE" && break
    w --title "OKX" --msgbox "A single quote (') is not supported. Make a new key without it." 8 72 || true
  done
fi

NOTE="" OKX_STATUS="add later"
[ -n "$OKX_API_KEY" ] && OKX_STATUS="entered"
if [ "$APP_IP" = dhcp ] || [ "$DB_IP" = dhcp ]; then NOTE="\n\nWith DHCP: make a DHCP reservation for both containers (UniFi). The app connects to the database by IP."; fi
w --title "Ready to install" --yesno "journal-app: CT $APP_CTID, $APP_CORES cores, $APP_RAM MB, $APP_DISK GB, IP $APP_IP
journal-db:  CT $DB_CTID, $DB_CORES core, $DB_RAM MB, $DB_DISK GB, IP $DB_IP
Storage: $STORAGE · Bridge: $BRIDGE${VLAN:+ · VLAN $VLAN}
OKX: $OKX_BASE_URL · key $OKX_STATUS$NOTE

Install now?" 18 76 || cancelled

header
echo "   Log: $LOG"
echo

# ---------- Files from the repository ----------

msg_info "Downloading the setup files"
for f in setup-db.sh setup-app.sh journal-deploy journal.service journal-deploy.service journal-deploy.timer; do
  run curl -fsSL -o "$WORK/$f" "$RAW/$f"
done
msg_ok "Downloaded the setup files"

# ---------- Template ----------

msg_info "Getting the Debian 13 template"
run pveam update
# Proxmox also lists arm64 templates: take the one for this node's architecture.
TEMPLATE=$(pveam available --section system | awk '{print $2}' | grep -E "^debian-13-standard_.*_${ARCH}\.tar\." | sort -V | tail -1)
[ -n "$TEMPLATE" ] || die "No Debian 13 template found."
pveam list "$TEMPLATE_STORAGE" | grep -q "$TEMPLATE" || run pveam download "$TEMPLATE_STORAGE" "$TEMPLATE"
msg_ok "Debian 13 template: $TEMPLATE"

# ---------- Containers ----------

net() {
  local n="name=eth0,bridge=$BRIDGE,ip=$1"
  if [ "$1" != dhcp ] && [ -n "$GATEWAY" ]; then n="$n,gw=$GATEWAY"; fi
  if [ -n "$VLAN" ]; then n="$n,tag=$VLAN"; fi
  echo "$n"
}

DESCRIPTION="<div align='center'><h2>JournalApp</h2><p>BTC-USDC order journal for OKX</p><p><a href='https://github.com/$REPO'>github.com/$REPO</a></p></div>"

create() { # id hostname cores ram disk ip
  run pct create "$1" "$TEMPLATE_STORAGE:vztmpl/$TEMPLATE" \
    --hostname "$2" --cores "$3" --memory "$4" --swap 512 --rootfs "$STORAGE:$5" \
    --net0 "$(net "$6")" --unprivileged 1 --features nesting=1 --onboot 1 \
    --tags journal --description "$DESCRIPTION"
  CREATED+=("$1")
  run pct start "$1"
}

wait_for_network() {
  for _ in $(seq 1 30); do
    pct exec "$1" -- sh -c 'ip -4 -o addr show eth0 | grep -q inet && getent hosts deb.debian.org >/dev/null' 2>/dev/null && return 0
    sleep 2
  done
  die "Container $1 has no network."
}

ip_of() { pct exec "$1" -- sh -c "ip -4 -o addr show eth0 | awk '{print \$4}' | cut -d/ -f1 | head -1"; }

# A secret goes in a file with mode 600, never on a command line.
push_env() { # id path content
  local tmp="$WORK/env"
  (umask 077 && printf '%s\n' "$3" >"$tmp")
  pct push "$1" "$tmp" "$2" --perms 600
  rm -f "$tmp"
}

msg_info "Creating LXC container $DB_CTID ($DB_HOST)"
create "$DB_CTID" "$DB_HOST" "$DB_CORES" "$DB_RAM" "$DB_DISK" "$DB_IP"
msg_ok "Created LXC container $DB_CTID ($DB_HOST)"
msg_info "Creating LXC container $APP_CTID ($APP_HOST)"
create "$APP_CTID" "$APP_HOST" "$APP_CORES" "$APP_RAM" "$APP_DISK" "$APP_IP"
msg_ok "Created LXC container $APP_CTID ($APP_HOST)"

msg_info "Waiting for the network"
wait_for_network "$DB_CTID"
wait_for_network "$APP_CTID"
DB_ADDR=$(ip_of "$DB_CTID")
APP_ADDR=$(ip_of "$APP_CTID")
msg_ok "Network: $DB_HOST $DB_ADDR, $APP_HOST $APP_ADDR"

DB_PASSWORD=$(openssl rand -hex 24)

msg_info "Installing PostgreSQL 18 in $DB_HOST"
pct push "$DB_CTID" "$WORK/setup-db.sh" /root/setup-db.sh --perms 700
push_env "$DB_CTID" /root/journal-db.env "APP_IP=$APP_ADDR
DB_PASSWORD=$DB_PASSWORD"
run pct exec "$DB_CTID" -- bash /root/setup-db.sh
msg_ok "Installed PostgreSQL 18 in $DB_HOST"

msg_info "Installing Node.js 24 in $APP_HOST"
for f in setup-app.sh journal-deploy journal.service journal-deploy.service journal-deploy.timer; do
  pct push "$APP_CTID" "$WORK/$f" "/root/$f"
done
push_env "$APP_CTID" /root/journal-app.env "DATABASE_URL=postgresql://journal:$DB_PASSWORD@$DB_ADDR:5432/journal?sslmode=require
GIT_REPO_URL=https://github.com/$REPO.git
GIT_BRANCH=$BRANCH
APP_USERNAME='$APP_USERNAME'
APP_PASSWORD='$APP_PASSWORD'
OKX_API_KEY='$OKX_API_KEY'
OKX_API_SECRET='$OKX_API_SECRET'
OKX_API_PASSPHRASE='$OKX_API_PASSPHRASE'
OKX_BASE_URL=$OKX_BASE_URL"
run pct exec "$APP_CTID" -- bash /root/setup-app.sh
msg_ok "Installed Node.js 24 in $APP_HOST"

msg_info "Building the journal app (takes a few minutes)"
run pct exec "$APP_CTID" -- /usr/local/bin/journal-deploy --force
msg_ok "Built the journal app"

msg_info "Starting the journal app"
for _ in $(seq 1 60); do
  curl -fsS -m 3 "http://$APP_ADDR:3000/api/health" >/dev/null 2>&1 && break
  sleep 2
done
curl -fsS -m 3 "http://$APP_ADDR:3000/api/health" >/dev/null 2>&1 || die "The app does not answer. Check: pct exec $APP_CTID -- journalctl -u journal -n 50"
msg_ok "Started the journal app"

trap - ERR
echo
echo -e " ${GN}${BD}JournalApp is installed.${CL}"
echo
echo -e "   App:       ${BL}http://$APP_ADDR:3000${CL}  (CT $APP_CTID)"
echo -e "   Database:  $DB_ADDR  (CT $DB_CTID)"
echo
echo -e "   ${BD}Two-step login:${CL} scan this QR code with your authenticator app (1Password, Bitwarden, Google Authenticator, ...)."
echo "   You log in with your username, your password and the code from that app."
echo
pct exec "$APP_CTID" -- bash -c 'cd /opt/journal/app && /opt/node/bin/node scripts/setup-login.mjs --show /etc/journal/journal.env' </dev/null || true
echo "   Show the QR code again later: pct exec $APP_CTID -- bash -c 'cd /opt/journal/app && npm run setup-login -- --show'"
echo
echo "   Next steps:"
echo "   1. Point your reverse proxy with HTTPS to http://$APP_ADDR:3000 and log in there."
echo "      The login cookie only works over HTTPS."
[ -n "$OKX_API_KEY" ] || echo "   2. Add your OKX key: pct enter $APP_CTID, edit /etc/journal/journal.env, systemctl restart journal"
echo "   Update later: run this command inside $APP_HOST, or type: update"
echo
