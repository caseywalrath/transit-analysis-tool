# Phase 11: costing link

> Record of a finished phase, not a current rule. The [archive](README.md) says what changed afterward and where each part is now.

**Afterward you can:** open a baseline and a proposal from the costing tool as one version 3 project, see in both apps what is missing or waiting, bring changes across with one button, and send new lines and stops back.

**Status:** accepted 2026-12-24, with gates G9 to G12 as recommended. All three parts are built, merged and published that day.

**Covers two repositories:** this one (`v3/`) and `caseywalrath/transit-costing-tool`. This is the only plan. The costing tool gets a decision record for each part when that part is built.

## Contents

1. [Choices and why](#1-choices-and-why)
2. [What was tested first](#2-what-was-tested-first)
3. [Who owns what](#3-who-owns-what)
4. [Screens](#4-screens)
5. [How it works](#5-how-it-works)
6. [What the apps share](#6-what-the-apps-share)
7. [Parts and task cards](#7-parts-and-task-cards)
8. [Tests](#8-tests)
9. [Gates](#9-gates)
10. [Left out](#10-left-out)
11. [Risks](#11-risks)
12. [Progress log](#12-progress-log)

---

## 1. Choices and why

| # | Choice | Why |
|---|---|---|
| 1 | **One version 3 project is one pair:** a baseline and a proposed trip profile | Version 3 already compares an Existing with a Proposed network, and the costing tool's Compare tab already works on the same pair. Six options are six projects, so version 3 needs no scenarios |
| 2 | **A linked side is a feed, not drawn routes** | The costing tool already writes a trip profile as GTFS, and version 3 already analyzes a feed's exact trips. Redrawing would turn a 15-minute timetable into averages such as 15.3 and 16.1 |
| 3 | **Linked transit routes are read-only in version 3. A change is a copy** | **Edit a copy** already does this, and the copy stands in for the original in every analysis |
| 4 | **The costing tool owns trips, runtimes, blocks, hours and cost** | Nothing is edited in two places, so nothing has to be merged |
| 5 | **Costs come from the costing tool for a whole linked route,** and from version 3's own estimate for a copy | One number for one thing. The estimate uses the same rate, layover, deadhead and days, so a copy compares fairly |
| 6 | **Nothing crosses by itself.** Each app shows what waits and brings it in on **Update** | A result a client has seen must not change on its own. Update can be undone |
| 7 | **Projects are never linked to each other,** only to the costing project | A hidden link between two version 3 projects would let one change the other |
| 8 | **Neither app reads or writes the other's own data** | Each can change how it saves without breaking the other. They meet in one small shared database |

## 2. What was tested first

On 2026-12-24, with a real single-corridor project from the lead. The file, its names and its figures stay out of both repositories.

| Question | Answer |
|---|---|
| Does a trip profile survive the trip? | Yes. Every trip arrived, on every type of day |
| Do both apps agree on hours and cost? | Yes. With the same rate, layover and days, version 3's estimate from the feed and the costing tool's estimate were equal to the dollar |
| Is it fast enough? | A pair is written, read and costed in well under a second, and a side is a few hundred kilobytes zipped |
| What stops a trip profile from opening? | **Missing stop locations.** Most trip profiles were in scenarios without them, though another scenario of the same project had them all |
| Can those be filled in? | Yes. Every segment of the proposed options has its stops in another scenario, between timepoints of the same names. A baseline with other timepoint names found few |
| Can cost from blocks always be used? | No. A trip profile that is only blocked on weekdays reports only weekday hours, far below its own estimate |

The last three are why part 11a comes first and why G11 exists.

Not tested: an agency-wide scenario, and what a browser does with several pairs at once.

## 3. Who owns what

| Item | Owner | Reaches the other app |
|---|---|---|
| Number, name, color, frequency, trips, runtimes | Costing tool | In the feed |
| Timepoints, nodes, garages, trip profiles, blocking scenarios | Costing tool | Only their names, and block numbers in the feed |
| Hours, vehicles, cost, cost basis, rate, layover, deadhead, days per year | Costing tool | As figures and settings |
| Lines on the map; where stops are, their names and order | Version 3, once a copy is edited there | On **Send**, reviewed in the costing tool |
| Study area, places, layers, census and walking settings, every analysis | Version 3 | Never |

A timepoint is never removed from version 3. If a copy drops a stop that is a timepoint, the costing tool keeps it and says so in the review.

## 4. Screens

### 4.1 The flag

A link icon beside the project's name in both headers. It shows only in a linked project or, in the costing tool, when the open scenario and trip profile are part of a pair. A dot marks that something waits. It opens the drawer.

### 4.2 The drawer

The same layout and words in both, each in its own style. In version 3 it opens on the right, where Settings does.

```
Costing link                                                    ×

Existing    No Build · Default
Proposed    Main Street BRT · Alternating
Cost from   [ Estimate            ▾ ]

                ANALYSIS             COSTING
                Line, stops          Trips            Cost
10 Main BRT     Stops moved          15 → 12 min      Changed
4 River         ✓                    ✓                ✓
7 Hill          No stop locations    ✓                ✓
22 Loop         Not in costing tool  –                –

                                        [ Send ]  [ Update ]
```

- Transit routes with something to do come first. The rest are folded.
- **Cost from** offers Blocks and Estimate. Blocks is off unless both sides are fully blocked.
- **Update** brings in what waits for this app. **Send** is only in version 3, and only when a copy has another line or other stops.
- With several scenarios or trip profiles in pairs, the costing tool's drawer lists the pairs that the open trip profile is in, by the names of their version 3 projects.

### 4.3 What a cell can say

| Text | Means | A click opens |
|---|---|---|
| ✓ | The same in both | – |
| `15 → 12 min`, **Changed** | The costing tool has something newer | The transit route |
| **Line changed**, **Stops moved**, **Stops renamed**, **Stops added**, **Stops removed** | A copy here is not in the costing tool yet | The copy |
| **No stop locations** | It cannot be drawn | Costing tool: Route tab, Stops |
| **No rate**, **No layover share** | There is no estimate | Costing tool: Costing tab |
| **Not fully blocked** | Cost from blocks would leave out trips | Costing tool: Blocking tab |
| **Not in costing tool** | Drawn here | The transit route |
| **Removed** | Its scenario, trip profile or route is gone. Version 3 keeps what it last had | – |
| **Not on this computer** | The costing project is not in this browser | – |

### 4.4 Opening a pair

| Where in the costing tool | Opens |
|---|---|
| Compare tab, **Open in analysis tool** | The baseline and the proposed side that are chosen there |
| Trip profile menu, **Open in analysis tool** | That trip profile alone, as Proposed |

- A pair that already has a project opens that project. Otherwise a new one is made, named after the costing project and the proposed trip profile.
- A new one starts from the newest version 3 project of the same costing project: its study area, places, layers and settings, without its results, linked sides or copies.
- A side without stop locations is left out and says so in the drawer. The rest opens. An agency's own feed can be the Existing network meanwhile.

### 4.5 In version 3's results

- **Service and cost** shows the costing tool's figures for linked transit routes, with the year of the money in the label.
- A result with a copy in it uses version 3's estimate for that copy.
- When something waits, the drawer says so. A result is marked out of date only after Update, as with any other change.

## 5. How it works

### 5.1 Steps and triggers

| Step | Happens when | Must be loaded first |
|---|---|---|
| Costing tool publishes a pair | It is opened from there; or a save has been quiet for 2 seconds and one of its sides changed. Only in the tab that may write | Both sides' records, read from storage and not from the screen |
| Version 3 opens a pair | `#costing=<link id>` is in its address at start or on `hashchange` | The project library, and the published pair |
| Either flag looks again | The app starts; its window gets focus; the other app announces a change | The open project |
| **Update** in version 3 | It is pressed | The published pair |
| **Send** in version 3 | It is pressed | The copies, and the pair as last taken |
| Review in the costing tool | Its **Update** is pressed, or its address has `#changes=<link id>`, which Send opens | The changes sent, and the scenario they are for |
| Applying them | The review is confirmed. The pair is published again before the link says what was taken | A restore point |

The new tab is opened right at the click and gets its address once the pair is published, since browsers block tabs that open later.

### 5.2 How "waiting" is known

The costing tool gives each transit route three short fingerprints: one of its stops and line, one of its trips, one of its figures. Version 3 keeps those of its last Update. Where they differ, something waits. No clock is compared, so two computers with different times cannot confuse it.

### 5.3 Costs

- The figures are those of the Compare tab: the baseline's rate and annual days for both sides (Decision 0091, items 6 and 7), and the first service year's money.
- **Both sides use the same basis.** It is Estimate unless every trip of both sides, on every day that counts, is in a valid block.
- By type of day version 3 has weekday, Saturday and Sunday. Holiday and custom days are only in the annual totals, which come from the costing tool as they are.
- For version 3's own estimate, a holiday counts toward the type of day with the same trips, otherwise Sunday.
- An estimate has no vehicle count in the costing tool. Version 3 then works it out from the timetable, as for any feed.

### 5.4 Update in version 3

One undo step, **Update from costing tool**:

1. The feed of each linked side is replaced. The layer keeps its id, so choices, counts and classes of its transit routes stay.
2. The figures and cost settings are replaced.
3. A copy that has reached the costing tool is removed, and its original shows again with its counts, class and network. One whose schedule was changed here stays, and goes by how it is now.
4. Results become out of date and are worked out again as usual.

### 5.5 Send, and the review in the costing tool

Version 3 sends each changed copy whole: its line, its stops in order, and the miles between them. The costing tool works out what differs and lists it by transit route. Each kind can be left out.

| Change | What the costing tool does |
|---|---|
| A stop moved or was renamed | Changes that Route stop, or that timepoint's stop, on every pattern that has it |
| A stop was added | Places it between the same two timepoints |
| A stop was removed | Removes it from the pattern. Never a timepoint, which the review lists as staying |
| The line changed | Keeps the new line for the pattern |
| The miles changed | Fills in missing miles between timepoints. Others are listed only where the line or a timepoint was changed, and off to begin with (G12) |
| A new transit route | Adds it to the scenario, as **Add routes from GTFS feed** does |

Trips, runtimes and blocks are never changed by this. Times at stops between timepoints follow by themselves, since the costing tool derives them.

## 6. What the apps share

An IndexedDB database, `mat3:link`, version 1, with three stores. Both are published at one address, so both can open it. Whichever comes first creates it. Keys are separate from values, and every record has `version: 1`. Another version reads as absent.

**`links`**, one for each pair, by link id. The costing tool writes the names of the project and both sides. Version 3 writes which of its projects the pair is, and what that has taken: the fingerprints of each transit route, and the cost basis. A project file from another computer brings its link along.

**`published`**, by link id. Written by the costing tool: each side's GTFS file, its transit routes with their fingerprints and figures, the figures of the whole side, and what they were costed with.

The shapes are in `src/project/costingRecord.ts` here and in `src/application/link/linkRecord.ts` there. `test/fixtures/costing-link/pair.json` is the same file in both.

**`changes`**, by link id. Written by version 3 on **Send**, deleted side by side by the costing tool once someone there has gone through it. For each side:

| Field | Content |
|---|---|
| `routes` | Each changed copy whole: for each pattern its line (null when it is the same), its stops in order with their miles, which of them are new, moved or renamed, and which were removed. Each stop names the records in the costing tool that it stands for |
| `drawn` | Each transit route that the costing tool does not have, by its id in `feed` |
| `feed` | Those as a zipped GTFS file |

**What was taken** goes into the link as `applied`: each transit route that was taken whole, a mark of how it was when it was sent, what its new stops became there, and the fingerprint of its line and stops with the changes in it. Version 3 counts it as taken only while the costing tool still publishes that fingerprint, so undoing it there never loses a copy here. Its next Update clears the entry.

The shapes are `LinkChanges` and `AppliedRoute` in the same two files. `test/fixtures/costing-link/changes.json` is the same file in both repositories.

- **Announcing:** a `BroadcastChannel` named `mat3:link` says which link id changed. Nothing depends on it: focus looks again too.
- **Creating it:** the costing tool must use plain IndexedDB here, not Dexie. Dexie multiplies its version numbers by ten, so version 3 could not open what it made.
- **Changing it:** a new `version`, and a change in both repositories. The app that reads is published before the app that writes.
- **The handoff** (`mat3:costing`, Decision 0098) also names the project here and which of its transit routes is which in the feed. The costing tool makes a link of the imported project. A project that has a link sends neither, so it stays a plain handoff.

### What each app saves

| App | Change |
|---|---|
| Version 3, 11b | Project version 10: `costing?`, the pair as last taken. Each side names its layer and holds its figures and fingerprints (`CostingPair` in `src/project/types.ts`) |
| Costing tool, 11b | Nothing in its own data. Its flag reads `links` |
| Version 3, 11c | `copied?` on a copy: how its lines and stops were when it was made. Still version 10, which was not published yet |
| Costing tool, 11c | An optional line for each segment of a pattern, in backup schema 20. No new database version, since no table changed |

## 7. Parts and task cards

Classes are those of `AGENTS.md`: **P** planner, **I** implementer, **S** structural. In the costing tool they stand for its own classes, and its rules apply there: the record first, no step begun by itself, high-effort review of anything that touches startup, saving or shared menus.

Each part ends merged and working in both apps.

| Part | You can then… | Where | Size |
|---|---|---|---|
| **11a. Stops from another scenario** | Fill in missing stops and their locations at once. Useful without the link: GTFS export needs them too | Costing tool | S–M |
| **11b. Linked pairs** | Open a pair, see the drawer in both, and update | Both | L |
| **11c. Lines and stops back** | Send a changed line or stops, review and apply them | Both | L |

### 11a. Stops from another scenario

The costing tool already copies planned frequencies from another scenario. This follows it: a preview, a restore point and one write.

| Card | Class | Work | Files |
|---|---|---|---|
| A1 | P | Decision 0099. Rules below | `docs/decisions/0099-…` |
| A2 | I | Plan the copy: for each segment without stops, find the same two timepoints, by name and in the same direction, on a pattern of the source scenario. They need not be next to each other there | `src/domain/stopScenarioCopy.ts`, beside `stopPlacementMatching.ts` |
| A3 | I | Service, restore point kind `copyStopsFromScenario`, one transaction | `src/application/routeDefinitionService.ts`, `src/domain/types.ts` |
| A4 | I | Route tab, Stops actions: **Copy stops from another scenario…**, with a preview by pattern | `src/ui/route/` |

Rules for A1:
- Copies stops, locations, stop IDs and stop names. Never miles, runtimes or trips.
- Fills only what is empty.
- Two candidates that disagree: the one from the pattern with the most timepoints in common.
- Segments without a match are listed by the names of their two timepoints.

### 11b. Linked pairs

| Card | Class | Where | Work | Files |
|---|---|---|---|---|
| B1 | P | Both | Screens of the flag and drawer in both styles, for G9. Decision 0100 | – |
| B2 | P | Both | The shared record: types, checks, and one invented pair as a file, the same in both repositories | v3 `src/costingLink.ts`, `test/fixtures/`; costing `src/application/link/`, `src/persistence/linkStore.ts` |
| B3 | I | Costing | `buildFeed` takes an option for its ids: `route_id` is the Route's id, and a stop without an ID gets its record's id. Default unchanged. Returns which records each stop stands for | `src/domain/gtfsExport/feed.ts`, `stops.ts` |
| B4 | I | Costing | Publish a pair in the export and compare workers. Transit routes that would refuse the export are left out and get `missing` | `src/application/link/publishPair.ts` |
| B5 | P | Costing | When to publish (5.1), and **Open in analysis tool** in both places | `src/ui/App.tsx`, `src/ui/compare/`, `src/main.tsx` |
| B6 | P | v3 | Project version 10. `Card` in the library gets the link id, so that a pair finds its project | `src/project/types.ts`, `open.ts`, `check.ts`, `library.ts` |
| B7 | P | v3 | Open `#costing=`: find, or make from the newest one of the same costing project | `src/session.ts`, `src/main.tsx`, `src/ui/projects.ts` |
| B8 | I | v3 | **Update** as one undo step (5.4) | `src/project/costingLink.ts` |
| B9 | P | v3 | Figures of the costing tool in Service and cost, the table, a feed route's details and route sheets. The estimate for copies | `src/analyses/index.ts`, `src/data/costs.ts`, `src/ui/results/` |
| B10 | I | v3 | Flag and drawer | `src/ui/link/`, `Header.tsx` |
| B11 | I | Costing | Flag and drawer | `src/ui/link/`, `src/ui/shell/AppHeader.tsx` |
| B12 | S | Both | Guide, plan 8.10, architecture and decision lists | – |

**As built,** where it differs from the cards or from sections 4 to 6:
- *Files here:* `src/project/costingRecord.ts` (the record), `costing.ts` (taking a publication, and what an analysis gets), `linkStore.ts` (the shared database); `src/costingLink.ts` (what waits, Update, telling the costing tool); `src/ui/link/` (opening, the drawer).
- *Both bases are always published,* so the choice under **Cost from** works at once and needs no answer from the costing tool.
- *The drawer opens by itself* only when something is missing in a pair that was just opened.
- *A copy of a linked project* gets a link of its own, so that two projects never answer for one pair.
- *Deleting a linked layer* unlinks that side, and undo links it again. Deleting the project deletes its link.
- *Vehicles* come from blocks where cost does. With Estimate, version 3 counts them from the timetable, which can differ by one or two from the Compare tab when that shows a blocking scenario.
- *A transit route that cannot be drawn* is still in the totals. The result says **Only in the total**, with its number. If its whole side has no layer, it is in no total and the result says what it lacks.
- *A side that could be drawn before and cannot now* keeps its last timetable, and the drawer goes on saying that its trips differ.
- *Cost from* follows only the sides that the project still has.
- *In the costing tool,* version 3's address opens a scenario, a trip profile and a tab. **No stop locations** opens the Route tab at that Route, not yet its Stops.

Order: B1 and B2, then B3 to B5 beside B6 to B8, then B9 to B11. The costing tool is published first. Until version 3 follows, **Open in analysis tool** would open a version that ignores the address, so B5's two menu items are the last thing switched on.

### 11c. Lines and stops back

| Card | Class | Where | Work |
|---|---|---|---|
| C1 | P | Costing | Decision 0101: an optional line for each pattern. Kept from a GTFS import, a handoff and a Send; written to `shapes.txt` in place of straight lines; copied with its pattern; dropped for a segment whose timepoints change |
| C2 | I | Costing | Backup schema 20 and the new database version, with old backups still opening |
| C3 | I | v3 | **Edit a copy** keeps the exact frequency where trips run evenly, and averages only where they do not |
| C4 | I | v3 | What differs between a copy and its original: line, stops moved, renamed, added, removed |
| C5 | P | v3 | **Send**, and removing a copy once it has come back (5.4, step 3) |
| C6 | P | Costing | The review (5.5), its restore point `applyAnalysisChanges`, and adding a new transit route through the import that exists |
| C7 | P | Both | A handoff becomes a link: a project begun in version 3 is linked once it is imported. On its first Update the linked transit routes take the place of the drawn ones and keep their network, counts and class |

## 8. Tests

| Test | Expected |
|---|---|
| The shared pair file, in both repositories | The costing tool writes exactly it, and version 3 reads it. Either one failing means that the record changed on one side |
| Version 3's estimate from that feed, against the figures in the file | Trips equal. Hours and cost within 0.01% |
| A side blocked only on weekdays | **Blocks** is off, and the drawer says **Not fully blocked** |
| Baseline and proposal with different rates | Both use the baseline's |
| A side without stop locations | The other side opens. The drawer says **No stop locations** |
| Trips change in the costing tool, then Update, then Undo | The dot shows, the results follow, and undo brings back the figures from before |
| A Route is renamed in the costing tool | Its choices in version 3's results stay |
| A scenario is deleted | **Removed**, and version 3 still opens with what it last had |
| A project file opened in a clean browser | **Not on this computer**, and every analysis still runs |
| A second pair of the same costing project | Study area, places and layers are there. Results and copies are not |
| Send: a moved timepoint, an added stop, a removed timepoint | The first two are applied, the third is listed and kept. Trips, runtimes and blocks are unchanged. Undo restores everything |
| Something taken in the costing tool and then undone there | The copy stays in version 3 and can be sent again |
| A handoff that is imported | Both apps show the flag. The first Update puts the linked transit routes in place of the drawn ones |

**Both apps together.** Both builds are served at one address by a script and clicked through in a real browser: open a pair, change it, update, send, apply, update. It needs both repositories, so it is run by hand before each merge, not in either repository's checks.

**The real project.** The same steps with the lead's own file, on this machine only. Its result is told to the lead and not written here. For every trip profile that has stop locations: all trips, and the costing tool's own hours and cost.

**Size.** A pair from a whole agency's feed (public, several hundred transit routes) is published and opened once. Publishing must not hold up typing in the costing tool.

## 9. Gates

| Gate | Before | Question | Recommendation |
|---|---|---|---|
| G9 | 11b | Do the flag and drawer look right in both apps? Shown as screens | As in section 4 |
| G10 | 11b | Is the Compare tab, plus the trip profile menu, the right place to open from? | Yes. The pair is already chosen in Compare |
| G11 | 11b | Which cost basis does a pair start with? | Estimate, until both sides are fully blocked. Blocks then, with a choice |
| G12 | 11c | Do miles measured in version 3 replace those typed in the costing tool? | Only where they are missing or zero. Others are listed in the review, off to begin with |

## 10. Left out

- **Editing trips, runtimes or blocks in version 3,** and sending a copy's frequency back. The costing tool's planned frequencies could take one later.
- **Updating without asking.** Choice 6.
- **Two computers in step.** The link travels in the project files. The data meets only in one browser.
- **One table of every option.** Each project compares two, and so does the costing tool. Worth adding if the lead ends up copying figures from project to project.
- **Links between version 3 projects.** Choice 7.

## 11. Risks

| Risk | What limits it |
|---|---|
| One app is published with a newer record than the other can read | `version` in every record; the reader is published first; the shared file is tested in both |
| A baseline has other timepoint names, so 11a finds little | The feed it was built from can be the baseline, or the agency's own feed can be the Existing network |
| Large scenarios make every save slow | Publishing waits for quiet, runs in a worker, and only for pairs that the save changed |
| A tab is reused while it holds unsaved changes | Both apps already ask before leaving unsaved work. The link uses the same question |
| Someone reads a linked cost as final while the costing tool has moved on | The dot, and the year and basis beside the figure |
| Safari and Firefox | Not tested yet. Part of 11b's "both apps together" |

## 12. Progress log

Newest first.

- **2026-12-24, 11c** Built in both. *Who:* P. *Costing tool:* its Decisions 0101 (lines) and 0102 (changes). *Differences from the plan:* no new database version there; a frequency is kept exact where trips run evenly to the minute. *Tested:* both builds at one address, clicked through. A stop was moved and renamed and another removed in a copy, sent, reviewed and taken, and the original came back with the changes in it; then undone in the costing tool, which version 3 noticed. A project drawn here was handed over, imported, and linked in both. Never more than two tabs. A review found three faults in the costing tool's half, all fixed: undoing there could lose a copy here, a new transit route could be added twice after a failure, and changes for a deleted scenario waited for ever. *Size:* a whole agency's public feed, 142 transit routes and 108,334 trips on 11 service days, opened as a linked project in about 90 seconds, most of it reading the trips several times. The longest pause while typing in the costing tool was 0.9 seconds. It never finished before two slow searches in the costing tool were fixed (its Decision 0102). *Not verified:* Safari and Firefox.

- **2026-12-24, 11b** Built in both. *Who:* P. *Tested:* both builds at one address, clicked through: a pair opened 1.4 seconds after the click, a rate saved in the costing tool showed as **Changed** in version 3 two seconds later, Update brought it in, and there were never more than two tabs. The lead's project: 3.3 seconds, with the costing tool's own hours and cost. A review found five faults in version 3's half, all fixed: two projects from a double click, a wrong **Only in the total**, one unreadable project blocking new pairs, an old timetable shown as up to date, and a cost that stayed **Changed**. *Not verified:* Safari and Firefox.
- **2026-12-24, 11a** Built in the costing tool: **Copy stops from another scenario** (its Decision 0099).
- **2026-12-24** Accepted by the lead as proposed.
- **2026-12-24** Plan written after a trial with a real project (section 2).
