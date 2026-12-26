# Plan: app-wide search

> **Status:** Approved by the lead on December 26, 2026, with every recommendation in the [decisions](#decisions-for-the-lead). Phase 1 is published. Phases 2 and 3 are built, in one pull request at the lead's request, and wait for the lead's test.

The Search box in the left panel will also find analyses, commands, settings and the figures in results. Later it will find the contents of feeds and layers. The menus stay as they are. The [brainstorm](https://claude.ai/artifact/Nvxs2cN7B7BCFA7bbhzLYm) has the ideas behind this plan and a sketch. It is private to the lead.

- [What a planner can do afterward](#what-a-planner-can-do-afterward)
- [Decisions for the lead](#decisions-for-the-lead)
- [How Search behaves](#how-search-behaves)
- [Planners' words](#planners-words)
- [Phase 1: find the app](#phase-1-find-the-app) · [Phase 2: find the numbers](#phase-2-find-the-numbers) · [Phase 3: find the contents](#phase-3-find-the-contents)
- [Risks](#risks) · [Left out](#left-out) · [Progress log](#progress-log)

## What a planner can do afterward

1. Type a planning word, such as "fleet" or "Title VI", and reach the analysis or setting it belongs to, even when the app uses another name.
2. Read the current value of a setting in the search results, and go straight to its field to change it. (Phase 1)
3. Open Search and see what they used lately, and features they used before but have not touched for a month. (Phase 1)
4. Find a figure in any result of the project, with the name of the result it came from. (Phase 2)
5. Find a stop in a GTFS feed, a value in a layer's table, or an agency's feed to add. (Phase 3)

## Decisions for the lead

| # | Question | Recommendation | What it means in use | Needed for |
|---|---|---|---|---|
| D1 | Where does Search open? | In the box it has now. Ctrl + K opens it too, beside / and Ctrl + F | The map stays visible and nothing moves. The panel is narrow, so long names are cut and show in full on hover | Phase 1 |
| D2 | What does Enter do? | It chooses the first row. "Search places" is always the last row, and Enter chooses it when nothing else matches. Ctrl + Enter always searches places | Typing "Denver" and pressing Enter works as today. If a stop is named "Union Station", typing "union" and Enter now selects the stop instead of looking up places | Phase 1 |
| D3 | In what order do the groups come? | In this project, Figures, Analyses, Commands, Settings, Places | Your own names always come first. Choosing an analysis can take a second arrow press when a result has the same name | Phase 1 |
| D4 | When does something count as "Used before"? | After four weeks without use, counted over all projects in this browser | The list is empty for the first four weeks after publishing, because the app has no record of earlier use | Phase 1 |
| D5 | Can a setting be changed in the search results? | Not in this plan. Choosing it opens Settings at the field | One more step, but nobody changes a number that every result depends on by accident | Phase 1 |
| D6 | Does each phase get its own pull request? | Yes | You can test each phase on the published app before the next one starts | Phase 1 |

## How Search behaves

### Groups and rows

| Group | What it finds | Choosing a row |
|---|---|---|
| In this project | Study areas, results, transit routes, stops, features, layers, routes of a feed, named OpenStreetMap places | Selects it and zooms to it, as today |
| Figures (Phase 2) | The main figures of each result | Selects the result |
| Analyses | The 15 analyses | Does what the Analyze menu does, including asking first where the menu asks |
| Commands | Add, Export, Present, drawing tools, base maps, the network shown, theme, project menu | Does what the menu entry does |
| Settings | Each section and each field, with its current value | Opens Settings with the section unfolded and the field focused |
| Places | Cities, addresses, coordinates | Goes there, as today |

- **A row** has an icon, a name, where the thing lives in muted text, and a value at the right where it has one. The muted text is cut first when space is short.
- **Each group shows five rows.** A sixth row, **Show all**, opens the rest.
- **An analysis that cannot run yet** is muted, as in the Analyze menu. On hover it says what is missing, such as "Needs a transit route".
- **A group without matches** is not drawn.
- **Nothing is sent anywhere while typing.** Only "Search places" goes to an outside service, once for each request. [Nominatim's policy](https://operations.osmfoundation.org/policies/nominatim/) forbids searching as you type.

### Matching

1. Names in the project match anywhere in the name, as today.
2. Names and [planners' words](#planners-words) of the app match from the start of a word, and every typed word has to match. "par dem" finds Paratransit demand. "enver" finds nothing in the app.
3. Within a group the order is: exact name, name that starts with the text, other matches in the name, then matches in planners' words. Ties keep the order of the menus.
4. Capitals, accents and punctuation do not matter. "title 6" and "Title VI" are both listed as planners' words.
5. One typed letter searches only the project.

### Before typing

When the empty box is entered, **Recent** and **Used before** take the place of the list until something is typed or the box loses focus, with at most five rows each. Clearing a typed text brings the list back, not these. While there is no history, the list stays as it is today.

- **Recent** has what was used in the last four weeks, latest first.
- **Used before** has what was used earlier and not since, most used first.
- **What counts as use:** running an analysis or a command from anywhere in the app, unfolding a section of Settings, and choosing a row in Search. Drawing tools, zooming and undo do not count, because they would fill the list.
- **Where it is kept:** in this browser, under `mat3:search.used`. It holds ids, dates and counts, and no names. It is never written to a project file. Items of another project, and items that are gone, are not shown.

### Keys

| Key | Does |
|---|---|
| /, Ctrl + F, Ctrl + K | Open Search |
| Down, Up | Move through the rows |
| Enter | Choose the focused row, or the first one from the box. In the empty box it does nothing. A typed coordinate always goes to the map |
| Ctrl + Enter | Search places |
| Esc | Clear the text, then leave the box |

On a Mac, Cmd takes the place of Ctrl.

## Planners' words

These words lead to the app's names. They are never shown on screen. The list needs the lead's eye more than any other part of the plan, and it can grow at any time.

| Leads to | Words |
|---|---|
| Area Profile | demographics, census, population, who lives here |
| Transit Coverage | access to transit, walk access, population served, near transit |
| Service Equity | Title VI, title 6, disparate impact, disproportionate burden, environmental justice, EJ, minority, low-income |
| Travelshed | isochrone, walkshed, catchment, how far |
| Route Access | one-seat ride, destinations |
| Travel Times | job access, accessibility, trip time |
| Market Analysis | transit propensity, density, TPI, demand, supported frequency |
| Ridership Forecast | boardings, riders, elasticity |
| Service Levels | headway, span, frequency, trips per hour |
| Operating Cost | fleet, peak vehicles, revenue hours, O&M, budget |
| Stop Analysis | stop spacing, stop balancing, transfers, consolidation |
| ADA Service Area | three-quarter mile, 3/4 mile, complementary paratransit, corridor |
| Paratransit | ADA trips, dial-a-ride, demand response |
| Microtransit | on-demand, zone, demand response, flex |
| Commingling | shared vehicles, co-mingling, demand response |
| Settings: Buffers | walk distance, quarter mile, half mile, catchment |
| Settings: Service bands | peak, time periods, dayparts, midday |
| Settings: Census data | ACS, block groups, tracts, forecast |
| Settings: Supported frequency | density thresholds, TOD |
| Settings: Layover | recovery |
| Settings: Deadhead | pull-out, pull-in, garage |
| Settings: Spare ratio | fleet, spares |
| Settings: Rate per hour | hourly cost, unit cost |
| Export: GTFS | feed, timetable |
| Export: Print or PDF | map book, poster |
| Add: GTFS feed | agency, timetable, schedule |
| Add: OpenStreetMap data | grocery, supermarket, school, hospital, park, points of interest, POI |

## Phase 1: find the app

Paths are under `src/`. Files marked *new* do not exist yet. The class of agent is in brackets: P plans and integrates, I implements, S does bounded structural work (`AGENTS.md`).

### 1.1 Give commands one home [P]

- *New* `ui/commands.ts` lists every command: `{ id, label, where, icon, shortcut?, isThere(project), disabled?(project), run() }`. The menus and Search both read it, so a menu entry cannot be missing from Search.
- The export commands now live inside the Export button (`ui/ExportMenu.tsx`), together with their progress and failure messages. Move that state to *new* `ui/exporting.ts`, so that an export started from Search shows its progress and failure on the Export button.
- The other sources are the tools in `ui/toolbar/Toolbar.tsx`, the Add menu in `ui/Header.tsx`, `ui/add/choices.ts`, and the network and base map choices in `ui/MapControls.tsx`.
- Export `analyzeFromMenu` from `ui/actions.ts`, and add what each analysis needs to `ui/about.ts`.
- **Done when:** the menus look and work as before, and every existing browser test passes unchanged.

### 1.2 Match and rank [S]

- *New* `engines/find.ts`, a pure function: `find(entries, text)` returns the matching entries in order. An entry is `{ id, name, words?: string[] }`. The rules are under [Matching](#matching).
- **Tests:** "fleet" gives Operating Cost and Spare ratio. "head" gives Service Levels through "headway". "par dem" gives Paratransit demand. "enver", an empty text and one letter give nothing. "Cost" puts the section Cost before Operating Cost. Text such as `(`, `*` or `\` does not fail.

### 1.3 Settings with their values [I]

- *New* `ui/search/settings.ts` lists every field of Settings: `{ section, label, value(project) }`. Fields of assumptions come from `GROUPS` in `project/assumptions.ts` and use `assumedText`. The others are listed by hand.
- `openSettings(section, label?)` in `view.ts` takes a field. The section unfolds, scrolls to the field and focuses it.
- **Edge cases:**
  1. Deadhead shows only while the rate covers platform hours. Otherwise its row has no value and leads to **Rate covers**.
  2. With a linked costing tool, some costs are read-only. The row shows the linked value and leads to its section.
  3. Two sections have **Rate per hour** and **Peak vehicles** is also a figure. The muted text tells them apart.
  4. A field that is blank and stands for a national median shows no value.
- **Done when:** a browser test unfolds every section and finds the same labels on screen as in the list. A field added later without a search entry then fails the test.

### 1.4 Planners' words [S]

- *New* `ui/search/words.ts` holds the table above, keyed by the ids of analyses, commands and settings.
- The copy test bans "ACS" and "TPI" on screen. This file is exempt, because its words are never shown.
- **Tests:** every key exists, no word is listed twice for the same entry, and every analysis has at least two words.

### 1.5 What was used [P]

- *New* `ui/search/used.ts`: `noteUse(id)` and `usedLately(now)`. It writes through `storage.ts` and keeps the 100 latest ids.
- It reads the saved value again before each write, because two tabs can be open. Damaged or missing data counts as no history. A full or blocked storage changes nothing else in the app.
- **Tests:** an item used 27 days ago is in Recent, and one used 29 days ago is in Used before. An unknown id is skipped. Broken JSON gives an empty history.

### 1.6 The panel [P]

- Split the search part out of `ui/list/ProjectList.tsx` into *new* `ui/search/SearchResults.tsx`, and add the groups, the first-row highlight, the keys and the empty state.
- Keep what works today: renaming clears the search, a new text cancels a running place search, **Add boundary**, Retry, and the results staying open after one is chosen.
- An existing test expects Enter on "union" to search places although a stop matches. It changes with D2. Every other search test stays as it is.
- **Browser tests:** "fleet" and Enter open Operating Cost. "layover" shows 13% and leads to the focused field. "Denver" and Enter ask for places once. Typing alone sends no request. Ctrl + K works. A command such as **Map image** saves a file and shows its progress. The whole search works by keyboard.
- **Look at:** the panel in light and dark, with long names, and at tablet width.

### 1.7 Documents [S]

Update the Search part of `docs/design.md`, the keys in `docs/guide.md`, with a short section on Search, the outside-data table in `docs/architecture.md`, and `CHANGELOG.md`. Add to `docs/adjusting.md` that a new setting needs a search entry.

## Phase 2: find the numbers

### 2.1 One list of figures for each result [P]

The main figures are now worked out inside the panels that show them. Reading them a second time for Search could give two different numbers for one figure, so both will read the same list.

- *New* `ui/results/figures.ts`: `figuresOf(project, result)` returns `{ id, label, text, before? }[]`, already rounded and with units.
- The panels take these figures from the list instead of working them out. No number on screen may change.
- Start with these, in this order. Before the work, check each label against its panel:

| Analysis | Figures |
|---|---|
| Operating Cost | Cost per year, Vehicles, Fleet with spares, Revenue hours, Trips, riders per hour and per trip, cost per rider |
| Area Profile | Every figure in its panel |
| Transit Coverage | Residents and jobs near transit, by number and share |
| ADA Service Area, Paratransit, Microtransit, Commingling | The rows of their main table |
| Ridership Forecast | Boardings in the typical case, with the range |
| Stop Analysis | Stops, Median spacing |
| Service Levels | Revenue hours, Revenue miles |
| Service Equity | The finding for each group, with the limit |

Travelshed, Route Access, Travel Times and Market Analysis have figures for each place or map unit rather than one for the result. They join only where the panel has a total.

### 2.2 Figures in Search [I]

- A figure's row has two lines: its name and value, then the full name of its result. The name of the result is never cut away, because a number without its source can be misread.
- A comparison shows both networks, such as "Existing 28, Proposed 32".
- A result that is out of date has the same dot as in the list. A result without an answer has no figures.
- A figure with a yellow warning icon in the panel has the same icon here.
- Planners' words work for figures too: "fleet" finds Vehicles and Fleet with spares.

**Tests:** for the sample project, each figure in Search equals the text in its panel. Changing the layover marks the row as out of date until the result has run again. Deleting a result removes its rows. The Phase 1 test for "fleet" and Enter changes when the project has a cost result, because the figure then comes first.

**Look at:** a project with 20 results. "Residents" would match most of them, so the row limit has to work well here.

## Phase 3: find the contents

### 3.1 Stops of a feed [I]

Search the stops of open feeds by name and stop code. They join **In this project** after the names of the project's own things. Choosing one selects it in its feed and zooms to it.

### 3.2 Values in layers [P]

- Search the text and number values in the tables of layers that are already loaded. The row shows the value, then its column and layer. Choosing it selects that shape.
- Prepare each layer's text once, in pauses, and release it with the layer, so that it does not hold memory.
- Skip what is not loaded. Search never opens a file by itself.

### 3.3 Data to add [I]

- The 19 kinds of OpenStreetMap places become commands. Choosing **Supermarkets** opens the OpenStreetMap panel with that kind ticked, so the area can be checked before anything is added.
- "Search places" also looks through the Mobility Database list for agencies with that name, under a **GTFS feeds** heading. The list is downloaded whole, so the typed text is not sent to it. Choosing an agency moves the map there and opens the GTFS feed panel.

**Speed target:** typing never freezes the app for more than 100 ms, with a 25 MB feed and a layer of 50,000 shapes open. If the target is missed, 3.2 waits for the user to choose a **Search in layers** row.

## Checks for every phase

- `pnpm typecheck`, `pnpm test`, `pnpm build` and `pnpm test:e2e`, from `v3/`.
- The app in light and dark, and by keyboard alone.
- A review of the changes before the pull request.
- Safari and Firefox are not covered by the automatic tests. Ctrl + K needs a try in Firefox, which uses it for its own search box.

No calculation, saved project or published number changes in any phase. `METHOD` stays as it is, and no migration is needed.

## Risks

| Risk | What limits it |
|---|---|
| Enter does something new for people who are used to it | The first row is highlighted, so what Enter will do is visible. Ctrl + Enter always searches places |
| App names crowd out project names | The project comes first, and app names match only from the start of a word |
| Search falls behind as the app grows | Menus and Search share one list of commands, and a test compares the settings |
| Moving the export code or the figures breaks something that works | Each move is a commit of its own, with the existing tests unchanged |
| A figure is read without its context | The result's name is always on the row, and out-of-date results are marked |

## Left out

- **Changing a setting in the search results.** To be looked at again after Phase 1 has been used.
- **Conditions,** such as routes over 30 minutes. The table's filters fit this better.
- **Questions answered by an AI model.** Project contents would go to a paid outside service, and the answers could not be traced to a method.
- **An A to Z index of everything.** The menus already list the analyses and commands, and Settings lists its sections.
- **Correcting typing mistakes.** Matching from the start of a word finds most things after a few letters.
- **Closed streets.** The brainstorm's sketch shows this as a setting. It is a drawing on the map and has no field in Settings.

## Progress log

### Phase 1, December 26, 2026 [P]

One planner built all of it, in one session.

**Names for the next phases:** `commandsNow(project)` and `runCommand(id)` in `src/ui/commands.ts`, `find(entries, text)` in `src/engines/find.ts`, `settingsNow(project)` in `src/ui/search/settings.ts`, `noteUse(id)` and `usedLately(now)` in `src/ui/search/used.ts`. `src/ui/search/entries.ts` puts them together and says what choosing each does, so a new group of results starts there. Ids begin with `analysis.`, `setting.`, `item.` or the menu of a command.

**What differs from the plan:**

- Clearing a typed text brings the list back instead of Recent. Otherwise a click on the list right after a search would have missed it.
- The words match part of a name's place too, after everything else. "Export csv" and "base map" work that way.
- A named place of an OpenStreetMap layer is remembered as its layer, and a class of Standards by its id, because the history holds no names.
- The choices of the Add menu moved into `src/ui/commands.ts`, and the file that had them is gone. `lastOf` moved from `src/ui/schedule/bars.tsx` to `src/ui/schedule/times.ts`, so that the tests can read the commands.
- The words for Title VI and the others are the plan's, unchanged.

**The review found three things,** all corrected: Line in Search could draw a transit route, two classes of Standards with one name led to the first, and holding Enter ran a row again and again.

**Not tried:** Safari and Firefox.

### Phase 2, December 26, 2026 [P]

**Names for the next phase:** `figuresOf(project, result)` in `src/ui/results/figures.ts`, `figureEntries(project)` and `findFigures(entries, text)` in `src/ui/search/entries.ts`, and `FIGURE_WORDS` in `src/ui/search/words.ts`.

**What differs from the plan:**

- A figure has a list of values with their names instead of `text` and `before`. Paratransit, Microtransit and Ridership Forecast have three cases, and Search shows all of them. Their panels give the cases equal weight on purpose, so Search does not pick the typical one.
- Service Levels had revenue hours for each class only. Its panel now has a total row, and Search shows that total. A test compares it with the total of the table of transit routes.
- Without a comparison, Service Equity has no finding, so Search shows the ratio for each group.
- Market Analysis joined with its totals. Travel Times joined with the median resident, or with the average jobs within reach in a comparison. Travelshed and Route Access have no total.
- A label that needs its heading to make sense has it beside it, such as "Per year" or "Commuting".
- Part of a result's name can be typed with a figure, which helps in a project with many results.

**The review found three things,** all corrected. In a comparison of Service Levels, the rows left out hours on streets where one network runs only at other times, so they did not add up to the new total. That gap was there before this phase. A figure lost its dot while its result was worked out again. Transit demand of a single hexagon cut by the boundary was worked out in another way than in the panel.

**Looked at:** a project with 20 results, light and dark. **Not tried:** Safari and Firefox.

### Phase 3, December 26, 2026 [P]

**What differs from the plan:**

- **Layer values** has a group of its own, below **Search places**. A large layer takes a moment to be read, and a match that arrives late must not change what Enter does. "Search places" is therefore no longer the last row.
- Equal values of a column are one row, which selects every shape that has the value. Otherwise a column such as "city" would fill the list with the same word.
- A number has to be equal to what was typed. A match inside a number would find something in nearly every layer.
- At most the best hundred stops or values show, with how many there are.
- The names of OpenStreetMap places are left out of the values, because the list already has them.
- The word list has more words for places, such as "church" and "campus".

**The review found four things,** all corrected. After "No places found", Enter chose a layer value. "Library", "pharmacy" and "university" did not find their kinds. The map could move to a single place although a layer value matched. A failed search for one kind of place showed its error on the next kind.

**Speed:** the target is met, so a **Search in layers** row is not needed. With the feed of the Utah Transit Authority (30 MB unpacked) and a layer of 50,000 shapes with 10 columns open, the longest that typing held up the app was 36 ms. This was measured in Chromium on the test machine.

**Not tried:** Safari and Firefox.
