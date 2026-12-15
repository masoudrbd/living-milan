#!/usr/bin/env bash
# Upload the snapshot files (data/snapshot-out) to wp-content/living-milan/data/ with the wp-content SFTP account
# (its SFTP root is /public/wp-content, so the folder is /living-milan/data). Data files first, manifest.json last, so a
# browser that sees a new manifest finds the files it names. Overwrites the same names; never deletes anything remote.
# Env: SFTP_HOST, SFTP_PORT, SFTP_USER, LFTP_PASSWORD, TRANSPORT (auto|lftp|curl), DRY ("" or --dry-run), SRC, DEST.
set -euo pipefail
. "$(dirname "$0")/lib.sh"
SRC=${SRC:-data/snapshot-out}; DEST=${DEST:-/living-milan/data}; PORT=${SFTP_PORT:-22}; TRANSPORT=${TRANSPORT:-auto}; DRY=${DRY:-}
[ -f "$SRC/manifest.json" ] || { echo "::error::no $SRC/manifest.json: the snapshot did not run"; exit 1; }
cd "$SRC"; FILES=$(ls -A | grep -v '^manifest\.json$' | tr '\n' ' ')
echo "files: $FILES manifest.json -> $DEST"
if [ -n "$DRY" ]; then echo "dry run: nothing uploaded"; echo "transport=none" >> "${GITHUB_OUTPUT:-/dev/null}"; exit 0; fi
if [ "$TRANSPORT" != curl ] && ! command -v lftp >/dev/null 2>&1; then retry 3 sudo apt-get install -y -qq lftp >/dev/null || true; fi
lf() { lftp --env-password -u "$SFTP_USER" -p "$PORT" -e "set sftp:auto-confirm yes; set net:max-retries 5; set net:reconnect-interval-base 10; set net:timeout 60; set cmd:fail-exit yes; $1; bye" "sftp://$SFTP_HOST"; }
if [ "$TRANSPORT" != curl ] && command -v lftp >/dev/null 2>&1; then
  if retry 4 lf "mkdir -p -f $DEST; put -O $DEST $FILES; put -O $DEST manifest.json"; then echo "transport=lftp" >> "${GITHUB_OUTPUT:-/dev/null}"; exit 0; fi
  echo "::warning::lftp failed; trying curl"
fi
NETRC=$(mktemp); trap 'rm -f "$NETRC"' EXIT
(umask 077; printf 'machine %s login %s password %s\n' "$SFTP_HOST" "$SFTP_USER" "$LFTP_PASSWORD" > "$NETRC")
for f in $FILES manifest.json; do
  retry 4 curl -sS --fail -k --netrc-file "$NETRC" --ftp-create-dirs -T "$f" "sftp://$SFTP_HOST:$PORT$DEST/$f"
done
echo "transport=curl" >> "${GITHUB_OUTPUT:-/dev/null}"
