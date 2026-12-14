#!/bin/bash
# Run from the repo root. Keep the experimental revision IDs and rules out of the installed game.
set -euo pipefail
umask 077
base=d42b6aaa0223bc16c6f0e9eacbe0274722907cb0
dest=.strategy-lab/cardinal
mkdir -p .strategy-lab
mkdir "$dest"
# Root Vitest discovers tests in ignored directories too.
git archive "$base" package.json tsconfig.json tsconfig.base.json packages \
  apps/web/app apps/web/package.json apps/runtime-service scripts/balance \
  .planning/v1.43-manifest.json ':!*.test.*' ':!*.spec.*' | tar -x -C "$dest"
# Resolve workspace packages from the snapshot, external dependencies from the installation.
for path in . packages/* apps/runtime-service apps/web; do
  if [[ -d "$dest/$path" && -d "$path/node_modules" ]]; then
    mkdir -p "$dest/$path/node_modules/@cowards"
    for dep in "$path"/node_modules/*; do
      [[ -e "$dep" && ${dep##*/} != @cowards ]] || continue
      ln -s "$PWD/$dep" "$dest/$path/node_modules/"
    done
    for dep in "$path"/node_modules/@cowards/*; do
      [[ -e "$dep" ]] || continue
      ln -s "$PWD/$dest/packages/${dep##*/}" "$dest/$path/node_modules/@cowards/"
    done
  fi
done
git apply --directory="$dest" scripts/balance/counterplay/cardinal/experiment.patch
cp scripts/balance/counterplay/cardinal/*.mjs "$dest/"
