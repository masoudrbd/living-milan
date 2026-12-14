#!/usr/bin/env bash
# Decide whether the preview publish is healthy; if not, re-dispatch "publish static" in PREVIEW mode (never production),
# at most PUBLISH_MAX_ATTEMPTS (default 3) watchdog dispatches per 24 hours. Needs bundle/ (get-bundle.sh), GH_TOKEN, actions: write.
# Writes watchdog-body.md and sets state=healthy|failed in GITHUB_OUTPUT.
set -uo pipefail
. "$(dirname "$0")/lib.sh"
R=${GITHUB_REPOSITORY:?}; MAX=${PUBLISH_MAX_ATTEMPTS:-3}; WF=publish-static.yml
why=(); notes=()
runs=$(retry 3 gh run list --repo "$R" --workflow $WF -L 60 --json databaseId,status,conclusion,createdAt,displayTitle)
# real runs: preview or production, not a dry run (titles look like "publish static (preview)" or "(preview, watchdog)")
real='[.[]|select(.displayTitle|test("^publish static \\((preview|production)(, [a-z]+)?\\)$"))]'
last=$(jq -r "$real|map(select(.status==\"completed\"))|first|if . then \"\\(.databaseId) \\(.conclusion) \\(.createdAt)\" else \"\" end" <<<"$runs")
lastok=$(jq -r "$real|map(select(.conclusion==\"success\"))|first|.createdAt // \"\"" <<<"$runs")
if [ -z "$last" ]; then why+=("no completed publish run yet")
elif [ "$(cut -d' ' -f2 <<<"$last")" != success ]; then why+=("last publish run $(cut -d' ' -f1 <<<"$last") ended $(cut -d' ' -f2 <<<"$last")"); fi
python3 "$(dirname "$0")/verify.py" --mode preview --bundle bundle --sample 60 --report verify-report.md >/dev/null 2>&1 || why+=("the live files do not match the bundle (see verification below)")
asset=$(gh release view site-bundle --repo "$R" --json assets --jq '.assets[0].updatedAt' 2>/dev/null || true)
if [ -n "$asset" ] && [ -n "$lastok" ] && [[ "$asset" > "$lastok" ]]; then why+=("the bundle was updated ($asset) after the last successful publish ($lastok)"); fi
active=$(jq -r '[.[]|select(.status!="completed")]|length' <<<"$runs")
since=$(date -u -d '24 hours ago' +%Y-%m-%dT%H:%M:%SZ)
used=$(jq -r --arg s "$since" '[.[]|select(.displayTitle|test(", watchdog\\)$"))|select(.createdAt>$s)]|length' <<<"$runs")
{
  if [ ${#why[@]} -eq 0 ]; then echo "state=healthy" >> "${GITHUB_OUTPUT:-/dev/null}"; echo "**Healthy.** Last successful publish: ${lastok:-none}."
  else
    echo "state=failed" >> "${GITHUB_OUTPUT:-/dev/null}"; echo "**Needs attention:**"; printf -- '- %s\n' "${why[@]}"; echo
    if [ "$active" -gt 0 ]; then echo "A publish run is already queued or running; not dispatching another."
    elif [ "$used" -ge "$MAX" ]; then echo "Watchdog already dispatched $used publish runs in the last 24 h (cap $MAX); not dispatching again. Run **publish static** by hand, or look at the failed runs."
    else
      if retry 3 gh workflow run $WF --repo "$R" -f mode=preview -f dry_run=false -f reason=watchdog; then echo "Dispatched a preview publish (attempt $((used + 1)) of $MAX in 24 h)."; else echo "Could not dispatch the publish workflow."; fi
    fi
  fi
  echo; cat verify-report.md 2>/dev/null
} > watchdog-body.md
cat watchdog-body.md
