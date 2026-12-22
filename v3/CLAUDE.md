# Version 3

Applies to work inside `v3/`. The communication rules in the root `CLAUDE.md` still apply; its file map, load order, CSS and module rules describe the current app only.

- Read `README.md` for folders and commands, and `docs/audit.md` for the design decisions and the known errors not to carry over.
- Never load or import app code from outside `v3/`. Tests may read the root `test/` folder.
- `src/engines/` is pure: no DOM, map, network or React. Port each engine with `checkGolden` (`test/golden.ts`) against the current app's recorded values.
- When a recorded value holds a known error, fix it on purpose: test the corrected value separately and name the difference in `CHANGELOG.md`. Never edit `test/golden/*.json` for version 3.
- All browser storage goes through `src/storage.ts`. The current app shares the same web address.
- The map stays outside React. React is for panels, tables and dialogs.
- Use design tokens from `src/styles.css`; no raw colors or font sizes in rules.
- Run `pnpm typecheck`, `pnpm test` and `pnpm build` before committing. `dist/` is not committed.
