# Version 3

Applies to work inside `v3/`. The communication rules in the root `CLAUDE.md` still apply; its file map, load order, CSS and module rules describe the current app only.

- Read `docs/plan.md` first: decisions, design rules, words, data model, phases. It wins over `docs/audit.md` and the prototypes. `README.md` has folders and commands.
- Follow the plan's design rules: every visible word is a name, a value, a label or a warning. No instructions, subtitles, counts or success messages.
- Use the plan's words. A "line feature" is a drawing, along streets or not; a "transit route" is what riders use. Do not call a drawing a route (`RouteFeature` in code is a line that follows streets). Never "Service" for a thing.
- Leave 2.x alone. Do not edit files outside `v3/` unless a task names them.
- Never load or import app code from outside `v3/`. Tests may read the root `test/` folder.
- `src/engines/` is pure: no DOM, map, network or React. Port each engine with `checkGolden` (`test/golden.ts`) against the current app's recorded values.
- When a recorded value holds a known error, fix it on purpose: test the corrected value separately and name the difference in `CHANGELOG.md`. Never edit `test/golden/*.json` for version 3.
- All browser storage goes through `src/storage.ts`. The current app shares the same web address.
- The map stays outside React. React is for panels, tables and dialogs.
- Use design tokens from `src/styles.css`; no raw colors or font sizes in rules.
- Every number that a method goes by has one home: an input, a setting, an assumption, or a named constant with its reason. Read `docs/adjusting.md` before adding one or changing where one is.
- Run `pnpm typecheck`, `pnpm test` and `pnpm build` before committing. `dist/` is not committed.
