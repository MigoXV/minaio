#!/usr/bin/env bash
set -euo pipefail
repo=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
cd "$repo"
export MINIO_GO=${MINIO_GO:-$(command -v go)}
umask 077
mkdir -p .local
pnpm --dir console/web-app install --frozen-lockfile
pnpm --dir console/web-app build
if [[ -n "${MINIO_PREVIOUS_CONSOLE_URL:-}" ]]; then
  node console/preserve-assets.mjs "$MINIO_PREVIOUS_CONSOLE_URL"
fi
candidate=${MINIO_CANDIDATE:-$repo/.local/minaio-candidate}
if [[ "$(realpath -m "$candidate")" == "$repo/.local/minaio" ||
      "$(realpath -m "$candidate")" == "$repo/.local/minio" ]]; then
  echo 'Candidate output must not be the live binary' >&2
  exit 1
fi
ldflags=$("$MINIO_GO" run buildscripts/gen-ldflags.go)
CGO_ENABLED=0 "$MINIO_GO" build -mod=readonly -tags kqueue,consoleembed -trimpath -ldflags "$ldflags" -o "$candidate" .
sha256sum "$candidate"
