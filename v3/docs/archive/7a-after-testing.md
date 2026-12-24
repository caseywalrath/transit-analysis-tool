# Phase 7a: after the lead's second test

> Record of a finished phase, not a current rule. The [archive](README.md) says what changed afterward and where each part is now.

**Status:** the changes are built, 2026-12-23. The four ideas at the end were approved the same day (G4a) and built in phase 8.

The lead tested phases 6 and 7 on the preview with the timetables of two large agencies. Area profile is well liked, and costs from timetables are in the right range.

## Changed

| Note | What was done |
|---|---|
| Morning hours missing in one agency's chart | Its file writes early times with a space in front (` 4:15:00`). They were read as no time at all, and trips dropped without a word. Fixed, and a feed now says when it has times that cannot be read. **2.x has the same fault** (`parseTime` in `js/core/gtfs-schedule.js`), left alone under L13 |
| The toolbar jumps when details open | It keeps its place in the middle of the map that is left when they are open |
| Turning and tilting the map | Hold the right button and drag, or two fingers. **North up** shows only while turned or tilted |
| Exported image | Sources in small print along the bottom edge, with the scale and a north arrow at the left |
| Ctrl+click to unselect | It did on the map and in the list, and is now tested |
| A feed's transit routes in the list | A feed opens like a group. Its transit routes can be selected, hidden and searched for there, and no longer fill the details |
| The Table is hard to find | A bar at the bottom always shows it, with its tabs |
| Filter the table | A Filter button puts a field under each column. In a list of transit routes, 200 finds those served by 200 and not 1200. Numbers take `<` and `>` |
| Names of results | "Route 200 Coverage", "Routes 15, 40 Area Profile", "3 Stops Reach". The name follows the inputs until it is changed by hand |
| Along the whole line, not only at stops | **From** in Area profile: Stops or Whole line, for drawn transit routes and those in feeds |
| Typing distances | A slider beside the number, which still takes values beyond its ends |
| Answers come before the distance is set | A new result starts with the distances and times of the last one of its kind |
| Transfers | One selected stop is enough. Stops up to 660 feet away count as the same place |
| How reach by transit is worked out | Listed in Method: walk, wait, ride, walk, the middle of all departures in the period, at most two transfers |

## Left as it is

- **Select** stays in the toolbar. It is how to leave another tool without the keyboard.
- **Reach by transit without a feed** already works: a drawn transit route with stops and a schedule is enough.

## Raised by the lead, with a recommendation

### More census figures in Area profile: seven
All are published for block groups, checked for one county on 2026-12-23, so they need no new method. In order of use to a transit plan:

| Figure | Theme | Table | Why |
|---|---|---|---|
| One vehicle | Vehicles | B25044 | Beside No vehicle: households where someone may go without |
| Leaves for work before 6 AM | Commuting | B08302 | Whether early trips have riders |
| Commute of 45 minutes or more | Commuting | B08303 | Where faster trips matter |
| Age 18 to 24 | Age | B01001 | Rides more than most. The table is already loaded |
| Apartments, five or more homes | Housing | B25024 | Density that supports frequency |
| Single parents | Households | B11003 | Equity |
| No internet at home | Households | B28002 | Who cannot use an app to plan or pay |

Vehicles against workers (B08203) is only published for tracts, so One vehicle stands in for it. From the jobs data already in use: **low-wage jobs** and **jobs in retail, health and education**, which tell all-day demand from office commuting. That needs the yearly jobs file to carry a few more columns.

### Travel times: yes, as one new analysis in phase 8
- **Between places:** choose points or stops, get a table of minutes from each to each, with walk, wait and ride apart. The router that Reach uses already answers this.
- **For a region:** hexagons colored by minutes to a chosen place, or by the jobs reachable in 45 minutes. It shares the hexagons of the Demand map (G5). Timed on 2026-12-23: half-mile zones with a stop, every departure from 7 to 8 AM, take about half a minute for one large agency (986 zones) and 1.3 minutes for another (1,273 zones).
- Compare in phase 9 can then show which hexagons a proposal makes faster, which is stronger than any single figure.
- Name: **Travel times**, under "Where to run".

### Timetables by themselves: nearly
The Mobility Database is a public catalog of agencies' feeds. It lists 845 current ones in the United States, 753 with the area they cover, and lets a web page read both the catalog and its copies of the files.
- **Recommended:** Add offers the agencies in view, and picking one adds its timetable. No search for a file.
- **Not** loaded without asking, as census figures are. Several agencies overlap almost everywhere (intercity coaches, airport vans), files run to 20 MB, and the date matters.
- **Its copies can be old.** One agency's was from six months before, while the agency's own was current. So the dates a timetable covers must show before adding, and dropping a file stays. The agency's own site does not let a web page read from it.
- Only 128 of the 845 list a license. Check the catalog's own terms before building.

### More sliders
Built for distances, frequency and stop spacing. Costs, speeds and times of day stay as numbers, since people have an exact value in mind.
