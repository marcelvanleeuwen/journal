# JournalApp

My own trade journal for **BTC-USDC** on **OKX**. The app reads my trades from OKX with a **read-only**
API key, and I add lessons and tags to each trade. It shows my results and statistics.

Made with the same techniques as my portfolio app. It runs on my Proxmox cluster in two LXC containers,
and it can also run on Flux Orbit without changes.

## What it does

- Log in with a username, a password and a code from an authenticator app (2FA, TOTP), with an encrypted session cookie
- Sync **trades** from OKX. A trade is a buy with a **take profit (TP)** set on the order form, and the sell
  that TP made. Only trades where the TP was hit with a profit are shown. Other orders are not imported.
- Add lessons and tags to each trade, and filter the trades by tag
- See the number of trades, profit, average return and average duration, and the results per month and per tag
- The server syncs with OKX by itself once a day (turn it off with `AUTO_SYNC=false`)
- See the profit per month as a **share of your OKX trading account** (page **Statistics**). The sync saves the
  account value every day; for earlier months you fill it in yourself
- Light or dark: follows your device, or choose it yourself at the top of the page
- Download a backup file with all trades, notes and account values, and import it again (page **Backup**)

Profit includes all fees: the cost of one BTC is the buy price plus fees, and a fee in BTC is valued at the
price of the order.

### How a TP is linked to its buy

OKX gives no id from a TP back to the buy it was set on. But OKX makes the TP order at the exact moment the buy
is filled, so the app links them by that time. The TP price shown is the price that was hit, also when you
moved the TP after buying. A stop loss is not a trade in the journal.

### Read-only, twice

1. The OKX client in `src/lib/okx.ts` can only send GET requests. There is no code to place or cancel orders.
2. Before every sync the app asks OKX for the permissions of the key. If the key can do more than read
   (trade or withdraw), the app stops and syncs nothing.

### Good to know about OKX

- Through the API, OKX only gives the orders of the **last 3 months**. The app keeps every order it has
  seen in its own database, and syncs once a day by itself, so your full history stays.
- Older trades and your notes are only in the database. **Download a backup now and then** (page Backup) and
  keep it outside the server. Importing it adds what is missing; it never deletes or adds anything twice.
- The trading history export (CSV) of OKX does not say which sell came from a TP, so the app does not
  import it.
- A buy with a TP is kept even before the TP is hit, so a TP that is hit months later can still be linked.
- An account at my.okx.com (Europe) uses `OKX_BASE_URL=https://eea.okx.com`. The global site uses
  `https://www.okx.com`.

## Create the OKX API key

In OKX: Profile → API → Create API key.

- Permission: **Read** only. Do not tick Trade or Withdraw.
- IP addresses: on Proxmox, fill in the public IP address of your home network. This makes the key
  useless anywhere else. (On Flux Orbit the app can run on different servers, so there you cannot bind
  the key to one IP.)
- Put the key, secret and passphrase in `OKX_API_KEY`, `OKX_API_SECRET` and `OKX_API_PASSPHRASE`.

## Built with

Next.js 16 (TypeScript) · Drizzle ORM · PostgreSQL · Tailwind CSS · iron-session

## Run it on your computer

You need Node.js 24 and PostgreSQL.

```bash
npm install
cp .env.example .env                  # fill in DATABASE_URL, the secrets and the OKX key
npm run setup-login                   # username, password and 2FA (QR code for your authenticator app)
npm run db:migrate                    # creates the tables
npm run dev                           # http://localhost:3001
```

On plain http (without HTTPS) set `COOKIE_SECURE="false"` for a production build, otherwise you cannot log in.

Checks: `npm test` (calculations), `npm run typecheck`, `npm run lint`.

### Change the database

1. Edit `src/lib/schema.ts`.
2. Run `npm run db:generate`. This makes a new migration in `drizzle/`.
3. Run `npm run db:migrate`. This updates your database.

## Run it on Proxmox

Like the Proxmox VE helper scripts, on a Proxmox node as root:

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/marcelvanleeuwen/journalapp/main/deploy/proxmox/journal.sh)"
```

See [deploy/proxmox/README.md](deploy/proxmox/README.md).

## Run it on Flux Orbit

The same as the portfolio app: connect the repository at [orbit.runonflux.com](https://orbit.runonflux.com),
choose the `main` branch, add a PostgreSQL database and run the app as **Enterprise**, so that nobody else
can read the environment variables.

Environment variables (see `.env.example`): `APP_PORT=3000`, `NODE_VERSION=24`, `APP_USERNAME`, `APP_PASSWORD_HASH`, `APP_TOTP_SECRET`
(make these three on your computer with `npm run setup-login`),
`SESSION_SECRET`, `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`, the `OKX_*` values, and `DATABASE_URL` (Orbit sets it).

- `flux.json` makes sure that `drizzle/` and `scripts/` are copied to the release.
- `npm start` runs `scripts/start.mjs`. It starts the web server and updates the database, and tries again
  every 10 seconds if the database is not ready.
- The health check is `GET /` (a redirect counts as healthy) or `GET /api/health`.
- To move from Proxmox to Orbit: `pg_dump` the database on journal-db and restore it in the Orbit database,
  or download a backup on the Backup page and import it in the new app.
