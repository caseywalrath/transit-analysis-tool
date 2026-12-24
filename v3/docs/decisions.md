# Decisions

Settled by the project lead. Do not reopen one in passing. If one turns out to be unworkable, stop and explain why.

## Direction

| # | Subject | Decision |
|---|---|---|
| L1 | Transit terms | "Services" goes. Drawings keep their names, and transit routes are their own thing ([words](design.md#words)) |
| L2 | Color | Muted navy, close to 2.x. Not the Transit Map tool's purple |
| L3 | Parsimony | No explanatory text, unnecessary counts or other filler. If the user must be told what to do, change the design |
| L4 | Old projects | A 2.x session brings its drawings and schedules only. Not its analysis settings, results, feeds, jobs or layers |
| L5 | Layout | Project list on the left, details on the right, table along the bottom |
| L6 | FTA Small Starts | Not in 3.0 until FTA's guidance is final ([status](status.md#fta-small-starts)) |
| L7 | Streets | OpenStreetMap only |
| L8 | Title VI | One equity tool driven by Compare, with limits that can be changed, named Service equity |
| L9 | Ridership | Change an existing transit route, or add a new one. Always a range. No estimate without real counts |
| L10 | Future population | Any agency's file, any years. The app does the crosswalk. Any analysis can use a future year |
| L12 | Near a stop | A straight line by default. Along streets is a choice |
| L13 | 2.x | Left alone: no fixes and no features |
| L14 | Sharing | Project file, map image and PDF. No share link |
| L15 | Drawing lines | One Line tool with two switches, **Follow streets** and **Transit route**, that show before drawing. "Route" is not a kind of drawing |
| L16 | Placing points | The Point tool offers **Point** and **Stop**. What is chosen is what is placed, and only a stop joins a transit route. Both show what is near them, so there is no third kind |

L11 set the order of building, which is done.

## Gates

| Gate | Question | Answer |
|---|---|---|
| G1 | The navy look | Approved |
| G2 | How a drawing becomes a transit route | The switch of L15, or its details later |
| G3 | Cost defaults | $200 per revenue hour, 255 weekdays, 52 Saturdays and 58 Sundays, layover 13% of revenue hours, deadhead 12% of platform hours |
| G4, G4a | Are the first analyses ready? What is missing? | Yes. Added: more census figures, Travel times, timetables from a public catalog |
| G5 | The demand score | Residents adjusted for vehicles at home, plus two for each job, in hexagons. No weights to set |
| G6 | The ridership method | A response of 0.3 to 1.0 to a day's trips, and the most similar counted transit routes for a new one. A new one's range is at least half to twice its middle. Shown as Conservative, Typical and Optimistic |
| G7 | The equity method | Both measures show, the kind of limit decides, 5 points to start with, neutral names |
| **G8** | **Move 3.0 to the main address?** | **Open.** Recommended once a real project has been finished in it ([plan](plans/switch-to-main-address.md)) |
| G9–G12 | The costing link | Its drawer as drawn; opened from the costing tool's Compare tab and trip profile menu; starts with Estimate until both sides are fully blocked; miles from here only where there are none |

Decided outside a gate:

- **Route reach** is plain counts of residents and jobs, not a score, and leaves out the service that runs. Service and riders cause each other, so a figure with both would partly measure itself ([reasons](archive/8a-after-studies.md#the-route-score-without-the-timetable)).
- **A figure** is people, jobs, trips, minutes, miles or dollars, or a class with a name. Never a bare score.
- **A transfer** takes 2 minutes at least, in every analysis that has them.
- **Only slow analyses wait for Run.** The others answer as inputs change.
- **Methods are not tuned to an agency's data.** Tests on real agencies check a method. They do not set its numbers.

## What to ask the lead

| Decide and record | Ask first |
|---|---|
| Code structure, libraries within the [allowed ones](architecture.md#folders-and-imports), file names | Anything that changes a published number compared with 2.x, beyond the [corrected errors](analyses.md#errors-of-2x-that-must-not-come-back) |
| Spacing, wording within the [rules](design.md#words), choice of control | A new screen, panel or menu entry |
| Defaults that match 2.x | A default that differs from 2.x |
| Speed, where results stay the same | Dropping an analysis, or adding something from the list below |

Ask one question at a time, or up to four as multiple choice. Say what each choice means in use and which one you recommend, without code terms. Show it working where that is possible.

## Left out

Not in 3.0 unless the lead asks. Items marked • were chosen by the planner, not the lead.

| Left out | Instead |
|---|---|
| CDOT roads, First and Last Mile tiles, FeatureServer (L7) | OpenStreetMap |
| • Importing or exporting a street file | OpenStreetMap |
| • Sidewalk coverage layer | Walk links and closed streets |
| • Comparing a walking area with earlier settings | Two results side by side |
| Share link (L14) | Project file, image, PDF |
| • Transit reach by frequency alone | One method, using schedules |
| • Browsing a feed's raw files | Its transit routes and stops in the table |
| • Fare changes in Service equity | Needs a survey of riders |
| • An impact area drawn by hand | Worked out from the two networks |
| • Ridership calibration files and premiums by type of service | Real counts and similar transit routes |
| Nine weighted demand factors (G5) | One demand figure |
| Editing trips, runtimes or blocks of a linked transit route | The costing tool owns them |
| Links between two version 3 projects | Each is linked to the costing project |
| Trip Builder, Mitigation Needs, interlining groups, old sidebar | Retired or switched off in 2.x |
