#!/usr/bin/env bash
# Send only the reviewed provider code to Docker. No working tree, credentials
# or player submissions enter the build context.
set -eu
cd "$(dirname "$0")/.."
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
cp packages/runtime-python/src/python_{runtime,validation}_host.py "$temp/"
pnpm --filter @cowards/runtime-service exec esbuild practice/validate.mjs \
  --bundle --platform=node --target=node24 --format=esm \
  --banner:js='import { createRequire } from "node:module";const require=createRequire(import.meta.url),__filename=import.meta.filename,__dirname=import.meta.dirname;' \
  --outfile="$temp/validate.mjs"
for image in compiler runtime; do
  docker build --platform linux/amd64 -t "cowards-practice-$image:v1.39.2" \
    -f "apps/runtime-service/practice/$image.Dockerfile" "$temp"
done
