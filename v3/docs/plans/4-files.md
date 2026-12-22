# Phase 4: in and out

**Afterward you can:** open what you saved in the current app, drop any common map file on the window, keep several projects, and take your work out as a project file, map files, a table or a picture.

**Status:** started on 2026-12-22, paused before the end. [Where this stopped](#where-this-stopped) has what is left.

## Choices

### Projects
1. **The Projects section of the project panel** lists every saved project, the open one marked, with New and Open above and Delete on each. Saving a file is under Export. No start screen.
2. **Project file:** `.transitproject`, a ZIP of `project.json` and the files it uses. Opening one, or a session from the current app, always opens another project and never changes the one that is open.
3. **Sessions of every format the current app has had** (1 to 4) open. Only one newer than those is refused.

### Adding
4. **Add** in the header opens the computer's file chooser, with no window in between. Dropping a file anywhere does the same. What was found shows in the right panel.
5. **A file is recognized by what is in it,** not by its extension: project, session, GeoJSON, CSV, KML, KMZ, zipped Shapefile. Anything else shows "Cannot read this file". Feeds and GeoPackages follow in phase 7.
6. **Shapefiles in state plane or any other projection** are converted. The current app only warned.
7. **Drawings or a layer:** up to 100 shapes become drawings and more become a layer, with a switch to change it up to 1,000. A ZIP or KML with several sets gives a group or layer for each. A layer keeps every column and shows them in the table; a drawing keeps name and color.
8. **The name column** is the first that looks like one, and can be changed. A CSV whose place columns are not recognized asks for them. Nothing else is asked.
9. **The map shows the shapes before they are added,** and moves to them.
10. A shape with several lines becomes several lines. A polygon with several areas stays one.
11. A layer's shapes are kept as one GeoJSON file in the browser's file store, whatever the original was.

### Taking out
12. **Export** in the header is a menu: Project file, Map image, Table (when open), then GeoJSON, CSV, KML and Shapefile. Map files hold what is selected, or everything visible when nothing is. Layers are written only when selected.
13. **A transit route is written as one line for each direction and pattern,** with number, name, mode, direction, length, run time, weekday trips and vehicles.
14. **CSV** has latitude and longitude for points and well-known text for everything else, so GIS programs read it.
15. **Map image:** the map as it looks, at twice the screen's sharpness, with the scale and the map data's credits. Title and legend join in phase 6 with the first results.

### Reading the current app's sessions
16. Follows the table in 9.4 of the main plan. Trips per direction must match, and a set of saved sessions with known answers checks it.

## Files

| File | Holds | Class |
|---|---|---|
| `src/engines/files/` | Reading and writing CSV, GeoJSON, KML and Shapefile. Pure | I |
| `src/data/openFile.ts` | Recognizing a file, unpacking, converting projections. Runs in the worker | P |
| `src/project/readSession.ts` | The current app's sessions | P |
| `src/project/projectFile.ts` | Project files | P |
| `src/project/shapesOut.ts` | Which shapes and fields an export holds | P |
| `src/map/` layers | Drawing and picking a layer's shapes | P |
| `src/project/addShapes.ts` | Turning a file's shapes into drawings or a layer | P |
| `src/layerData.ts`, `src/ui/table/LayerTable.tsx` | Reading a layer's shapes and showing its columns | P |
| `src/ui/add/`, `src/ui/projects.ts`, `src/ui/Question.tsx`, `src/ui/ExportMenu.tsx` | The Add panel, moving between projects, the yes-or-no question, Export | P |

New packages: fflate (ZIP) and proj4 (projections), both loaded with the worker and not with the page.

## Where this stopped

Everything in the list of choices is built, and browser tests cover the main paths. It is on the branch `claude/vigilant-albattani-h9cu63`, not on `main`, so the published preview does not have it.

Build the [Line and Point tools](4a-drawing-tools.md) first (L15, L16), then carry on here.

### Left to do, in this order
1. **Hand-picked CSV columns that give no places** throw `empty` in `as()` in `src/data/openFile.ts`, and the panel loses its two menus. Return the set with no shapes and its `skipped` count instead, so another column can be picked.
2. **Clear `view.shapes` when its layer goes away,** in `dropMissing` in `src/ui/App.tsx`.
3. **Unit tests** for `src/project/addShapes.ts`, `layerShapesOut` in `src/project/shapesOut.ts`, and `paintingOf` in `src/map/layerShapes.ts`. Browser tests for right-click on a layer's shape and for a layer whose file is missing.
4. **One saved sample per project format version** that must still open (section 13 of the main plan).
5. **Look at the screens again** in light and dark: the map image's credits and scale (their colors were fixed after the last look, and not looked at since), the Projects section's head, and the Add panel's warning.
6. **Code review** of everything since `c902d2a`, then fixes.
7. **Close the phase:** a progress log entry and status in `docs/plan.md`, and `CHANGELOG.md`.

### Worth knowing
- `test/fixtures/sessions/` was made by driving the current app. `test/fixtures/files/` was made with a separate Shapefile library, so reading is checked against something other than our own writing. Neither script is kept.
- Written Shapefile, KML and CSV files were opened with other programs' libraries and were correct.
- A file no project uses is marked first and deleted a day later, so undo and other tabs never lose one.
- Text on a color is now white or black (`inkOn`): the current app's red, which old sessions bring in, was too close to the dark gray used before.
- The browser tests take about a minute per group. Build once with `node build.mjs --gallery`, serve with `PORT=4320 node serve.mjs`, then run groups side by side with `E2E_PORT=4320 npx playwright test --trace off --workers 2 --timeout 40000 <files>`.
