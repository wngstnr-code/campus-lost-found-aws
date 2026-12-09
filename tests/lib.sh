#!/usr/bin/env bash
# Shared helpers: sourced by the test scripts.

init_test() {
  local name="$1"
  BASE_URL="${2:-}"
  if [ -z "$BASE_URL" ]; then
    echo "Usage: $0 BASE_URL" >&2
    exit 2
  fi
  BASE_URL="${BASE_URL%/}"
  ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
  mkdir -p "$ROOT/docs/evidence"
  LOG="$ROOT/docs/evidence/${name}-$(date +%Y%m%d-%H%M%S).log"
  exec > >(tee "$LOG") 2>&1
  PASS=0
  FAIL=0
  echo "Log: $LOG"
  echo "Target: $BASE_URL"
}

if [ -t 1 ]; then
  GREEN=$'\033[32m'; RED=$'\033[31m'; RESET=$'\033[0m'
else
  GREEN=''; RED=''; RESET=''
fi

pass() { PASS=$((PASS + 1)); echo "${GREEN}PASS${RESET} $1"; }
fail() { FAIL=$((FAIL + 1)); echo "${RED}FAIL${RESET} $1"; }

check() {
  local desc="$1" expected="$2" actual="$3"
  if [ "$expected" = "$actual" ]; then pass "$desc (got $actual)"; else fail "$desc (expected $expected, got $actual)"; fi
}

# req METHOD PATH [BODY] [extra curl args...]: sets HTTP_CODE and BODY_OUT
req() {
  local method="$1" path="$2" body="${3:-}"
  shift 3 || shift $#
  local out
  if [ -n "$body" ]; then
    out=$(curl -sS --max-time 20 -X "$method" "$BASE_URL$path" -H 'Content-Type: application/json' -d "$body" -w $'\n%{http_code}' "$@" || true)
  else
    out=$(curl -sS --max-time 20 -X "$method" "$BASE_URL$path" -w $'\n%{http_code}' "$@" || true)
  fi
  HTTP_CODE="${out##*$'\n'}"
  BODY_OUT="${out%$'\n'*}"
  [ -z "$HTTP_CODE" ] && HTTP_CODE=000
  echo "> $method $path ${body:+$body }=> $HTTP_CODE $(echo "$BODY_OUT" | head -c 300)"
}

summary() {
  echo "----"
  echo "Passed: $PASS  Failed: $FAIL"
  sleep 0.3
  [ "$FAIL" -eq 0 ]
}
