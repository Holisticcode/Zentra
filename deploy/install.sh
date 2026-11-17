#!/usr/bin/env bash
# Installs the app into its own folder (/opt/zentra) without disturbing other apps on the server.
#
#   bash deploy/install.sh --check leads.yourdomain.com you@email.com   # look only, change nothing
#   bash deploy/install.sh leads.yourdomain.com you@email.com           # install
#   bash deploy/install.sh leads.yourdomain.com you@email.com --demo    # install with a sample company
#
# you@email.com is used for the HTTPS certificate and becomes the first platform admin sign-in.
#
# Outside /opt/zentra it only ADDS: one system user, one systemd service, one web-server site file,
# and one PostgreSQL cluster whose data lives in /opt/zentra/pgdata. Nothing existing is edited or removed.
set -euo pipefail
source "$(cd "$(dirname "$0")" && pwd)/common.sh"
source "$(cd "$(dirname "$0")" && pwd)/caddy.sh"
SRC_DIR="$(cd "$(dirname "$0")/.." && pwd)"

CHECK=0; DEMO=0; ARGS=()
for a in "$@"; do case "$a" in --check) CHECK=1 ;; --demo) DEMO=1 ;; *) ARGS+=("$a") ;; esac; done
DOMAIN="${ARGS[0]:-}"; EMAIL="${ARGS[1]:-}"
TZ_NAME="${APP_TIMEZONE:-Australia/Melbourne}"

[[ $EUID -eq 0 ]] || fail "run this as root (type: sudo -i)."
[[ -n "$DOMAIN" && -n "$EMAIL" ]] || fail "usage: bash deploy/install.sh [--check] <domain> <email-for-ssl> [--demo]"
command -v apt-get >/dev/null || fail "this installer supports Ubuntu and Debian."
[[ -f "$SRC_DIR/package.json" ]] || fail "run it from inside the unzipped $APP folder."
command -v ss >/dev/null || apt-get install -y iproute2 >/dev/null

# ---------------------------------------------------------------- look before touching
WEB="$(detect_web)"
BIND_HOST=127.0.0.1
if [[ "$WEB" == other:docker-proxy ]]; then
  caddy_detect
  [[ -z "$CADDY_PROBLEM" ]] && WEB=caddy
fi
[[ "$WEB" == caddy ]] || BIND_HOST=127.0.0.1
APP_PORT="$(env_get PORT)"; [[ -n "$APP_PORT" ]] || APP_PORT="$(first_free_port 3100)"
PG_PORT="$(pg_cluster_port)"; [[ -n "$PG_PORT" ]] || PG_PORT="$(first_free_port 5440)"
SERVER_IP="$(curl -4fsS --max-time 5 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')"
DNS_IP="$(getent ahostsv4 "$DOMAIN" 2>/dev/null | awk 'NR==1{print $1}' || true)"

DOMAIN_TAKEN=""
if [[ -d /etc/nginx ]]; then
  DOMAIN_TAKEN="$(grep -rlsE "server_name[^;]*[[:space:]]$DOMAIN([[:space:];]|$)" /etc/nginx/ 2>/dev/null | grep -v "/$APP.conf$" | head -1 || true)"
fi
if [[ "$WEB" == caddy ]]; then DOMAIN_TAKEN="$(caddy_domain_taken)"; fi
if [[ -z "$DOMAIN_TAKEN" && -d /etc/apache2 ]]; then
  DOMAIN_TAKEN="$(grep -rlsiE "Server(Name|Alias)[[:space:]].*\b$DOMAIN\b" /etc/apache2/sites-enabled/ 2>/dev/null | grep -v "/$APP.conf$" | head -1 || true)"
fi

say "Plan for $DOMAIN"
note "App folder:          $BASE  (code, Node runtime, database files, backups, secrets)"
if [[ "$WEB" == caddy ]]; then note "App port:            $BIND_HOST:$APP_PORT  (Docker-internal address only Caddy can reach)"
else note "App port:            127.0.0.1:$APP_PORT  (only reachable through the web server)"; fi
note "Database:            private PostgreSQL cluster '$APP' on 127.0.0.1:$PG_PORT, data in $PGDATA_DIR"
case "$WEB" in
  none)   note "Web server:          none found on port 80 — nginx will be installed" ;;
  nginx)  note "Web server:          existing nginx — adding one site file, other sites untouched" ;;
  apache) note "Web server:          existing Apache — adding one site file, other sites untouched" ;;
  caddy)  note "Web server:          existing Caddy container '$CADDY_CT' — other sites untouched"
          if [[ -n "$CADDY_SITE_FILE" ]]; then note "                     adds one file: $CADDY_SITE_FILE"
          else note "                     appends one marked block (# BEGIN $APP … # END $APP) to $CADDY_HOST_CONF"; fi
          note "HTTPS:               issued automatically by Caddy" ;;
  *)      warn "Web server:          port 80 is used by '${WEB#other:}' — this installer won't change it"
          [[ -n "${CADDY_PROBLEM:-}" ]] && warn "                     ($CADDY_PROBLEM)" ;;
