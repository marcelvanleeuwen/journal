# JournalApp on Proxmox

Install it like the Proxmox VE helper scripts: one command on a Proxmox node, as root.

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/marcelvanleeuwen/journalapp/main/deploy/proxmox/journal.sh)"
```

Read a script before you run it as root: [journal.sh](journal.sh).

The script asks for:

- **Default** or **advanced** settings: container IDs, cores, memory, disk, bridge, VLAN, IP addresses
- the storage for the containers and the template (only if there is more than one)
- the username and password to log in to the journal. At the end it shows a QR code for your authenticator app:
  you log in with username, password and the code from that app (2FA).
- your OKX region (my.okx.com or www.okx.com) and, if you want, the OKX API key (Read only)

Then it makes two unprivileged LXC containers with Debian 13, installs everything and starts the app:

| Container   | What runs in it                                      | Default size         |
|-------------|------------------------------------------------------|----------------------|
| journal-db  | PostgreSQL 18, TLS, password, daily `pg_dump`        | 1 core, 1 GB, 8 GB   |
| journal-app | Node.js 24, the app as a systemd service, port 3000  | 2 cores, 2 GB, 12 GB |

This is the same setup as Flux Orbit: the app builds from Git, gets its settings from environment
variables, and connects to a separate database with `DATABASE_URL`.

The script never changes existing containers: it only uses free IDs. If something goes wrong, it shows
the log file (`/tmp/journal-install-*.log` on the node) and which containers it made.

## IP addresses

The app connects to the database by IP, and the database only accepts the IP of the app container.
With DHCP, make a DHCP reservation for both containers in UniFi. Or choose fixed addresses in the
advanced settings.

## Reverse proxy

Point your reverse proxy to `http://<APP_IP>:3000` and serve it with HTTPS. The login cookie only works
over HTTPS (`COOKIE_SECURE='true'`).

- The proxy must pass the original `Host` header. Next.js checks that forms come from the same site.
- Health check: `GET /api/health`.

## Settings

All settings are in `/etc/journal/journal.env` in journal-app (the same variables as on Orbit).
After a change: `systemctl restart journal`.

- OKX key added later: fill in `OKX_API_KEY`, `OKX_API_SECRET` and `OKX_API_PASSPHRASE`.
- New username, password or 2FA (for example a new phone): `pct enter <APP_CTID>`, then
  `cd /opt/journal/app && npm run setup-login` and `systemctl restart journal`.
  It saves only after you typed a correct code from the app, so you cannot lock yourself out by mistake.
- Show the QR code again: `cd /opt/journal/app && npm run setup-login -- --show`
- Values are in single quotes. A value with a single quote in it is not supported.

## Updates

- Inside journal-app: type `update`, or run the install command there. It gets the latest code from Git,
  builds it and restarts the app. If there is no new commit, it does nothing (`update --force` builds anyway).
- Automatically, like Orbit: `systemctl enable --now journal-deploy.timer` checks Git every 5 minutes.
- Logs: `journalctl -u journal -f`

## Backups

- Add both containers to a backup job on your Proxmox Backup Server.
- journal-db also makes a `pg_dump` every night at 03:30 in `/var/backups/journal` (kept 14 days).
- The dumps are in the same container as the database: they do not help when that container is lost.
  The backup job on your Proxmox Backup Server does.
- In the app, the page Backup gives a file with all trades and notes. Keep one on your computer as well.
- Restore a dump: `runuser -u postgres -- pg_restore --clean -d journal /var/backups/journal/journal-DATE.dump`

## Good to know

- The containers use local storage, so Proxmox HA does not move them. If a node fails, restore them
  from the Proxmox Backup Server on another node.
- The OKX key: bind it to the public IP of your home network (see the main README).
