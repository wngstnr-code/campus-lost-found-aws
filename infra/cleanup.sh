#!/usr/bin/env bash
# Usage: infra/cleanup.sh [--yes]
set -euo pipefail

STACK_NAME="${STACK_NAME:-lostfound}"

if [ "${1:-}" != "--yes" ]; then
  read -r -p "Delete stack '$STACK_NAME' and all photos? [y/N] " ans
  case "$ans" in y|Y|yes) ;; *) echo "Aborted."; exit 1 ;; esac
fi

BUCKET=$(aws cloudformation describe-stacks --stack-name "$STACK_NAME" \
  --query "Stacks[0].Outputs[?OutputKey=='PhotoBucketName'].OutputValue" --output text 2>/dev/null || true)

if [ -n "$BUCKET" ] && [ "$BUCKET" != "None" ]; then
  echo "Emptying bucket $BUCKET"
  aws s3 rm "s3://$BUCKET" --recursive || true
  VERSIONS=$(aws s3api list-object-versions --bucket "$BUCKET" --output json \
    --query '{Objects: [Versions,DeleteMarkers][].[?Key!=null].{Key:Key,VersionId:VersionId}}' 2>/dev/null || echo '{"Objects":[]}')
  if [ "$(echo "$VERSIONS" | jq '.Objects // [] | length')" -gt 0 ]; then
    echo "$VERSIONS" | jq -c '{Objects: (.Objects | .[0:1000]), Quiet: true}' > "${TMPDIR:-/tmp}/lf-del.json"
    aws s3api delete-objects --bucket "$BUCKET" --delete "file://${TMPDIR:-/tmp}/lf-del.json" >/dev/null || true
    rm -f "${TMPDIR:-/tmp}/lf-del.json"
  fi
fi

aws cloudformation delete-stack --stack-name "$STACK_NAME"
echo "Waiting for stack deletion..."
aws cloudformation wait stack-delete-complete --stack-name "$STACK_NAME"

STATUS=$(aws cloudformation describe-stacks --stack-name "$STACK_NAME" \
  --query 'Stacks[0].StackStatus' --output text 2>/dev/null || echo "DELETED")
echo "Stack status: $STATUS"
if [ -n "$BUCKET" ] && aws s3api head-bucket --bucket "$BUCKET" 2>/dev/null; then
  echo "WARNING: bucket $BUCKET still exists"
  exit 1
fi
aws ssm delete-parameter --name "${DB_PASSWORD_PARAM:-/lostfound/db-password}" 2>/dev/null || true
echo "Cleanup complete."
