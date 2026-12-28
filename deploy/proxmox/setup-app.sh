#!/usr/bin/env bash
# Runs inside the journal-app container. Called by journal.sh on the Proxmox node.
# Reads /root/journal-app.env: DATABASE_URL, GIT_REPO_URL, GIT_BRANCH, and optional APP_USERNAME, APP_PASSWORD,
# OKX_API_KEY, OKX_API_SECRET, OKX_API_PASSPHRASE, OKX_BASE_URL.
set -euo pipefail
# pct exec and runuser do not always have /usr/local/bin in PATH: use the Node.js in /opt/node directly.
export PATH="/opt/node/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
. /root/journal-app.env && rm -f /root/journal-app.env
export DEBIAN_FRONTEND=noninteractive
NODE_MAJOR=24

apt-get update -q
apt-get install -y -q git curl ca-certificates xz-utils openssl unattended-upgrades

# Node.js from nodejs.org, checked against the published checksum
SUMS=$(curl -fsSL "https://nodejs.org/dist/latest-v$NODE_MAJOR.x/SHASUMS256.txt")
FILE=$(echo "$SUMS" | awk '{print $2}' | grep -E '^node-v[0-9.]+-linux-x64\.tar\.xz$')
curl -fsSL -o "/tmp/$FILE" "https://nodejs.org/dist/latest-v$NODE_MAJOR.x/$FILE"
(cd /tmp && echo "$SUMS" | grep " $FILE\$" | sha256sum -c -)
rm -rf /opt/node && mkdir -p /opt/node && tar -xJf "/tmp/$FILE" -C /opt/node --strip-components=1 && rm "/tmp/$FILE"
for b in node npm npx; do ln -sf "/opt/node/bin/$b" "/usr/local/bin/$b"; done

id journal >/dev/null 2>&1 || useradd --system --create-home --home-dir /opt/journal --shell /usr/sbin/nologin journal

mkdir -p /etc/journal
cat > /etc/journal/deploy.conf <<CONF
GIT_REPO_URL=$GIT_REPO_URL
GIT_BRANCH=$GIT_BRANCH
CONF

# Same format as scripts/setup-login.mjs: scrypt:<salt hex>:<hash hex>
HASH=""
if [ -n "${APP_PASSWORD:-}" ]; then
  HASH=$(APP_PASSWORD="$APP_PASSWORD" node -e '
    const { randomBytes, scryptSync } = require("node:crypto");
    const salt = randomBytes(16);
    console.log(`scrypt:${salt.toString("hex")}:${scryptSync(process.env.APP_PASSWORD, salt, 64).toString("hex")}`);')
fi

# 2FA secret for an authenticator app (base32, 20 random bytes). journal.sh shows it as a QR code at the end.
TOTP_SECRET=$(node -e '
  const b = require("node:crypto").randomBytes(20), A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0, v = 0, out = "";
  for (const x of b) { v = (v << 8) | x; bits += 8; while (bits >= 5) { out += A[(v >>> (bits - 5)) & 31]; bits -= 5; } }
  console.log(out);')

# The same variables as on Orbit. Created once; your own values stay when you run this again.
# Values in single quotes: read the same way by systemd and by bash, without expanding $ signs.
if [ ! -f /etc/journal/journal.env ]; then
  install -m 640 -o root -g journal /dev/null /etc/journal/journal.env
  cat > /etc/journal/journal.env <<CONF
APP_PORT=3000
DATABASE_URL='$DATABASE_URL'
# Login. Change it with: cd /opt/journal/app && npm run setup-login
APP_USERNAME='${APP_USERNAME:-}'
APP_PASSWORD_HASH='$HASH'
APP_TOTP_SECRET='$TOTP_SECRET'
SESSION_SECRET='$(openssl rand -base64 32)'
NEXT_SERVER_ACTIONS_ENCRYPTION_KEY='$(openssl rand -base64 32)'
# The reverse proxy serves HTTPS, so the cookie stays secure
COOKIE_SECURE='true'
# OKX API key with only the Read permission
OKX_API_KEY='${OKX_API_KEY:-}'
OKX_API_SECRET='${OKX_API_SECRET:-}'
OKX_API_PASSPHRASE='${OKX_API_PASSPHRASE:-}'
OKX_BASE_URL='${OKX_BASE_URL:-https://eea.okx.com}'
OKX_INST_ID='BTC-USDC'
CONF
fi

install -m 755 /root/journal-deploy /usr/local/bin/journal-deploy
# Like the Proxmox VE helper scripts: "update" in the container installs the latest version.
printf '#!/bin/sh\nexec /usr/local/bin/journal-deploy "$@"\n' > /usr/bin/update && chmod 755 /usr/bin/update
for u in journal.service journal-deploy.service journal-deploy.timer; do install -m 644 "/root/$u" "/etc/systemd/system/$u"; done
systemctl daemon-reload
systemctl enable journal.service
rm -f /root/setup-app.sh /root/journal-deploy /root/journal*.service /root/journal-deploy.timer
echo "journal-app is ready"
