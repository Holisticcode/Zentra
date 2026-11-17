#!/usr/bin/env bash
# Install a new version. Unzip the new code anywhere, then as root:
#
#   bash deploy/update.sh                      # normal update
#   bash deploy/update.sh you@email.com        # first update to the multi-company version:
#                                              #   creates your platform admin sign-in, and an owner
#                                              #   sign-in for your existing company, with this email
#
# Backs up the database to /opt/zentra/backups first. Settings, data and secrets are kept.
set -euo pipefail
source "$(cd "$(dirname "$0")" && pwd)/common.sh"
SRC_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ADMIN_EMAIL="${1:-}"
[[ $EUID -eq 0 ]] || fail "run as root."
[[ -f "$ENV_FILE" ]] || fail "$APP isn't installed yet — run deploy/install.sh first."
[[ -z "$ADMIN_EMAIL" || "$ADMIN_EMAIL" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]] || fail "'$ADMIN_EMAIL' doesn't look like an email address."
DOMAIN="$(env_get APP_URL | sed -E 's#^https?://##; s#/.*$##')"

PG_PORT="$(pg_cluster_port)"
[[ -n "$PG_PORT" ]] || fail "can't find the $APP database cluster (pg_lsclusters)."
ADMINS="$(sudo -u postgres psql -p "$PG_PORT" -d "$APP" -Atc "SELECT CASE WHEN to_regclass('${APP}_platform_admins') IS NULL THEN 0 ELSE (SELECT count(*) FROM ${APP}_platform_admins) END" 2>/dev/null || echo 0)"
if [[ "$ADMINS" == 0 && -z "$ADMIN_EMAIL" ]]; then
  fail "this update turns $APP into a multi-company platform and needs your email for the first platform sign-in.
        Run:  bash deploy/update.sh you@email.com"
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
say "Backing up the database to $BACKUPS/$APP-$STAMP.sql.gz"
sudo -u postgres pg_dump -p "$PG_PORT" "$APP" | gzip > "$BACKUPS/$APP-$STAMP.sql.gz"
chown "$APP_USER:$APP_USER" "$BACKUPS/$APP-$STAMP.sql.gz"; chmod 600 "$BACKUPS/$APP-$STAMP.sql.gz"
ls -1t "$BACKUPS"/$APP-*.sql.gz 2>/dev/null | tail -n +15 | xargs -r rm -f   # keep the latest 14

say "Checking the restricted database login for company data"
ensure_app_role "$PG_PORT"
ensure_env_extras
sed -i '/^APP_PASSWORD=/d' "$ENV_FILE"   # the shared team password is replaced by personal sign-ins

if [[ "$SRC_DIR" != "$APP_DIR" ]]; then
  say "Copying new code"
  rsync -a --delete --exclude node_modules --exclude .next --exclude .env "$SRC_DIR/" "$APP_DIR/"
fi
cp "$ENV_FILE" "$APP_DIR/.env"
chown -R "$APP_USER:$APP_USER" "$APP_DIR" "$BACKUPS"; chmod 600 "$APP_DIR/.env"

say "Installing, updating the database and building"
as_app "npm ci --no-audit --no-fund && npx tsx src/db/migrate.ts && npm run build"
BOOT="$(as_app "npx tsx src/db/bootstrap.ts ${ADMIN_EMAIL:+--admin-email '$ADMIN_EMAIL'}")" || fail "setting up sign-ins failed: $BOOT"

systemctl restart "$APP"
PORT="$(env_get PORT)"; HOST="$(env_get BIND_HOST)"; HOST="${HOST:-127.0.0.1}"
for i in $(seq 1 40); do curl -fs -o /dev/null "http://$HOST:$PORT/login" && break; sleep 1; done
curl -fs -o /dev/null "http://$HOST:$PORT/login" || fail "the app didn't come back. See: journalctl -u $APP -n 50"
say "Updated and running."
if [[ -n "$BOOT" ]]; then
  echo
  echo "──────────────────────────────────────────────────────────────"
  show_bootstrap <<<"$BOOT"
  echo " These passwords are shown only once. Save them now."
  echo "──────────────────────────────────────────────────────────────"
fi
