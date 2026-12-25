#!/usr/bin/env bash
# Runs in the `backup` container of docker-compose.vps.yml.
#   loop   every night at 03:00
#   now    one backup straight away: docker compose exec backup bash /backup.sh now
# Old backups are kept: nothing here deletes files.
set -euo pipefail
umask 077 # the files hold clients' personal data

backup() {
  local stamp db media
  stamp=$(date +%Y-%m-%d_%H%M%S)
  db=/backups/db-$stamp.dump
  media=/backups/media-$stamp.tar.gz

  # Written under a temporary name first, so a broken backup never looks like a finished one.
  pg_dump --format=custom --file="$db.part" || return 1
  tar -C /media -czf "$media.part" . || return 1
  chown "$OWNER_UID:$OWNER_UID" /backups "$db.part" "$media.part" || return 1
  mv "$db.part" "$db" || return 1
  mv "$media.part" "$media" || return 1
  echo "$(date '+%F %T') OK $db"
}

case "${1:-}" in
  now)
    backup
    ;;
  loop)
    while true; do
      now=$(date +%s)
      next=$(date -d 'today 03:00' +%s)
      if [ "$next" -le "$now" ]; then
        next=$(date -d 'tomorrow 03:00' +%s)
      fi
      sleep "$((next - now))"
      backup || echo "$(date '+%F %T') BACKUP FAILED" >&2
    done
    ;;
  *)
    echo "usage: backup.sh loop|now" >&2
    exit 2
    ;;
esac
