# Archive

How version 3 came to be: finished plans, the progress log, and the audit of 2.x that began it. Nothing here is a current rule. The [current documents](../README.md) are, and they have taken over what still holds.

Read something here when you need the reason behind a choice, what was tried and dropped, or how something was tested.

## Phases

| Phase | Built | What it brought | Afterward |
|---|---|---|---|
| 0 | 2026-12-22 | [Groundwork](phases.md#90-groundwork): checks, storage, undo, recorded values | |
| 1 | 2026-12-22 | [Frame and map](1-frame-and-map.md) | |
| 2 | 2026-12-22 | [Drawing](2-drawing.md) | Route became part of Line in 4a |
| 3 | 2026-12-22 | [Transit routes](3-transit-routes.md) | Layover is a share of revenue hours since phase 10 |
| 4 | 2026-12-22 | [In and out](4-files.md): projects, files, 2.x sessions | |
| 4a | 2026-12-22 | [Line and Point tools](4a-drawing-tools.md) | Site went away in 5a |
| 5 | 2026-12-22 | [People, jobs, streets](5-people-jobs-streets.md) | |
| 5a | 2026-12-22 | [After the first test](5a-after-testing.md): Overture's streets, Sources | |
| 6 | 2026-12-23 | [Area profile, Coverage, Reach on foot](6-first-analyses.md) | Coverage has five classes at a time of day since 8a |
| 7 | 2026-12-23 | [Feeds, stops, cost](7-feeds-stops-cost.md) | |
| 7a | 2026-12-23 | [After the second test](7a-after-testing.md) | Its four ideas were approved and are in phase 8 |
| 7b | 2026-12-23 | [Drawing controls](7b-drawing-controls.md): bends, shapes, right angles | |
| 8 | 2026-12-23 | [Demand, travel times, forecasts, layers](8-demand-and-routes.md) | Its route score became Route reach in 9c |
| 8a | 2026-12-23 | [After the consultant studies](8a-after-studies.md): Frequency, groups, standards | |
| 9 | 2026-12-23 | [Compare and Service equity](9-compare-and-equity.md), [Ridership](9b-ridership.md) | |
| 9c | 2026-12-23 | [The first use of each analysis](9c-first-use.md): Route reach, Run, classes | |
| 10 | 2026-12-23 | [Finish](10-finish.md): Present, Print, route sheets, speed | The switch is a [plan of its own](../plans/switch-to-main-address.md) |
| 11 | 2026-12-24 | [Costing link](11-costing-link.md) | |
| 12 | 2026-12-26 | [Paratransit and microtransit](12-demand-response.md): ADA Service Area, Paratransit, Microtransit, Commingling | Published |

Phases 0 to 11 are merged and published. Also here:

- [Progress log](progress-log.md): what each phase shipped, what differed from the plan, and what was not verified.
- [Three forecasting studies](forecasting-part-b.md), 2026-12-30: request rates of on-demand zones, frequency of new routes, and early and late trips. No calculation changed.
- [Phases as planned](phases.md): the tasks of each phase, and what 2.x has against where it went.
- [Audit of 2.x](audit-2x.md), 2026-12-22: what the current app did, and the first design of version 3.

## Where the plan went

One document, `docs/plan.md`, held everything while version 3 was being built. Commits, notes and older documents name its sections.

| Old section | Now in |
|---|---|
| 1 Decisions | [Decisions](../decisions.md#direction) |
| 2 Design rules, 3 Words, 4 Look, 6 Screens | [Design](../design.md) |
| 5 How it is built | [Architecture](../architecture.md) |
| 7 Calculation rules, with 7.6 Known errors | [Analyses, shared rules](../analyses.md#shared-rules) |
| 8 The analyses | [Analyses](../analyses.md) |
| 8.10 Costing tool | [Costing link](../costing-link.md) |
| 9 Phases, 15 Coverage check | [Phases as planned](phases.md) |
| 10 How to work on this | [Decisions, what to ask the lead](../decisions.md#what-to-ask-the-lead), [CLAUDE.md](../../CLAUDE.md), and [AGENTS.md](../../../AGENTS.md) for work split among agents |
| 11 Testing | [Architecture, testing](../architecture.md#testing) |
| 12 Gates | [Decisions, gates](../decisions.md#gates) |
| 13 Left out | [Decisions, left out](../decisions.md#left-out), [Status, ideas for later](../status.md#ideas-for-later) |
| 14 Risks | [Status, risks](../status.md#risks-to-keep-in-mind) |
| 16 Progress log | [Progress log](progress-log.md) |

`docs/plans/…` moved to this folder under the same names, and `docs/audit.md` is `audit-2x.md`.