esac
if [[ -n "$DNS_IP" && "$DNS_IP" == "$SERVER_IP" ]]; then note "DNS:                 $DOMAIN → $DNS_IP ✓"
else warn "DNS:                 $DOMAIN → ${DNS_IP:-not found}, this server is $SERVER_IP (HTTPS will wait until this matches)"; fi
[[ -n "$DOMAIN_TAKEN" ]] && warn "Domain:              $DOMAIN is already configured in $DOMAIN_TAKEN"
note "Added outside the folder: user '$APP_USER', /etc/systemd/system/$APP.service, one site entry, postgresql@<ver>-$APP"

[[ -n "$DOMAIN_TAKEN" ]] && fail "$DOMAIN already belongs to another site on this server. Use a different subdomain."
if [[ "$WEB" == other:* ]]; then
  fail "port 80 is run by '${WEB#other:}' (often Docker, Caddy, Traefik or a control panel). Send the plan above to your developer — the app can still be added behind it."
fi
if [[ $CHECK == 1 ]]; then echo; echo "Check only — nothing was changed. Run again without --check to install."; exit 0; fi

# ---------------------------------------------------------------- packages (add-only)
say "Installing missing system packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y >/dev/null
PKGS=(sudo curl ca-certificates rsync xz-utils openssl)
if ! command -v pg_createcluster >/dev/null; then
  # Install PostgreSQL without its default 'main' database server — we only create our own —
  # then put the setting back exactly as it was.
  apt-get install -y postgresql-common >/dev/null
  CC=/etc/postgresql-common/createcluster.conf
  cp "$CC" "$CC.$APP-orig"
  sed -ri 's/^#?\s*create_main_cluster\s*=.*/create_main_cluster = false/' "$CC"
  grep -q '^create_main_cluster = false' "$CC" || echo 'create_main_cluster = false' >> "$CC"
  apt-get install -y postgresql
  mv "$CC.$APP-orig" "$CC"
fi
[[ "$WEB" == none ]] && PKGS+=(nginx)
[[ "$WEB" != caddy ]] && ! command -v certbot >/dev/null && PKGS+=(certbot)
[[ "$WEB" == none || "$WEB" == nginx ]] && ! dpkg -s python3-certbot-nginx >/dev/null 2>&1 && ! snap list certbot >/dev/null 2>&1 && PKGS+=(python3-certbot-nginx)
[[ "$WEB" == apache ]] && ! dpkg -s python3-certbot-apache >/dev/null 2>&1 && ! snap list certbot >/dev/null 2>&1 && PKGS+=(python3-certbot-apache)
apt-get install -y "${PKGS[@]}"
[[ "$WEB" == none ]] && WEB=nginx && NGINX_FRESH=1 || NGINX_FRESH=0

# ---------------------------------------------------------------- folder + user + private Node
say "Preparing $BASE"
id -u "$APP_USER" >/dev/null 2>&1 || useradd --system --home-dir "$BASE" --no-create-home --shell /usr/sbin/nologin "$APP_USER"
mkdir -p "$APP_DIR" "$RUNTIME" "$BACKUPS"
chmod 755 "$BASE"

if [[ ! -x "$RUNTIME/bin/node" ]] || [[ "$("$RUNTIME/bin/node" -v | cut -d. -f1 | tr -d v)" != "$NODE_MAJOR" ]]; then
  say "Downloading a private Node.js $NODE_MAJOR into $RUNTIME"
  case "$(uname -m)" in x86_64) NARCH=x64 ;; aarch64|arm64) NARCH=arm64 ;; *) fail "unsupported CPU $(uname -m)";; esac
  TARBALL="$(curl -fsSL "https://nodejs.org/dist/latest-v$NODE_MAJOR.x/SHASUMS256.txt" | grep -oE "node-v[0-9.]+-linux-$NARCH\.tar\.xz" | head -1)"
  [[ -n "$TARBALL" ]] || fail "couldn't find a Node.js download."
  rm -rf "$RUNTIME"; mkdir -p "$RUNTIME"
  curl -fsSL "https://nodejs.org/dist/latest-v$NODE_MAJOR.x/$TARBALL" | tar -xJ -C "$RUNTIME" --strip-components=1
fi
note "Node $("$RUNTIME/bin/node" -v) (server's own Node, if any, is unchanged)"

rsync -a --delete --exclude node_modules --exclude .next --exclude .env "$SRC_DIR/" "$APP_DIR/"

