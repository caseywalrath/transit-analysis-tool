# Audit of the instructions for agents, 2026-12-24

> Record. The instructions themselves are `CLAUDE.md`, `AGENTS.md`, `v3/CLAUDE.md` and `.claude/rules/current-app.md`.

**Scope:** `CLAUDE.md`, `AGENTS.md`, `v3/CLAUDE.md`, `docs/adversarial-review-prompt.md`, `docs/ui-refresh/DEVELOPER.md`. Finished plans and task cards are records and were left as they are. The app itself calls no model, so there were no prompts in code to check.

**Assumed:** the current Claude models, in Claude Code. Measured against Anthropic's guidance on [instruction files](https://code.claude.com/docs/en/memory) and [working with Claude Code](https://code.claude.com/docs/en/best-practices): keep what an agent cannot work out from the code, load what matters to one part only with that part, stay under 200 lines, and let no two files contradict each other.

.env files, credential files, private keys, and a coding agent's settings and MCP files are outside this audit, so a prompt or model ID kept in one may not have been checked.

This audit did not run your code or prompts, so it has not measured what any change does on your project. Test each change before you rely on it.

## Changed

Line numbers are those before the change.

| Where | Found | Why it was a problem | Sure | Now |
|---|---|---|---|---|
| `v3/CLAUDE.md:5` | "Read `docs/plan.md` first" | 16,900 words before any task, nearly half of it about finished phases | High | A table from each kind of task or problem to one section, its files and tests |
| `CLAUDE.md:38–281` | About 240 lines on 2.x | Loaded in every version 3 session too. The file had 285 lines | High | `.claude/rules/current-app.md`, which loads with a file of 2.x. File map, load order and how to add a module are in `docs/reference/` |
| `CLAUDE.md:12–32` | "Beginner/non-coder"; "Show git commands explicitly"; "Use specific line numbers" | Out of date, and the last two do not fit someone who works through chat and does not read code | High | "The project lead" |
| `CLAUDE.md:30` | "Confirm which branch should be used as base before starting work" | A question whose answer has always been the latest `main` | Medium | The agent checks that itself, and says which branch it is on |
| `CLAUDE.md:9` | Anything not named as version 3 "means the current app" | Contradicts decision L13, which leaves 2.x alone | High | Work is in version 3 unless 2.x is named |
| `docs/reference/script-load-order.md` | "In this order (verified)" | Three files were missing and three stood in the wrong place | High | Corrected against `index.html` |
| `AGENTS.md:73` | Every agent reads `CLAUDE.md`, `AGENTS.md` and the plan | The rules it needs are in the block above its card. The rest is for the planner | Medium | It reads the guide of its version and what the card names |
| `AGENTS.md:53` | "A smaller model builds exactly what the card says and no more" | Current models of this class sometimes add changes nobody asked for | Medium | Rule 3: report what looks worth improving instead of changing it |
| `AGENTS.md:73–86` | Reports had four headings only | Final reports can leave out what failed or was assumed | Medium | Rule 8 asks for both, and for facts only from tool results |
| `AGENTS.md:12, 20, 100` | Former names in a column, notes on old plans, "worked every time it was used" | History in a working document | High | One line that maps the old names |
| `AGENTS.md:33` | Shared systems named only for 2.x | Work is in version 3 | High | Both are named |
| `docs/adversarial-review-prompt.md` | Names Trip Builder and a popup that are gone, and only `localStorage`. Asks for 1,500 to 3,500 words: under that "you are probably under-reading" | Would send a reviewer after things that are not there, and reward padding. Reviews use the `code-review` skill | High | In this folder, as a record |
| `docs/ui-refresh/DEVELOPER.md` | "Reference (living)": which model for which phase of a finished refresh | Names models that have been replaced | High | Marked as a record |

New in `CLAUDE.md`: the repository is public, so what the lead shares about clients stays out of it; and the lead says when to open a pull request and when to merge. Both were already practiced and written nowhere.

## Left as it is, for the lead to know

- **Structural agents at `high` or `xhigh` effort** (`AGENTS.md:19`). This was noted with earlier models, and the setting costs more. Whether the present ones need it was not measured. The claim that they "perform markedly better there" is gone; the setting stays.
- **Review gates** (`AGENTS.md`, "Running a phase"), the limit of two attempts, and the rule against changing tests or recorded values to get a pass. The wording is shorter and the rules are the same.
- **What to ask the lead** (`v3/docs/decisions.md`). Moved from the plan, unchanged.
- **Plans of 2.x in `docs/`**. Only the status of `gtfs-expansion-plan.md` was corrected. The others were not checked.

## Size

| Loaded | Before | After |
|---|---|---|
| In every session | 3,404 words | About 600 |
| When working on version 3 | 298, and the plan's 16,900 | About 640, and one section |
| When working on 2.x | Nothing more | About 1,250 |
| Planning work for several agents | 1,391 | About 1,200 |
