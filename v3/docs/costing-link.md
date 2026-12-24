# Costing link

How a project here is linked with one in the costing tool (`caseywalrath/transit-costing-tool`), the lead's own tool for runtimes, vehicle blocks and costs. For how to use it, see the [guide](guide.md#work-with-the-costing-tool).

**The rule that shapes the rest:** each thing has one owner, nothing crosses by itself, and neither app reads or writes the other's own data. They meet in a small shared database in the browser, which works because both are published at one address.

- [Who owns what](#who-owns-what) · [What a linked project is](#what-a-linked-project-is) · [The drawer](#the-drawer)
- [When each step happens](#when-each-step-happens) · [Costs](#costs) · [Update](#update) · [Send](#send)
- [The shared database](#the-shared-database) · [The handoff](#the-handoff)
- [Changing it](#changing-it) · [Checking both apps together](#checking-both-apps-together) · [Where it is](#where-it-is)

## Who owns what

| Item | Owner | Reaches the other app |
|---|---|---|
| Number, name, color, frequency, trips, runtimes | Costing tool | In the feed |
| Timepoints, nodes, garages, trip profiles, blocking scenarios | Costing tool | Only their names, and block numbers in the feed |
| Hours, vehicles, cost, cost basis, rate, layover, deadhead, days per year | Costing tool | As figures and settings |
| Lines on the map; where stops are, their names and order | Version 3, once a copy is edited there | On **Send**, reviewed in the costing tool |
| Study area, places, layers, census and walking settings, every analysis | Version 3 | Never |

## What a linked project is

- **One pair:** a baseline and a proposed trip profile of the costing tool, as the Existing and the Proposed network. Another proposal is another project. Projects are never linked to each other, or one could change the other unseen.
- **Each side is a feed,** so its trips are exact. Its transit routes are read-only here. **Edit a copy** makes a drawn one that stands in for the original.
- **It is opened from the costing tool:** the Compare tab opens the chosen baseline and proposal, and a trip profile's menu opens that one as Proposed. A pair that already has a project opens it again. Otherwise a new one starts from the newest project of the same costing project: its study area, places, layers and settings, without its results or copies.
- **A side without stop locations** is left out, and the drawer says so.

## The drawer

The link icon beside the project's name shows only in a linked project, with a dot when something waits. It opens the drawer: both sides, **Cost from**, and a row for each transit route that has something to do. The others are folded.

| A cell says | Means | A click opens |
|---|---|---|
| ✓ | The same in both | – |
| `15 → 12 min`, **Changed** | The costing tool has something newer | The transit route |
| **Line changed**, **Stops moved**, **renamed**, **added**, **removed** | A copy here is not in the costing tool yet | The copy |
| **No stop locations** | It cannot be drawn | Costing tool: Route tab, Stops |
| **No rate**, **No layover share** | There is no estimate | Costing tool: Costing tab |
| **Not fully blocked** | Cost from blocks would leave out trips | Costing tool: Blocking tab |
| **Not in costing tool** | Drawn here | The transit route |
| **Removed** | Its scenario, trip profile or route is gone. The last known one stays | – |
| **Not on this computer** | The costing project is not in this browser. Every analysis still works | – |

**How it knows:** the costing tool gives each transit route three fingerprints: of its line and stops, its trips, and its figures. Version 3 keeps those of its last Update. Where they differ, something waits. No clocks are compared.

## When each step happens

| Step | Happens when | Must be loaded first |
|---|---|---|
| The costing tool publishes a pair | It is opened from there; or a save has been quiet for 2 seconds and one of its sides changed. Only in the tab that may write | Both sides' records, from storage and not from the screen |
| Version 3 opens a pair | `#costing=<link id>` is in its address at start or on `hashchange` | The project library, and the published pair |
| Either icon looks again | The app starts, its window gets the focus, or the other app announces a change | The open project |
| **Update** here | It is pressed | The published pair |
| **Send** here | It is pressed | The copies, and the pair as last taken |
| Review in the costing tool | Its **Update** is pressed, or its address has `#changes=<link id>`, which Send opens | What was sent, and its scenario |
| Taking it there | The review is confirmed. The pair is published again before the link says what was taken | A restore point |

A tab is opened right at the click and gets its address later, because browsers block tabs that open by themselves. Each app finds the other's tab by its name, so there are never more than two.

## Costs

- **Linked transit routes** have the costing tool's figures, those of its Compare tab: the baseline's rate and yearly days for both sides, in the money of the first year of service. That year is in the label.
- **A copy** has version 3's own estimate, with the same rate, layover, deadhead and days, so the two compare fairly.
- **Both sides have the same basis.** It is Estimate unless every trip of both sides, on every day that counts, is in a valid block. Then it is Blocks, and can be chosen.
- **By type of day** there are weekdays, Saturdays and Sundays. Holidays and other days are only in the yearly totals.
- **An estimate has no vehicles** in the costing tool. Version 3 then takes them from the timetable, as for any feed.

## Update

One step to undo, **Update from costing tool**:

1. The feed of each side is replaced. Its layer keeps its id, so choices, counts and classes of its transit routes stay.
2. The figures and cost settings are replaced.
3. A copy that has reached the costing tool is removed, and its original shows again with the changes in it and with the copy's counts, class and network. One whose schedule was changed here stays.
4. Results become out of date and are worked out again as usual.

## Send

Each changed copy goes whole: its line, its stops in order, and the miles between them. The costing tool works out what differs, lists it by transit route, and lets someone leave out any kind.

| Change | What the costing tool does |
|---|---|
| A stop was moved or renamed | Changes it on every pattern that has it |
| A stop was added | Places it between the same two timepoints |
| A stop was removed | Removes it from the pattern. **Never a timepoint,** since trips have times at it |
| The line changed | Keeps the new line for the pattern |
| The miles changed | Fills in missing miles between timepoints. Others are listed only where the line or a timepoint changed, and are off to begin with (G12) |
| A new transit route | Adds it to the scenario |

Trips, runtimes and blocks are never changed by this.

## The shared database

IndexedDB `mat3:link`, version 1. Whichever app comes first creates it. Keys are link ids, kept apart from the values. Every record has `version: 1`, and another version reads as absent.

| Store | Written by | Holds |
|---|---|---|
| `links` | Both | The costing tool: the names of the project and both sides, and in `applied` what it took of the changes sent. Version 3: which project the pair is, the fingerprints it has taken, and the cost basis |
| `published` | Costing tool | Each side's feed, its transit routes with fingerprints and figures, the figures of the whole side, and what they were costed with |
| `changes` | Version 3, on Send | The copies and new transit routes sent. The costing tool deletes a side once someone has gone through it |

- **What was taken counts only while the costing tool still publishes it,** so undoing it there never loses a copy here.
- A `BroadcastChannel` of the same name says which link changed. Nothing depends on it, since focus looks again too.
- The costing tool uses plain IndexedDB for this and not Dexie, whose version numbers version 3 could not open.
- A project file brings its link along to another computer. The data are only in the browser of the first.

## The handoff

**Export**, **Costing tool** passes transit routes that began here, once: the selected ones, or all that show, that have trips. They go as a GTFS file with the project's name and days per year in the database `mat3:costing`, and the costing tool opens with them ready to import. Layover, deadhead and rate stay behind.

Once imported, the two projects are linked as above. The first **Update** here puts the costing tool's timetables in place of the drawn transit routes, which keep their riders, class and network. A project that is linked already sends a plain handoff.

## Changing it

The shapes are written down twice, once in each repository, and have to stay the same:

| | Here | Costing tool |
|---|---|---|
| Records | `src/project/costingRecord.ts` | `src/application/link/linkRecord.ts` |
| Shared samples | `test/fixtures/costing-link/pair.json`, `changes.json` | The same two files |
| Reasons | The [finished plan](archive/11-costing-link.md) | Its decisions 0098 to 0102 |

1. Raise `version` in the record, in both repositories.
2. Make the shared samples again, the same in both. A test in each fails when its app no longer reads or writes them.
3. Publish the app that reads before the app that writes.
4. [Check both together](#checking-both-apps-together).

## Checking both apps together

Neither repository's checks cover this, so it is done by hand before merging a change to the link:

1. Build both, and serve them under one address at `/transit-analysis-tool/v3/` and `/transit-costing-tool/`.
2. In a real browser: open a pair, change it in the costing tool, **Update**, edit a copy, **Send**, take it there, **Update** again. Then undo in the costing tool: the copy has to stay here.
3. There are never more than two tabs, and publishing does not hold up typing.

Not tried yet in Safari and Firefox.

## Where it is

| What | File |
|---|---|
| Opening, updating, sending | `src/ui/link/linking.ts` |
| What waits, and what the drawer shows | `src/costingLink.ts`, `src/ui/link/LinkDrawer.tsx` |
| Bringing a pair into a project | `src/project/costing.ts` |
| What was changed in a copy, and what was taken | `src/project/costingChanges.ts` |
| The shared database | `src/project/linkStore.ts` |
| The handoff | `src/costingTool.ts` |
| Tests | `test/costingLink.test.ts`, `test/costingSend.test.ts`, `test/e2e/costingLink.spec.ts`, `test/e2e/costingTool.spec.ts` |
