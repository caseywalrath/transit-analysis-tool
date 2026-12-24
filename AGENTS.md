# Work split among agents

For planning or running work that several agents share: subagents, parallel sessions, or a plan for another model to carry out. `CLAUDE.md` holds for everything else, with `v3/CLAUDE.md` for version 3 and `.claude/rules/current-app.md` for 2.x.

Use subagents only when the lead asks for it or a plan calls for it.

## Roles

| Class | Current model | Use for |
|---|---|---|
| **Planner / integrator (P)** | Opus | Plans, architecture, task cards, every review gate, final verification, and work across shared systems ([planner only](#planner-only)) |
| **Implementer (I)** | Sonnet | The default: well-specified features that touch a few files and follow existing patterns, and tasks the lead calls easy |
| **Structural (S)** | Haiku, at `high` or `xhigh` effort | Bounded work with a pass or fail check: fixtures, pure engines with recorded values, a copy of an existing file's structure, static markup, menu wiring, tests, documents |

- The lead's usual way is to plan with P and build with I. S saves cost on structural work, not on open-ended work.
- Whoever wrote the code, the planner answers for architecture, consistency across files and final verification.
- Plans name classes, not models. Older ones say Sol, Terra and Luna for P, I and S.

### When a task fits the structural class

Give an implementer's task to S if a precise enough card would let it succeed: split it into a pure function with its tests, markup apart from behavior, a copied pattern apart from its wiring, and settle every choice in the card. Keep it with I if the card needs a decision that cannot be made ahead, or would take longer to write than the work itself.

### Planner only

An implementer gets these only with a tight card and the planner's review. A structural agent does not get them.

- Map layer order, and what a click or hover on the map belongs to
- Startup, saving and opening, undo, browser storage
- Changes to shared helpers or importers that must not change behavior
- Projections, valid geometry, and anything else where a wrong answer still draws
- Work that can be canceled or can race
- Visual, layout and interaction design. A structural agent builds screens only to an exact specification, from existing pieces.

In version 3 that is `src/project/`, `src/worker/`, `src/map/layers.ts` and `src/map/pick.ts`, and every change to a calculation. In 2.x it is `js/core/layers-panel.js`, `layer-palettes.js`, `editing.js`, `selection.js`, `cache.js`, `undo.js` and the stores.

**Why:** in the GeoPackage import (`docs/archive/gpkg-import-plan.md`), nearly every review finding was between parts: toolbar styles leaking into a dialog, a library that remembered a failed load, undo overwriting styles set while running. An agent with one or two files cannot see these.

## Before launching: check the card against the code

For every "copy X", "next to Y" or "use Z", confirm that it exists and has the shape the card says. Three of ten early cards named things that did not. One was carried out faithfully: "beside the LODES popup" put a dialog inside the toolbar and broke its buttons.

## Task card

In this order. The agent knows only the card, so a gap becomes a gap in the code, or a guess.

1. **Goal:** one sentence, with what it is for.
2. **Read first:** exact files, with text to search for. Line numbers move.
3. **Files you may change:** a closed list.
4. **Contract:** exact signatures, return shapes, ids, visible text and data layouts. Also:
   - what each function does on failure: throw, return null, or count and go on;
   - whether one bad item may stop the rest (it does unless you say otherwise);
   - who cleans up ("functions that take `db` never close it").
5. **Edge cases:** a numbered list of odd input, empty and missing values, mixed types, failures and retries, with what should happen.
6. **Placement:** the container and the exact anchor ("immediately before `<script src="js/core/config.js">`"), not a neighbor.
7. **Done when:** exact commands and how each ends. For tests, named checks with expected values.
8. **Stop and report if:** where the agent must not improvise.

Number the steps only where their order matters.

## Rules for every agent's prompt

```
RULES
1. Before editing, read the guide of the version you change (v3/CLAUDE.md, or
   .claude/rules/current-app.md for 2.x), the plan sections named here, and every
   file under "Read first".
2. Do not commit, push, switch branches, or run git commands other than
   `git status` and `git diff`. The orchestrator commits after review.
3. Change only the files listed. If another file seems to need a change, or
   something outside the task looks worth improving, report it instead.
4. Never edit an existing test, recorded value or harness to make it pass, and never
   change an expected value to match the output: report expected and actual.
5. If a "Done when" command fails, fix your code at most twice, then stop and
   report the full output.
6. No new libraries, packages or frameworks.
7. Comments explain why, and do not mention plan phases.
8. Report FILES / COMMANDS (last line of each) / DEVIATIONS / QUESTIONS. Name every
   change you made, and anything that failed, that you assumed, or that you did not
   read or test. State as fact only what a tool result shows. List the paths of
   screenshots without judging them.
```

## Running a phase

```
agent tasks ─► review gate [P] ─► commit + push ─► progress log
```

- **Review gate:**
  - Run the `code-review` skill at `high` on the phase's changes.
  - Run every "Done when" command again yourself, whatever the report says.
  - Open and look at every screenshot.
  - Passing tests show that the card was followed, not that it was complete.
- **Sending back:** start a fresh agent with the original card and a numbered list of exact fixes.
- **Taking over:** if a second attempt fails review, the planner does the task. Fix two or three lines yourself rather than send them back.
- **Side by side:** only on files that do not overlap. If two must share one, give each its exact lines, and have it read again and retry when an edit fails because the file changed.
- **Commits:** one for each phase, with `Verified:` lines. Start from a clean tree, and do not commit while an agent is still editing.
- **Progress log:** add to the plan's log in the same commit: which class did each task, what was sent back and why, what differs from the plan, and the names, ids and signatures the next phase needs. A new or compacted session continues from this.

## Plans

- In `docs/` for 2.x and `v3/docs/plans/` for version 3, no longer than needed: a status line, what the user can do afterward, choices made and why, cards tagged with their class, tests with expected values, questions for the lead, and a progress log.
- Settle open questions before launching cards. What to ask the lead and what to decide: `v3/docs/decisions.md`.
- End a phase where the class changes, so that each handoff is a commit.
- A finished plan moves to `archive/`, and what still holds goes into the current documents.
- An example with cards, gates and a log: `docs/archive/gpkg-import-plan.md`.
