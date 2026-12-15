#!/usr/bin/env bash
# Workers Builds build command (root directory `app/`), run with the build
# variable SKIP_DEPENDENCY_INSTALL=true. The pnpm workspace, lockfile and
# packageManager live at the repo root, and Cloudflare doesn't document where
# its automatic install runs for a subfolder root, so install here instead.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

# Corepack picks the pnpm version from packageManager in the root package.json.
corepack enable
echo "node $(node --version); pnpm $(cd "$REPO_ROOT" && pnpm --version)"

(cd "$REPO_ROOT" && pnpm install --frozen-lockfile)

cd "$REPO_ROOT/app"
./scripts/build-prod.sh
