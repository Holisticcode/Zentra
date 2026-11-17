#!/usr/bin/env bash
# Removes this app completely: service, web site file, private database cluster, user and /opt/zentra.
# Saves a final database backup to /root first. Other apps are not touched.
# On Caddy servers it removes only the marked "# BEGIN zentra … # END zentra" block (or its own site file).
set -euo pipefail
source "$(cd "$(dirname "$0")" && pwd)/common.sh"
source "$(cd "$(dirname "$0")" && pwd)/caddy.sh"
[[ $EUID -eq 0 ]] || fail "run as root."
read -r -p "Type the word $APP to remove it completely: " ok; [[ "$ok" == "$APP" ]] || fail "cancelled."

PG_PORT="$(pg_cluster_port)"; PGVER="$(pg_lsclusters -h | awk -v n="$APP" '$2==n{print $1}')"
if [[ -n "$PG_PORT" ]]; then
  sudo -u postgres pg_dump -p "$PG_PORT" "$APP" | gzip > "/root/$APP-final-$(date +%Y%m%d-%H%M%S).sql.gz" || true
  pg_dropcluster --stop "$PGVER" "$APP"
fi
systemctl disable --now "$APP" 2>/dev/null || true
caddy_remove
rm -f "/etc/systemd/system/$APP.service"; systemctl daemon-reload
rm -f "/etc/nginx/sites-enabled/$APP.conf" "/etc/nginx/sites-available/$APP.conf" "/etc/nginx/conf.d/$APP.conf"
command -v nginx >/dev/null && nginx -t 2>/dev/null && systemctl reload nginx || true
if [[ -f "/etc/apache2/sites-available/$APP.conf" ]]; then a2dissite "$APP" >/dev/null || true; rm -f "/etc/apache2/sites-available/$APP.conf"; systemctl reload apache2 || true; fi
pkill -u "$APP_USER" 2>/dev/null || true; sleep 2
userdel "$APP_USER" 2>/dev/null || true
rm -rf "$BASE"
say "Removed. A final database backup is in /root. The HTTPS certificate can be deleted with: certbot delete --cert-name <domain>"
