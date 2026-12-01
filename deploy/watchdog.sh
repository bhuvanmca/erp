#!/bin/bash
# ERP watchdog for the Raspberry Pi. Run as root every 5 minutes by erp-watchdog.timer
# (installed with deploy/install-watchdog.sh). What it does is logged to the journal:
#   journalctl -u erp-watchdog --since today
#
# 1. ERP not answering on http://127.0.0.1  -> docker compose up -d, then restart if still down
# 2. Tailscale not connected                 -> restart tailscaled (or log that it needs a login)
# 3. Public Funnel switched off              -> switch it back on
# 4. Disk over 80 % full                     -> remove Docker build cache and unused images
# Each repair runs at most once per 15 minutes, so a real fault cannot cause a restart loop.
set -u

ERP_DIR=${ERP_DIR:-/home/bhuvan/erp}
STATE=/var/lib/erp-watchdog
COOLDOWN=900
mkdir -p "$STATE"

# true if the named repair has not run in the last $COOLDOWN seconds (and records that it runs now)
may_repair() {
  local f="$STATE/$1" now last
  now=$(date +%s)
  last=$(cat "$f" 2>/dev/null || echo 0)
  ((now - last >= COOLDOWN)) || return 1
  echo "$now" >"$f"
}

erp_ok() { curl -fsS -m 10 http://127.0.0.1/api/health >/dev/null 2>&1; }

# 1. The app (nginx + API + database)
if ! erp_ok; then
  sleep 30 # ride out a container that is just starting
  if ! erp_ok; then
    if may_repair app; then
      echo "ERP is not answering on 127.0.0.1; starting containers"
      (cd "$ERP_DIR" && docker compose up -d) 2>&1
      sleep 90
      if ! erp_ok; then
        echo "Still down; restarting containers"
        (cd "$ERP_DIR" && docker compose restart) 2>&1
        sleep 90
      fi
      if erp_ok; then echo "ERP is back"; else echo "ERP is STILL DOWN; check: cd $ERP_DIR && docker compose ps && docker compose logs --tail 100"; fi
    else
      echo "ERP is down; repaired less than 15 minutes ago, waiting"
    fi
  fi
fi

# 2. Tailscale connection
backend=$(tailscale status --json 2>/dev/null | jq -r '.BackendState // "unknown"' 2>/dev/null || echo unknown)
case "$backend" in
  Running) ;;
  NeedsLogin | NeedsMachineAuth)
    echo "Tailscale is signed out ($backend): the public link is down until someone runs 'sudo tailscale up' on the Pi." \
      "Disable key expiry for this machine at login.tailscale.com to prevent this." ;;
  *)
    if may_repair tailscale; then
      echo "Tailscale state is '$backend'; restarting tailscaled"
      systemctl restart tailscaled
      sleep 20
    fi ;;
esac

# 3. Public link (Funnel). Turned back on only if Tailscale itself is connected.
if [ "$(tailscale status --json 2>/dev/null | jq -r '.BackendState' 2>/dev/null)" = Running ] &&
  ! tailscale funnel status 2>/dev/null | grep -q 'Funnel on'; then
  if may_repair funnel; then
    echo "Funnel was off; turning it back on"
    tailscale funnel --bg --yes http://127.0.0.1:80 2>&1
  fi
fi

# 4. Disk space: every deploy leaves Docker build cache behind
used=$(df --output=pcent / | tail -1 | tr -dc '0-9')
if [ "${used:-0}" -ge 80 ] && may_repair disk; then
  echo "Disk is ${used}% full; removing Docker build cache and unused images"
  docker builder prune -af 2>&1 | tail -1
  docker image prune -f 2>&1 | tail -1
  echo "Disk now $(df --output=pcent / | tail -1 | tr -d ' ') full"
fi
exit 0
