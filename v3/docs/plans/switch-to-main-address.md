# Plan: 3.0 at the main address

**Status:** ready, not started. Waits for the lead at gate G8. Recommended once a real project has been finished in 3.0.

## What changes for people

| Address | Now | After |
|---|---|---|
| `…/transit-analysis-tool/` | 2.x | 3.0 |
| `…/transit-analysis-tool/v2/` | – | 2.x |
| `…/transit-analysis-tool/v3/` | 3.0 preview | Leads to the main address |

- *Nobody loses work.* The browser keeps both apps' projects under names of their own (`mat3` for 3.0), and all three addresses share one storage. So 2.x at its new address still has its last session, and 3.0 at the main one has the projects of the preview.
- *A link to 2.x* that points to a file (`…/index.html?…`) opens 3.0. 2.x never made links with a project in them, so none are lost.

## What to do

In one pull request:

1. `tools/build-site.sh`: publish 2.x to `_site/v2/`, version 3 to `_site/`, and a page at `_site/v3/` that leads to the main address (below).
2. `v3/index.html`: the title without "preview", no `noindex`, and `v2/` in place of `../` where the page says what to do without JavaScript.
3. `v3/package.json`: version `3.0.0`, and the same in `v3/CHANGELOG.md`.
4. `index.html` of 2.x: `noindex`.
5. Root `CLAUDE.md`, `v3/CLAUDE.md`, `README.md` and `v3/README.md`: the addresses.
6. Check the [federal rules](../methods/service-equity.md#where-the-federal-rules-stand) again.

After the merge:

7. Open all three addresses, and a linked project from the costing tool.
8. Make a release `v3.0.0` on GitHub.
9. In the costing tool, point `analysisAddress` (`src/application/link/linkAddress.ts`) to the main address. Until then the page at `v3/` passes its links on, so this can wait.

To go back, revert the pull request.

## The build script

From `rm -rf _site` on:

```bash
rm -rf _site
mkdir -p _site/v2 _site/v3
cp v3/index.html v3/mark.svg _site/
cp -r v3/dist _site/
# Jobs by census block, when there is a copy.
[ ! -d v3/data ] || cp -r v3/data _site/
cp index.html favicon.svg _site/v2/
cp -r css js projects _site/v2/
# The costing tool opens v3/#costing=<link id>, so what follows the # has to come along.
echo '<!doctype html><meta charset="utf-8"><title>Transit Analysis Tool</title><script>location.replace("../" + location.hash)</script><a href="../">Transit Analysis Tool</a>' > _site/v3/index.html
touch _site/.nojekyll
```

## Tried

- On 2026-12-23, in a folder of its own, served at the same path as the site: 3.0 ran at the main address without errors, and no file was missing at any of the three. 2.x loaded its own scripts and styles, but not its libraries, which the building environment cannot reach.
- On 2026-12-24, the page at `v3/`: the one tried first lost what follows the `#`, which would have broken **Open in analysis tool**. The one above keeps it.
