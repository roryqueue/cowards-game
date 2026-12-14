#!/bin/bash
# Run from the repo root. Keep the experimental revision IDs and rules out of the installed game.
set -euo pipefail
umask 077
base=cbfdef9e3bc3257f908f6c0bce3d4c01b3b03771
study=$(node --import tsx --input-type=module -e 'import { dir } from "./scripts/balance/arenas/design.mjs"; console.log(dir)')
dest=$study/snapshot
mkdir -p "$study"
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
node --import tsx scripts/balance/arenas/install.mjs
