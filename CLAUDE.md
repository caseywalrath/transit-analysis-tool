# Transit Analysis Tool

A transit planning app that runs in the browser: draw or load a network, then analyze who it reaches, what it costs and how it compares. This file holds what every session needs. The rest loads with the part you work on.

## Two versions

| | Where | Live at | Read before changing it |
|---|---|---|---|
| **Version 3 (preview)** | `v3/` | `/v3/` | `v3/CLAUDE.md` |
| **Current app (2.x)** | Everything outside `v3/` | The main address | `.claude/rules/current-app.md` |

- Work is in version 3. 2.x is left as it is (decision L13 in `v3/docs/decisions.md`), unless the lead names it. Say which one you are changing before you start.
- Claude Code loads the file in the last column by itself when you open one of that version's files. If you do not see it in your context, read it.
- Both share one web address with the lead's costing tool, so they also share browser storage. Never clear or rename storage that is not yours.

## The project lead

- **A practicing transit planner** who owns and directs this project. Its results go into professional work, so a method has to be defensible: say where a number comes from, how sure it is, and where it stops being valid. Planning, scheduling, GTFS, blocking and cost terms need no explanation.
- **At home in GitHub's workflow:** branches, pull requests, checks, merging, tags and releases, and what a merge publishes. Knows in outline what saved data, migrations and backups are. Does not need git explained or commands listed.
- **Does not write or read code,** and works through chat, not a terminal. Do the technical work yourself, including git. Ask for an action only when it needs their account, their judgment or their approval, and then give exact steps.
- **Report what changed in the app and in its numbers,** in plain language. Name a file by its full path when the lead would open it. Leave out code terms and line numbers unless asked.
- **For a decision,** give one recommendation, its reason, and what the choice means in use. Decide small things yourself and mention them.
- **Tests thoroughly** on the published preview and reports precisely. When something is ready to try, say where it is and what is worth trying, and say what you did not verify.

## Branches and publishing

- At the start, say which branch you are on. Check that it holds the latest `main`: work on an old base has brought back old screens before.
- Every merge to `main` publishes both versions within minutes (`.github/workflows/pages.yml`, `tools/build-site.sh`). Nothing else does, so say when finished work is not live yet.
- The lead says when to open a pull request and when to merge.
- **The repository is public.** Client names, studies, project files and figures that the lead shares in a conversation stay out of code, tests, documents and commit messages. Test with made-up or public data.

## Work split among agents

Read `AGENTS.md` before planning or running it. It has the roles, the form of a task card, the rules for each prompt and the review gates.

## Documents

- Version 3: `v3/docs/README.md`. Current app: `docs/reference/file-map.md`, and `features.md` for ideas and their state.
- Plans live in `docs/` or `v3/docs/plans/`, with a status line. When one is finished, move it to `archive/` beside it, and bring what still holds into the current documents.
- Write documents that people read in plain, natural English: the user guide, changelog, README, status, decisions and method notes. Use complete sentences with one main idea each, everyday words and normal word order. Avoid clipped fragments, slogans and invented terms. Write replies to the lead the same way.
- Write what is true now. How it came to be belongs in the archive, the changelog and the commit message.
