#!/usr/bin/env bash
# Keep ONE issue titled "Publish status": opened or reopened on a failure (body = latest result), closed when healthy.
# Usage: report.sh healthy|failed <body-file>   Needs GH_TOKEN, GITHUB_REPOSITORY and issues: write.
# ISSUE_TITLE picks another issue (the snapshot workflow uses "Snapshot status"); QUIET_REPEAT=1 only updates the body of an
# issue that is already open instead of adding a comment for every failed run (for a workflow that runs every 15 minutes).
set -uo pipefail
. "$(dirname "$0")/lib.sh"
STATE=${1:?}; BODY=${2:?}; R=${GITHUB_REPOSITORY:?}; T=${ISSUE_TITLE:-Publish status}
RUN="${GITHUB_SERVER_URL:-https://github.com}/$R/actions/runs/${GITHUB_RUN_ID:-0}"
{ cat "$BODY"; printf '\n\n_Updated %s by [this run](%s)._\n' "$(date -u +%Y-%m-%dT%H:%MZ)" "$RUN"; } > /tmp/issue-body.md
find_issue() { gh issue list --repo "$R" --state all --limit 50 --json number,title,state --jq "[.[]|select(.title==\"$T\")]|sort_by(.number)|last|if . then \"\\(.number) \\(.state)\" else \"\" end"; }
cur=$(retry 3 find_issue) || { echo "::warning::could not look up the status issue"; exit 0; }
num=${cur%% *}; st=${cur##* }
if [ "$STATE" = failed ]; then
  if [ -z "$cur" ]; then retry 3 gh issue create --repo "$R" --title "$T" --body-file /tmp/issue-body.md || echo "::warning::could not create the status issue"
  else
    [ "$st" = CLOSED ] && retry 3 gh issue reopen "$num" --repo "$R"
    retry 3 gh issue edit "$num" --repo "$R" --body-file /tmp/issue-body.md || true
    if [ "$st" = CLOSED ] || [ "${QUIET_REPEAT:-}" != 1 ]; then retry 3 gh issue comment "$num" --repo "$R" --body "Failed again: $RUN" || true; fi
  fi
else
  if [ -n "$cur" ] && [ "$st" = OPEN ]; then
    retry 3 gh issue edit "$num" --repo "$R" --body-file /tmp/issue-body.md || true
    retry 3 gh issue close "$num" --repo "$R" --comment "Healthy again: $RUN" || true
  fi
fi
exit 0
