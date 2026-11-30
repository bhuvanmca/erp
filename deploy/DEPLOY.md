# Deploying on the Raspberry Pi (Ubuntu 22.04, Docker)

The whole ERP runs as three containers:

| Container | What it does |
|-----------|--------------|
| `db`  | PostgreSQL 16. Data lives in the `pgdata` Docker volume. Not reachable from the network. |
| `api` | Node.js API. Applies database migrations every time it starts. |
| `web` | Nginx. Serves the React app on port 80 and forwards `/api` to the API. |

## 1. One-time server preparation

```bash
# Docker and the compose plugin (skip if `docker compose version` already works)
sudo apt update && sudo apt install -y docker.io docker-compose-v2 git
sudo usermod -aG docker $USER      # log out and back in afterwards

# Optional: put PostgreSQL on an SSD instead of the SD card (much faster, far longer life)
```

## 2. Get the code onto the Pi

```bash
mkdir -p ~/erp && cd ~/erp
# either clone your repository…
git clone <your-repo-url> .
# …or copy it from your PC (run on the PC, inside the project folder):
#   tar --exclude=node_modules --exclude=dist --exclude=.git -czf - . | ssh bhuvan@192.168.1.36 "mkdir -p ~/erp && tar -xzf - -C ~/erp"
```

## 3. Configure secrets

```bash
cd ~/erp
cp .env.example .env
# Fill in real values:
sed -i "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(openssl rand -hex 24)/" .env
sed -i "s/^JWT_ACCESS_SECRET=.*/JWT_ACCESS_SECRET=$(openssl rand -hex 32)/" .env
sed -i "s/^JWT_REFRESH_SECRET=.*/JWT_REFRESH_SECRET=$(openssl rand -hex 32)/" .env
nano .env        # set SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD; SEED_DEMO=true for sample data
chmod 600 .env
```

## 4. Build and start

```bash
docker compose up -d --build          # first build on a Pi takes ~10–15 minutes
docker compose ps                     # all three should be "running" / api "healthy"
docker compose exec api npm run db:seed   # first time only: roles, admin user, settings
```

Open `http://192.168.1.36` from any device on the same network and sign in with the admin email/password from `.env`.
Then go to **Administration → Company settings** and enter your company name, GSTIN, state and bank details.

## 5. Updating to a new version

With automatic deployment (below) set up, just push to `main`. To update by hand:

```bash
cd ~/erp
git pull                              # or copy the new files again
docker compose up -d --build          # migrations run automatically on start
```

### Automatic deployment (CI/CD)

Every push and pull request runs **CI** on GitHub (`.github/workflows/ci.yml`): typecheck, tests and build; results are on the repository's **Actions** tab.
The Pi deploys itself: every 5 minutes `deploy/auto-deploy.sh` checks whether `main` has a new commit whose CI passed. If so, it backs up the database to `backups/predeploy-*.sql.gz` (keeps 5), pulls, rebuilds and checks the app answers. A commit with failed CI is skipped. Nothing on the Pi is opened to GitHub, so this is safe with a public repository.

Turn it on once, on the Pi (the user must be able to run `docker` without sudo):

```bash
cd ~/erp
git pull
chmod +x deploy/auto-deploy.sh
(crontab -l 2>/dev/null; echo "*/5 * * * * $HOME/erp/deploy/auto-deploy.sh >> $HOME/erp/deploy.log 2>&1") | crontab -
```

`tail -f ~/erp/deploy.log` shows what it did. `./deploy/auto-deploy.sh --force` deploys the latest `main` straight away without waiting for CI.
Don't edit or commit files directly on the Pi: if its copy differs from GitHub, it stops deploying and logs why.

## 6. Backups

```bash
chmod +x deploy/backup.sh
./deploy/backup.sh                    # test once
(crontab -l 2>/dev/null; echo "30 2 * * * cd $HOME/erp && ./deploy/backup.sh >> backups/backup.log 2>&1") | crontab -
```

Copy the `backups/` folder off the Pi regularly (another PC, USB drive or cloud). A backup on the same SD card is lost with the card.

Restore a dump:

```bash
gunzip -c backups/erp-YYYYMMDD-HHMM.sql.gz | docker compose exec -T db psql -U erp -d erp
```

## 7. Reaching it from outside your network (when ready)

### Option A: Tailscale (free, no domain needed; this is what the Pi uses now)

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up                                    # open the printed link and approve the device
sudo tailscale serve --bg --yes http://127.0.0.1:80  # HTTPS on https://<pi-name>.<tailnet>.ts.net
```

Then set `COOKIE_SECURE=true` in `.env` and run `docker compose up -d`.
Only devices signed in to your Tailscale account (install the Tailscale app on each PC or phone) can open the address.
To make it public for anyone with the link, run `sudo tailscale funnel --bg --yes http://127.0.0.1:80` instead of `serve`.
Change the demo users' passwords first.

### Option B: Cloudflare Tunnel (needs your own domain on Cloudflare)

Use **Cloudflare Tunnel**: free HTTPS on your own domain, with no router port-forwarding and no open ports on the Pi.
Do not forward port 80 directly to the Pi without HTTPS, because passwords would cross the internet unencrypted.

Before going public, change or disable the demo users (password `Demo@12345`) if you seeded with `SEED_DEMO=true`.

**In the Cloudflare dashboard** (your domain must already use Cloudflare's nameservers):

1. **Zero Trust → Networks → Tunnels → Create a tunnel → Cloudflared**, name it e.g. `erp-pi`.
2. On the install step, copy the token: the long string after `--token` in any of the shown commands. Don't run those commands.
3. **Public hostname**: subdomain `erp`, your domain, service type `HTTP`, URL `web:80`. Save.

**On the Pi:**

```bash
cd ~/erp
nano .env        # add these lines, and change COOKIE_SECURE to true:
                 #   COMPOSE_PROFILES=tunnel
                 #   CLOUDFLARE_TUNNEL_TOKEN=<token>
                 #   COOKIE_SECURE=true
docker compose up -d
docker compose logs tunnel | grep -i "registered tunnel connection"
```

Open `https://erp.<your-domain>`. With `COOKIE_SECURE=true`, use the https address on the LAN too: sign-in does not stick on `http://192.168.1.36`.
To turn the tunnel off, remove `COMPOSE_PROFILES=tunnel`, then run `docker compose stop tunnel && docker compose up -d`.

## 8. Sending quotations by email and WhatsApp (free)

On a quotation, **Send → Email** opens a new email (in Gmail, or the device's mail app) and **Send → WhatsApp** opens a WhatsApp chat. Both are filled in with the lead's email or mobile number, a message, and a link to the quotation PDF; staff check it and press Send in their own app. If the lead has no email or phone, the customer's is used. Opening a send marks a draft quotation *Sent*, moves the lead to *Quoted* and adds a follow-up note.

Nothing is sent by the server, so there is no mail account or API to set up and it costs nothing. The PDF link only works if customers can reach the ERP: with Tailscale, that needs `tailscale funnel` (section 7). Set the public address in `.env` so links use it even when staff open the ERP on `http://192.168.1.36`:

```bash
cd ~/erp
nano .env        # add:  PUBLIC_URL=https://<pi-name>.<tailnet>.ts.net
docker compose up -d
```

Each link opens only that one quotation and cannot be guessed. Changing `JWT_ACCESS_SECRET` disables all links sent so far.

## Useful commands

```bash
docker compose logs -f api            # API logs
docker compose exec db psql -U erp -d erp   # SQL console
docker compose restart api
docker compose down                   # stop (data is kept in volumes)
```
