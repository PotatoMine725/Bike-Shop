#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu 24.04 VPS for the production stack. Safe to run again:
# it never overwrites an existing .env and skips steps that are already done.
#
#   SITE_ADDRESS=shop.example.com bash infra/bootstrap-vps.sh
#
# Optional env: REPO_URL, REPO_BRANCH (default main), APP_DIR (default ~/bike-shop),
# GHCR_USER + GHCR_TOKEN (PAT with read:packages, only if the GHCR images are private).
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/potatomine725/bike-shop.git}"
REPO_BRANCH="${REPO_BRANCH:-main}"
APP_DIR="${APP_DIR:-$HOME/bike-shop}"

log() { printf '==> %s\n' "$*"; }

# Set KEY=VALUE in an env file: replace the line if the key exists, append it otherwise.
# VALUE must not contain '|' or newlines (generated secrets are hex).
set_var() {
  local file="$1" key="$2" value="$3"
  if grep -q "^${key}=" "$file"; then
    sed -i "s|^${key}=.*|${key}=${value}|" "$file"
  else
    printf '%s=%s\n' "$key" "$value" >>"$file"
  fi
}

# Build a production .env from .env.example. Does nothing if the target already exists.
make_env() {
  local example="$1" target="$2" site="$3"
  if [[ -e "$target" ]]; then
    log "$target exists, leaving it untouched"
    return 0
  fi
  local pg_password jwt_secret
  pg_password="$(openssl rand -hex 24)"
  jwt_secret="$(openssl rand -hex 32)"
  (umask 077 && cp "$example" "$target")
  set_var "$target" SITE_ADDRESS "$site"
  set_var "$target" FRONTEND_URL "https://${site}"
  set_var "$target" POSTGRES_PASSWORD "$pg_password"
  set_var "$target" DATABASE_URL "postgresql+asyncpg://bike:${pg_password}@db:5432/bike"
  set_var "$target" JWT_SECRET "$jwt_secret"
  set_var "$target" JWT_SECRET_KEY "$jwt_secret"
  log "wrote $target; fill in the OAuth, Stripe, Mailtrap, LLM and Cloudinary values by hand"
}

install_docker() {
  if command -v docker >/dev/null 2>&1; then
    log "docker already installed"
    return 0
  fi
  log "installing docker"
  sudo apt-get update -y
  sudo apt-get install -y ca-certificates curl git openssl
  sudo install -m 0755 -d /etc/apt/keyrings
  sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  sudo chmod a+r /etc/apt/keyrings/docker.asc
  # shellcheck source=/dev/null
  . /etc/os-release
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" |
    sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
  sudo apt-get update -y
  sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
  sudo usermod -aG docker "$USER"
}

# 2 GB swap as a safety net: seven containers on a 4 GB VM can spike during image pulls.
ensure_swap() {
  if [[ -n "$(swapon --show)" ]]; then
    return 0
  fi
  log "creating 2 GB swap"
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile >/dev/null
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
}

# The cloud provider's network rules (e.g. Azure NSG) are separate and must open the same ports.
ensure_firewall() {
  log "configuring ufw (22, 80, 443)"
  sudo ufw allow 22/tcp >/dev/null
  sudo ufw allow 80/tcp >/dev/null
  sudo ufw allow 443/tcp >/dev/null
  sudo ufw --force enable >/dev/null
}

ensure_repo() {
  if [[ -d "$APP_DIR/.git" ]]; then
    log "$APP_DIR already cloned"
  else
    git clone --branch "$REPO_BRANCH" "$REPO_URL" "$APP_DIR"
  fi
}

ensure_backup_cron() {
  local line="0 3 * * * cd ${APP_DIR} && bash infra/backup.sh >>backups/backup.log 2>&1"
  mkdir -p "$APP_DIR/backups"
  local current
  current="$(crontab -l 2>/dev/null || true)"
  if [[ "$current" == *"infra/backup.sh"* ]]; then
    log "backup cron already set"
    return 0
  fi
  printf '%s\n%s\n' "$current" "$line" | crontab -
}

main() {
  local site="${SITE_ADDRESS:-}"
  if [[ -z "$site" ]]; then
    echo "SITE_ADDRESS is required, e.g. SITE_ADDRESS=shop.example.com" >&2
    exit 1
  fi
  install_docker
  ensure_swap
  ensure_firewall
  ensure_repo
  make_env "$APP_DIR/.env.example" "$APP_DIR/.env" "$site"
  # docker compose reads ${SITE_ADDRESS} from a .env next to the compose file (infra/).
  ln -sfn ../.env "$APP_DIR/infra/.env"
  ensure_backup_cron
  if [[ -n "${GHCR_USER:-}" && -n "${GHCR_TOKEN:-}" ]]; then
    printf '%s' "$GHCR_TOKEN" | sudo docker login ghcr.io -u "$GHCR_USER" --password-stdin
  fi
  log "done. Log out and back in so the docker group applies, then fill in $APP_DIR/.env"
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  main "$@"
fi
