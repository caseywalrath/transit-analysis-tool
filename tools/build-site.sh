#!/usr/bin/env bash
# Collects the published site in _site/: the current app at the root and version 3 in v3/.
# Run after `pnpm build` in v3/.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f v3/dist/app.js ] || { echo "v3/dist is missing: run pnpm build in v3/ first" >&2; exit 1; }
rm -rf _site
mkdir -p _site/v3
cp index.html favicon.svg _site/
cp -r css js projects _site/
cp v3/index.html v3/mark.svg _site/v3/
cp -r v3/dist _site/v3/
# Jobs by census block, when there is a copy.
[ ! -d v3/data ] || cp -r v3/data _site/v3/
touch _site/.nojekyll
