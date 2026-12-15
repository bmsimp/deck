#!/usr/bin/env bash
# Manual production deploy (normally Workers Builds deploys on push to trunk).
# Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in the environment.
set -euo pipefail

cd "$(dirname "$0")/.."

./scripts/build-prod.sh
pnpm exec wrangler deploy
