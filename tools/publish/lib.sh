# Shared helpers for the publish workflows. Source it; never run it.
# retry N cmd...   run cmd up to N times with growing waits (15s, 30s, 60s ... capped at 4 min); returns the last exit code.
retry() {
  local n=$1; shift; local i=1 wait=15 rc=0
  while true; do
    "$@" && return 0; rc=$?
    if [ "$i" -ge "$n" ]; then echo "::error::gave up after $n attempts (exit $rc): $*" >&2; return "$rc"; fi
    echo "::warning::attempt $i of $n failed (exit $rc): $1 ...; retrying in ${wait}s" >&2
    sleep "$wait"; wait=$((wait * 2)); [ "$wait" -gt 240 ] && wait=240; i=$((i + 1))
  done
}
# Markdown for the job summary (no-op outside Actions).
summary() { [ -n "${GITHUB_STEP_SUMMARY:-}" ] && printf '%s\n' "$*" >> "$GITHUB_STEP_SUMMARY" || true; }