# ---------------------------------------------------------------- private database
say "Setting up the private database"
PGVER="$(pg_version)"; [[ -n "$PGVER" ]] || fail "PostgreSQL didn't install."
if [[ -z "$(pg_cluster_port)" ]]; then
  pg_createcluster --port "$PG_PORT" --datadir "$PGDATA_DIR" "$PGVER" "$APP" -- --auth-local=peer --auth-host=scram-sha-256 >/dev/null
fi
PG_PORT="$(pg_cluster_port)"
systemctl enable --now "postgresql@$PGVER-$APP" >/dev/null 2>&1 || pg_ctlcluster "$PGVER" "$APP" start 2>/dev/null || true
for i in $(seq 1 20); do sudo -u postgres psql -p "$PG_PORT" -Atc "select 1" >/dev/null 2>&1 && break; sleep 1; done
sudo -u postgres psql -p "$PG_PORT" -Atc "select 1" >/dev/null 2>&1 || fail "the private database did not start. See: pg_lsclusters"

FIRST_INSTALL=0
if [[ ! -f "$ENV_FILE" ]]; then
  FIRST_INSTALL=1
  DB_PASS="$(openssl rand -hex 16)"
  cat > "$ENV_FILE" <<ENV
DATABASE_URL="postgresql://$APP:${DB_PASS}@127.0.0.1:${PG_PORT}/$APP"
SESSION_SECRET="$(openssl rand -hex 32)"
APP_URL="https://${DOMAIN}"
APP_TIMEZONE="${TZ_NAME}"
PORT=${APP_PORT}
BIND_HOST=${BIND_HOST}
NODE_ENV=production
ENV
fi
chmod 600 "$ENV_FILE"
# Keep the listen address in step with the current web-server setup.
if grep -q '^BIND_HOST=' "$ENV_FILE"; then sed -i "s#^BIND_HOST=.*#BIND_HOST=$BIND_HOST#" "$ENV_FILE"; else echo "BIND_HOST=$BIND_HOST" >> "$ENV_FILE"; fi
DB_PASS="$(env_get DATABASE_URL | sed -E 's#^postgresql://[^:]+:([^@]+)@.*#\1#')"
sudo -u postgres psql -p "$PG_PORT" -v ON_ERROR_STOP=1 -q <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '$APP') THEN CREATE ROLE $APP LOGIN PASSWORD '$DB_PASS';
  ELSE ALTER ROLE $APP PASSWORD '$DB_PASS'; END IF;
END \$\$;
SQL
sudo -u postgres psql -p "$PG_PORT" -Atc "SELECT 1 FROM pg_database WHERE datname='$APP'" | grep -q 1 || sudo -u postgres createdb -p "$PG_PORT" -O "$APP" "$APP"
ensure_app_role "$PG_PORT"
ensure_env_extras

# ---------------------------------------------------------------- build
cp "$ENV_FILE" "$APP_DIR/.env"
chown -R "$APP_USER:$APP_USER" "$APP_DIR" "$RUNTIME" "$BACKUPS" "$ENV_FILE"
chmod 600 "$APP_DIR/.env"
say "Installing dependencies and building (a few minutes)"
as_app "npm ci --no-audit --no-fund && npx tsx src/db/migrate.ts && npm run build"
# First platform admin (and a sample company with --demo). Prints one-time passwords.
BOOT="$(as_app "npx tsx src/db/bootstrap.ts --admin-email '$EMAIL' $([[ $DEMO == 1 ]] && echo --demo)")" || fail "setting up the first sign-in failed: $BOOT"

# ---------------------------------------------------------------- service
say "Starting the $APP service"
cat > "/etc/systemd/system/$APP.service" <<UNIT
[Unit]
Description=$APP lead desk ($BASE)
After=network.target docker.service postgresql@$PGVER-$APP.service
Wants=postgresql@$PGVER-$APP.service

[Service]
User=$APP_USER
WorkingDirectory=$APP_DIR
EnvironmentFile=$ENV_FILE
Environment=NEXT_TELEMETRY_DISABLED=1
Environment=HOME=$BASE/home
ExecStart=$RUNTIME/bin/node $APP_DIR/node_modules/next/dist/bin/next start -H $BIND_HOST -p $APP_PORT
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=full
ReadWritePaths=$BASE

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable "$APP" >/dev/null 2>&1
systemctl restart "$APP"
for i in $(seq 1 40); do curl -fs -o /dev/null "http://$BIND_HOST:$APP_PORT/login" && break; sleep 1; done
curl -fs -o /dev/null "http://$BIND_HOST:$APP_PORT/login" || fail "the app didn't start. See: journalctl -u $APP -n 50"

# ---------------------------------------------------------------- web server site (add-only, rolled back on error)
say "Adding the $DOMAIN site to $WEB"
SSL_OK=0
if [[ "$WEB" == caddy ]]; then
  caddy_firewall add
  caddy_apply
  note "Waiting for Caddy to issue the HTTPS certificate…"
  for i in $(seq 1 45); do
    curl --noproxy "*" -fsS -o /dev/null --max-time 5 --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/login" 2>/dev/null && { SSL_OK=1; break; }
    sleep 2
  done
  CERT_PLUGIN=""
