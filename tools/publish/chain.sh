#!/usr/bin/env bash
# Keep the snapshot going when GitHub does not run the cron (it often skips slots, and may not run schedules in a fork at all):
# wait until SNAPSHOT_EVERY_S seconds after this run started, then start the next run with workflow_dispatch (which GITHUB_TOKEN may do).
# Only one chain lives: nothing is started while another snapshot run is queued or running. A repository variable
# SNAPSHOT_CHAIN=off stops it. Env: GH_TOKEN, GITHUB_REPOSITORY, GITHUB_RUN_ID, RUN_START (epoch seconds), SNAPSHOT_EVERY_S.
set -uo pipefail
. "$(dirname "$0")/lib.sh"
R=${GITHUB_REPOSITORY:?}; EVERY=${SNAPSHOT_EVERY_S:-900}; START=${RUN_START:-$(date +%s)}
if [ "${SNAPSHOT_CHAIN:-on}" = off ]; then echo "SNAPSHOT_CHAIN=off: not starting a next run"; exit 0; fi
w=$((START + EVERY - $(date +%s))); [ "$w" -gt $EVERY ] && w=$EVERY
[ "$w" -gt 0 ] && { echo "next run in ${w}s"; sleep "$w"; }
others=$(retry 3 gh run list --repo "$R" --workflow snapshot-feeds.yml -L 20 --json databaseId,status --jq "[.[]|select(.databaseId != ${GITHUB_RUN_ID:-0})|select(.status != \"completed\")]|length") || others=0
if [ "$others" != 0 ]; then echo "another snapshot run is already queued or running; the chain continues there"; exit 0; fi
retry 3 gh workflow run snapshot-feeds.yml --repo "$R" -f reason=chain && echo "next run started"
exit 0
