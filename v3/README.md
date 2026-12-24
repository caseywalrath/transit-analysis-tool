# Transit Analysis Tool 3.0

The rebuild, developed in this folder while the current app stays at the repository root.

| | Address |
|---|---|
| Current app | https://caseywalrath.github.io/transit-analysis-tool/ |
| 3.0 preview | https://caseywalrath.github.io/transit-analysis-tool/v3/ |

Every merge to `main` publishes both (`.github/workflows/pages.yml`). The plan is in [docs/plan.md](docs/plan.md), and the audit of the current app behind it in [docs/audit.md](docs/audit.md). What can be changed about each analysis, and how to add more, is in [docs/adjusting.md](docs/adjusting.md). For people who use the app there is [a short guide](docs/guide.md).

## Folders

| Path | Holds |
|---|---|
| `src/project/` | The saved project: its types, edits and undo, saving, opening |
| `src/engines/` | Calculations: plain functions with no page, map or network access |
| `src/analyses/` | The analyses: what each starts with, what its answer depends on, and how it is drawn |
| `src/worker/` | Runs heavy calculations off the page's main thread |
| `src/map/` | The map, what is drawn on it, and the drawing and editing tools. No React |
| `src/data/` | Requests to outside services (places, streets, census, jobs, timetables), and reading and writing files |
| `src/ui/` | React panels and dialogs. `src/ui/controls/` has the shared controls, `src/ui/print/` the printed pages |
| `src/view.ts` | What this tab is looking at: selection, open panels, active tool |
| `src/nearby.ts` | What is around the selected points |
| `src/feeds.ts` | Open timetables, as the page knows them |
| `src/ridership.ts` | Riders of each transit route, from the counts and what an answer found |
| `src/layerData.ts` | The shapes of layers |
| `src/results.ts` | Keeps results up to date |
| `src/resultNames.ts` | What a new result is called |
| `src/legend.ts` | What the legend and the credits of a picture say |
| `src/textBox.ts` | How a label is broken into lines |
| `src/sources.ts` | The datasets behind the figures, by name and link |
| `src/session.ts` | Which project is open and where it is saved |
| `src/storage.ts` | All browser storage |
| `src/costingTool.ts` | Passes transit routes to the costing tool, once |
| `src/costingLink.ts` | The lasting link with the costing tool: what waits there, and bringing it in |
| `src/styles.css` | Design tokens and page basics |
| `tools/` | Scripts run by hand or by a workflow. `jobs.mjs` copies jobs data from the Census Bureau to `data/`, which is not committed |
| `test/` | Tests, including checks against the current app's recorded values. `test/e2e/` runs in a browser |

`test/imports.test.ts` enforces which folder may use which. `test/copy.test.ts` enforces the plan's wording rules.

## Commands

Run from `v3/`. Needs Node 22.18 or later and pnpm.

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm build
pnpm start
```

`pnpm start` serves the preview at http://127.0.0.1:4300/v3/ after a build.

`pnpm test:e2e` needs Chromium: `pnpm exec playwright install chromium` once, or set `PW_CHROMIUM_PATH` to one you have.

## Releases

1. Set `version` in `package.json` (`3.0.0-alpha.1`, then `beta`, then `3.0.0`) and move the Unreleased notes in `CHANGELOG.md` under it.
2. Merge to `main`.
3. Create a GitHub release tagged `v` plus that version, marked as a pre-release until 3.0.0.
