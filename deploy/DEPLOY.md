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
```

## 2. Get the code onto the Pi

```bash
mkdir -p ~/erp && cd ~/erp
# either clone your repository…
git clone <your-repo-url> .
# …or copy it from your PC (run on the PC, inside the project folder):
#   tar --exclude=node_modules --exclude=dist --exclude=.git -czf - . | ssh bhuvan@192.168.1.35 "mkdir -p ~/erp && tar -xzf - -C ~/erp"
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

Open `http://192.168.1.35` from any device on the same network and sign in with the admin email/password from `.env`.
Then go to **Administration → Company settings** and enter your company name, GSTIN, state and bank details.

## 5. Updating to a new version

Every push to GitHub runs **CI** (`.github/workflows/ci.yml`): typecheck, tests and build. Wait for the green tick on the repository's **Actions** tab, then on the Pi:

```bash
cd ~/erp
git pull                              # or copy the new files again
docker compose up -d --build          # migrations run automatically on start
```

## 6. Backups

```bash
chmod +x deploy/backup.sh
./deploy/backup.sh                    # test once
(crontab -l 2>/dev/null; echo "30 2 * * * cd $HOME/erp && ./deploy/backup.sh >> backups/backup.log 2>&1") | crontab -
```

A backup on the same SD card is lost with the card, so also copy the `backups/` folder off the Pi: to a USB stick (below), another PC or the cloud.

### Copy backups to a USB stick every night

The stick is used as it is (FAT32 or exFAT, as sold), so its existing files stay and it still opens on a Windows PC. Plug it into the Pi, then find it with `lsblk -f`; it is usually `sda1` (check the size with `lsblk -o NAME,SIZE,MODEL`).

Mount it at `/mnt/usb` on every boot (`nofail` lets the Pi boot without it; `uid`/`gid` must match `id -u` and `id -g`, normally 1000):

```bash
sudo mkdir -p /mnt/usb
echo "UUID=$(sudo blkid -s UUID -o value /dev/sda1) /mnt/usb vfat defaults,nofail,uid=1000,gid=1000,umask=022 0 0" | sudo tee -a /etc/fstab
sudo systemctl daemon-reload
sudo mount -a
mkdir -p /mnt/usb/erp-backups
df -h /mnt/usb            # must show /dev/sda1 with the stick's size, not the SD card
```

For an exFAT stick, write `exfat` instead of `vfat`. Replace the nightly backup job with one that also mirrors `backups/` to the stick, so the stick holds the same 14 latest dumps. `mountpoint -q` skips the copy when the stick is unplugged, so files never land on the SD card by mistake:

```bash
(crontab -l 2>/dev/null | grep -v deploy/backup.sh; echo '30 2 * * * cd $HOME/erp && ./deploy/backup.sh >> backups/backup.log 2>&1 && mountpoint -q /mnt/usb && rsync -rt --modify-window=1 --delete backups/ /mnt/usb/erp-backups/') | crontab -
crontab -l                # check the line is there
```

Test it once:

```bash
cd ~/erp && ./deploy/backup.sh && rsync -rt --modify-window=1 --delete backups/ /mnt/usb/erp-backups/ && ls -lh /mnt/usb/erp-backups/
```

Leave the stick plugged in. Before unplugging it, run `sudo umount /mnt/usb`; after plugging it back in, run `sudo mount -a` and the next night's run catches up. A flash drive is fine for backups, but don't move the database onto one: constant database writes wear it out like an SD card.

### Restore a dump

```bash
gunzip -c backups/erp-YYYYMMDD-HHMM.sql.gz | docker compose exec -T db psql -U erp -d erp
# or from the stick:  gunzip -c /mnt/usb/erp-backups/erp-YYYYMMDD-HHMM.sql.gz | docker compose exec -T db psql -U erp -d erp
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

Open `https://erp.<your-domain>`. With `COOKIE_SECURE=true`, use the https address on the LAN too: sign-in does not stick on `http://192.168.1.35`.
To turn the tunnel off, remove `COMPOSE_PROFILES=tunnel`, then run `docker compose stop tunnel && docker compose up -d`.

## 8. Sending quotations by email and WhatsApp (free)

