#!/usr/bin/env bash
# Usage: infra/deploy.sh <repo-url> [branch]   (AWS CLI v2, e.g. AWS CloudShell)
# Console alternative: CloudFormation > Create stack > upload infra/cloudformation.yaml,
# set RepoUrl (and RepoBranch), leave the other parameters at their defaults.
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Usage: $0 <repo-url> [branch]" >&2
  exit 1
fi
REPO_URL="$1"
BRANCH="${2:-main}"
STACK_NAME="${STACK_NAME:-lostfound}"
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

aws cloudformation deploy \
  --stack-name "$STACK_NAME" \
  --template-file "$DIR/cloudformation.yaml" \
  --parameter-overrides "RepoUrl=$REPO_URL" "RepoBranch=$BRANCH" \
  --no-fail-on-empty-changeset

aws cloudformation describe-stacks --stack-name "$STACK_NAME" \
  --query 'Stacks[0].Outputs[].[OutputKey,OutputValue]' --output table
