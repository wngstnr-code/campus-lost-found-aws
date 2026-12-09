#!/usr/bin/env bash
# shellcheck disable=SC2015,SC1091,SC2016
# Usage: tests/api-test.sh BASE_URL
set -euo pipefail
# shellcheck source=lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
init_test api-test "${1:-}"

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

req GET /api/health
check "health 200" 200 "$HTTP_CODE"
req GET /api/health/ready
check "ready 200" 200 "$HTTP_CODE"
req GET /api/instance
check "instance 200" 200 "$HTTP_CODE"
[ -n "$(echo "$BODY_OUT" | jq -r '.instanceId // empty')" ] && pass "instance has instanceId" || fail "instance has instanceId"

MARK="apitest-$(date +%s)"
req POST /api/items "{\"type\":\"lost\",\"title\":\"Dompet $MARK\",\"description\":\"uji otomatis\",\"location\":\"Kantin Teknik\",\"contact\":\"wa 0812000000\"}"
check "create 201" 201 "$HTTP_CODE"
ID=$(echo "$BODY_OUT" | jq -r '.item.id // empty')
TOKEN=$(echo "$BODY_OUT" | jq -r '.editToken // empty')
if [ -z "$ID" ] || [ -z "$TOKEN" ]; then
  fail "create returned id and editToken"
  summary
  exit 1
fi
[ "${#TOKEN}" -eq 64 ] && pass "editToken is 64 chars" || fail "editToken is 64 chars"

req GET "/api/items"
check "list 200" 200 "$HTTP_CODE"
req GET "/api/items?type=lost&status=open&limit=100"
check "list filter 200" 200 "$HTTP_CODE"
req GET "/api/items?q=$MARK"
check "search 200" 200 "$HTTP_CODE"
[ "$(echo "$BODY_OUT" | jq --argjson id "$ID" '[.items[] | select(.id==$id)] | length')" -ge 1 ] && pass "search finds new item" || fail "search finds new item"
req GET "/api/items?type=found&q=$MARK"
[ "$(echo "$BODY_OUT" | jq '.items | length')" -eq 0 ] && pass "type filter excludes item" || fail "type filter excludes item"

req GET "/api/items/$ID"
check "get 200" 200 "$HTTP_CODE"
check "get title" "Dompet $MARK" "$(echo "$BODY_OUT" | jq -r .title)"

req PUT "/api/items/$ID" '{"status":"resolved"}' -H "X-Edit-Token: $TOKEN"
check "put with token 200" 200 "$HTTP_CODE"
check "status resolved" resolved "$(echo "$BODY_OUT" | jq -r .status)"

req POST /api/uploads/presign '{"contentType":"image/png"}'
check "presign 200" 200 "$HTTP_CODE"
if [ "$HTTP_CODE" = 200 ]; then
  URL=$(echo "$BODY_OUT" | jq -r .url)
  KEY=$(echo "$BODY_OUT" | jq -r .key)
  PNG_B64='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  { echo "$PNG_B64" | base64 -d 2>/dev/null || echo "$PNG_B64" | base64 -D; } > "$TMP/pic.png"
  FORM=()
  while IFS=$'\t' read -r k v; do
    FORM+=(--form-string "$k=$v")
  done < <(echo "$BODY_OUT" | jq -r '.fields | to_entries[] | [.key, .value] | @tsv')
  UP=$(curl -sS --max-time 30 -o "$TMP/s3.out" -w '%{http_code}' "${FORM[@]}" -F "file=@$TMP/pic.png;type=image/png" "$URL" || true)
  echo "> POST (S3 presigned) $KEY => $UP"
  check "S3 upload 204" 204 "$UP"

  req PUT "/api/items/$ID" "{\"photoKey\":\"$KEY\"}" -H "X-Edit-Token: $TOKEN"
  check "put photoKey 200" 200 "$HTTP_CODE"
  PHOTO=$(echo "$BODY_OUT" | jq -r '.photoUrl // empty')
  if [ -n "$PHOTO" ]; then
    PC=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$PHOTO" || true)
    check "photoUrl GET 200" 200 "$PC"
  else
    fail "photoUrl present"
  fi
fi

req DELETE "/api/items/$ID" "" -H "X-Edit-Token: $TOKEN"
check "delete 204" 204 "$HTTP_CODE"
req GET "/api/items/$ID"
check "get after delete 404" 404 "$HTTP_CODE"

summary
