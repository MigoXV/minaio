#!/usr/bin/env bash
set -euo pipefail
repo=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
cd "$repo"
go_bin=${MINIO_GO:-$repo/.local/toolchains/go/bin/go}
if [[ ! -x "$go_bin" ]]; then go_bin=$(command -v go); fi
export MINIO_GO="$go_bin"
umask 077
mkdir -p .local
pnpm --dir console/web-app install --frozen-lockfile
pnpm --dir console/web-app build
ldflags=$("$go_bin" run buildscripts/gen-ldflags.go)
CGO_ENABLED=0 "$go_bin" build -mod=readonly -tags kqueue,consoleembed -trimpath -ldflags "$ldflags" -o .local/minaio .
CGO_ENABLED=0 "$go_bin" build -mod=readonly -trimpath -o .local/minio-lan-gateway ./ops/minio-lan/gateway
CGO_ENABLED=0 "$go_bin" build -mod=readonly -trimpath -o .local/minio-lan-verify ./ops/minio-lan/verify
.local/minaio --version
sha256sum .local/minaio .local/minio-lan-gateway .local/minio-lan-verify > .local/build.sha256
