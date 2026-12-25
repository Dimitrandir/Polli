#!/usr/bin/env bash
# Runs in the `backup` container of docker-compose.vps.yml.
#   loop   every night at 03:00
#   now    one backup straight away: docker compose exec backup bash /backup.sh now
# After a good backup, its own files older than KEEP_DAYS days are removed from /backups.
set -euo pipefail
umask 077 # the files hold clients' personal data

KEEP_DAYS=${KEEP_DAYS:-14}
if ! [[ $KEEP_DAYS =~ ^[1-9][0-9]*$ ]]; then
  echo "KEEP_DAYS must be a whole number of days, 1 or more" >&2
  exit 2
fi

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

  # Reached only after a good backup: when backups fail, the old copies stay.
  find /backups -maxdepth 1 -type f \
    \( -name 'db-*.dump' -o -name 'media-*.tar.gz' -o -name 'db-*.dump.part' -o -name 'media-*.tar.gz.part' \) \
    -mtime "+$KEEP_DAYS" -print -delete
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