elif [[ "$WEB" == nginx ]]; then
  if [[ -d /etc/nginx/sites-available ]]; then SITE=/etc/nginx/sites-available/$APP.conf; LINK=/etc/nginx/sites-enabled/$APP.conf
  else SITE=/etc/nginx/conf.d/$APP.conf; LINK=""; fi
  [[ -f "$SITE" ]] && cp "$SITE" "$BACKUPS/nginx-$APP.conf.bak"
  IPV6_LISTEN=""; [[ -s /proc/net/if_inet6 ]] && IPV6_LISTEN="    listen [::]:80;"
  cat > "$SITE" <<NGINX
# $APP — managed by $BASE/app/deploy/install.sh
server {
    listen 80;
$IPV6_LISTEN
    server_name $DOMAIN;
    client_max_body_size 10m;
    location / {
        proxy_pass http://127.0.0.1:$APP_PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 120s;
        # Next.js writes its internal address into redirects; map it back to this domain.
        proxy_redirect http://localhost:$APP_PORT/ /;
        proxy_redirect https://localhost:$APP_PORT/ /;
        proxy_redirect http://127.0.0.1:$APP_PORT/ /;
    }
}
NGINX
  [[ -n "$LINK" ]] && ln -sf "$SITE" "$LINK"
  # On a server where we just installed nginx, its placeholder page isn't anyone's app.
  [[ $NGINX_FRESH == 1 ]] && rm -f /etc/nginx/sites-enabled/default
  if ! nginx -t 2>/dev/null; then
    rm -f "$SITE" ${LINK:+"$LINK"}; nginx -t || true
    fail "nginx rejected the new site, so it was removed again. Your other sites are unchanged."
  fi
  systemctl reload nginx
  CERT_PLUGIN=--nginx
else
  a2enmod proxy proxy_http headers >/dev/null
  SITE=/etc/apache2/sites-available/$APP.conf
  cat > "$SITE" <<APACHE
# $APP — managed by $BASE/app/deploy/install.sh
<VirtualHost *:80>
    ServerName $DOMAIN
    ProxyPreserveHost On
    ProxyPass / http://127.0.0.1:$APP_PORT/
    ProxyPassReverse / http://127.0.0.1:$APP_PORT/
    ProxyPassReverse / http://localhost:$APP_PORT/
    ProxyPassReverse / https://localhost:$APP_PORT/
    RequestHeader set X-Forwarded-Proto "http"
</VirtualHost>
APACHE
  a2ensite "$APP" >/dev/null
  if ! apachectl configtest 2>/dev/null; then
    a2dissite "$APP" >/dev/null; rm -f "$SITE"
    fail "Apache rejected the new site, so it was removed again. Your other sites are unchanged."
  fi
  systemctl reload apache2
  CERT_PLUGIN=--apache
fi

if [[ "$WEB" != caddy ]] && command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
  ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null
fi

# ---------------------------------------------------------------- HTTPS (only for this domain)
DNS_IP="$(getent ahostsv4 "$DOMAIN" 2>/dev/null | awk 'NR==1{print $1}' || true)"
if [[ "$WEB" != caddy && "$DNS_IP" == "$SERVER_IP" ]]; then
  say "Getting an HTTPS certificate for $DOMAIN"
  certbot $CERT_PLUGIN -d "$DOMAIN" --non-interactive --agree-tos -m "$EMAIL" --redirect && SSL_OK=1 || true
fi

echo
echo "──────────────────────────────────────────────────────────────"
if [[ $SSL_OK == 1 ]]; then echo " Live at:          https://$DOMAIN"
else
  if [[ "$WEB" == caddy ]]; then
    echo " Added to Caddy:   https://$DOMAIN"
    echo " Caddy is still getting the certificate (needs $DOMAIN → $SERVER_IP). Try the address in a minute."
    echo " If it doesn't come up: docker logs --tail 50 $CADDY_CT"
  else
    echo " Running at:       http://$DOMAIN   (HTTPS not set up yet)"
    echo " When $DOMAIN points to $SERVER_IP, run:"
    echo "   certbot $CERT_PLUGIN -d $DOMAIN -m $EMAIL --agree-tos --redirect"
  fi
fi
show_bootstrap <<<"$BOOT"
[[ -n "$BOOT" ]] || echo " Platform console:  https://$DOMAIN/platform  (your existing sign-in)"
echo " Everything is in:  $BASE"
echo " Lead webhooks:     each company's own, shown in its Settings → Meta & Google"
echo " Logs:              journalctl -u $APP -f"
echo "──────────────────────────────────────────────────────────────"
