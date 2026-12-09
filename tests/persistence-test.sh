#!/usr/bin/env bash
# shellcheck disable=SC2015,SC1091,SC2016
# Usage: tests/persistence-test.sh BASE_URL [create|verify]
# Procedure:
#   1. create  : makes a marker item, saves id/token/title to ${TMPDIR:-/tmp}/lostfound-persistence-state
#   2. disrupt : terminate all instances of the ASG (aws autoscaling terminate-instance-in-auto-scaling-group
#                --no-should-decrement-desired-capacity) or reboot RDS (aws rds reboot-db-instance)
#   3. wait    : until the ASG has replacement instances InService and the ALB serves /api/health
#   4. verify  : confirms the item still exists and is unchanged
# The state file is stored outside the repo so no token is committed.
set -euo pipefail
# shellcheck source=lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
MODE="${2:-create}"
init_test "persistence-$MODE" "${1:-}"
STATE="${TMPDIR:-/tmp}/lostfound-persistence-state"

case "$MODE" in
  create)
    TITLE="Persistensi $(date +%Y%m%d-%H%M%S)"
    req POST /api/items "{\"type\":\"found\",\"title\":\"$TITLE\",\"description\":\"penanda persistensi\",\"location\":\"Perpustakaan\",\"contact\":\"persist@example.com\"}"
    check "create 201" 201 "$HTTP_CODE"
    ID=$(echo "$BODY_OUT" | jq -r '.item.id // empty')
    TOKEN=$(echo "$BODY_OUT" | jq -r '.editToken // empty')
    if [ -z "$ID" ]; then fail "id returned"; summary; exit 1; fi
    umask 077
    jq -n --arg id "$ID" --arg token "$TOKEN" --arg title "$TITLE" '{id:$id,token:$token,title:$title}' > "$STATE"
    echo "State saved to $STATE (id=$ID)"
    ;;
  verify)
    if [ ! -f "$STATE" ]; then echo "No state file: run create first" >&2; exit 2; fi
    ID=$(jq -r .id "$STATE")
    TITLE=$(jq -r .title "$STATE")
    req GET "/api/items/$ID"
    check "item still exists" 200 "$HTTP_CODE"
    check "title identical" "$TITLE" "$(echo "$BODY_OUT" | jq -r '.title // empty')"
    check "location identical" "Perpustakaan" "$(echo "$BODY_OUT" | jq -r '.location // empty')"
    check "description identical" "penanda persistensi" "$(echo "$BODY_OUT" | jq -r '.description // empty')"
    req GET /api/health/ready
    check "ready 200" 200 "$HTTP_CODE"
    ;;
  *)
    echo "Mode must be create or verify" >&2
    exit 2
    ;;
esac
summary
