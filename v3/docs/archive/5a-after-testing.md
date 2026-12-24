# Phase 5a: after the lead's first test

> Record of a finished phase, not a current rule. The [archive](README.md) says what changed afterward and where each part is now.

**Status:** approved by the lead and built on 2026-12-22. What turned out differently is in the [progress log](progress-log.md).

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
9. **Several points or stops selected** show one area and one set of figures, with nobody counted twice. Area profile in phase 6 does the same for any mix of drawings.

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

### Census areas that are only partly inside
Keep what is built: one choice for the whole project, **Partly inside**, already set to **By residents**. It counts the 2020 census blocks inside, so it follows where homes are. 2.x asks again in six tools.

Tested on 2026-12-22 with 2020 residents within half a mile, straight line. The true figure lies between the blocks fully inside and those plus the blocks the edge cuts.

| Place | Known range | By residents | By land area | Counted whole |
|---|---|---|---|---|
| Capitol Hill | 13,299 to 19,548 | 15,927 | 17,371 | 32,387 |
| Union Station | 11,143 to 17,682 | 14,090 | 13,848 | 19,383 |
| Edgewater | 3,163 to 5,740 | 4,204 | 4,640 | 11,382 |
| Boulder | 4,209 to 8,933 | 6,679 | 6,484 | 20,593 |
| Highlands Ranch | 1,986 to 6,009 | 3,947 | 2,923 | 10,307 |
| Southlands | 1,346 to 4,424 | 3,078 | 2,614 | 13,159 |
| Lone Tree | 1,964 to 6,024 | 3,013 | 2,810 | 11,512 |
| Superior | 2,693 to 7,716 | 5,494 | 4,216 | 14,051 |
| Bennett | 1,116 to 2,096 | 1,428 | 252 | 2,582 |
| Strasburg | 600 to 2,060 | 1,112 | 412 | 4,339 |
| Byers | 343 to 990 | 387 | 140 | 3,590 |
| Limon | 1,014 to 1,674 | 1,240 | 131 | 3,495 |
| Fairplay | 386 to 843 | 644 | 20 | 2,770 |
| Deer Trail | 461 to 1,047 | 581 | 5 | 2,682 |
| **Within range** | | **14 of 14** | **8 of 14** | **0 of 14** |

- Splitting the blocks on the edge by land was tried as well. It also lands in range every time and is no clear gain, so it is not worth the larger download.
- The other two choices stay for matching a report made that way.
- **Sources** names the choice in use, and selecting it there opens the setting. That is how it is found.
- Known limits: homes built since 2020 are not where the blocks say, and everyone in a block group is taken to share its incomes and car ownership.

### The project's name is on the left and its panel on the right
The panel does two jobs, so split it:
- **The name** opens a menu right under itself: Rename, New, Open, and the other projects.
- **Settings,** a button at the right of the header, opens the right panel with Near, Walking, Census and Cost.

## Streets: a sturdier source

Read streets from Overture Maps' ready-made files, and keep Overpass as the fallback.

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

Settled while building:
- Only the two newest releases were there, so the app looks up the current one.
- The map tiles drop about half of the street corners where streets meet, which would leave streets apart. The file's own layer of junctions puts them back.
- Streets are cut at the edges of map squares and joined again by their OpenStreetMap number.
- `foot=no` and similar rules survive.
- The nine recorded walks agree within 0.5% from both sources, except one that our older sample does not reach far enough to cover.
