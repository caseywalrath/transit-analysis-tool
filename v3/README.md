# Transit Analysis Tool 3.0

The rebuild, developed in this folder while the current app stays at the repository root.

| | Address |
|---|---|
| Current app | https://caseywalrath.github.io/transit-analysis-tool/ |
| 3.0 preview | https://caseywalrath.github.io/transit-analysis-tool/v3/ |

Every merge to `main` publishes both (`.github/workflows/pages.yml`). The plan is in [docs/plan.md](docs/plan.md), and the audit of the current app behind it in [docs/audit.md](docs/audit.md).

## Folders

| Path | Holds |
|---|---|
| `src/engines/` | Calculations: plain functions with no page, map or network access |
| `src/ui/` | React panels and dialogs |
| `src/storage.ts` | All browser storage |
| `src/styles.css` | Design tokens and styles |
| `test/` | Tests, including checks against the current app's recorded values |

## Commands

Run from `v3/`. Needs Node 22.18 or later and pnpm.

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build
pnpm start
```

`pnpm start` serves the preview at http://127.0.0.1:4300/v3/ after a build.

## Releases

1. Set `version` in `package.json` (`3.0.0-alpha.1`, then `beta`, then `3.0.0`) and move the Unreleased notes in `CHANGELOG.md` under it.
2. Merge to `main`.
3. Create a GitHub release tagged `v` plus that version, marked as a pre-release until 3.0.0.
