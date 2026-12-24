# Plan: move version 3 to the main address

**Status:** ready, but not started. The project lead has to decide first (gate G8). We recommend making the move after a real project has been finished in version 3.

## What changes for users

| Address | Now | After the move |
|---|---|---|
| `…/transit-analysis-tool/` | Version 2 | Version 3 |
| `…/transit-analysis-tool/v2/` | Nothing | Version 2 |
| `…/transit-analysis-tool/v3/` | Version 3 preview | Sends you to the main address |

- **No one loses work.** All three addresses share the same browser storage. Each version saves its projects under its own name (`mat3` for version 3). Version 2 will still have its last session at the new address. Version 3 will still have the projects from the preview.
- **Old links still open the app.** A link to a version 2 file (`…/index.html?…`) will open version 3. Version 2 never made links that contain a project, so no projects are lost.

## Steps

Make these changes in one pull request:

1. In `tools/build-site.sh`, publish version 2 to `_site/v2/` and version 3 to `_site/`. Add a page at `_site/v3/` that sends people to the main address. The new script is below.
2. In `v3/index.html`, remove "preview" from the title and remove `noindex`. In the message for browsers without JavaScript, change `../` to `v2/`.
3. In `v3/package.json`, set the version to `3.0.0`. Do the same in `v3/CHANGELOG.md`.
4. In version 2's `index.html`, add `noindex`.
5. Update the addresses in the root `CLAUDE.md`, `v3/CLAUDE.md`, `v3/README.md` and `v3/docs/guide.md`.
6. Check the [federal rules on service equity](../methods/service-equity.md#where-the-federal-rules-stand) again.

After the merge:

7. Open all three addresses. Also open a linked project from the costing tool.
8. Create a release called `v3.0.0` on GitHub.
9. In the costing tool, change `analysisAddress` to the main address. It is in `src/application/link/linkAddress.ts`. This step can wait, because the page at `v3/` passes the costing tool's links on.

To undo the move, revert the pull request.

## The build script

Replace everything from `rm -rf _site` onward with this:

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

## What we tested

- **December 23, 2026.** We built the new site in a separate folder and served it at the same path as the real site. Version 3 ran at the main address without errors. No files were missing at any of the three addresses. Version 2 loaded its own scripts and styles. It could not load its outside libraries, because the test computer had no access to them.
- **December 24, 2026.** We tested the page at `v3/`. The first version dropped the part of the address after the `#`. That would have broken **Open in analysis tool**. The version above keeps it.