On a quotation, **Send → Email** opens a new email (in Gmail, or the device's mail app) and **Send → WhatsApp** opens a WhatsApp chat. Both are filled in with the lead's email or mobile number, a message, and a link to the quotation PDF; staff check it and press Send in their own app. If the lead has no email or phone, the customer's is used. Opening a send marks a draft quotation *Sent*, moves the lead to *Quoted* and adds a follow-up note.

Nothing is sent by the server, so there is no mail account or API to set up and it costs nothing. The PDF link only works if customers can reach the ERP: with Tailscale, that needs `tailscale funnel` (section 7). Set the public address in `.env` so links use it even when staff open the ERP on `http://192.168.1.35`:

```bash
cd ~/erp
nano .env        # add:  PUBLIC_URL=https://<pi-name>.<tailnet>.ts.net
docker compose up -d
```

Each link opens only that one quotation and cannot be guessed. Changing `JWT_ACCESS_SECRET` disables all links sent so far.

## 9. Keeping it running

The ERP is a server: staff and customers' quotation links need it on day and night. If the Pi is off, nobody can reach it.

**Do not switch the Pi off.** Do not run `poweroff`/`shutdown` on it and do not unplug it.
If it needs a restart, use `sudo reboot`: it is back by itself in about 2 minutes.
After a power cut it starts by itself, and so do Docker, the three containers, Tailscale and the public link.

To prevent accidents, `poweroff`, `shutdown` and `halt` on the Pi explain this and ask you to type `OFF` first
(also with `sudo`). Without a terminal, e.g. `ssh pi poweroff` or from a script, they refuse;
to really switch off that way, run `sudo ERP_ALLOW_POWEROFF=1 poweroff`. `reboot` and `shutdown -r` are not affected.
(`systemctl poweroff` is not guarded.)

### One-time setup (do all of these)

1. **Reserve the Pi's address in the router.** In the router's DHCP settings (often *LAN → DHCP → Address reservation* or *Static lease*),
   tie the Pi's MAC address `dc:a6:32:d4:0a:f8` to `192.168.1.35`. Without this the address changes after a power cut
   (it was .40, then .36, now .35) and `http://192.168.1.35` and SSH stop working.
2. **Turn off Tailscale key expiry.** At [login.tailscale.com](https://login.tailscale.com/admin/machines) → Machines → the Pi → ⋯ → *Disable key expiry*.
   Otherwise Tailscale signs the Pi out every 180 days and the public link goes down until someone runs `sudo tailscale up`.
3. **Install the watchdog** (already done on the current Pi; repeat after reinstalling the OS):
   ```bash
   cd ~/erp && sudo ./deploy/install-watchdog.sh
   ```
   Every 5 minutes it checks the ERP, Tailscale, the public link and free disk space, and repairs what it can
   (see [watchdog.sh](watchdog.sh)). It also turns on the Pi's hardware watchdog (reboots if the system freezes),
   caps log sizes so they cannot fill the SD card, and installs the power-off confirmation ([confirm-poweroff.sh](confirm-poweroff.sh)).
4. **Recommended: a small UPS** (a mini DC UPS for the Pi and the router). Power cuts take the ERP offline, and losing power
   in the middle of a database write can corrupt the SD card.
5. **Optional: outage alerts by email.** A free monitor such as UptimeRobot can check
   `https://<pi-name>.<tailnet>.ts.net/api/health` every 5 minutes and email you when it stops answering.

### When it cannot be reached

```bash
ping 192.168.1.35                                  # from a PC on the same network: is the Pi on?
ssh bhuvan@192.168.1.35
journalctl --list-boots | tail -3                  # did it restart or switch off? (last column = when it went down)
journalctl -u erp-watchdog --since today           # what the watchdog found and repaired
cd ~/erp && docker compose ps                      # all three running, api "healthy"?
tailscale status && sudo tailscale funnel status   # "Funnel on"? If "Logged out": sudo tailscale up
```

## 10. Super admin portal

Super admins have their own sign-in at `/superadmin` (for example `https://bhuvan.taild65c56.ts.net/superadmin`). It has the dashboard
(Pi health, last backup, failed sign-ins), users, roles, company settings, the activity log, fixing records, security (two-step
verification), backups and data export, and system controls (maintenance mode, announcement banner).

- **Back up now** in the portal runs `pg_dump` inside the api container and writes to `~/erp/backups`, next to the nightly backups.
- **Lost phone, two-step verification:** another super admin can use *Reset 2-step* on the Users page. If you are the only super
  admin, run on the Pi:

  ```sh
  docker compose exec api node dist/scripts/reset-2fa.js you@example.com
  ```

  Then sign in with your password and set two-step verification up again from *Security*.
- **Maintenance mode** locks everyone but super admins out. If you lock yourself out somehow, turn it off from the SQL console:
  `docker compose exec db psql -U erp -d erp -c 'update "CompanySetting" set "maintenanceMode" = false'`

## Useful commands

```bash
docker compose logs -f api            # API logs
docker compose exec db psql -U erp -d erp   # SQL console
docker compose restart api
docker compose down                   # stop (data is kept in volumes)
```
