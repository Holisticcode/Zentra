#!/usr/bin/env bash
# Adds (or resets the password of) the "Zentra Demo" company that App Store and Google Play
# reviewers sign in to. Run on the server after deploy/update.sh:  bash deploy/review-demo.sh
set -euo pipefail
cd "$(dirname "$0")"; source ./common.sh
OUT="$(as_app "npx tsx src/db/review-demo.ts")" || { echo "$OUT"; exit 1; }
LINE="$(grep '^REVIEW_LOGIN ' <<<"$OUT" | tail -1)"
echo
echo "Reviewer sign-in (Zentra Demo company, sample data only):"
echo "  Email:    $(awk '{print $2}' <<<"$LINE")"
echo "  Password: $(awk '{print $3}' <<<"$LINE")"
