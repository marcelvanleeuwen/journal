# Journal on Proxmox

Two unprivileged LXC containers with Debian 13:

| Container   | What runs in it                                   | Size                  |
|-------------|---------------------------------------------------|-----------------------|
| journal-db  | PostgreSQL 18, TLS, password, daily `pg_dump`     | 1 core, 1 GB, 8 GB    |
| journal-app | Node.js 24, the app as a systemd service, port 3000 | 2 cores, 2 GB, 12 GB |

This is the same setup as Flux Orbit: the app builds from Git, gets its settings from environment
variables, and connects to a separate database with `DATABASE_URL`.

## 1. Create the containers

On one of your Proxmox nodes, as root:

```bash
git clone https://github.com/marcelvanleeuwen/journal.git /root/journal
cd /root/journal/deploy/proxmox
cp proxmox.env.example proxmox.env
nano proxmox.env                      # IDs, storage, bridge, IP addresses, Git repository
./create-containers.sh
```

Use fixed IP addresses (or a DHCP reservation in UniFi). The app connects to the database by IP, and
the database only accepts the IP of the app container.

The script stops if a container ID is already in use. It never changes existing containers.

## 2. Settings and first deploy

```bash
pct enter <APP_CTID>
nano /etc/journal/journal.env         # APP_PASSWORD_HASH and the OKX_* values
journal-deploy                        # clone, npm ci, build, start
journalctl -u journal -f              # "Database is up to date" means the tables are made
```

Make `APP_PASSWORD_HASH` on your Mac with `npm run hash-password` in the journal folder.
After a change in `journal.env`: `systemctl restart journal`.

A private repository needs a deploy key: the script prints the public key at the end (also in
`/opt/journal/.ssh/id_ed25519.pub`). Add it in GitHub → repository → Settings → Deploy keys, read-only,
and use the `git@github.com:...` address in `/etc/journal/deploy.conf`.

## 3. Reverse proxy

Point your reverse proxy to `http://<APP_IP>:3000` and serve it with HTTPS. Keep `COOKIE_SECURE="true"`.

- The proxy must pass the original `Host` header. Next.js checks that forms come from the same site.
- Health check: `GET /api/health`.

## Updates

- By hand: `journal-deploy` in the app container. It does nothing if there is no new commit
  (`journal-deploy --force` builds anyway).
- Automatically, like Orbit: `systemctl enable --now journal-deploy.timer` checks Git every 5 minutes.

## Backups

- Add both containers to a backup job on your Proxmox Backup Server.
- journal-db also makes a `pg_dump` every night at 03:30 in `/var/backups/journal` (kept 14 days).
- Restore a dump: `runuser -u postgres -- pg_restore --clean -d journal /var/backups/journal/journal-DATE.dump`

## Good to know

- The containers use local storage, so they are not moved by Proxmox HA. If a node fails, restore them
  from the Proxmox Backup Server on another node.
- The OKX key: bind it to the public IP of your home network (see the main README).
