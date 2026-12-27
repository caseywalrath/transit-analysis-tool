# Transit Analysis Tool, version 3

The Transit Analysis Tool is a transit planning app that runs in your web browser. You can draw or load a transit network. You can then see who it reaches, what it costs, and how a proposal compares with today's service.

This folder holds version 3, which is a rebuild of the app. Version 2 is in the main folder of the repository.

| Version | Address |
|---|---|
| Version 3 | https://caseywalrath.github.io/transit-analysis-tool/ |
| Version 2 | https://caseywalrath.github.io/transit-analysis-tool/v2/ |

Both are published each time a change is merged to `main`.

- **Do you want to use the app?** Read the [user guide](docs/guide.md).
- **Do you want to know what has changed?** Read the [changelog](CHANGELOG.md).
- **Do you want to know what is unfinished or untested?** Read the [status page](docs/status.md).
- **Do you want to work on the code?** Start with the [list of documents](docs/README.md). Coding agents should start with [CLAUDE.md](CLAUDE.md).

The rest of this page is for developers.

## Folders

| Path | What it contains |
|---|---|
| `src/project/` | The saved project: its types, edits and undo, saving, opening |
| `src/engines/` | Calculations: plain functions with no page, map or network access |
| `src/analyses/` | The analyses. For each one: its starting inputs, what its answer depends on, and how it is drawn |
| `src/worker/` | Runs heavy calculations off the page's main thread |
| `src/map/` | The map, what is drawn on it, and the drawing and editing tools. No React |
| `src/data/` | Requests to outside services (places, streets, census, jobs, timetables), and reading and writing files |
| `src/ui/` | React panels and dialogs. `src/ui/controls/` has the shared controls, `src/ui/print/` the printed pages |
| `src/view.ts` | The state of the current tab: selection, open panels and active tool |
| `src/nearby.ts` | What is around the selected points |
| `src/feeds.ts` | The timetables that are open |
| `src/ridership.ts` | Ridership for each transit route, from the counts and from results |
| `src/layerData.ts` | The shapes of layers |
| `src/results.ts` | Keeps results up to date |
| `src/resultNames.ts` | Names for new results |
| `src/legend.ts` | The text in the legend and the image credits |
| `src/textBox.ts` | Line breaks in map labels |
| `src/sources.ts` | Names and links for the datasets behind the figures |
| `src/session.ts` | The open project, and where it is saved |
| `src/storage.ts` | Everything saved in the browser |
| `src/costingTool.ts` | A one-time export of transit routes to the costing tool |
| `src/costingLink.ts` | The ongoing link with the costing tool: finding changes there and bringing them in |
| `src/styles.css` | Design tokens and page basics |
| `tools/` | Scripts run by hand or by a workflow. `jobs.mjs`, `jobs-history.mjs` and `flows.mjs` copy jobs, jobs by year and commutes from the Census Bureau to `data/`, which is not committed |
| `test/` | Tests, including checks against version 2's recorded values. `test/e2e/` runs in a browser |

The [architecture document](docs/architecture.md) explains which folders may use each other.

## Commands

Run these commands from the `v3/` folder. You need Node 22.18 or later, and pnpm.

| Command | What it does | Time |
|---|---|---|
| `pnpm install` | Installs the packages. You only need to do this once | |
| `pnpm typecheck` | Checks the types in the app and the tests | 20 s |
| `pnpm test` | Runs the unit tests | 25 s |
| `pnpm test:e2e` | Builds the app, then runs the browser tests | 4 min |
| `pnpm build` | Builds the app into `dist/`. This folder is not committed | 10 s |
| `pnpm start` | Serves the built app at http://127.0.0.1:4300/v3/ | |

To run one test file at a time:

```bash
node --experimental-strip-types --test test/cost.test.ts
```

```bash
pnpm exec playwright test --trace off test/e2e/results.spec.ts
```

- The browser tests need Chromium. Install it once with `pnpm exec playwright install chromium`. If you already have a copy, set `PW_CHROMIUM_PATH` to its location.
- The browser tests use port 4174. To run two groups at the same time, set a different `E2E_PORT` for each.
- To see jobs data in a local preview, download the file for your state first. For example, run `node tools/jobs.mjs data/jobs co` for Colorado. For Area Profile over time, run `node tools/jobs-history.mjs data/jobs-history co`. For Commute Flows, run `node tools/flows.mjs data/flows co` as well. It downloads about 200 MB first.

## Releases

1. Set `version` in `package.json`. In `CHANGELOG.md`, put the notes under the new version.
2. Merge the change to `main`.
3. Create a release on GitHub. The tag is `v` followed by the version.
