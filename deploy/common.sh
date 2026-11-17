# Shared settings for install / update / uninstall. Everything for this app lives under $BASE.
APP=zentra                       # also the service, database, system user and site-file name
BASE=/opt/$APP
APP_DIR=$BASE/app                # application code
RUNTIME=$BASE/runtime            # private Node.js — the server's own Node is never touched
PGDATA_DIR=$BASE/pgdata          # private PostgreSQL cluster data
BACKUPS=$BASE/backups
ENV_FILE=$BASE/$APP.env          # secrets (database passwords, session key)
APP_USER=$APP
APP_DB_ROLE=${APP}_app            # restricted database login used for company data (row-level security)
NODE_MAJOR=22

say()  { printf "\n\033[1;32m==> %s\033[0m\n" "$*"; }
note() { printf "    %s\n" "$*"; }
warn() { printf "\033[1;33m    ! %s\033[0m\n" "$*"; }
fail() { printf "\n\033[1;31mStopped: %s\033[0m\n" "$*" >&2; exit 1; }

port_free() { ! ss -ltnH "( sport = :$1 )" 2>/dev/null | grep -q .; }
first_free_port() { local p=$1; while ! port_free "$p"; do p=$((p + 1)); done; echo "$p"; }
env_get() { [[ -f "$ENV_FILE" ]] && grep -E "^$1=" "$ENV_FILE" | head -1 | cut -d= -f2- | tr -d '"' || true; }

# Which web server (if any) owns port 80: none | nginx | apache | other:<name>
detect_web() {
  local line; line="$(ss -ltnpH '( sport = :80 )' 2>/dev/null || true)"
  if [[ -z "$line" ]]; then echo none
  elif grep -q '"nginx"' <<<"$line"; then echo nginx
  elif grep -qE '"(apache2|httpd)"' <<<"$line"; then echo apache
  else echo "other:$(grep -oE 'users:\(\("[^"]+"' <<<"$line" | head -1 | cut -d'"' -f2)"
  fi
}

# Creates/refreshes the restricted database login and makes sure the env file points at it.
ensure_app_role() {
  local port=$1 pass
  pass="$(env_get APP_DATABASE_URL | sed -E 's#^postgresql://[^:]+:([^@]+)@.*#\1#')"
  [[ -n "$pass" && "$pass" != postgresql* ]] || pass="$(openssl rand -hex 16)"
  sudo -u postgres psql -p "$port" -v ON_ERROR_STOP=1 -q <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '$APP_DB_ROLE') THEN
    CREATE ROLE $APP_DB_ROLE LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD '$pass';
  ELSE ALTER ROLE $APP_DB_ROLE LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '$pass'; END IF;
END \$\$;
GRANT CONNECT ON DATABASE $APP TO $APP_DB_ROLE;
SQL
  env_set APP_DATABASE_URL "\"postgresql://$APP_DB_ROLE:${pass}@127.0.0.1:${port}/$APP\""
  env_set BACKUP_DIR "$BACKUPS"
}
# Keys and folders added in later versions. Never overwrites an existing value.
ensure_env_extras() {
  # Encrypts saved mailbox passwords. Changing it later makes them unreadable, so it's set once.
  [[ -n "$(env_get ENCRYPTION_KEY)" ]] || env_set ENCRYPTION_KEY "\"$(openssl rand -hex 32)\""
  env_set FILES_DIR "$BASE/files"
  mkdir -p "$BASE/files"; chown "$APP_USER:$APP_USER" "$BASE/files"; chmod 750 "$BASE/files"
}
env_set() { if grep -q "^$1=" "$ENV_FILE"; then sed -i "s#^$1=.*#$1=$2#" "$ENV_FILE"; else echo "$1=$2" >> "$ENV_FILE"; fi; }

# Prints the one-time passwords from src/db/bootstrap.ts in plain words.
show_bootstrap() {
  local line
  while IFS= read -r line; do
    case "$line" in
      PLATFORM_ADMIN\ *) set -- $line; echo " Platform console:  https://$DOMAIN/platform"; echo "   email:           $2"; echo "   password:        $3   (change it under My account)";;
      COMPANY_OWNER\ *) local rest="${line#COMPANY_OWNER }"; echo " Company login:     https://$DOMAIN/login  — ${rest%% |*}"; set -- ${rest#*| }; echo "   email:           $1"; echo "   password:        $2";;
      NOTE\ *) echo " ${line#NOTE }";;
    esac
  done
}

pg_version() { ls /usr/lib/postgresql 2>/dev/null | sort -V | tail -1; }
pg_cluster_port() { pg_lsclusters -h 2>/dev/null | awk -v n="$APP" '$2==n {print $3}' | head -1; }

# Runs a command as the app user. Its home (npm cache etc.) lives in $BASE/home, which it owns.
as_app() {
  mkdir -p "$BASE/home"; chown "$APP_USER:$APP_USER" "$BASE/home"
  sudo -u "$APP_USER" env HOME="$BASE/home" npm_config_cache="$BASE/home/.npm" PATH="$RUNTIME/bin:/usr/bin:/bin" NEXT_TELEMETRY_DISABLED=1 bash -c "cd $APP_DIR && $*"
}
