#!/usr/bin/env bash
# Continuous deployment for the Pi, pull-based: nothing on the Pi is reachable from GitHub.
# When main has a new commit whose CI checks all passed, back up the database, update the code,
# rebuild and restart. Commits with failed CI are skipped. Run from cron every 5 minutes:
#   (crontab -l 2>/dev/null; echo "*/5 * * * * $HOME/erp/deploy/auto-deploy.sh >> $HOME/erp/deploy.log 2>&1") | crontab -
# Deploy immediately (skips the CI check, e.g. if GitHub is down):  ./deploy/auto-deploy.sh --force
set -euo pipefail

# Everything is inside main() so bash reads the whole script before running it;
# `git merge` below may replace this file while it runs.
main() {
  cd "$(dirname "$0")/.."
  exec 9>/tmp/erp-auto-deploy.lock
  flock -n 9 || exit 0 # a previous run is still building

  local force=${1:-}
  git fetch --quiet origin main
  local current target
  current=$(git rev-parse HEAD)
  target=$(git rev-parse origin/main)
  [ "$current" = "$target" ] && exit 0
  git merge-base --is-ancestor "$current" "$target" || { log "local branch has diverged from origin/main; not deploying"; exit 1; }
  [ "$(cat .deploy-skip 2>/dev/null)" = "$target" ] && [ "$force" != --force ] && exit 0

  if [ "$force" != --force ]; then
    case "$(ci_state "$target")" in
      success) ;;
      pending) exit 0 ;; # CI still running; try again next time
      *)
        log "CI did not pass for ${target:0:7}; skipping this commit"
        echo "$target" > .deploy-skip
        exit 1
        ;;
    esac
  fi

  log "deploying ${current:0:7} -> ${target:0:7}: $(git log -1 --format=%s "$target")"
  backup
  git merge --ff-only --quiet "$target"
  docker compose up -d --build
  docker image prune -f > /dev/null

  local port
  port=$(sed -n 's/^HTTP_PORT=//p' .env 2>/dev/null | tail -1)
  for _ in $(seq 1 36); do
    if curl -fsS -o /dev/null "http://127.0.0.1:${port:-80}/api/health"; then
      log "deployed ${target:0:7}; app is healthy"
      exit 0
    fi
    sleep 5
  done
  log "deployed ${target:0:7} but the app is not answering after 3 minutes; check: docker compose logs api"
  exit 1
}

log() { echo "$(date -Iseconds) $*"; }

# success | pending | failure, from GitHub's public API (no token needed for a public repository).
ci_state() {
  local repo
  repo=$(git remote get-url origin | sed -E 's#(\.git)?$##; s#^.*github\.com[:/]##')
  curl -fsS -H 'Accept: application/vnd.github+json' "https://api.github.com/repos/$repo/commits/$1/check-runs" |
    python3 -c '
import json, sys
runs = json.load(sys.stdin)["check_runs"]
if not runs or any(r["status"] != "completed" for r in runs):
    print("pending")
elif all(r["conclusion"] in ("success", "skipped", "neutral") for r in runs):
    print("success")
else:
    print("failure")
' || echo pending
}

# Database dump before every deploy (migrations run on start). Keeps the last 5, apart from the nightly ones.
backup() {
  mkdir -p backups
  local file
  file="backups/predeploy-$(date +%Y%m%d-%H%M%S).sql.gz"
  docker compose exec -T db pg_dump -U erp -d erp --clean --if-exists | gzip > "$file"
  log "backup $file ($(du -h "$file" | cut -f1))"
  ls -1t backups/predeploy-*.sql.gz | tail -n +6 | xargs -r rm --
}

main "$@"
