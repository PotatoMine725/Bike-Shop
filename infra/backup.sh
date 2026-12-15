#!/usr/bin/env bash
# Daily Postgres backup (run from cron on the VPS). Keeps the last 14 days.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p backups
final="backups/bike-$(date +%F).sql.gz"
tmp="$(mktemp "backups/.bike-XXXXXX.tmp")"
# Write to a temp file first so a failed run never replaces a good dump.
docker compose -f infra/docker-compose.prod.yml exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' \
  | gzip > "$tmp" || { echo "backup failed" >&2; exit 1; }
mv "$tmp" "$final"
# Retention: keep 14 days.
find backups -name 'bike-*.sql.gz' -mtime +14 -delete
