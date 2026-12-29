# Design

How a screen looks, reads and behaves. For what each analysis shows, see [Analyses](analyses.md).

## What may appear on screen

Every visible word or number is one of these, or it is removed:

1. A **name** the user or the data gave something.
2. A **value** that answers a question the user asked.
3. A **label** for a control or a value, three words or fewer where possible.
4. A **warning** that a number is wrong, incomplete or out of date.

So these do not appear:

- Subtitles, descriptions, instructions ("Select a route to…"), tours, tips and info buttons. They clutter the page and repeat what it shows. This rule is about what is written on the page. A sentence that appears only on hover is allowed where it is needed: see [Tooltips](#tooltips).
- Counts of things the user can see: features in a group, stops on a route, rows in a file.
- Notes on how the app works ("Nothing is replaced"), and success messages. The result appearing is the message.
- Empty-state text. An empty section is not drawn at all, heading included.
- In a result, settings that repeat the project's or that few people change. They are in Settings.

Where necessary information goes instead:

| Information | Place |
|---|---|
| Method, sources, dates, settings used | Exports, and **Method** at the bottom of a result. What is a link there can be changed; what is plain text is fixed |
| A problem with a number | Beside that number, in a few words, with the action that fixes it |
| What a setting or a method term means | A tooltip on its label |
| A figure that is less certain than those beside it | A small yellow warning icon beside its name, with a tooltip that says why, and a line in Method |
| A census figure with medium or low reliability | Its color, `--doubt` or `--doubt-more`, with the margin of error and the level in a tooltip |
| Something the user cannot do yet | The control is not shown. If its absence would puzzle, show it disabled with a tooltip |
| A long-running step | A thin progress bar on the thing being worked on, with Stop |
| An action that failed | One line where it was taken, with a way on: Retry only where trying again can help |

And behavior does the explaining:

- Show the effect while the user is choosing: areas, stops, lengths and costs update live.
- Good defaults, so a first result needs no setup.
- Everything can be undone, so nothing asks "are you sure", except when leaving unsaved files behind.

**To review a screen,** mark each visible word and number as a name, value, label or warning. Whatever is unmarked is removed, or the control is redesigned. `test/copy.test.ts` checks the mechanical part: no text over six words in `src/ui/` outside `warnings.ts`, `about.ts` and `tips.ts`, and none of the banned words below.

## Tooltips

- A setting or a method term may have a tooltip of one or two sentences on its label. It says what the setting does, or what the term means. A label with a tooltip has a dotted underline.
- Each analysis in a menu has a sentence on hover that says what it is for.
- A label that explains itself has no tooltip. Neither has a value, unless it carries a warning.
- The sentences are in `src/ui/tips.ts` and `src/ui/about.ts`. Screen readers read them with the control.

## Nothing freezes the screen

The user can always see and use the map, the list and the menus.

- A choice or an answer opens in the panel on the right, in the place of the details (`src/ui/SidePanel.tsx`). A wide table opens under the map.
- A short choice about one control opens as a popover beside it.
- A question that the user has to answer before something is lost, such as an unsaved project, is a small card over the map. So is the progress of a print. The rest of the app stays in use while it is open.
- Nothing dims or blocks the app. `test/copy.test.ts` checks that no dialog is opened as a modal one.

## Words

| Term | Means |
|---|---|
| **Point, Line, Polygon, Text** | The drawing tools and what they make |
| **Follow streets** | Whether a stretch of a line runs along streets or straight |
| **Transit route** | What riders use: number, name, mode, schedule, cost. The same word for bus and rail, as in GTFS |
| **Direction** | Eastbound, Inbound and so on, within a transit route |
| **Pattern** | One path that trips follow. Shown only when a direction has more than one |
| **Stop** | A point where a transit route stops |
| **Buffer** | How far around a point, stop or line counts, and who is there |
| **Study area** | A project polygon that groups results calculated inside it |
| **Microtransit zone** | A project polygon with the hours, wait, hub and cost of an on-demand service |
| **Frequency, Hours** | How often, and from when to when. "Headway" only in tables and exports |
| **Network** | **Existing** or **Proposed**. Each transit route is in one or both |

- **Names of analyses** are proper names in title case: Service Levels, Travel Times. Everything else on the screen is in sentence case: Analysis settings, Job access, Compare study areas.
- **Service Levels** and **Service Equity** are analysis names. Service filter and Service change screening describe transit availability. What runs is **Scheduled** or **Every 15 min**. What density allows is **Supported**, and it is a rating: **High**, **Medium**, **Low** or **Very low**. Use “transit route” for a route and “near” for the area around a stop.
- **"CDI", "TPI", "MSC", "LODES", "ACS", "GEOID"** only in Method, Sources and exports.
- **A drawing is never called a route.** "Route" alone is fine where it can only mean a transit route, as in "Route 1".
- **Among people and agents:** "line feature" for a drawing, "transit route" for transit. In code a line feature is a `LineFeature`, or a `RouteFeature` when some of it follows streets.

## Look

White surfaces, cool grays, one restrained navy, Inter. Navy marks what is active or selected and the one main action on a surface. It never decorates.

- **Colors, sizes and spacing are tokens** at the top of `src/styles.css`, light and dark. No raw color or font size in a rule. `test/contrast.test.ts` holds text to 4.5 to 1, and control edges and focus to 3 to 1.
- **Numbers** in tables and values use tabular figures.
- **States.** What is under the pointer has `--hover`, and what is chosen or pressed has `--soft`. A chosen row also has a navy edge.
- **Depth.** The page is flat. Tools on the map have a small shadow, and what opens over everything has a larger one. In the dark theme both also have a lighter surface (`--raised`).
- **Icons** are one outline set (Lucide). Drawing tools have a word under the icon. Other icon buttons have a tooltip.
- **Map data have colors of their own** (`src/analyses/looks.ts`, `src/project/colors.ts`) and never use the navy. Frequency has the same classes and the same words everywhere: maps, bars, tables and charts. Each analysis has its own color ramp, so that two maps are easy to tell apart.
- **On a dark base map every palette is another one** (`ON_DARK` in `src/engines/palettes.ts`), from dark to light instead of light to dark. The class that matters most always stands out the most: for frequency that is the darkest color on a light map and the lightest on a dark one. The base map decides, not the theme, so a light map in the dark theme has the light palettes. Colors that someone chose stay the same. Printed maps are light.
- **A class has a name and a fixed meaning** where it can: frequency, minutes, demand per acre. Where it cannot, classes start as natural breaks at round numbers, and Look can change the method, the number of classes and where each ends.

## Movement

Movement shows where something came from or that it changed. It never delays anyone, and it never says something that is not also there without it.

- **Three lengths:** 120 ms for the pointer, 180 ms for what opens, 260 ms for whole panels (`--t-fast`, `--t-base`, `--t-slow`). What closes is gone at once.
- **Nothing moves during a drag,** and nothing repeats, except the bar on what is being worked on and the chosen arrow of Commute Flows.
- **People who ask their system for less motion** get none. The style sheet does that for its own part, and `src/ui/motion.ts` and `CALM` in `src/map/mount.ts` for the rest.
- **A figure that changed** has a colored background for 700 ms. One that appears for the first time does not.
- **A result's first map** fades in. Later ones replace the last at once, so that they can be compared.
- **A finished drawing** glows once.
- **The chosen arrow of Commute Flows** has dashes that run from home to work, while the other lines step back. The project lead chose this on December 26, 2026, from a mock-up of four kinds. The arrow on the line says the same without movement. Exports, printed maps and people who ask for less motion have no dashes.
- **After an export** the button has a check mark for a moment. That is the only success message.
- **Gray shapes** stand where an answer will be, once that takes over 400 ms. They have no words.

## The frame

```
[mark] Project name   undo redo            Add   Analyze   Export   Present   Settings
+--------------+-------------------------------------+------------------+
| Search       |  Select Point Line Polygon Text     |  Details         |
| Results      |             Measure                 |  (only when      |
| Transit      |                                     |   something is   |
|  routes      |              Map                    |   selected)      |
| Features     |                                     |                  |
| Layers       |  legend                    zoom     |                  |
|              +-------------------------------------+                  |
|              |  Table (its tabs always show)       |                  |
+--------------+-------------------------------------+------------------+
```

- **The map fills the space right of the list.** Details and the table lie over it, so opening them never moves it. If what was clicked would end up covered, the map glides just enough to show it.
- **Nothing selected means no right panel.**
- **The right panel** is 340 px wide until its left edge is dragged. The width applies to every panel there and is kept in this browser (`src/ui/PanelResize.tsx`). There is no separate expanded mode.
- **A panel over the details** has a back arrow instead of an x (`src/ui/PanelHead.tsx`), because closing it brings the details back. The browser's Back closes the last one opened, and also goes from a hexagon to the whole result (`src/ui/back.ts`). A new panel there calls `useBack`.
- **In a result,** titled sections fold, and the closed ones are kept for each analysis (`Folding` in `src/ui/controls/Section.tsx`). A list that can be long goes in `LongList`, which scrolls on the screen and is cut on paper. A row for a class on the map uses `ClassName`, which filters the map like the legend.
- **The project's name** opens a menu under itself: its name to edit, New, Open and the other projects. **Settings** opens the right panel over whatever is selected, which comes back when it closes. It lists every section, folded. A link from a result opens the section it is about.
- **Search** finds things while typing, in groups: **In this project**, **Figures**, **Analyses**, **Commands** and **Settings** with their values. Then comes **Search places**, which goes to an outside service, so it never runs while typing. The names of transit agencies are looked up with it, in a list that is downloaded whole.
  - Stops of open feeds join **In this project** after its own names. **Layer values** has what the tables of open layers contain, one row for each different value of a column. It stays below **Search places**, because a large layer takes a moment to be read, and Enter must not change what it does meanwhile.
  - Layers are read in pauses and only once something is typed (`src/ui/search/contents.ts`). Search never opens a file by itself, and what it read goes when the layer's file is let go of.
  - Enter chooses the first row, which is marked while the field has the focus. A typed coordinate always goes to the map, and Ctrl + Enter always searches places.
  - Names in the project match anywhere. The app's own names match from the start of a word, and so do planners' words such as "fleet" (`src/ui/search/words.ts`), which are never shown.
  - A figure shows its value, what the panel says above it and the full name of its result, which wraps and is never cut, because a number without its source can be misread. The dot for an out-of-date result and the warning for tract data are the same as elsewhere. Part of the result's name narrows the figures, but does not find them alone.
  - Panels and Search take their main figures from one list, `figuresOf` in `src/ui/results/figures.ts`, so the two cannot differ. **From** in Travel Times and **Routes** in Market Analysis have no figures there, because theirs are each about one time or one route.
  - Each group shows five rows, then **Show all**. Of stops and layer values, at most the best hundred show, with how many there are. In a row, the place of a thing is cut first and its value never.
  - Entering the empty field shows **Recent**, used in the last four weeks, and **Used before**. Leaving the field or clearing a text brings the list back.
  - Menus and Search read the same commands from `src/ui/commands.ts`, so a new menu entry goes there.
- **The legend** shows the result or layer selected last and those opened with **Open legend** (`src/legendState.ts`), which a right-click offers only for a legend that is not on the map. An x closes one. A right-click selects too, but the legends change only once its menu closes. Pictures, prints and **Present** have the open ones.
- **The selected result lies on top** of the others, whatever their order in the list, and the others fade (`raised` in `src/map/layers.ts`). After that, the one whose legend shows stays on top without the fading. Pictures, prints and **Present** have the same order without the fading.
- **Kept for each project in this browser,** not in its file and not in undo: camera, base map, folded panels.
- **Smaller windows:** made for laptops and desktops. Below 1,100 px the list folds at first. At tablet width panels lie over the map, and on a phone the details have the whole width. Editing on a phone is not supported, but a project must open and be readable.
- **Keyboard:** every panel works by keyboard and focus always shows. Shortcuts are in `src/ui/shortcuts.ts`, and the [guide](guide.md#keys) lists them.

### List

- Study areas, Analyses, Transit routes, Features, Layers, in that order.
- Click selects, double-click zooms to it, F2 renames, drag reorders or moves into a group, right-click gives the same menu as on the map.
- All five headings always show, muted while they are empty. The + beside each adds something of its kind (`src/ui/list/AddTo.tsx`).
- A layer from OpenStreetMap opens like a feed. Its named places are under it, each with an eye. Where places share a name, the address is added.
- **A right-click menu** has at most three groups and one level of submenus: what it does to the map, what it does to the thing, then Analyze and Delete. It leaves out what does not apply. What is needed less often, such as Group and Refresh, is only in the ⋯ menu of the details (`menuFor` in `src/ui/actions.ts`).
- **Groups** are one level deep and can mix transit routes and features. One with any transit route is under Transit routes. Selecting a group selects its members.
- **Left out:** drawings and stops that belong to a transit route. The transit route stands for them. Search, the map and the table still reach them.
- **Deleting a transit route** deletes its drawings and stops too, unless another one uses them.
- **A feed** opens like a group to its transit routes, which can be selected, hidden and searched.
- **A result under its study area** leaves out the name of the area. Its full name is in search, legends and exports.
- **A dot** marks a result that is out of date, also one that is locked. Nothing else is added to a row.

### Details

A long name takes up to three lines. Calculated figures line up at the right edge.

Several selected things show the fields they share, with "Mixed" where they differ. Notes are behind ⋯ until there is one.

| Selected | Shows |
|---|---|
| **Transit route** | Number, name, color, mode, network, schedule, directions, stops, length, vehicles, cost per year, look |
| **Point or stop** | Name. Buffer: distance, residents, jobs, area. A stop has its code and the transit routes that use it |
| **Several points, stops or lines** | One area around all of them, nobody counted twice |
| **Line** | Name, length, **Transit route** (None, New, or an existing one), look. Buffer as for a point, unless a transit route follows it |
| **Study area** | Polygon details, residents, jobs, densities, boundary visibility and Compare study areas when several exist |
| **Polygon** | Name, area, **Study area**, **Microtransit zone** with its settings, look with Fill and Border apart |
| **Layer** | Forecast if it has one, filter, look with **Color by** any column |
| **Result** | Name, primary selection, answer, breakdown, folded Analysis settings with a line that sums them up, folded Appearance, Method and sources |

Keep the primary selection visible above the answer. For mapped analyses keep geography and required feature pickers together. Put cell size and census level directly below **Show as**. Put allocation in **Analysis settings**. The output measure stays visible. Hide sections with no applicable controls. Start both settings sections closed for each newly selected result. A section's reset action appears only while it is open.

**A new analysis** runs at once, from what is selected or from the entire network, in the last study area used. What it is about is at the top of its result, where it can be changed. A setup panel comes first only where the app would have to guess: always for Travel Times, and for Area Profile without a selection or a study area. In that panel the first click on the map or in the list replaces what it chose by itself, and later clicks add to it. A click on something that does not fit changes nothing.

**The kind of control follows the choice.** The lead approved these rules on December 28, 2026:

- Two to four short, fixed choices are joined buttons, with an icon where a clear one exists.
- Yes or no is a switch.
- An amount is a slider with a number field.
- A long list, or one that grows with the project, is a dropdown with search.
- An icon has a word beside it or a tooltip.
- **To add a point,** the point icon of the drawing tools stands at the right of the field, in the same row. A corridor has the line icon.

**An analysis with several questions** starts with them as a row of icon buttons with a word each, such as **From**, **To**, **Between** and **Jobs**. What the questions have in common stays when the choice changes.

**Schedule** is one control for a transit route, one direction or several at once: tabs for weekday, Saturday and Sunday over a bar of time periods. Drag an edge to change hours, click a period to set its frequency, click a gap to add one.

**Sources**, a link under a point's figures, is the one place that names the datasets, their years and what they leave out.

Each expanded project Settings section links to its entry in the [settings guide](settings.html). Use the Settings ID as the target and the section title as the heading. The build copies this page into the local bundle. In the same way, each result links to its entry in the [guide to the analyses](analysis-guide.html), by its kind.

### Table

A bar at the bottom edge always shows its tabs. A click on an empty part of it or on the handle in its middle opens and closes the table, and dragging either one sets the height. It follows what is selected: transit routes, stops, features, a layer's rows or a result's detail. Sort, filter under each column, edit in place, copy and paste cells, export. The transit routes can be shown as bars of hours on one clock.

## Drawing

**Tools**
- A tool draws; Select edits. After drawing, the tool goes back to Select with the new thing selected. Shift+click places several points.
- Click adds a point. Double-click, Enter or Finish ends. Esc cancels. Backspace or undo takes back the last point. Clicking the first point closes a line or a polygon.
- Choosing another tool keeps the drawing if it has enough points. Work is lost only on Esc.
- **The bar** under the toolbar has the tool's choices, which are remembered: Line has **Follow streets** and **Transit route** (L15), Point has **Point** and **Stop** (L16), Polygon has its shapes and **Microtransit zone**, which is not remembered, and Measure has **Miles** and **Feet**. While drawing it adds length, Undo point and Finish. Its switches never move.
- **Snapping:** to points, then ends and corners, then along lines, within 10 pixels. Alt turns it off.
- **Shift** holds right angles in lines, polygons and measurements.
- **Follow streets** applies to what is drawn next, and each stretch remembers it. Without an answer from the street servers a stretch is straight, and the bar offers Retry.
- **Measure** is never saved.

**Editing**
- Only what was already selected moves. A drag that starts anywhere else pans the map.
- Handles sit at the points, and a dot in the middle of each stretch: click it for a point, drag it to pull one out, Ctrl and drag to bend. Dots hide where there is no room. A drag elsewhere on a line pulls out a point as well. On the border of a polygon only the dots do, and a right-click has Add point here.
- A selected polygon has a handle with four arrows in its middle. Drag it to move all of the polygon. Only an outline moves along, and results about it update once it is let go. A locked polygon has none, and neither does one that is very small on the screen.
- Click a handle, then Delete, removes that point. A right-click on a point is only about that point; one on a stretch has Follow streets, Bend and Split here under Edit path.
- Clicking the same spot again picks the next drawing underneath. A result or layer is selected as a whole first, and the next click selects the unit under the pointer, such as a hexagon. That unit again, or Esc, goes back to the whole.
- A click on **Select** shows a bar that switches between a pointer and a box. It goes away once one is chosen or a click lands elsewhere, and the button shows which one is in use. Shift and drag draws a box with either. With one result or layer selected, the box picks its units whose middle is inside.
- Text can **Scale with map**. Its size is then the one at the zoom where that was turned on.
- **A bend** is an arc, half a circle at most, saved as one number beside its points. So every analysis and export works without knowing of bends.
- **Merge** keeps the name and look of the first one selected. **Split here** also works on a transit route that follows one line: both parts keep the schedule, and counts of the whole are dropped.
- Every gesture is one step to undo. Street legs that arrive later join it.

**Transit routes and stops**
- Any line can be given a transit route in its details. A drawing named "15 Colfax" becomes number 15, Colfax. Added to an existing transit route, one whose ends lie within half a mile of the main path's becomes the way back, and any other a pattern. **Change to line** goes the other way.
- **Directions** are One way; Both ways, same path; or Both ways, different paths. A path that ends within 300 ft of its start is a loop and starts out one way. Directions are named after the path until renamed.
- A new schedule runs weekdays, 6 a.m. to 10 p.m., every 30 minutes. The transit route's schedule is its main pattern's; others keep one only where it differs.
- **Speed and run time** are one thing seen two ways. Typing one changes the other.
- **Stops** are placed at cross streets or at a spacing, and named after the cross street. At a spacing, one moves to a cross street within 40% of it. A stop within 100 ft is used again.
- **Only a stop joins** a transit route it is put on. Dragged more than 150 ft away, it leaves.

## Adding and taking out

- **Add** has **Study area**, **Data file** (the computer's file chooser), **GTFS feed** (agencies around what the map shows) and **OpenStreetMap data**. Dropping a file anywhere does the same as Data file.
- **A file is recognized by what is in it,** not by its extension. The app asks only what it cannot work out, and shows the shapes on the map before adding them. A file with several layers has a switch for each.
- **Drawings or a layer:** up to 100 shapes become drawings and more become a layer. This can be changed up to 1,000. A layer keeps every column, a drawing its name and color.
- **Adding never replaces anything** and is one step to undo. Opening a project or a 2.x session always opens another project.
- **Export** lists only what the project can export. Map files hold what is selected, or everything visible when nothing is. A transit route is one line for each direction and pattern.
- **Maps** that leave the app have a title, the legend with its unit, a scale, a north arrow and their sources with years.
- **Print or PDF** (Ctrl+P) goes through the browser's own print window: one page with title, map, legend, figures and method, on light paper in either theme. Method names what the result is about, then **Adjusted** with every setting that counts for it and is not as usual, then **Sources**. Several selected results make a page about the map.
- **Route sheets** are a page for each selected transit route: map, hours by day, figures by type of day, stops, transfers, riders where there are counts, notes.
- **Present** leaves the map with its title, legend, north arrow and scale. Nothing can be selected, and every key but Esc does nothing, or Delete would delete what is selected behind it.
