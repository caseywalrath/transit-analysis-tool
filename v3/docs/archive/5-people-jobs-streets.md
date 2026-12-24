# Phase 5: people, jobs, streets

> Record of a finished phase, not a current rule. The [archive](README.md) says what changed afterward and where each part is now.

**Afterward you can:** select a site and see who lives and works near it, measured in a straight line, along streets or in minutes of walking; close a stretch of street; draw a walk link the street map is missing; and add the outline of a city or county.

**Status:** built 2026-12-22.

## Choices

### Near
1. **One row says how far:** an amount and how it is measured, "mi straight", "mi walking" or "min walking". Changing the measure keeps the distance. Limits are 10 miles straight, 3 miles walking and 60 minutes.
2. **A site follows the project's distance** until it is given its own, and follows it again once the two match.
3. **Selecting a site shows its area on the map** with the streets that can be walked, and Residents, Jobs and Area beside it. They follow the site as it is dragged. Nothing is saved but the settings.
4. **Waiting at crossings counts only when walking is timed.** A distance is only a distance.
5. **Project settings show only while they change something:** Near and Census once there is a site, Walking once a site is measured along streets.
6. **Closing a stretch of street:** right-click one of the streets drawn around a site. Nobody walks along it, but it can be crossed. The same menu opens it again. It belongs to the project.
7. **Walk link** is a switch on a plain line, shown while a distance follows streets.

### Counting
8. **Residents** come from the Census Bureau's five-year survey, shared out by where people lived in 2020, block by block. By land area and counted whole are the other choices, as in the current app.
9. **Jobs** are counted by whole block, from a copy this site keeps of the Census Bureau's jobs data.
10. **A figure that could not be downloaded is left out,** with a warning and Retry. It is never shown as zero or as part of a total. States whose jobs are from different years get a warning.
11. **No street nearby:** the straight line is used, and it says so. Streets that could not be downloaded leave the area out.

### Outlines
12. **A city or county found by search has an Add boundary button.** It becomes a polygon feature with that name.

## Different from the current app

| | Current app | Version 3 | Why |
|---|---|---|---|
| Areas | 0.22% too large | Right | It measured lengths and areas with two sizes of the Earth |
| Crossing delay where only paths meet | Added | Not added | There is no street to cross |
| Jobs | Download a file, then load it | Loaded when needed | |
| Streets | Download for the view first | Loaded when needed, in map squares, kept 30 days | |

## How it was checked
- `test/fixtures/near/` holds the streets and census of a mile of central Denver and what the current app answers for them: nine walks, circles, residents counted three ways at two levels, and jobs. `record.mjs` runs the current app's own files to make them.
- Version 3 reaches the same street corners in every walk, at distances within an inch. Residents and jobs in the same area match. Walking areas are within 1%, because the outline is traced on a different grid.
- With live census data, a quarter mile around the Colorado capitol gives the recorded figure.

## Files

| File | Holds | Class |
|---|---|---|
| `src/engines/streets.ts` | The street network and walking through it | P |
| `src/engines/walkShape.ts` | The outline of what can be reached | P |
| `src/engines/near.ts`, `src/engines/people.ts` | Areas within a walk; who and what is inside | P |
| `src/data/squares.ts`, `src/data/cache.ts` | Downloads by map square, and keeping them | P |
| `src/data/overpass.ts`, `src/data/streetMap.ts` | Streets from OpenStreetMap | P |
| `src/data/census.ts`, `src/data/jobs.ts`, `src/data/boundaries.ts` | The Census Bureau's areas, residents, jobs and outlines | P |
| `src/data/near.ts` | The two worker jobs: `findWalkArea` and `countIn` | P |
| `src/project/near.ts`, `src/nearby.ts` | The distance settings; the selected site's figures | P |
| `src/ui/details/NearSection.tsx`, `src/ui/details/StudySections.tsx` | The rows | P |
| `tools/jobs.mjs`, `.github/workflows/jobs-data.yml` | The copy of the jobs data | P |

## Worth knowing
- **The jobs copy** is made by `.github/workflows/jobs-data.yml`: when it first reaches `main`, every January, and whenever someone starts it from the Actions tab. It saves to a branch named `data`, which holds one commit and nothing else, then publishes the site. Until it has run, Jobs shows a warning.
- For jobs in a local preview: `node tools/jobs.mjs data/jobs co`.
- Downloads are kept in a database of their own. When the browser runs out of room it is emptied, so a project is never lost for the sake of a download.
- Streets under a drawn line still come from OSRM. Phase 6 may use the kept ones where there are any.
- The survey counts Connecticut by planning region and the 2020 census by county, so its residents are matched by tract number for the whole state.
