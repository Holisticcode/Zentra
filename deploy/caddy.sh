# Support for servers where a Caddy container (e.g. "edge-caddy") owns ports 80/443.
# Sourced by install.sh / uninstall.sh. Only ever ADDS one clearly marked site for this app.

CADDY_STATE=$BASE/web.state      # remembers what we added, so uninstall removes exactly that

# Map a path inside the container to the host path via its bind mounts. Prints "hostpath rw|ro".
caddy_host_path() {
  local ct=$1 inner=$2 best="" bestlen=0 src dst rw
  while IFS='|' read -r src dst rw; do
    [[ -z "$dst" ]] && continue
    if [[ "$inner" == "$dst" || "$inner" == "$dst"/* ]] && (( ${#dst} > bestlen )); then
      best="$src${inner#"$dst"}|$rw"; bestlen=${#dst}
    fi
  done < <(docker inspect -f '{{range .Mounts}}{{.Source}}|{{.Destination}}|{{.RW}}{{"\n"}}{{end}}' "$ct" 2>/dev/null)
  echo "$best"
}

# Print a file without our marked block and the single blank line we put in front of it.
strip_block() {
  awk -v B="# BEGIN $APP " -v E="# END $APP" '
    index($0, B) == 1 { skip = 1; pend = 0; next }
    skip { if (index($0, E) == 1) skip = 0; next }
    { if (pend) print ""; pend = 0; if ($0 == "") { pend = 1; next } print }
    END { if (pend) print "" }' "$1"
}
# Rewrite a file in place (keeps the same inode, which Docker single-file mounts need).
write_in_place() { local tmp; tmp="$(mktemp)"; cat > "$tmp"; cat "$tmp" > "$1"; rm -f "$tmp"; }

caddy_exec() { docker exec "$CADDY_CT" caddy "$@" --config "$CADDY_CONF" --adapter caddyfile; }

# Fills CADDY_* and BIND_HOST, or sets CADDY_PROBLEM to a plain-language reason.
caddy_detect() {
  CADDY_PROBLEM=""; CADDY_CT=""; CADDY_CONF=""; CADDY_HOST_CONF=""; CADDY_SITE_FILE=""; BIND_HOST=""; BIND_IF=""
  command -v docker >/dev/null || { CADDY_PROBLEM="docker command not found"; return; }
  CADDY_CT="$(docker ps --format '{{.Names}}\t{{.Image}}\t{{.Ports}}' | awk -F'\t' 'tolower($2) ~ /caddy/ && $3 ~ /:80->80\/tcp/ {print $1; exit}')"
  [[ -n "$CADDY_CT" ]] || { CADDY_PROBLEM="the container on port 80 isn't Caddy"; return; }

  local cmd; cmd="$(docker inspect -f '{{join .Config.Entrypoint " "}} {{join .Config.Cmd " "}}' "$CADDY_CT")"
  CADDY_CONF="$(grep -oE -- '--config[= ][^ ]+' <<<"$cmd" | head -1 | sed -E 's/--config[= ]//' || true)"
  [[ -n "$CADDY_CONF" ]] || CADDY_CONF=/etc/caddy/Caddyfile
  [[ "$CADDY_CONF" == *.json ]] && { CADDY_PROBLEM="Caddy uses a JSON config ($CADDY_CONF), not a Caddyfile"; return; }

  local m; m="$(caddy_host_path "$CADDY_CT" "$CADDY_CONF")"
  [[ -n "$m" ]] || { CADDY_PROBLEM="Caddy's config ($CADDY_CONF) is built into the image, not a file on this server"; return; }
  CADDY_HOST_CONF="${m%|*}"
  [[ -w "$CADDY_HOST_CONF" ]] || { CADDY_PROBLEM="cannot write $CADDY_HOST_CONF"; return; }
  [[ -f "$CADDY_HOST_CONF" ]] || { CADDY_PROBLEM="can't find Caddy's config at $CADDY_HOST_CONF"; return; }

  # If the Caddyfile already imports a folder of site files, add ours there instead of editing the Caddyfile.
  local imp dir pat hostdir
  while read -r imp; do
    [[ "$imp" == *"*"* ]] || continue
    [[ "$imp" == /* ]] || imp="$(dirname "$CADDY_CONF")/$imp"
    dir="$(dirname "$imp")"; pat="$(basename "$imp")"
    m="$(caddy_host_path "$CADDY_CT" "$dir")"
    [[ -n "$m" && -d "${m%|*}" ]] || continue
    hostdir="${m%|*}"
    CADDY_SITE_FILE="$hostdir/$APP${pat#\*}"
    [[ "$pat" == "*" ]] && CADDY_SITE_FILE="$hostdir/$APP"
    break
  done < <(grep -E '^[[:space:]]*import[[:space:]]+' "$CADDY_HOST_CONF" | awk '{print $2}')

  # Address Zentra listens on: the gateway of a Docker network Caddy is attached to (reachable only by containers).
  local net gw
  while IFS='|' read -r net gw; do
    [[ -n "$gw" ]] || continue
    BIND_HOST="$gw"
    [[ "$net" != bridge ]] && break
  done < <(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}}|{{$v.Gateway}}{{"\n"}}{{end}}' "$CADDY_CT")
  [[ -n "$BIND_HOST" ]] || { CADDY_PROBLEM="couldn't find a Docker network address shared with Caddy"; return; }
  BIND_IF="$(ip -o -4 addr show 2>/dev/null | awk -v ip="$BIND_HOST" '{split($4,a,"/")} a[1]==ip {print $2; exit}')"
}

# Let Caddy's containers reach the app port on the Docker network address (only if ufw is on).
caddy_firewall() {
  command -v ufw >/dev/null && ufw status 2>/dev/null | grep -q "Status: active" || return 0
  [[ -n "${BIND_IF:-}" ]] || return 0
  if [[ "$1" == delete ]]; then ufw delete allow in on "$BIND_IF" to "$BIND_HOST" port "$APP_PORT" proto tcp >/dev/null 2>&1 || true
  else ufw allow in on "$BIND_IF" to "$BIND_HOST" port "$APP_PORT" proto tcp comment "$APP" >/dev/null; fi
}

# Is this domain already served by Caddy (outside our own block)?
caddy_domain_taken() {
  local files=("$CADDY_HOST_CONF"); [[ -n "$CADDY_SITE_FILE" ]] && files+=("$(dirname "$CADDY_SITE_FILE")"/*)
  local f
  for f in "${files[@]}"; do
    [[ -f "$f" && "$f" != "$CADDY_SITE_FILE" ]] || continue
    if strip_block "$f" | grep -qE "(^|[[:space:],/])$(sed 's/[.]/\\./g' <<<"$DOMAIN")([[:space:],:{]|$)"; then echo "$f"; return; fi
  done
}

caddy_block() {
  local ip_re; ip_re="$(sed 's/[.]/[.]/g' <<<"$BIND_HOST")"
  cat <<CADDY
# BEGIN $APP — added by $BASE/app/deploy/install.sh (remove with uninstall.sh)
$DOMAIN {
	encode zstd gzip
	request_body {
		max_size 10MB
	}
	reverse_proxy $BIND_HOST:$APP_PORT {
		# Next.js writes its internal address into redirects; make them relative to this domain.
		header_down Location "^https?://(localhost|127[.]0[.]0[.]1|$ip_re)(:[0-9]+)?" ""
	}
}
# END $APP
CADDY
}

# Adds (or refreshes) our site, validates, reloads gracefully. Restores the original on any failure.
caddy_apply() {
  caddy_exec validate >/dev/null 2>&1 || fail "Caddy's current config already has errors, so nothing was changed. Check: docker exec $CADDY_CT caddy validate --config $CADDY_CONF"
  local backup="$BACKUPS/caddy-$(date +%Y%m%d-%H%M%S)"
  cp -p "$CADDY_HOST_CONF" "$backup.Caddyfile"

  if [[ -n "$CADDY_SITE_FILE" ]]; then
    caddy_block > "$CADDY_SITE_FILE"
  else
    # Drop an earlier copy of our block (re-runs), then append ours: one blank line + the block.
    if grep -q "^# BEGIN $APP " "$CADDY_HOST_CONF"; then strip_block "$CADDY_HOST_CONF" | write_in_place "$CADDY_HOST_CONF"; fi
    { printf '\n'; caddy_block; } >> "$CADDY_HOST_CONF"
  fi

  if ! caddy_exec validate >/dev/null 2>&1 || ! caddy_exec reload >/dev/null 2>&1; then
    local why; why="$(caddy_exec validate 2>&1 | tail -3)"
    if [[ -n "$CADDY_SITE_FILE" ]]; then rm -f "$CADDY_SITE_FILE"; else cat "$backup.Caddyfile" > "$CADDY_HOST_CONF"; fi
    caddy_exec reload >/dev/null 2>&1 || true
    fail "Caddy didn't accept the new site, so the original config was restored. Details: $why"
  fi
  printf 'WEB_MODE=caddy\nCADDY_CT=%s\nCADDY_CONF=%s\nCADDY_HOST_CONF=%s\nCADDY_SITE_FILE=%s\nBIND_HOST=%s\nBIND_IF=%s\nAPP_PORT=%s\n' \
    "$CADDY_CT" "$CADDY_CONF" "$CADDY_HOST_CONF" "$CADDY_SITE_FILE" "$BIND_HOST" "$BIND_IF" "$APP_PORT" > "$CADDY_STATE"
}

caddy_remove() {
  [[ -f "$CADDY_STATE" ]] || return 0
  # shellcheck disable=SC1090
  source "$CADDY_STATE"
  if [[ -n "${CADDY_SITE_FILE:-}" ]]; then rm -f "$CADDY_SITE_FILE"
  elif [[ -f "$CADDY_HOST_CONF" ]] && grep -q "^# BEGIN $APP " "$CADDY_HOST_CONF"; then
    strip_block "$CADDY_HOST_CONF" | write_in_place "$CADDY_HOST_CONF"
  fi
  caddy_exec reload >/dev/null 2>&1 || true
  caddy_firewall delete
}
