# Service equity: method

**Answers:** who gains and who loses service when a network changes, and whether a change falls more on minority or low-income residents than on others.

**Status:** decided by the lead on 2026-12-23 (G7): both measures always show, the kind of limit decides which one counts, and the limit starts at 5 points.

## Where the federal rules stand

As of 2026-12-23:

- The Department of Transportation's [rule in effect since June 11, 2026](https://www.govinfo.gov/content/pkg/FR-2026-06-11/pdf/2026-11790.pdf) covers only intentional discrimination. It expects that agencies' programs will no longer need policies on disparate impact and disproportionate burden.
- The Federal Transit Administration's 2012 circular, which asks for this analysis, [had not been replaced](https://www.nationalrtap.org/Toolkits/Transit-Managers-Toolkit/Compliance/Federal-Regulations-and-Circulars) in what we could find. The agency's own pages could not be opened from here.
- Boards, states and grants can still ask for it, and agencies [still do it](https://trimet.org/meetings/board/pdfs/2026-02-25/ordinance-381-title-vi-memo-2026-tmc19-changes.pdf).

So the tool measures, and the agency's own policy decides. Check this again before each release.

## What agencies do

Read in their own documents:

| Agency | Compares | Limit | A major change |
|---|---|---|---|
| [Los Angeles, 2025](https://busstophub.metro.net/wp-content/uploads/2025/10/TSP-2025-Adopted-7-17-2025.pdf) | Group's share of residents affected with its share of all residents | 5 points | 25% of miles, trips or hours of the day; a new transit route |
| [Dallas, 2025](https://dartorgcmsblob.dart.org/prod/docs/default-source/about-dart/2025-09-09-dart-special-board-of-directors-agenda-packet.pdf?sfvrsn=ff387fc2_1) | Group's share of the change in trips with its share of residents | 5 points | 25% of miles; 5 minutes of peak frequency; a new transit route |
| [Seattle region, 2026](https://www.soundtransit.org/system-expansion/planning-future-service/2026-service-plan/draft-title-vi-analysis) | Group's share of residents affected with its usual share | 0 points | More than 25% of revenue hours |
| [Connecticut, 2025](https://portal.ct.gov/dot/-/media/dot/public-transportation/proposed-transit-changes/ctdot-2025-bus-service-equity-analysis-final-report.pdf) | Group's share near each transit route with its share of residents | 15 points | 20% of length, an hour of the day, twice the time between trips |
| [Atlanta commuter buses, 2026 draft](https://atltransit.ga.gov/wp-content/uploads/2026/08/2026.08.26_GTEA-Title-VI-Program__DRAFT.pdf) | Group's share of riders affected with its share of riders | 15 points minority, 3 low-income | |
| [Minneapolis, 2025](https://www.metrotransit.org/media/qh1fktns/2025_nn_title-vi_service_equity_analysis.pdf) | Average change in trips near each resident, group with others | Ratio of 0.90 | |

There are two families: **a share against a share, in points**, and **a change against a change, as a ratio**.

## They can disagree

Pittsburgh's timetables of April 2019 and April 2026, 14,104 census blocks near transit, by the method below but with a trip's last stop counted too:

| | Minority | Others |
|---|---:|---:|
| Share of residents near transit | 30.0% | 70.0% |
| Share of trips before | 35.6% | 64.4% |
| Share of trips lost | 35.5% | 64.5% |
| Share of residents who lose any trips | 30.1% | 69.9% |
| Trips a week near each resident, before | 1,861 | 1,444 |
| After | 1,619 | 1,258 |
| Change | −13.0% | −12.8% |
| Average of each block's change, as Minneapolis does | −9.0% | −11.8% |

- By share of trips lost, minority residents are **5.5 points** over their share of residents: past a limit of 5, within 15.
- By change in trips, the two groups lost nearly the same: a ratio of **0.98**, within 0.90.
- Minority residents had more trips to begin with, so an equal cut everywhere takes more from them. Both results are true. Showing the share of trips before beside the other shares is what makes it plain.
- Counting people instead of trips finds nothing when a new network changes something for nearly everyone.

The app, which leaves out a trip's last stop, finds minority residents **5.2 points** over and a ratio of **0.97**, the same as a separate calculation by its rules.

## The method

1. **Near** is the project's own distance for stops: a quarter mile for buses and half a mile for trains to start with, in a straight line or along streets.
2. **Trips near a block** are those of one week, five weekdays, a Saturday and a Sunday, that stop within that distance of it. A trip counts once for a block however many of its stops are near, and not where it ends.
3. **Change** is after less before, for each block, all transit routes together. Moving a bus one street over is no loss to those who still have it near.
4. **Residents of a group** are a block's residents times the group's share of its census area. Minority is everyone but white residents who are not Hispanic. Low-income is what the project says: in poverty, or under twice poverty.
5. **Everyone compared** lives near one of the two networks.
6. **For each group:** its share of residents, of trips before, of trips lost and of trips gained; trips near each resident before and after, with the change.
7. **The limit** is one number and its kind.
   - *Points*, 5 to start with: over when the share of trips lost is more than that many points above the share of residents, or the share of trips gained that many below.
   - *Ratio:* for a loss, the change of the others divided by the group's; for a gain, the group's divided by the others'. Below 1 the group does worse. Over when less than the limit, or when the group loses while others gain.
8. **Major changes** mark transit routes in the table: route miles or revenue hours changed by 25%, a new or a discontinued transit route. Hours of the day can be added. Percentages can be edited, and each rule turned off. The shares always cover the whole change.
9. **One network:** trips near each resident by group, and their ratio.

**Example.** Two blocks of 100 residents. The first has 80 minority residents and goes from 100 trips a week to 80. The second has 20, and goes from 50 to 40.

- Minority residents are 50% of residents. They bear (80 × 20 + 20 × 10) ÷ (100 × 20 + 100 × 10) = **60%** of trips lost: 10 points over.
- Trips near each go from (80 × 100 + 20 × 50) ÷ 100 = 90 to 72 for them, and from 60 to 48 for others. Both are −20%, a ratio of **1.00**.

## Words

**Service equity**, **Minority residents**, **Low-income residents**, **Over limit** and **Within limit**. Not "disparate impact", "disproportionate burden", "violation" or "Title VI": those are findings of a board under a rule, and the rule has changed.

## Different from the current app

| Current app | Version 3 | Why |
|---|---|---|
| Impact area drawn or picked by hand, limit of 15 points | Computed from both networks | It decided the result |
| One network: areas with more minority residents than average against the rest. In its test case 4.0 against 26.0 trips for 1,000 residents, a ratio of 0.15 | Each resident counted in their own group. The same case gives 3.1 against 12.1 trips near each resident, a ratio of 0.26 | An area just over the average counted everyone in it as minority |
| Low-income in the same case: 6.50 in poverty, 0.15 under twice poverty | 1.59 and 0.45 | The same |
| Ratio limit of 0.80 | The agency's | |

The direction is the same in all three cases, and the results are less extreme. This replaces the plan's aim to repeat the old figures. The new ones, worked by hand from the same test case, become the recorded ones.

## Known limits

- Census shares are estimates with a margin of error. A result within a point or two of the limit could go either way.
- A trip is a trip, wherever it goes. Reach, compared for the same two networks, shows what people can get to.
- Riders are not residents. Agencies that use surveys of riders need their own shares.
