# Consultant studies

The project lead asked for a review of recent planning studies by six consulting firms. The goal was to find methods that this tool could adapt. We read 20 projects on December 23, 2026. We then checked every figure below against the original documents. Page numbers are the page numbers of the PDF files.

**Status:** Ideas 1 to 7 have been built. Idea 8 is [waiting](../status.md#ideas-for-later). This page mentions "Route scores," which later became Route Access.

## Ideas to adapt

| # | Idea | How the studies do it | What version 3 had at the time | What we planned to build | Phase |
|---|---|---|---|---|---|
| 1 | Underserved places | They set a target headway for each combination of residents and jobs per acre. They compare it with the actual headway at peak and midday. An area is flagged if it falls short of the target by at least 50% ([WMATA][mkt] p. 14–16, [Northern Virginia][nvtc] p. 75) | Supported frequency, and Not near transit | Three choices in the Demand map: Everywhere, Not near transit and Underserved. In Route scores, show the frequency that demand would support next to the actual frequency | 8a |
| 2 | One color scale for frequency | Routes are colored by weekday midday frequency. Streets with several routes use the combined frequency. Every map and chart uses the same colors ([Louisville][tarc1] p. 34, 38) | An hours chart shaded by frequency | Color routes by route or by frequency. Use the same colors in Coverage and the hours chart | 8a |
| 3 | People near transit, by frequency | One bar for each group and network shows the share of people within half a mile, by the best midday frequency ([Louisville][tarc2] p. 20) | Residents and jobs in three classes: frequent, less often and not near | More classes. Rows for low-income residents, households without a vehicle and others | 8a |
| 4 | Service standards | Each class of route has minimum hours and frequency ([WMATA][app] p. 8–13). Some set riders per hour: 25 for frequent routes, 15 for local and 8 for community ([Raleigh draft][wake] p. 22). Another reviews routes that are below two thirds of their class average ([Columbus][cota] p. 232) | The figures, but no standards to compare them with | A table of standards by class. The table of routes marks the ones that fall short | 8a |
| 5 | Riders against frequency | A chart shows boardings per service hour against midday frequency, with a dot for each route ([Louisville][tarc1] p. 42) | Riders per hour in a table | The same chart, for routes that have counts | 8a |
| 6 | What a new network changes | The change in jobs that the average resident can reach, by group ([Des Moines][dart] p. 36). A map with a dot for every 50 residents ([Atlanta][marta] p. 149). The change in daily trips on each street ([Melbourne][melb] p. 51) | Jobs within reach, for one network | The main results of Compare | 9 |
| 7 | Route profile | One page has the hours, frequency, rank among all routes, and riders by trip and stop ([Columbus][cota] p. 55) | The figures, in several panels | A one-page PDF for each route | 10 |
| 8 | Transit compared with driving | Door-to-door transit time is divided by driving time ([WMATA][mkt] p. 17) | Transit times | Nothing yet. This needs driving times that include congestion | Later |

We also considered counting transfers in Route scores for phase 8a. We dropped the idea because the score no longer depends on timetables ([reasons](../archive/8a-after-studies.md#the-route-score-without-the-timetable)).

**We kept our own density limits.** WMATA's targets call for more service at lower densities than ours do. For example, take an area with about 16 residents per acre, which is 6 or 7 homes. WMATA aims for service every 15 minutes there. Our limits support service every 30 minutes.

These are WMATA's targets, in minutes between trips:

| Residents per acre | 0–2 jobs | 2–4 | 4–8 | 8–16 | 16–24 | Over 24 |
|---|---|---|---|---|---|---|
| 0–3 | 60 or on demand | 30 | 20 | 15 | 12 | 10 |
| 3–8 | 30 | 30 | 20 | 15 | 12 | 10 |
| 8–15 | 20 | 20 | 20 | 15 | 12 | 10 |
| 15–25 | 15 | 15 | 15 | 15 | 12 | 10 |
| 25–35 | 12 | 12 | 12 | 12 | 12 | 10 |
| Over 35 | 10 | 10 | 10 | 10 | 10 | 10 |

## Practices to avoid

- **Adding up points from different criteria.** In one study, the text describes weights but the totals are simple sums. In another, the chapter and its appendix give different totals.
- **Averaging letter grades into one grade.** In one study, four As and an E become a B ([WMATA][app] p. 39).
- **Phone location data.** These have to be bought. Census commute data are free, but they only cover trips to work.
- **Tables that compare peer agencies.** The data for these do not come from a map or a timetable.

## Where our methods already match

- **Demand.** Nelson\Nygaard's market analysis for the Raleigh area adjusts residents by how much each group rides transit. The factor is 12.1 for people without a vehicle, 0.8 with one vehicle, and 0.2 with two or more. It counts each job as 1.7 to 2.5 residents. Our method also adjusts for vehicles, with different values by region. It counts a job as 2 residents.
- **Jobs within reach.** Jarrett Walker + Associates assume that the wait is half of the midday headway. Our method reads the timetable for every departure.

## How each firm works

| Firm | How it judges service | Typical display | What we read |
|---|---|---|---|
| Jarrett Walker + Associates | Describes trade-offs in words. Never uses scores | Maps, hourly charts and bars that all use one color scale for frequency | 3 agencies |
| Nelson\Nygaard | Ranks routes, and sets minimums by class | Density and demand maps, sorted bars, route profiles | 4 projects |
| Kimley-Horn | Uses five classes, points and letter grades | Propensity maps with routes drawn by frequency | 4 projects |
| HDR | Compares with standards, then makes a recommendation | Tables of standards, with filled and empty circles | 3 projects of different types |
| WSP | Scores each item from −3 to +3 and gives a written reason | Maps of change, and tables of options | 3 projects of different types |
| AECOM | Uses points and ranks | A metric, value and score next to a short text | 3 projects. None was a network study |

## What we could not read

Three studies blocked automatic downloads. They are Rhode Island's 2025 efficiency study (WSP), the 2026 transit plan for Lee County, Florida (Kimley-Horn), and Westchester County's 2023 plan. We could not find HDR's analysis for Okaloosa County, Florida.

[mkt]: https://www.wmata.com/content/dam/wmata-com/migrated-assets/initiatives/plans/better-bus/upload/bbnr_marketassessment_final_012423.pdf
[app]: https://www.wmata.com/content/dam/wmata-com/migrated-assets/initiatives/plans/better-bus/upload/bbnr_existingconditions_appendix_073123.pdf
[nvtc]: https://novatransit.org/uploads/studiesarchive/2024NVTC_RegBusTrtAnlys_FinalReport.pdf
[tarc1]: https://www.ridetarc.org/wp-content/uploads/2024/07/TARC-2025-Vol-1-Existing-Conditions-Report-20240705-High-Quality-1.pdf
[tarc2]: https://ridetarc.org/wp-content/uploads/2024/07/TARC-2025-Vol-2-Network-Concepts-Report-20240729-High-Quality.pdf
[wake]: https://nmcdn.io/e186d21f8c7946a19faed23c3da2f0da/8bfec28a290449a7b10eb1fee3a0e264/files/TPAC/TPAC-Meeting-Files/2023/12-13.23%20tpac/B-Service-Standards--amp-Performance-Guidelines.pdf
[cota]: https://cotasrtp.com/documents/COTA_SRTP_Final_Appendices_October2023.pdf
[dart]: https://d3kezc94ztul02.cloudfront.net/wp-content/uploads/2026/05/28113648/DART-Final-Network-Report_20260212.pdf
[marta]: https://itsmarta.com/uploadedFiles/DraftPlanReport_June2024.pdf
[melb]: https://assets.infrastructurevictoria.com.au/assets/Resources/05_WSP-for-Infrastructure-Victoria_Better-buses-for-Melbourne-Strategic-modelling-Scenario-report-Nov-2023.pdf
