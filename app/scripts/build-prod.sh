#!/usr/bin/env bash
# Production build. Used as the Workers Builds build command and by publish-prod.sh.
set -euo pipefail

# Workers Builds checks out a detached commit, so prefer the branch and commit
# it injects, and fall back to git for local builds.
RAW_COMMIT=${WORKERS_CI_COMMIT_SHA:-$(git rev-parse HEAD)}

export VITE_GIT_BRANCH=${WORKERS_CI_BRANCH:-$(git branch --show-current)}
export VITE_GIT_COMMIT=${RAW_COMMIT:0:7}

echo "branch: $VITE_GIT_BRANCH; commit: $VITE_GIT_COMMIT"
pnpm run build
