# Phase 5a: after the lead's first test

**Status:** the fixes are agreed; the sections marked as recommendations wait for the lead. Written 2026-12-22, not built. Do this before phase 6.

The lead tested phases 4 and 5 on the preview. Walking areas, residents, jobs, closed streets, city outlines and project files all worked. Costs are in the right range and will be compared with the lead's own schedule-based costing tool later. The navy look is approved (G1).

## To fix

1. **An area too small to see.** At the opening zoom, half a mile is smaller than the site's marker. Move the map in when the area would be hidden.
2. **Clicking inside a site's area closes it.** The area should act as part of its site: a click inside keeps the site selected.
3. **Reached streets are too faint.** They are drawn at 35% strength. The current app uses 85%, and the lead did not notice ours were there.
4. **Searching for a place needs Enter, and nothing shows that.** Offer "Search places" as a row below what matches in the project.
5. **Add boundary is an icon without a visible name.**
6. **An added outline can end up behind the details panel.** Fit the map to the part that is not covered.
7. **A city's outline is hidden by its own corner handles.** Show them only once they are far enough apart to use.

## To add

8. **Points and stops both show what is near them,** stops with the bus and rail distances the project already saves. See Site below.
9. **Several points or stops selected** show one area and one set of figures, with nobody counted twice. `findWalkArea` already takes several places. Area profile in phase 6 does the same for any mix of drawings.

## Raised by the lead, with a recommendation

### Is Site worth having? No
All that sets a site apart is its figures and its ring. The lead looked for them on ordinary points twice.
- The Point tool offers **Point** and **Stop** (changes L16). A stop stays separate because it joins transit routes.
- Any selected point shows its Near section and area. Settings for Near and Census show once there is a point.
- In phase 6, Reach starts from the points or stops chosen for it, not from a type.
- Saved projects open with their sites as points that keep their distance, color and ring. This needs a migration, and the version 1 test file must still open.

### Where the figures come from
No sentences in the panel, only values:
- **Residents show their margin of error,** as in "3,790 ± 410". The survey publishes one for every area (`B01003_001M`). In Denver the middle one is 14% of the count for tracts and 32% for block groups. For several areas it is the square root of the summed squares, by each area's share.
- **The map's credits name the Census Bureau** while its figures are shown, beside OpenStreetMap and CARTO.
- **Sources,** in the ⋯ menu of a point, lists source, years and areas for each figure, what jobs leave out, and a link to the Census Bureau's own page. Phase 6 uses the same list for a result's Method. The names ACS and LODES may appear there and nowhere else.

### The project's name is on the left and its panel on the right
The panel does two jobs, so split it:
- **The name** opens a menu right under itself: Rename, New, Open, and the other projects.
- **Settings,** a button at the right of the header, opens the right panel with Near, Walking, Census and Cost.

## Streets: a sturdier source

**Recommended, to be confirmed by the lead:** read streets from Overture Maps' ready-made files, and keep Overpass as the fallback.

OpenStreetMap's wiki calls the main Overpass server overloaded and says not to expect high reliability. The second server in `src/data/overpass.ts` had no database on 2026-12-22, so there is no working fallback now.

Overture publishes OpenStreetMap's streets every month as one file on Amazon's storage. A page reads only the parts it needs, so no server has to work out an answer.

Checked on 2026-12-22:

| | |
|---|---|
| Address | `https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/<release>/transportation.pmtiles` |
| Allowed from a web page | Yes, including reading parts of the file |
| Central Denver, same box as `test/fixtures/near/` | 179.7 miles of street and path, against 170.3 in our copy from Overpass. Sidewalks 87.5 against 84.9, alleys and driveways 46.7 against 42.1 |
| Speed | 10 requests, 3.9 MB, 1.7 seconds |
| Holds | Class, junctions (`connectors`), and the OpenStreetMap number of each street (`sources`, `record_id`), which closed streets are saved by |

To settle while building:
- Only the two newest releases were there, so the app has to look up the current one.
- Streets are cut at the edges of map squares and have to be joined again.
- Whether `foot=no` and similar rules survive, since the walking rules use them.
- Compare the nine recorded walks with both sources before switching.
- Credit Overture as well as OpenStreetMap.
