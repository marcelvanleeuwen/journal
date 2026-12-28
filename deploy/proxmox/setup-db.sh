#!/usr/bin/env bash
# Runs inside the journal-db container. Called by journal.sh on the Proxmox node.
set -euo pipefail
. /root/journal-db.env && rm -f /root/journal-db.env
export DEBIAN_FRONTEND=noninteractive

apt-get update -q
apt-get install -y -q curl ca-certificates postgresql-common unattended-upgrades
# PostgreSQL 18 from the PostgreSQL project (Debian 13 itself has 17)
/usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
apt-get install -y -q postgresql-18

CONF=/etc/postgresql/18/main
# Debian turns on TLS with a self-signed certificate, like the Orbit database.
cat > "$CONF/conf.d/journal.conf" <<CONF
listen_addresses = '*'
ssl = on
password_encryption = scram-sha-256
CONF
# Only the app container may connect, only over TLS, only with a password.
grep -q "journal journal" "$CONF/pg_hba.conf" || echo "hostssl journal journal $APP_IP/32 scram-sha-256" >> "$CONF/pg_hba.conf"

runuser -u postgres -- psql -v ON_ERROR_STOP=1 -q <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'journal') THEN CREATE ROLE journal LOGIN; END IF;
END \$\$;
ALTER ROLE journal PASSWORD '$DB_PASSWORD';
SQL
runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_database WHERE datname = 'journal'" | grep -q 1 \
  || runuser -u postgres -- createdb -O journal journal
systemctl restart postgresql

# Daily dump, kept 14 days. Your Proxmox Backup Server backs up the container, dumps included.
mkdir -p /var/backups/journal && chown postgres: /var/backups/journal && chmod 700 /var/backups/journal
cat > /usr/local/bin/journal-backup <<'SH'
#!/bin/sh
set -e
runuser -u postgres -- pg_dump -Fc journal -f "/var/backups/journal/journal-$(date +%F).dump"
find /var/backups/journal -name '*.dump' -mtime +14 -delete
SH
chmod 755 /usr/local/bin/journal-backup
cat > /etc/systemd/system/journal-backup.service <<'UNIT'
[Unit]
Description=Dump the journal database
[Service]
Type=oneshot
ExecStart=/usr/local/bin/journal-backup
UNIT
cat > /etc/systemd/system/journal-backup.timer <<'UNIT'
[Unit]
Description=Dump the journal database every night
[Timer]
OnCalendar=*-*-* 03:30
Persistent=true
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now journal-backup.timer
rm -f /root/setup-db.sh
echo "journal-db is ready"
