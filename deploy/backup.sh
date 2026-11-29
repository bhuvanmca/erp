#!/usr/bin/env sh
# Nightly database backup. Keeps the last 14 dumps.
# Install on the Pi (runs at 02:30 every day):
#   chmod +x deploy/backup.sh
#   (crontab -l 2>/dev/null; echo "30 2 * * * cd $HOME/erp && ./deploy/backup.sh >> backups/backup.log 2>&1") | crontab -
# Restore:
#   gunzip -c backups/erp-YYYYMMDD-HHMM.sql.gz | docker compose exec -T db psql -U erp -d erp
set -eu
cd "$(dirname "$0")/.."
mkdir -p backups
file="backups/erp-$(date +%Y%m%d-%H%M).sql.gz"
docker compose exec -T db pg_dump -U erp -d erp --clean --if-exists | gzip > "$file"
echo "$(date -Iseconds) wrote $file ($(du -h "$file" | cut -f1))"
ls -1t backups/erp-*.sql.gz | tail -n +15 | xargs -r rm --
