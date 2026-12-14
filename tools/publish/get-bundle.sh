#!/usr/bin/env bash
# Download and unpack the prebuilt bundle (release "site-bundle") into ./bundle, with retries and a curl fallback.
set -euo pipefail
. "$(dirname "$0")/lib.sh"
REPO=${GITHUB_REPOSITORY:?}; F=living-milan-upload.tgz
fetch() {
  rm -f "$F"
  gh release download site-bundle --repo "$REPO" --pattern "$F" --clobber \
    || curl -fsSL --retry 3 --retry-delay 5 -o "$F" "https://github.com/$REPO/releases/download/site-bundle/$F"
  tar tzf "$F" >/dev/null   # a truncated download fails here and is fetched again
}
retry 5 fetch
rm -rf bundle; mkdir bundle; tar xzf "$F" -C bundle
sha=$(sha256sum "$F" | cut -d' ' -f1)
echo "bundle_sha=$sha" >> "${GITHUB_OUTPUT:-/dev/null}"
echo "bundle: $(find bundle -type f | wc -l) files, sha256 $sha"
