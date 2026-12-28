# Service equity: method

This analysis shows who gains and who loses transit service when a network changes. It also shows whether a change affects minority or low-income residents more than other residents.

The method was approved on December 23, 2026 (decision G7). The app always shows two measures. Your agency's policy decides which one is used to test the result. The limit is 5 percentage points unless you change it.

## Where the federal rules stand

This section was last checked on December 24, 2026. Check it again before each release.

- The U.S. Department of Transportation has a [new rule](https://www.govinfo.gov/content/pkg/FR-2026-06-11/pdf/2026-11790.pdf). It took effect on June 11, 2026. It covers intentional discrimination only. The Department expects that agencies will no longer need policies on disparate impact and disproportionate burden.
- The Federal Transit Administration issued a circular in 2012 that asks for this analysis. We found [no sign that it has been replaced](https://www.nationalrtap.org/Toolkits/Transit-Managers-Toolkit/Compliance/Federal-Regulations-and-Circulars). We could not open the agency's own website to confirm this.
- FTA announced on December 21, 2026 that it will ask to [extend its Title VI data collection without changes](https://www.govinfo.gov/content/pkg/FR-2026-12-21/pdf/2026-25889.pdf). We read only the official summary of this notice. It suggests that agencies still have to submit Title VI programs.
- Boards, states and grant programs can still ask for this analysis. Some agencies [still do it](https://trimet.org/meetings/board/pdfs/2026-02-25/ordinance-381-title-vi-memo-2026-tmc19-changes.pdf).

For this reason, the tool only measures the effects. Your agency's policy decides what they mean.

## What agencies do

We read these agencies' own documents.

| Agency | What is compared | Limit | What counts as a major change |
|---|---|---|---|
| [Los Angeles, 2025](https://busstophub.metro.net/wp-content/uploads/2025/10/TSP-2025-Adopted-7-17-2025.pdf) | The group's share of affected residents, and its share of all residents | 5 points | 25% of route miles, trips or hours of service, or a new route |
| [Dallas, 2025](https://dartorgcmsblob.dart.org/prod/docs/default-source/about-dart/2025-09-09-dart-special-board-of-directors-agenda-packet.pdf?sfvrsn=ff387fc2_1) | The group's share of the change in trips, and its share of residents | 5 points | 25% of route miles, 5 minutes of peak frequency, or a new route |
| [Seattle region, 2026](https://www.soundtransit.org/system-expansion/planning-future-service/2026-service-plan/draft-title-vi-analysis) | The group's share of affected residents, and its usual share | 0 points | More than 25% of revenue hours |
| [Connecticut, 2025](https://portal.ct.gov/dot/-/media/dot/public-transportation/proposed-transit-changes/ctdot-2025-bus-service-equity-analysis-final-report.pdf) | The group's share near each route, and its share of residents | 15 points | 20% of route length, one hour of service, or double the headway |
| [Atlanta commuter buses, 2026 draft](https://atltransit.ga.gov/wp-content/uploads/2026/08/2026.08.26_GTEA-Title-VI-Program__DRAFT.pdf) | The group's share of affected riders, and its share of all riders | 15 points for minority riders, 3 for low-income riders | |
| [Minneapolis, 2025](https://www.metrotransit.org/media/qh1fktns/2025_nn_title-vi_service_equity_analysis.pdf) | The average change in trips near each resident, for the group and for everyone else | A ratio of 0.90 | |

These policies use two kinds of test. Some compare two shares and set a limit in percentage points. Others compare two rates of change and set a limit as a ratio.

## Why the app shows both measures

The two tests can give different answers for the same change. We compared Pittsburgh's timetables from April 2019 and April 2026. There were 14,104 census blocks near transit. We used the method described below, except that we also counted the last stop of each trip.

| | Minority residents | Other residents |
|---|---:|---:|
| Share of residents near transit | 30.0% | 70.0% |
| Share of trips before | 35.6% | 64.4% |
| Share of trips lost | 35.5% | 64.5% |
| Share of residents who lost any trips | 30.1% | 69.9% |
| Weekly trips near each resident, before | 1,861 | 1,444 |
| Weekly trips near each resident, after | 1,619 | 1,258 |
| Change | −13.0% | −12.8% |
| Average change for each block, as Minneapolis measures it | −9.0% | −11.8% |

- **Share of trips lost.** Minority residents are 30.0% of residents but had 35.5% of the lost trips. The difference is **5.5 points**. This is over a 5-point limit and within a 15-point limit.
- **Change in trips.** Both groups lost almost the same percentage of their trips. The ratio is **0.98**. This is within a limit of 0.90.

Both results are correct. Minority residents had more trips to begin with, so an equal cut everywhere takes more trips from them. The app also shows each group's share of trips before the change, because that figure explains the difference.

Some agencies count affected residents instead of trips. That does not work well for a full network redesign, because nearly everyone is affected in some way.

The app does not count the last stop of a trip. With that rule, the difference is **5.2 points** and the ratio is **0.97**. We calculated both figures separately outside the app and got the same answers.

## How it is calculated

1. **Find who is near a stop.** The app uses the walking distances in your project. The usual distances are a quarter mile for bus and a half mile for rail. They can be measured in a straight line or along streets.
2. **Count the trips near each census block.** The app counts the trips in one week: five weekdays, a Saturday and a Sunday. A trip counts once for a block, even if it serves several stops nearby. The last stop of a trip does not count, because no one can board there.
3. **Find the change.** For each block, the app takes the trips after the change and subtracts the trips before. All routes are counted together. If a bus moves one street over, residents who can still walk to it have not lost any service.
4. **Estimate the residents in each group.** The app multiplies the residents of each block by the group's share of its census area. "Minority" means everyone except non-Hispanic white residents. "Low-income" follows your project's setting. It can mean below the poverty line, or below twice the poverty line. The share is out of all residents of the census area, as in Area Profile. The survey does not rate everyone: it leaves out people in dormitories, for example. The app counts them as residents who are not low-income.
5. **Compare residents near transit.** The comparison includes everyone who lives near the existing network or the proposed network.
6. **Report the results for each group.** The app shows the group's share of residents, of trips before the change, of trips lost and of trips gained. It also shows the trips near each resident before and after, and the percentage change.
7. **Test the result against your limit.** You choose one kind of limit.
   - *Points.* A loss is over the limit when the group's share of lost trips is higher than its share of residents by more than the limit. A gain is over the limit when the group's share of added trips is lower than its share of residents by more than the limit.
   - *Ratio.* For a loss, the app divides the other residents' change by the group's change. For a gain, it divides the group's change by the other residents' change. A ratio below 1 means that the group does worse. The result is over the limit when the ratio is lower than the limit. It is also over the limit when the group loses service while others gain.
8. **Mark the major changes.** The table marks routes that are new, discontinued, or changed by at least 25% in route miles or revenue hours. You can edit the percentages, add a test for hours of service, or turn off any test. Hours of service are the weekday span of a route, from the start of its first trip to the end of its last trip. This does not affect the shares, which always include the whole change.
9. **Look at groups too.** Several routes can replace one, or one can replace several, under **Replaces** in a route's details. The table then has a row for the group, above the rows of its routes. The miles and revenue hours of the group are added up, and its span is from the start of the first trip of any route to the end of the last. A group is a major change when these totals change by the percentages in Settings. The rows of the single routes stay, because your policy may define a major change route by route. In them, only the first old and the first new route are paired. The others count as new or discontinued.

If you look at only one network, the app shows the trips near each resident for each group, and the ratio between them.

### Example

There are two census blocks with 100 residents each.

| | Minority residents | Trips a week before | Trips a week after |
|---|---:|---:|---:|
| Block 1 | 80 | 100 | 80 |
| Block 2 | 20 | 50 | 40 |

**Share of trips lost.** Minority residents are 50% of all residents. Their share of the lost trips is (80 × 20 + 20 × 10) ÷ (100 × 20 + 100 × 10) = **60%**. That is 10 points more than their share of residents.

**Change in trips.** Before the change, there were (80 × 100 + 20 × 50) ÷ 100 = 90 trips a week near each minority resident. Afterward there were 72. For other residents, the figure went from 60 to 48. Both groups lost 20%, so the ratio is **1.00**.

## Words used in the app

The app says **Service equity**, **Minority residents**, **Low-income residents**, **Over limit** and **Within limit**.

It does not say "disparate impact," "disproportionate burden," "violation" or "Title VI." Only a board can make those findings under a specific rule, and the federal rule has changed.

## What is different from version 2

| Version 2 | Version 3 | Reason |
|---|---|---|
| You drew or picked the affected area by hand. The limit was 15 points | The app finds the affected area from the two networks. You set the limit | The choice of area could decide the result |
| It compared census areas with above-average minority populations to all other areas. In its test case, this gave 4.0 and 26.0 trips for each 1,000 residents, a ratio of 0.15 | Each resident counts in their own group. The same test case gives 3.1 and 12.1 trips near each resident, a ratio of 0.26 | If an area was just over the average, version 2 counted everyone in it as minority |
| For low-income residents, the same test case gave ratios of 6.50 (below the poverty line) and 0.15 (below twice the poverty line) | 1.59 and 0.45 | The same reason |
| The ratio limit was 0.80 | You set the limit | Agencies use different limits |

In all three test cases, version 3 finds the same direction of effect as version 2. The differences between groups are smaller. We worked out the new figures by hand from the same test cases, and the app is tested against them.

## Limits of this method

- Census figures are estimates with a margin of error. If a result is within a point or two of the limit, it could go either way.
- Every trip counts the same, wherever it goes. To see which places people can get to, compare the two networks with the Travelshed analysis.
- The method counts residents. If your policy is based on riders, you need the shares from your own rider survey.
