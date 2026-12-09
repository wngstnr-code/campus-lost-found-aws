#!/usr/bin/env bash
# shellcheck disable=SC2015,SC1091,SC2016
# Usage: tests/security-test.sh BASE_URL
# Optional env: DB_ENDPOINT, PHOTO_BUCKET, INSTANCE_IP
set -euo pipefail
# shellcheck source=lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
init_test security-test "${1:-}"
SELF="tests/security-test.sh"

req POST /api/items '{"type":"lost","title":"Sec test item","description":"x","location":"Gedung A","contact":"sec@example.com"}'
check "setup create 201" 201 "$HTTP_CODE"
ID=$(echo "$BODY_OUT" | jq -r '.item.id // empty')
TOKEN=$(echo "$BODY_OUT" | jq -r '.editToken // empty')
if [ -z "$ID" ]; then fail "setup item"; summary; exit 1; fi

echo "== (a) auth"
req PUT "/api/items/$ID" '{"title":"hack hack"}'
check "PUT without token 401" 401 "$HTTP_CODE"
req DELETE "/api/items/$ID" ""
check "DELETE without token 401" 401 "$HTTP_CODE"
WRONG=$(printf '0%.0s' $(seq 1 64))
req PUT "/api/items/$ID" '{"title":"hack hack"}' -H "X-Edit-Token: $WRONG"
check "PUT wrong token 403" 403 "$HTTP_CODE"
req DELETE "/api/items/$ID" "" -H "X-Edit-Token: $WRONG"
check "DELETE wrong token 403" 403 "$HTTP_CODE"

echo "== (b) validation"
req POST /api/items '{"type":"lost","title":"Valid title","location":"Gedung A","contact":"a@b.c","evil":"x"}'
check "unknown field 400" 400 "$HTTP_CODE"
req POST /api/items '{"type":"stolen","title":"Valid title","location":"Gedung A","contact":"a@b.c"}'
check "invalid type value 400" 400 "$HTTP_CODE"
req POST /api/items '{"type":"lost","title":123,"location":"Gedung A","contact":"a@b.c"}'
check "title wrong type 400" 400 "$HTTP_CODE"
req POST /api/items '{"type":"lost","title":"Valid title","location":"Gedung A","contact":"a@b.c","photoKey":"../../etc/passwd"}'
check "bad photoKey 400" 400 "$HTTP_CODE"
req GET /api/items/abc
check "non numeric id 400" 400 "$HTTP_CODE"

echo "== (c) malformed JSON"
req POST /api/items '{"type":"lost",'
check "broken JSON 400" 400 "$HTTP_CODE"

echo "== (d) SQL injection"
for payload in "' OR '1'='1" "'; DROP TABLE items;--" "%27%20UNION%20SELECT%201--"; do
  req GET "/api/items" "" -G --data-urlencode "q=$payload"
  if [ "$HTTP_CODE" != 500 ] && [ "$HTTP_CODE" != 000 ]; then pass "q injection no 500 (got $HTTP_CODE)"; else fail "q injection no 500 (got $HTTP_CODE)"; fi
  if [ "$HTTP_CODE" = 200 ]; then
    check "q injection returns no rows" 0 "$(echo "$BODY_OUT" | jq '.items | length')"
  fi
done
req GET /api/items
check "table intact after injection 200" 200 "$HTTP_CODE"

echo "== (f) security headers"
HDRS=$(curl -sS --max-time 10 -D - -o /dev/null "$BASE_URL/api/health" | tr -d '\r' | tr '[:upper:]' '[:lower:]')
grep -q '^x-content-type-options: nosniff' <<<"$HDRS" && pass "X-Content-Type-Options" || fail "X-Content-Type-Options"
if grep -q '^x-frame-options:' <<<"$HDRS" || grep -q '^content-security-policy:' <<<"$HDRS"; then pass "X-Frame-Options or CSP"; else fail "X-Frame-Options or CSP"; fi

echo "== (g) no edit_token_hash leakage"
LEAK=0
for p in "/api/items" "/api/items/$ID"; do
  req GET "$p"
  grep -qi 'edit_token_hash\|editTokenHash' <<<"$BODY_OUT" && LEAK=1
  RAW=$(curl -sS --max-time 10 "$BASE_URL$p")
  grep -qi 'edit_token_hash\|editTokenHash' <<<"$RAW" && LEAK=1
done
[ "$LEAK" -eq 0 ] && pass "no edit_token_hash in responses" || fail "edit_token_hash leaked"

echo "== (h) network exposure"
if [ -n "${DB_ENDPOINT:-}" ]; then
  if nc -z -w 5 "$DB_ENDPOINT" 5432 2>/dev/null; then fail "RDS reachable from outside"; else pass "RDS 5432 not reachable"; fi
else
  echo "skip: DB_ENDPOINT not set"
fi
if [ -n "${PHOTO_BUCKET:-}" ]; then
  C=$(curl -s --max-time 10 -o /dev/null -w '%{http_code}' "https://$PHOTO_BUCKET.s3.amazonaws.com/")
  check "bucket listing without signature 403" 403 "$C"
  C=$(curl -s --max-time 10 -o /dev/null -w '%{http_code}' "https://$PHOTO_BUCKET.s3.amazonaws.com/uploads/none.png")
  check "object without signature 403" 403 "$C"
else
  echo "skip: PHOTO_BUCKET not set"
fi
if [ -n "${INSTANCE_IP:-}" ]; then
  if curl -s --max-time 5 -o /dev/null "http://$INSTANCE_IP:3000/api/health"; then fail "EC2 port 3000 reachable directly"; else pass "EC2 port 3000 not reachable directly"; fi
else
  echo "skip: INSTANCE_IP not set"
fi

echo "== (i) credential patterns in repo"
if git -C "$ROOT" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  for pat in 'AKIA[0-9A-Z]{16}' 'aws_secret_access_key' 'password\s*=' ; do
    if git -C "$ROOT" grep -nIE -e "$pat" -- . ":(exclude)$SELF" >/dev/null 2>&1; then
      fail "pattern found in repo: $pat"
      git -C "$ROOT" grep -nIE -e "$pat" -- . ":(exclude)$SELF" | head -n 5
    else
      pass "no match for $pat"
    fi
  done
else
  echo "skip: not a git repo"
fi

echo "== (e) rate limit (last, it blocks writes for a minute)"
GOT429=0
for i in $(seq 1 60); do
  C=$(curl -s --max-time 10 -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/api/items" -H 'Content-Type: application/json' -d '{"bad":true}')
  if [ "$C" = 429 ]; then GOT429=$i; break; fi
done
[ "$GOT429" -gt 0 ] && pass "429 received after $GOT429 requests" || fail "no 429 after 60 POSTs"

# cleanup the setup item once the limit window has passed
sleep 61
curl -s --max-time 10 -o /dev/null -X DELETE "$BASE_URL/api/items/$ID" -H "X-Edit-Token: $TOKEN" || true

summary
