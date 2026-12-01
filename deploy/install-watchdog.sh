#!/bin/bash
# Sets up the Pi to keep the ERP running unattended. Safe to run again (e.g. after reinstalling the OS).
#   cd ~/erp && sudo ./deploy/install-watchdog.sh
#
# - erp-watchdog.timer: runs deploy/watchdog.sh every 5 minutes (see that file for what it repairs)
# - hardware watchdog: the Pi reboots itself if the operating system freezes
# - poweroff/shutdown/halt ask for confirmation (deploy/confirm-poweroff.sh); reboot does not
# - log size limits: Docker container logs 3 x 10 MB each, system journal 300 MB,
#   so logs cannot fill the SD card
set -euo pipefail

[ "$(id -u)" = 0 ] || { echo "Run with sudo"; exit 1; }
HERE=$(cd "$(dirname "$0")" && pwd)
ERP_DIR=${ERP_DIR:-$(cd "$HERE/.." && pwd)} # the folder with docker-compose.yml and .env
[ -f "$ERP_DIR/docker-compose.yml" ] || { echo "No docker-compose.yml in $ERP_DIR; set ERP_DIR=/path/to/erp"; exit 1; }

echo "== Watchdog script and timer"
install -m 755 "$HERE/watchdog.sh" /usr/local/sbin/erp-watchdog
cat >/etc/systemd/system/erp-watchdog.service <<EOF
[Unit]
Description=ERP watchdog: repairs the ERP, Tailscale and the public link
After=docker.service tailscaled.service network-online.target

[Service]
Type=oneshot
Environment=ERP_DIR=$ERP_DIR
ExecStart=/usr/local/sbin/erp-watchdog
EOF
cat >/etc/systemd/system/erp-watchdog.timer <<'EOF'
[Unit]
Description=Run the ERP watchdog every 5 minutes

[Timer]
OnBootSec=5min
OnUnitActiveSec=5min

[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now erp-watchdog.timer

echo "== Confirmation before poweroff / shutdown / halt"
install -m 755 "$HERE/confirm-poweroff.sh" /usr/local/sbin/erp-confirm-poweroff
for cmd in poweroff shutdown halt; do ln -sfn erp-confirm-poweroff "/usr/local/sbin/$cmd"; done

echo "== Hardware watchdog (reboot if the system freezes)"
mkdir -p /etc/systemd/system.conf.d
cat >/etc/systemd/system.conf.d/erp-watchdog.conf <<'EOF'
[Manager]
RuntimeWatchdogSec=15s
RebootWatchdogSec=2min
EOF
systemctl daemon-reexec

echo "== System journal limit"
mkdir -p /etc/systemd/journald.conf.d
cat >/etc/systemd/journald.conf.d/erp.conf <<'EOF'
[Journal]
SystemMaxUse=300M
EOF
systemctl restart systemd-journald

echo "== Docker log limits"
WANT='{ "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "3" } }'
if [ ! -f /etc/docker/daemon.json ]; then
  echo "$WANT" >/etc/docker/daemon.json
  echo "Restarting Docker and recreating the containers so the limits apply (about a minute of downtime)"
  systemctl restart docker
  (cd "$ERP_DIR" && docker compose up -d --force-recreate)
elif grep -q '"max-size"' /etc/docker/daemon.json; then
  echo "Already set"
else
  echo "/etc/docker/daemon.json exists with other settings; add this to it by hand, then restart Docker:"
  echo "  $WANT"
fi

echo
echo "Done. Watchdog runs: systemctl list-timers erp-watchdog.timer"
echo "What it did:        journalctl -u erp-watchdog --since today"
