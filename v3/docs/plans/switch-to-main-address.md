# Plan: move version 3 to the main address

**Status:** approved by the project lead on December 24, 2026 (gate G8). Steps 1 to 6 are done. Steps 7 to 9 come after the merge.

## What changes for users

| Address | Before | After the move |
|---|---|---|
| `…/transit-analysis-tool/` | Version 2 | Version 3 |
| `…/transit-analysis-tool/v2/` | Nothing | Version 2 |
| `…/transit-analysis-tool/v3/` | Version 3 preview | Sends you to the main address |

- **No one loses work.** All three addresses share the same browser storage. Each version saves its projects under its own name (`mat3` for version 3). Version 2 will still have its last session at the new address. Version 3 will still have the projects from the preview.
- **Share links from version 2 still work.** These links hold a project after `#share=`. The main address passes them on to version 2. Other old links open version 3.

## Steps

Make these changes in one pull request:

1. In `tools/build-site.sh`, publish version 2 to `_site/v2/` and version 3 to `_site/`. Add a page at `_site/v3/` that sends people to the main address.
2. In `v3/index.html`, remove "preview" from the title and remove `noindex`. Pass version 2's share links on to `v2/`. In the message for browsers without JavaScript, change `../` to `v2/`.
3. In `v3/package.json`, set the version to `3.0.0`. Do the same in `v3/CHANGELOG.md`.
4. In version 2's `index.html`, add `noindex`.
5. Update the addresses in the root `CLAUDE.md`, `v3/CLAUDE.md`, `v3/README.md` and `v3/docs/guide.md`.
6. Check the [federal rules on service equity](../methods/service-equity.md#where-the-federal-rules-stand) again.

After the merge:

7. Open all three addresses. Also open a linked project from the costing tool.
8. Create a release called `v3.0.0` on GitHub.
9. In the costing tool, change `analysisAddress` to the main address. It is in `src/application/link/linkAddress.ts`. This step can wait, because the page at `v3/` passes the costing tool's links on.

To undo the move, revert the pull request.

## What we tested

- **December 23, 2026.** We built the new site in a separate folder and served it at the same path as the real site. Version 3 ran at the main address without errors. No files were missing at any of the three addresses. Version 2 loaded its own scripts and styles. It could not load its outside libraries, because the test computer had no access to them.
- **December 24, 2026.** We tested the page at `v3/`. The first version dropped the part of the address after the `#`. That would have broken **Open in analysis tool**. The version above keeps it. We then rehearsed the whole move. We saved work in both versions at the old addresses, and switched to the new site in the same browser. Both versions still had their work. Links from the costing tool and share links from version 2 still opened.
