# Consultant studies

The lead asked for a review of recent planning studies by six consulting firms, to find methods the tool could adapt. Smaller models (S and I) read 20 projects; P checked every figure below against the documents. Pages are PDF pages.

**Status:** a review of 2026-12-23. Ideas 1 to 7 are built, in phases 8a, 9 and 10. Idea 8 [waits](../status.md#ideas-for-later). "Route scores" below became Route reach later that day.

## Ideas to adapt

| # | Idea | How the studies do it | v3 has | To build | Phase |
|---|---|---|---|---|---|
| 1 | Underserved places | A target headway for each mix of residents and jobs per acre, against the headway that runs in the peak and at midday. Flagged when at least 50% below target ([WMATA][mkt] p. 14–16, [Northern Virginia][nvtc] p. 75) | Supported frequency; Not near transit | Demand map: Everywhere, Not near transit, Underserved. Route scores: the frequency a transit route's demand supports, beside the one it runs | 8a |
| 2 | One color scale for frequency | Transit routes colored by weekday midday frequency, shared streets by the combined frequency, the same colors in every map and chart ([Louisville][tarc1] p. 34, 38) | Hours chart shaded by frequency | Color transit routes by route or frequency. Same colors in Coverage and the hours chart | 8a |
| 3 | People near transit, by frequency | Share within half a mile by the best midday frequency, as one bar for each group and network ([Louisville][tarc2] p. 20) | Residents and jobs: frequent, less often, not near | More classes, and rows for low-income residents, households without a vehicle and others | 8a |
| 4 | Service standards | Minimum hours and frequency by class ([WMATA][app] p. 8–13). Riders per hour: 25 frequent, 15 local, 8 community ([Raleigh draft][wake] p. 22), or review below two thirds of the class average ([Columbus][cota] p. 232) | The figures, without anything to hold them against | A table of standards by class, misses marked in the transit routes table | 8a |
| 5 | Riders against frequency | Boardings per service hour against midday frequency, a dot for each route ([Louisville][tarc1] p. 42) | Riders per hour in a table | The chart, where there are counts | 8a |
| 6 | What a new network changes | Change in jobs the average resident can reach, by group ([Des Moines][dart] p. 36); a dot map for every 50 residents ([Atlanta][marta] p. 149); change in daily trips by street ([Melbourne][melb] p. 51) | Jobs in reach for one network | The main results of Compare | 9 |
| 7 | Route profile | One page: hours, frequency, rank among all routes, riders by trip and stop ([Columbus][cota] p. 55) | The figures, in several panels | One-page PDF of a transit route | 10 |
| 8 | Transit against driving | Door-to-door transit time over driving time ([WMATA][mkt] p. 17) | Transit times | Waits for driving times that know congestion | Later |

Counting transfers in Route scores was also proposed for 8a, and dropped. The score no longer depends on timetables ([why](../archive/8a-after-studies.md#the-route-score-without-the-timetable)).

**Our density limits stay.** WMATA's targets ask for less density than ours. At about 16 residents per acre (6 or 7 homes) it aims for every 15 minutes, and ours gives every 30.

WMATA's targets, in minutes:

| Residents per acre | 0–2 jobs | 2–4 | 4–8 | 8–16 | 16–24 | Over 24 |
|---|---|---|---|---|---|---|
| 0–3 | 60 or on demand | 30 | 20 | 15 | 12 | 10 |
| 3–8 | 30 | 30 | 20 | 15 | 12 | 10 |
| 8–15 | 20 | 20 | 20 | 15 | 12 | 10 |
| 15–25 | 15 | 15 | 15 | 15 | 12 | 10 |
| 25–35 | 12 | 12 | 12 | 12 | 12 | 10 |
| Over 35 | 10 | 10 | 10 | 10 | 10 | 10 |

## Not to copy

- **Points added up across criteria.** In one study the text describes weights and the totals are plain sums; in another the chapter and its appendix give different totals.
- **Letter grades averaged into one.** Four As and an E make a B ([WMATA][app] p. 39).
- **Phone location data.** Bought. Census commutes are the free stand-in, for work trips only.
- **Peer agency tables.** Not from a map or a timetable.

## What our methods already match

- **Demand score.** Nelson\Nygaard's market analysis for the Raleigh area multiplies residents by how much more each group rides (12.1 without a vehicle, 0.8 with one, 0.2 with two or more) and counts a job as 1.7 to 2.5 residents. Ours adjusts by vehicles, by region, and counts a job as 2.
- **Jobs in reach.** Jarrett Walker + Associates assume a wait of half the headway at noon. Ours reads the timetable at every departure.

## House styles

| Firm | Judges by | Signature display | Evidence |
|---|---|---|---|
| Jarrett Walker + Associates | Words and trade-offs, never scores | Maps, hourly charts and bars in one frequency color scale | 3 agencies |
| Nelson\Nygaard | Rank among routes, minimums by class | Density and demand maps, sorted bars, route profiles | 4 projects |
| Kimley-Horn | Five classes, points, letter grades | Propensity maps under routes drawn by frequency | 4 projects |
| HDR | Standards, then a stated recommendation | Standards tables, filled and empty circles | 3 unlike projects |
| WSP | −3 to +3 with a written reason each | Change maps, option tables | 3 unlike projects |
| AECOM | Points and rank | Metric, value and score beside short text | 3 projects, no network study |

## Not read

Rhode Island's 2025 efficiency study (WSP), Lee County, Florida's 2026 transit plan (Kimley-Horn) and Westchester County's 2023 plan refused automated downloads. HDR's analysis for Okaloosa County, Florida was not found.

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
