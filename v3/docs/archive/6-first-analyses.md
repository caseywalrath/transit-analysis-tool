# Phase 6: Area profile, Coverage, Reach on foot

> Record of a finished phase, not a current rule. The [archive](README.md) says what changed afterward and where each part is now.

**Afterward you can:** ask who lives and works around anything on the map, what share of a city is near transit, and how far people can walk from a point, and keep the answers in the project.

**Status:** built 2026-12-23. Gate G4 is passed.

## Choices

### Results
1. **Analyze** in the header adds a result about what is selected, or about the most likely thing when nothing is. The same names are in the right-click menu of what they can be about.
2. **A result is a thing in the list,** with a name, an eye, a place in the order, and Duplicate and Delete. Its panel holds its answer and its inputs. There is no Run button.
3. **It keeps up with the project.** Move a stop, change a schedule or a distance, and it is worked out again. Until then the old answer stays, faded, with a dot in the list. Hidden ones wait until they are shown.
4. **It holds only what was chosen in it.** Everything else follows Settings, and Reset goes back to that.
5. **Deleting something takes it out of the results about it.** A result about nothing any more goes too. Undo brings both back.
6. **Look:** a palette, reversed or not, a color for each class, and opacity.
7. **Legend, table, export:** the legend shows visible results and layers only, and is the one in an exported image. The table has a row for each thing with a total that counts nobody twice, and its CSV has the margins of error.
8. **Method** at the bottom of the panel names the datasets, their years and what the settings do not say.

### Area profile
9. **Around** any features and transit routes: polygons as they are, points and stops by their distance, lines along their length, transit routes around their stops.
10. **Choosing a figure colors the map by it.** Counts color it by how many there are per square mile. The map shows whole census areas' figures, however little of one is inside.
11. **The middle income** comes from all households inside, not from averaging census areas' own.

### Coverage
12. **Frequent** means one direction of a pattern runs at least every so many minutes in its best period of the day.
13. **The percentages are of the study area,** or of any other polygon chosen in the result. Without one there are only counts.
14. **A transit route that does not run that day covers nothing.** One without a timetable counts as less often.

### Reach
15. **Up to three times** and any number of points: one area for all of them together, each spot once, and the figures from each in the table. By transit comes with phase 7.

### The lead's notes, built with it
16. **Color panel:** the last swatch opens 50 colors, those already in use, and exact values.
17. **Fill and Border** of polygons are separate. The study area can have a fill too.
18. **A selected label has a frame.** Its sides set where it wraps, its corners its size. Size is a number beside it.
19. **Walking times start at 15 minutes.** Distances already saved stay.
20. **Margins of error** show on hover, and in Sources.

## Different from the current app

| | Current app | Version 3 | Why |
|---|---|---|---|
| Circles around stops | 32 sides | 64 sides | Up to 1% more residents, closer to a true circle |
| Area Analysis variables | Checked one by one before running | All of them, always | |
| Middle income | Averaged over census areas | From all households inside | A middle cannot be averaged |
| Overlapping features | Each by itself | Each, and together without counting twice | |

## How it was checked
- `test/fixtures/denver/` holds a project with transit routes around central Denver, its census data and jobs, and what the current app answers for it. `record.mjs` runs the current app's own files to make them. Coverage, by transit route and in total, gives the same residents and jobs with circles of the same sides.
- Live census data: see the progress log in the [plan](progress-log.md).
- Coverage of 100 stops takes under two seconds once everything is downloaded.
- Each analysis was run with the keyboard only, and results were checked for accessibility in both themes.

## Files

| File | Holds | Class |
|---|---|---|
| `src/analyses/index.ts` | What each analysis starts with and what its answer depends on | P |
| `src/analyses/looks.ts` | Classes, colors and shapes | P |
| `src/data/answers.ts` | The three worker jobs | P |
| `src/engines/profile.ts`, `src/engines/clip.ts` | The figures of a profile; joining and cutting areas | P |
| `src/project/around.ts` | What is measured around each thing, and how far | P |
| `src/results.ts` | Keeps results up to date | P |
| `src/legend.ts`, `src/ui/Legend.tsx` | The legend and the credits | P |
| `src/ui/results/` | Panels, inputs, look and tables | P |
| `src/ui/controls/ColorPanel.tsx`, `Picker.tsx`, `RampField.tsx` | New controls | P |
| `src/textBox.ts`, `src/map/tools/textFrame.ts` | Labels and their frame | P |

## Worth knowing
- An answer is saved with a short code of everything it came from. Raise `METHOD` in `src/results.ts` when a calculation changes, and saved answers are worked out again.
- An area of more than 500 map squares of 0.05 degrees is refused as too large.
- The survey gives disability by tract only, so block groups get their tract's rate.
- The first Coverage along streets in a new city downloads its street map, about 1 MB for each dense tile.

## Gate G4
Are Area profile, Coverage and Reach ready for real work? What is missing?
