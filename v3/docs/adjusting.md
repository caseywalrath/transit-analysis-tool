# Adjusting the analyses

What a planner can change about each analysis, where they find it, what is fixed and why, and how to make one more number adjustable. For whoever works on version 3. `test/adjusting.test.ts` holds this file and the app to the same list.

The aim: a first result needs no setup, and nothing that a planner may have reason to see another way is out of reach. A project often shows only halfway through which number that is. So every number has one known place, and moving one from "fixed" to "adjustable" is a small change.

## The rule on screen

**In Method, what is a link can be changed, and what is plain text is fixed.** Method is at the bottom of every result. Its links lead to the right section of Settings, already open. (Under Source, a link leads to the data itself.)

- Settings are the gear in the header. Every section is always listed there and folded, so the list is an overview of what can be changed.
- **Reset** beside a section's name is there only while something in it is not as usual. So the folded list also shows what this project changed.
- A change refreshes every result that uses it, by itself, and can be undone. Only one that takes long waits for Run.

Look is apart from all of this: palette, opacity, and how values are put into classes. It changes what a map looks like and never a figure.

## Where a number lives

Ask in this order. The first yes decides.

| Question | Home | Where people find it | In code |
|---|---|---|---|
| Would someone want two results that differ in only this? | **Input** | Inputs, in the result | `result.inputs`, `src/ui/results/inputs.tsx` |
| Is it a fact or a policy of the agency or the project? | **Setting** | Settings, and linked from the results that use it | `study`, a section in `src/ui/details/`, `src/project/settings.ts` |
| Does a method take it as given, and would an experienced planner sometimes take another? | **Assumption** | Settings, and Method of the results that use it | One entry in `src/project/assumptions.ts` |
| Otherwise | **Fixed** | Method, if it says something about the result | A named constant beside the calculation, and a line under [Fixed](#fixed-and-why) |

An input may start from a setting, as distances in Coverage do. Then the result saves its own value only once someone changes it there.

A result must never go by a number that neither its inputs nor its Method shows. The table below is checked against what each analysis really asks for.

## What can be changed now

| Analysis | Inputs, in the result | Sections of Settings that it goes by |
|---|---|---|
| Area profile | Places, transit routes, distance, stops or the whole line, future year | Near, Walking, Census |
| Coverage | Area, transit routes, network, distances, day, time, future year | Near, Walking, Parts of the day, Census |
| Reach | Places, times, on foot or by transit, transit routes, network, day, time of leaving, future year | Walking, Trips by transit, Census |
| Travel times | Kind of times, places, area, time limit, transit routes, network, day, time of leaving, future year | Walking, Trips by transit, Census |
| Demand map | Area, what to leave out, frequency that counts, day, time, future year, figure and colors | Near, Walking, Parts of the day, Census, Supported frequency |
| Route reach | Transit routes, lines, time limit, day, future year | Near, Walking, Parts of the day, Census, Supported frequency |
| Frequency | Transit routes, network, day, time | Parts of the day |
| Service and cost | Transit routes, network; a rate of its own on any transit route | Parts of the day, Cost |
| Stops | Transit routes, stops, day, distance that makes two stops one | Walking, Trips by transit, Parts of the day |
| Ridership | Transit routes, similar transit routes to leave out, future year | Near, Walking, Parts of the day, Census, Ridership elasticity, Cost |
| Service equity | Transit routes, network, future year | Near, Walking, Parts of the day, Census, Cost, Service equity, Major changes |

Walking counts wherever a distance is along streets.

Standards, the last section, is for the table of transit routes.

The assumptions, with their usual numbers:

| Section | Number | Usual | From |
|---|---|---|---|
| Trips by transit | Walk to a stop | 0.5 mi. Between places, at both ends | The current app |
| | Walk from a stop | 0.25 mi. For Reach and jobs | The current app |
| | Walk to transfer | 0.25 mi | The current app |
| | Transfer time | 2 min, or the walk when that is longer. For Reach, Travel times and Stops | The current app has it in Stops. Decided by the lead for all three |
| | Transfers | 2 | The current app |
| Supported frequency | Every 15 min, Every 30 min, Every 60 min | 12, 6 and 3 households or 13, 8 and 4 jobs per acre | [Demand per acre](analyses.md#demand-per-acre) |
| Ridership elasticity | Trips | 0.65 (0.3 to 1) | [Ridership](methods/ridership.md) |
| | Demand nearby | 0.65 (0.3 to 1) | [Ridership](methods/ridership.md) |
| | Minutes per mile | −0.4 (−0.2 to −0.6) | [Ridership](methods/ridership.md) |

For several transit routes together, the two ends of an elasticity are three sevenths as far from the middle. With the usual numbers that is the published 0.5 to 0.8, and it follows when someone changes them.

## Fixed, and why

Make one of these adjustable when a real project needs it, not before. "Ask" means the project lead decided it, so ask before changing that.

| What | Value | Where | Why it is fixed |
|---|---|---|---|
| Weight of a job in demand | 2 | `PER_JOB` in `engines/demand.ts` | Ask (G5). One score without weights means the same in every region |
| What Route reach takes every transit route to run | Every 15 min, 12 mph | `EVEN` in `engines/connections.ts` | Ask (8a). It is about where a transit route goes, and two projects can be compared |
| Peers of a new transit route | 8 at most, 3 at least | `PEERS`, `FEWEST` in `engines/ridership.ts` | Tested on real counts. Any peer can be left out by hand |
| Range of a new transit route | Half to double, at least | `LAUNCH` in `engines/ridership.ts` | Ask. Tested on launches; a narrower one was wrong half the time |
| Classes of frequency | 10, 15, 30, 60 min | `EDGES` in `engines/frequency.ts` | One scale on every map and chart. About ten places read it |
| Frequencies that a place can support | 15, 30, 60 min | `SUPPORTED` in `engines/demand.ts` | The densities can be changed, the steps cannot |
| How far a break may be rounded | 5% of the variance | `ROUND_LOSS` in `engines/classBreaks.ts` | Where a class ends can be typed. The method and the number of classes are in Look |
| When an analysis waits for Run | 5 seconds | `WAIT_MS` in `src/results.ts` | About when someone would rather have chosen first |
| Size of a hexagon | 192 acres | `HEXAGON_SQ_MI` in `engines/hexagons.ts` | Smaller ones claim more than block counts know |
| Travel time | Median of the period | `engines/raptor.ts` | It also finds the best and the worst, so showing those is a small step |
| Longest trip | 2 hours | `LONGEST` in `data/times.ts` | |
| Streets against a straight line, where walks to stops are estimated | 1.3 times | `DETOUR` in `engines/paths.ts` | One number for every such walk |
| Shape of a walking area | Grid, holes, distance from streets | `engines/walkShape.ts` | Made to match the current app |
| Same street | 90 ft | `BESIDE_FT` in `engines/sharedStreets.ts` | About the width of one |
| Longest wait of a bus that is still layover | 60 min | `maxBlockGapMin` in `engines/gtfs/service.ts` | As in the current app. After longer, it was out of use. Counts in hours, cost and the vehicles of a transit route |
| Transfers in Stops and route sheets | 660 ft apart, 2 hours at most | `CLOSE_FT` in `engines/transfers.ts`, `engines/gtfs/waits.ts` | |

**Likely next:** a rate per hour for each mode (timetables have one rate now, drawn transit routes can have their own) and the classes of frequency.

## How to add one

### An assumption

1. In the engine, make the number a parameter. Keep the usual value beside it as an exported constant with its source.
2. In `src/project/assumptions.ts`, add the entry (usual, smallest, largest, step, unit) and put its id in a row of a group. A new group also names the analyses that go by it in `in` (`also` on a row is for one more analysis), needs an entry in `SettingsId` and `SETTINGS` (`src/project/settings.ts`), one line in `SettingsPanel.tsx`, and its words in `IN_WORDS` (`AssumptionSection.tsx`).
3. Pass it to the calculation. If the worker needs it, put it in the question in `src/analyses/index.ts`: a result whose question changes refreshes by itself. If the page works it out, as in `src/ridership.ts`, read it there.
4. Add it to the table above, with its source, and say in `CHANGELOG.md` what can be changed.

Settings, Method, Reset, undo, saving and the limits of the field follow from the entry. The file version stays the same: only numbers that are not usual are saved, and older projects have none. The tests fail if the number changes nothing, if it changes a result that does not name it, or if this file leaves it out.

### A setting

1. Add it to `Study` in `src/project/types.ts` and to `defaultStudy()`. Make it optional, with its usual value in one function as `policyOf` does, or raise the file version and add a migration in `src/project/open.ts`.
2. Add a field to its section. A new section needs an entry in `SETTINGS` with what Reset puts back.
3. Read it in `ask` of each analysis that uses it, and link to it with `SettingsRow` from Inputs or Method.

### An input

Add an optional field to the result's inputs in `types.ts`, a field in `inputs.tsx`, read it in `ask`, and put it in words for printed pages in `src/ui/print/said.ts`, which no test checks. Leave it out of the saved result until someone sets it, so that it follows the project.

### Before adding any of them

- Is there a better default? A number that everyone has to change is a wrong default, not a missing setting.
- Does it need explaining? Then it needs another name or another place ([design](design.md#what-may-appear-on-screen)).
- What does the usual value change? Nothing: a new control must leave every result as it was.
