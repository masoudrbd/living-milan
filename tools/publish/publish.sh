#!/usr/bin/env bash
# Upload the unpacked bundle (./bundle) over SFTP. Env: MODE (preview|production|probe), DRY ("" or --dry-run),
# TRANSPORT (auto|lftp|curl), SFTP_HOST, SFTP_PORT, SFTP_USER, LFTP_PASSWORD.
# Preview/watchdog use the wp-content account (rooted at /public/wp-content): folders /living-milan and /preview-living-milan.
# Production and its backups use the web-root account (home holds /public): paths /public/...
# Never deletes anything remote. Every network step is retried; lftp mirrors resume (--continue); curl is the fallback.
set -euo pipefail
. "$(dirname "$0")/lib.sh"
MODE=${MODE:?}; DRY=${DRY:-}; TRANSPORT=${TRANSPORT:-auto}; PORT=${SFTP_PORT:-22}
# production (and its backups) uses the second account, rooted at the web root /public; everything else uses the wp-content account
if [ "$MODE" = production ] || [ "$MODE" = probe-root ]; then
  SFTP_USER=${SFTP_ROOT_USER:?SFTP_ROOT_USER secret is not set}; LFTP_PASSWORD=${SFTP_ROOT_PASS:?SFTP_ROOT_PASS secret is not set}
fi
NETRC=$(mktemp); trap 'rm -f "$NETRC"' EXIT
(umask 077; printf 'machine %s login %s password %s\n' "$SFTP_HOST" "$SFTP_USER" "$LFTP_PASSWORD" > "$NETRC")

have_lftp() { command -v lftp >/dev/null 2>&1; }
install_lftp() {
  have_lftp && return 0
  retry 3 sudo apt-get update -qq || true
  retry 3 sudo apt-get install -y -qq lftp || echo "::warning::lftp could not be installed; using curl for SFTP"
}
if [ "$TRANSPORT" != curl ]; then install_lftp; fi
if [ "$TRANSPORT" = curl ] || ! have_lftp; then USE=curl; else USE=lftp; fi
echo "transport: $USE"; echo "transport=$USE" >> "${GITHUB_OUTPUT:-/dev/null}"

lf() { lftp --env-password -u "$SFTP_USER" -p "$PORT" -e "set sftp:auto-confirm yes; set net:max-retries 5; set net:reconnect-interval-base 10; set net:timeout 60; set cmd:fail-exit yes; $1; bye" "sftp://$SFTP_HOST"; }

# curl route: one file at a time, 6 in parallel, each retried. Overwrites (same bytes), creates folders, never deletes.
export NETRC SFTP_HOST PORT
up_one() { # <local file> <remote file>
  local i=1 d=5
  while ! curl -sS --fail -k --netrc-file "$NETRC" --ftp-create-dirs -T "$1" "sftp://$SFTP_HOST:$PORT/$2"; do
    [ $i -ge 4 ] && { echo "::error::curl upload failed: $2"; return 1; }; sleep $d; d=$((d * 2)); i=$((i + 1))
  done
}
export -f up_one
curl_mirror() { # <local dir> <remote dir (absolute, from the SFTP root)>
  if [ -n "$DRY" ]; then echo "dry run: would upload $(find "$1" -type f | wc -l) files to $2"; return 0; fi
  ( cd "$1" && find . -type f | sed 's#^\./##' | tr '\n' '\0' | xargs -0 -P6 -I{} bash -c 'up_one "$1" "/'"$2"'/$1"' _ {} )
}
mirror_up() { # <local dir> <remote dir>
  if [ "$USE" = lftp ]; then
    if retry 4 lf "mkdir -p -f $2; mirror -R --continue --parallel=4 --verbose=1 $DRY $1 $2"; then return 0; fi
    echo "::warning::lftp mirror failed; trying curl for $2"
  fi
  curl_mirror "$1" "${2#/}"
}
get_one() { # <remote file> <local file>
  mkdir -p "$(dirname "$2")"
  if [ "$USE" = lftp ]; then retry 3 lf "get $1 -o $2"; else retry 3 curl -sS --fail -k --netrc-file "$NETRC" -o "$2" "sftp://$SFTP_HOST:$PORT/$1"; fi
}

cd bundle
case "$MODE" in
  probe)
    [ "$USE" = lftp ] && retry 3 lf "pwd; cls -1 /" || echo "probe needs lftp" ;;
  probe-root)
    # read-only: what the web-root account sees (its home holds /public, the web root)
    [ "$USE" = lftp ] || { echo "probe-root needs lftp"; exit 1; }
    retry 3 lf "pwd; cls -1 /; echo --- /public; cls -1 /public; echo --- key paths; cls -1 /public/index.html /public/.htaccess /public/.htaccess-wpbak /public/sitemap-0.xml /public/wp-content /public/wp-content/maritime-monitor /public/wp-content/preview /public/wp-content/living-milan /public/wp-content/preview-living-milan /public/projects /public/it /public/fa /public/og; echo --- sizes; cls -l /public/index.html /public/projects/index.html /public/sitemap-0.xml" ;;
  preview)
    mirror_up app-living-milan /living-milan
    mirror_up preview-living-milan /preview-living-milan ;;
  production)
    # production needs the web-root account (home holds /public). Refuse to run if /public/index.html or /public/wp-content is not there.
    if [ "$USE" = lftp ]; then retry 3 lf "cls -1 /public/index.html /public/wp-content" >/dev/null || { echo "::error::this SFTP account cannot see /public/index.html and /public/wp-content; production needs the web-root account"; exit 1; }; fi
    mkdir -p ../remote-backup
    for f in index.html it/index.html fa/index.html projects/index.html it/projects/index.html fa/projects/index.html sitemap-0.xml; do get_one "/public/$f" "../remote-backup/$f"; done
    find ../remote-backup -type f | sort
    mirror_up stage /public ;;
  *) echo "unknown mode $MODE" >&2; exit 2 ;;
esac
echo "upload finished"
