#!/usr/bin/env bash
# Daily Postgres backup (run from cron on the VPS, from the repo root).
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p backups
docker compose -f docker-compose.prod.yml exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' \
  | gzip > "backups/bike-$(date +%F).sql.gz"
# Retention: delete backups older than 14 days manually or extend this script.
