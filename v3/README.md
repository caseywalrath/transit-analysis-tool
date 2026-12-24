# Transit Analysis Tool 3.0

The rebuild, developed in this folder while the current app stays at the repository root.

| | Address |
|---|---|
| Current app | https://caseywalrath.github.io/transit-analysis-tool/ |
| 3.0 preview | https://caseywalrath.github.io/transit-analysis-tool/v3/ |

Every merge to `main` publishes both.

- **To use it:** [a short guide](docs/guide.md).
- **To work on it:** [the documents](docs/README.md), one for each subject. Agents start with [CLAUDE.md](CLAUDE.md).
- **What is unfinished or untested:** [status](docs/status.md).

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

Which folder may use which, and where each thing is decided: [Architecture](docs/architecture.md).

## Commands

Run from `v3/`. Needs Node 22.18 or later and pnpm.

| Command | Does | Takes about |
|---|---|---|
| `pnpm install` | Gets the packages, once | |
| `pnpm typecheck` | Checks types, in the app and the tests | 20 s |
| `pnpm test` | Runs the unit tests | 25 s |
| `pnpm test:e2e` | Builds, then runs the browser tests | 4 min |
| `pnpm build` | Builds `dist/`, which is not committed | 10 s |
| `pnpm start` | Serves the build at http://127.0.0.1:4300/v3/ | |

One file at a time:

```bash
node --experimental-strip-types --test test/cost.test.ts
```

```bash
pnpm exec playwright test --trace off test/e2e/results.spec.ts
```

- Browser tests need Chromium: `pnpm exec playwright install chromium` once, or set `PW_CHROMIUM_PATH` to one you have.
- They serve the app on port 4174. To run two groups side by side, give each its own with `E2E_PORT`.
- For jobs in a local preview, copy a state's file first: `node tools/jobs.mjs data/jobs co`.

## Releases

1. Set `version` in `package.json` (`3.0.0-alpha.1`, then `beta`, then `3.0.0`) and move the Unreleased notes in `CHANGELOG.md` under it.
2. Merge to `main`.
3. Create a GitHub release tagged `v` plus that version, marked as a pre-release until 3.0.0.
