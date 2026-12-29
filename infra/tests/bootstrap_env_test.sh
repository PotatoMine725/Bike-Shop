#!/usr/bin/env bash
# Checks the .env that infra/bootstrap-vps.sh generates. Run from the repo root.
set -euo pipefail

# shellcheck source=infra/bootstrap-vps.sh
source infra/bootstrap-vps.sh

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

fail() { echo "FAIL: $*" >&2; exit 1; }
get() { grep "^$1=" "$tmp/.env" | cut -d= -f2-; }

make_env .env.example "$tmp/.env" shop.example.com >/dev/null

[[ "$(get SITE_ADDRESS)" == "shop.example.com" ]] || fail "SITE_ADDRESS"
[[ "$(get FRONTEND_URL)" == "https://shop.example.com" ]] || fail "FRONTEND_URL"
pw="$(get POSTGRES_PASSWORD)"
[[ "$pw" != "bike" && ${#pw} -ge 32 ]] || fail "POSTGRES_PASSWORD not generated"
[[ "$(get DATABASE_URL)" == "postgresql+asyncpg://bike:${pw}@db:5432/bike" ]] || fail "DATABASE_URL does not match password"
[[ "$(get JWT_SECRET)" != "change-me" && "$(get JWT_SECRET)" == "$(get JWT_SECRET_KEY)" ]] || fail "JWT secrets"
[[ "$(stat -c %a "$tmp/.env")" == "600" ]] || fail ".env must be mode 600"
[[ "$(grep -c '^SITE_ADDRESS=' "$tmp/.env")" == "1" ]] || fail "SITE_ADDRESS duplicated"

# A second run must not overwrite an existing .env.
before="$(cat "$tmp/.env")"
make_env .env.example "$tmp/.env" other.example.com >/dev/null
[[ "$(cat "$tmp/.env")" == "$before" ]] || fail "existing .env was overwritten"

echo "ok"
