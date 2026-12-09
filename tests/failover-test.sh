#!/usr/bin/env bash
# shellcheck disable=SC2015,SC1091,SC2016
# Usage: tests/failover-test.sh BASE_URL [duration_seconds] [--terminate]
# --terminate needs AWS CLI and ASG_NAME: terminates one instance mid-run (desired capacity unchanged)
# and then waits until the replacement is InService.
set -euo pipefail
# shellcheck source=lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

BASE=""; DURATION=60; TERMINATE=false
for a in "$@"; do
  case "$a" in
    --terminate) TERMINATE=true ;;
    ''|*[!0-9]*) [ -z "$BASE" ] && BASE="$a" ;;
    *) DURATION="$a" ;;
  esac
done
init_test failover-test "$BASE"

if $TERMINATE; then
  : "${ASG_NAME:?ASG_NAME must be set for --terminate}"
  command -v aws >/dev/null || { echo "aws CLI required" >&2; exit 2; }
fi

in_service() {
  aws autoscaling describe-auto-scaling-groups --auto-scaling-group-names "$ASG_NAME" \
    --query 'AutoScalingGroups[0].Instances[?LifecycleState==`InService`].InstanceId' --output text
}

COUNTS="$(mktemp)"
trap 'rm -f "$COUNTS"' EXIT
TOTAL=0; OK=0; BAD=0
START=$(date +%s)
KILLED=false
VICTIM=""

while [ $(( $(date +%s) - START )) -lt "$DURATION" ]; do
  TOTAL=$((TOTAL + 1))
  INFO=$(curl -s --max-time 3 -w $'\n%{http_code}' "$BASE_URL/api/instance" || true)
  CODE="${INFO##*$'\n'}"; JSON="${INFO%$'\n'*}"
  HC=$(curl -s --max-time 3 -o /dev/null -w '%{http_code}' "$BASE_URL/api/health" || true)
  IID=$(echo "$JSON" | jq -r '.instanceId // "-"' 2>/dev/null || echo "-")
  AZ=$(echo "$JSON" | jq -r '.az // "-"' 2>/dev/null || echo "-")
  if [ "$CODE" = 200 ] && [ "$HC" = 200 ]; then
    OK=$((OK + 1)); echo "$IID" >> "$COUNTS"; TAG="${GREEN}OK${RESET}"
  else
    BAD=$((BAD + 1)); TAG="${RED}ERR${RESET}"
  fi
  echo "$(date +%H:%M:%S) instance=$CODE health=$HC id=$IID az=$AZ $TAG"

  if $TERMINATE && ! $KILLED && [ $(( $(date +%s) - START )) -ge $((DURATION / 4)) ]; then
    VICTIM=$(in_service | tr '\t' '\n' | head -n1)
    echo ">>> terminating $VICTIM"
    aws autoscaling terminate-instance-in-auto-scaling-group --instance-id "$VICTIM" --no-should-decrement-desired-capacity >/dev/null
    KILLED=true
  fi
  sleep 0.5
done

echo "---- Summary"
echo "Total requests: $TOTAL"
echo "Success: $OK"
echo "Failed: $BAD"
echo "Distribution per instance:"
sort "$COUNTS" | uniq -c | sort -rn || true

if $TERMINATE && $KILLED; then
  echo "Waiting for replacement instance (max 15 min)..."
  DEADLINE=$(( $(date +%s) + 900 ))
  RECOVERED=false
  while [ "$(date +%s)" -lt "$DEADLINE" ]; do
    LIST=$(in_service | tr '\t' '\n' | grep -v '^$' || true)
    N=$(echo "$LIST" | grep -c . || true)
    if [ "$N" -ge 2 ] && ! grep -q "$VICTIM" <<<"$LIST"; then RECOVERED=true; break; fi
    echo "InService: $N"
    sleep 15
  done
  if $RECOVERED; then pass "ASG recovered with replacement instance"; else fail "ASG did not recover in time"; fi
fi

if [ "$OK" -gt 0 ]; then pass "service answered during test ($OK/$TOTAL)"; else fail "service never answered"; fi
summary
