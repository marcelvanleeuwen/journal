#!/usr/bin/env bash
# Runs inside the journal-app container. Called by create-containers.sh.
set -euo pipefail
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

# A key for a private Git repository. Add the public key as a read-only deploy key.
if [ ! -f /opt/journal/.ssh/id_ed25519 ]; then
  runuser -u journal -- mkdir -p -m 700 /opt/journal/.ssh
  runuser -u journal -- ssh-keygen -q -t ed25519 -N "" -C journal-app -f /opt/journal/.ssh/id_ed25519
  ssh-keyscan -t ed25519 github.com 2>/dev/null | runuser -u journal -- tee /opt/journal/.ssh/known_hosts >/dev/null
fi

mkdir -p /etc/journal
cat > /etc/journal/deploy.conf <<CONF
GIT_REPO_URL=$GIT_REPO_URL
GIT_BRANCH=$GIT_BRANCH
CONF
# The same variables as on Orbit. Created once; your own values stay when you run this again.
if [ ! -f /etc/journal/journal.env ]; then
  install -m 640 -o root -g journal /dev/null /etc/journal/journal.env
  cat > /etc/journal/journal.env <<CONF
APP_PORT=3000
DATABASE_URL="$DATABASE_URL"
# Make with: npm run hash-password (on your Mac, in the journal folder)
APP_PASSWORD_HASH=""
SESSION_SECRET="$(openssl rand -base64 32)"
NEXT_SERVER_ACTIONS_ENCRYPTION_KEY="$(openssl rand -base64 32)"
# The reverse proxy serves HTTPS, so the cookie stays secure
COOKIE_SECURE="true"
# OKX API key with only the Read permission
OKX_API_KEY=""
OKX_API_SECRET=""
OKX_API_PASSPHRASE=""
OKX_BASE_URL="https://eea.okx.com"
OKX_INST_ID="BTC-USDC"
CONF
fi

install -m 755 /root/journal-deploy /usr/local/bin/journal-deploy
for u in journal.service journal-deploy.service journal-deploy.timer; do install -m 644 "/root/$u" "/etc/systemd/system/$u"; done
systemctl daemon-reload
systemctl enable journal.service
rm -f /root/setup-app.sh /root/journal-deploy /root/journal*.service /root/journal-deploy.timer
echo "journal-app is ready. Deploy key (only needed for a private repository):"
cat /opt/journal/.ssh/id_ed25519.pub
