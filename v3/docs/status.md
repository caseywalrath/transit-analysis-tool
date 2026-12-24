# Status

What is unfinished, waiting or untested. Last checked 2026-12-24.

**Built and published at `/v3/`:** everything that was planned, phases 0 to 11 ([list](archive/README.md)). The version is still `3.0.0-alpha.1`, and no release has been made on GitHub.

## Waiting for the lead

| What | When |
|---|---|
| Gate G8: 3.0 at the main address, then release `3.0.0` ([plan](plans/switch-to-main-address.md)) | After a real project has been finished in 3.0 |
| Whether the lead's work counts as non-commercial, which CARTO's free base maps require. If not, start with a base map that needs no key (`src/baseMaps.ts`) | Before 3.0.0 |

## FTA Small Starts

Waits for final guidance (L6). On October 1, 2026, FTA proposed new Capital Investment Grants guidance, with one cost-effectiveness measure for all project types and changed land use scoring ([notice 2026-20179](https://www.govinfo.gov/content/pkg/FR-2026-10-01/pdf/2026-20179.pdf)). It was not final on 2026-12-23. Check the [program's page](https://www.transit.dot.gov/CIG) before starting. Area profile already has the station-area figures it would need.

## Not tested

| What | Why it matters |
|---|---|
| Safari and Firefox, the costing link above all | Tests run in Chromium only |
| Real printers | PDFs were made in the test browser |
| Touch on a real tablet: drawing, and turning the map with two fingers | Tried with an emulated one only |
| 2.x sessions from real work | The saved samples were made by driving 2.x |
| A regional agency's own forecast file | Tests use made-up zones |
| Feeds larger than 25 MB | |
| Two tabs of a linked project open in both apps for a long time | |

There is no scheduled check that the outside sources still answer as expected. When one changes its answers, the first sign is a warning in the app.

## Known limits of the methods

- **Ridership** of a new transit route follows its frequency too strongly. Do not use it to choose between frequencies ([why](methods/ridership.md#frequency-of-a-new-transit-route)).
- **Service equity:** the federal rules were last checked on 2026-12-23. Check them again before each release ([position](methods/service-equity.md#where-the-federal-rules-stand)).
- **Route reach** leaves out transfers, so a transit route that feeds rail looks weak.
- **Residents** are placed by the 2020 census, so homes built since then are missing from their block.

## Risks to keep in mind

| Risk | What limits it |
|---|---|
| Overture changes or stops publishing its street file | Overpass answers instead, and a straight line is the default |
| The jobs data grow old | The year shows in Method. A workflow copies them every January |
| Someone uses 2.x's cost of a two-way line, which is half (2.x stays as it is, L13) | Use 3.0 for costs, or draw both directions in 2.x |
| Browser storage is cleared | The "Not saved" warning, and project files |
| One of the two linked apps is published with a newer record than the other reads | Every record has a version. The app that reads is published first |

## Ideas for later

None is promised. Ask before building one.

| Idea | Why it waits |
|---|---|
| Transit time against driving time | Needs driving times that know congestion |
| A rate per hour for each mode | Likely the next number to become adjustable ([adjusting](adjusting.md#fixed-and-why)) |
| Riders by transit route and hour | Few agencies share it in one form |
| Share of groceries, clinics and schools near transit | Places are layers already, so little is missing |
| Hexagons filled by address | Better than 2020 blocks where homes are new. Overture publishes addresses |
| On-time share on route sheets | A figure to copy in, nothing to work out |
| Sidewalk gaps along a transit route | Left out so far, though studies name them often |
| Street corners per square mile | Needs every street of a county |
| Drawing that follows a feed's own paths | |
| One table of every option of a linked project | Each project compares two, and so does the costing tool |
