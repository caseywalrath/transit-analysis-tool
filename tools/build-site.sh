#!/usr/bin/env bash
# Collects the published site in _site/: version 3 at the root and version 2 in v2/.
# Run after `pnpm build` in v3/.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f v3/dist/app.js ] || { echo "v3/dist is missing: run pnpm build in v3/ first" >&2; exit 1; }
rm -rf _site
mkdir -p _site/v2 _site/v3
cp v3/index.html v3/mark.svg _site/
cp -r v3/dist _site/
# Jobs by census block, when there is a copy.
[ ! -d v3/data ] || cp -r v3/data _site/
cp index.html favicon.svg _site/v2/
cp -r css js projects _site/v2/
# The address of the preview. The costing tool opens v3/#costing=<link id>, so what follows the # has to come along.
echo '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Transit Analysis Tool</title><script>location.replace("../" + location.hash)</script><a href="../">Transit Analysis Tool</a>' > _site/v3/index.html
touch _site/.nojekyll
