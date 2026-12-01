#!/bin/bash
# Guard against switching off the ERP server by mistake. Installed by deploy/install-watchdog.sh as
# /usr/local/sbin/{poweroff,shutdown,halt}, which come before the real commands in PATH (also for sudo).
#
# - At a keyboard or in an SSH session: explains, and asks to type OFF.
# - Without a terminal (scripts, `ssh pi poweroff`): refuses unless ERP_ALLOW_POWEROFF=1 is set.
# - Restarts are not guarded (`reboot`, `shutdown -r`), nor is cancelling a scheduled shutdown (`shutdown -c`):
#   after a restart everything comes back by itself.
name=$(basename "$0")
real=${ERP_POWEROFF_REAL:-/usr/sbin/$name} # override only used to test this script
[ -x "$real" ] || real=/sbin/$name

if [ "$name" = shutdown ]; then
  for a in "$@"; do
    case "$a" in -r | --reboot | -c | -k) exec "$real" "$@" ;; esac
  done
fi
[ "${ERP_ALLOW_POWEROFF:-}" = 1 ] && exec "$real" "$@"

if [ ! -t 0 ] || [ ! -t 1 ]; then
  echo "$name: refusing to switch off the ERP server without a terminal." >&2
  echo "To restart it, use: sudo reboot. To really switch it off: sudo ERP_ALLOW_POWEROFF=1 $name $*" >&2
  exit 1
fi

cat <<'EOF'

  ************************************************************************
   This Raspberry Pi is the ERP server.
   Switching it off takes the ERP offline for everyone (staff, and
   customers opening quotation links) until someone switches it on again.

   To restart it instead, press Enter and run:   sudo reboot
   (it is back by itself in about 2 minutes)
  ************************************************************************

EOF
read -r -p "  Type OFF to switch it off anyway, or press Enter to cancel: " answer
if [ "$answer" = OFF ]; then
  logger -t confirm-poweroff "$(id -un) confirmed '$name $*' on $(tty)"
  exec "$real" "$@"
fi
echo "  Cancelled. The ERP server stays on."
exit 1
