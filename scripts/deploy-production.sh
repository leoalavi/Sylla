#!/usr/bin/env bash
# Build, check and (optionally) deploy Sylla to the Cloudflare Worker
# `sylla-production`, from an ISOLATED copy with no .env files.
#
#   scripts/deploy-production.sh            isolated build + credential checks only
#   scripts/deploy-production.sh --deploy   ...then deploy, after typing "deploy"
#
# Why: OpenNext bundles every .env* value into the Worker script
# (.open-next/cloudflare/next-env.mjs). This folder's .env holds the Gemini key
# and the service-role key, which belong only in the Worker's secret store
# (wrangler secret put). Only NEXT_PUBLIC_* lines are read from the local env
# files, never printed; everything else comes from wrangler.jsonc vars.
set -euo pipefail
cd "$(dirname "$0")/.."
SRC="$(pwd)"
export CLOUDFLARE_ACCOUNT_ID="${CLOUDFLARE_ACCOUNT_ID:-d630de5216d2cdc67a6497b7fc709ea4}"
DEPLOY="${1:-}"
BUILD_DIR="${PRODUCTION_BUILD_DIR:-${TMPDIR:-/tmp}/sylla-production-build}"

public_env=()
seen=" "
for f in .env.production.local .env.local .env; do
  [[ -f "$f" ]] || continue
  while IFS= read -r line; do
    [[ "$line" =~ ^(NEXT_PUBLIC_[A-Z0-9_]+)=(.*)$ ]] || continue
    name="${BASH_REMATCH[1]}"; value="${BASH_REMATCH[2]}"
    [[ "$seen" == *" $name "* ]] && continue
    value="${value%\"}"; value="${value#\"}"; value="${value%\'}"; value="${value#\'}"
    seen="$seen$name "; public_env+=("$name=$value")
  done < "$f"
done

echo "▶ Preparing isolated build copy at $BUILD_DIR"
rm -rf "$BUILD_DIR"; mkdir -p "$BUILD_DIR"
rsync -a --exclude '.git' --exclude 'node_modules' --exclude '.next' --exclude '.open-next' \
  --exclude '.env*' --exclude '.wrangler' --exclude 'coverage' "$SRC/" "$BUILD_DIR/"
cp -c -R "$SRC/node_modules" "$BUILD_DIR/node_modules" 2>/dev/null || cp -R "$SRC/node_modules" "$BUILD_DIR/node_modules"
if compgen -G "$BUILD_DIR/.env*" >/dev/null; then echo "✗ an .env file reached the build copy"; exit 1; fi

cd "$BUILD_DIR"
echo "▶ Building (isolated)…"
env -i HOME="$HOME" PATH="$PATH" TMPDIR="${TMPDIR:-/tmp}" LANG="${LANG:-en_US.UTF-8}" \
  NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 \
  ${public_env[@]+"${public_env[@]}"} \
  node tools/cloudflare/build.mjs

echo "▶ Checking the Worker bundle for server credentials…"
node --input-type=module -e "import('$BUILD_DIR/tools/cloudflare/strip-bundled-env.mjs').then(m => m.assertNoConfidentialKeys('.open-next/cloudflare/next-env.mjs'))"
fail=0
for f in "$SRC/.env" "$SRC/.env.local" "$SRC/.env.production.local"; do
  [[ -f "$f" ]] || continue
  while IFS='=' read -r key value; do
    [[ "$key" =~ ^[A-Z0-9_]+$ && "$key" != NEXT_PUBLIC_* ]] || continue
    value="${value%\"}"; value="${value#\"}"; value="${value%\'}"; value="${value#\'}"
    (( ${#value} >= 16 )) || continue
    if git -C "$SRC" grep -qF -- "$value" 2>/dev/null; then continue; fi
    if grep -rqF -- "$value" .open-next; then echo "  ✗ $key from $(basename "$f") is in the build output"; fail=1; fi
  done < "$f"
done
if grep -rqE 'sb_secret_[A-Za-z0-9_-]{20,}|eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]*InJvbGUiOiJzZXJ2aWNlX3JvbGUi' .open-next; then
  echo "  ✗ a Supabase secret or service-role key is in the build output"; fail=1
fi
[[ "$fail" == 0 ]] || { echo "Server credentials found in the build output: not deploying."; exit 1; }
echo "  ✓ no server credentials in the build output"

[[ "$DEPLOY" == "--deploy" ]] || { echo "Build and checks passed. Not deployed (run with --deploy)."; exit 0; }
read -r -p "Type 'deploy' to deploy sylla-production: " answer
[[ "$answer" == "deploy" ]] || { echo "Cancelled."; exit 1; }
npx wrangler deploy
