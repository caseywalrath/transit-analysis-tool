# Phase 10: finish

> Record of a finished phase, not a current rule. The [archive](README.md) says what changed afterward and where each part is now.

**Afterward you can:** show a project on a screen without the app around it, save a map with its figures as a one-page PDF, and save a page for each transit route.

**Status:** built 2026-12-23, except the switch, which waits for gate G8 and is now [a plan of its own](../plans/switch-to-main-address.md). Do not follow sections 5 and 6 here: their page at `v3/` would break the costing link.

## 1. Present

**Present** in the header hides everything but the map, its title, its legend, a north arrow, the scale and the credits. The title is the name of the project.

- The map still moves and zooms, and a class of the legend can still be shown alone. Nothing can be selected, and what was selected has no halo. It is selected again afterward.
- Esc leaves. So does a button in the corner, since a tablet has no Esc. It fades while nothing moves.
- Every other key does nothing, or Delete would delete what is selected behind it.
- The window stays as it is. Someone who shares a window or a tab does not want it full screen, and the browser has a key for that.

## 2. Print or PDF

**Print or PDF** in Export, or Ctrl+P. The browser's own print window follows, where a PDF is one of the printers. That keeps text as text, takes any paper and adds nothing to download.

One page across, about the selected result, or the only one that shows:

| Part | What |
|---|---|
| Title | The name of the result, with the name of the project above it. Without a result, the name of the project. |
| Map | As it is on screen, without what the panels cover, with scale and north arrow. Their size suits the page, not the screen. |
| Legend | Beside the map, as text. Left out for a result whose figures have the same classes and colors. |
| Figures | Those of the panel, in the same order. |
| Method | What it is about in words (day, time, distances, network), then **Adjusted** with every setting that is not as usual, then **Sources** with their years. |

- *Only settings that count.* Adjusted names a setting only if this result goes by it. The app finds that out by asking the question again with the usual setting, so there is no list to keep.
- *An old answer says so.* One that is out of date has "Out of date" beside its title.
- *Long figures* (an area profile has 40) go to a second page, in three columns, rather than shrink the map.
- *Paper is light* in either theme: the base map, the colors over it, and the page.

## 3. Route sheets

**Route sheets** in Export, while transit routes are selected, drawn or in a feed. A page for each, upright:

- its number, name, kind and length,
- a map of the transit route alone, with the names of stops where they fit,
- its hours and frequency on each type of day, as bars,
- by type of day and per year: first and last trip, trips, revenue hours, vehicles, cost, and with counts riders and riders per revenue hour,
- stops, transfers, the busiest stops where they have counts, and its notes.

Everything comes from what is there. The figures are those of the panel and of Service and cost. **Transfers** are the transit routes that stop within 660 ft of one of its stops, as in Stops, in the same network.

The maps are drawn by a second map out of sight, so the one on screen stays where it is. Many sheets take a while: a window shows how far it is, and can stop it.

## 4. The rest of the phase

**Every screen** against [section 2 of the plan](README.md#where-the-plan-went), light and dark, and at the width of a tablet and a phone. 20 screens, every word a name, a value, a label or a warning. Removed: the heading "Method" inside the window named Method. Fixed:

- At tablet width, the scale and the credits lay over the rows of the open table.
- On a phone, the details have the whole width. Before, the drawing tools lay over them.

**The speeds** of 5.5, measured in the test browser, which draws without a graphics card:

| Action | Target | Measured |
|---|---|---|
| Any drag or slider | No freeze over 100 ms | Coverage slider 91 ms. Dragging a point and its radius 142 to 152 ms, of which 126 ms is the browser drawing the map, as when only moving the map |
| Load a feed the size of Denver's RTD | 15 s, freezes under 250 ms | RTD's own, 1.7 million stop times: 10.9 s, 194 ms |
| Coverage for 100 stops, data downloaded | 2 s | 0.3 to 0.4 s for 94 stops |
| First load | 600 KB compressed, not counting maps and data | 350 KB. With the map library 765 KB |

**Keyboard and names.** Every browser test of a panel also runs the automatic accessibility check. By hand: Present gives the focus to its way out and back to its button, the way out shows again when it has the focus, and printed pages are out of reach of the keyboard and screen readers.

**[A short guide](../guide.md)** is in the repository, not in the app.

## 5. The switch (gate G8)

Not done until the lead says so. The recommendation of the plan stands: after a real project has been finished in 3.0.

**What changes for people**

| Address | Now | After |
|---|---|---|
| `…/transit-analysis-tool/` | 2.x | 3.0 |
| `…/transit-analysis-tool/v2/` | – | 2.x |
| `…/transit-analysis-tool/v3/` | 3.0 preview | Leads to the main address |

- *Nobody loses work.* The browser keeps both apps' projects under names of their own (`mat3` for 3.0), and all three addresses share one storage. So 2.x at its new address still has its last session, and 3.0 at the main one has the projects of the preview.
- *A link to 2.x* that points to a file (`…/index.html?…`) opens 3.0. 2.x never made links with a project in them, so none are lost.

**What to do,** in one pull request:

1. `tools/build-site.sh`: publish 2.x to `_site/v2/` and version 3 to `_site/`, and write a page at `_site/v3/` that leads to `../`.
2. `v3/index.html`: the title without "preview", no `noindex`, and `v2/` in place of `../` where the page says what to do without JavaScript.
3. `v3/package.json`: version `3.0.0`, and the same in `CHANGELOG.md`.
4. `index.html` of 2.x: `noindex`.
5. After the merge: open all three addresses, then a release `v3.0.0` on GitHub.

To go back, revert that pull request.

## 6. A trial of the switch

Tried on 2026-12-23 in a folder of its own, served at the same path as the site. Nothing published was changed.

| Opened | Found |
|---|---|
| Main address | 3.0, without errors |
| `v2/` | 2.x with all its scripts and styles. Its libraries come from the internet, which the building environment cannot reach, so it did not run there |
| `v3/` | Led to the main address, with what the browser had stored |

No file was missing at any of them. `tools/build-site.sh` was then, from `rm -rf _site` on:

```bash
rm -rf _site
mkdir -p _site/v2 _site/v3
cp v3/index.html v3/mark.svg _site/
cp -r v3/dist _site/
# Jobs by census block, when there is a copy.
[ ! -d v3/data ] || cp -r v3/data _site/
cp index.html favicon.svg _site/v2/
cp -r css js projects _site/v2/
echo '<!doctype html><meta charset="utf-8"><title>Transit Analysis Tool</title><meta http-equiv="refresh" content="0; url=../"><a href="../">Transit Analysis Tool</a>' > _site/v3/index.html
touch _site/.nojekyll
```

## 7. Decided while building

| Subject | Decision |
|---|---|
| Vehicles on a route sheet | Left out at first, since a bus shared with other transit routes counted all day. Added once that was corrected: [plan 8.6](README.md#where-the-plan-went) |
| Selected several results | The page is then about the map, with every legend and without figures |
| Many route sheets | No limit. The window shows how far it is and can stop it |
| Stops with one name on both sides of a street | Named once |
| A setting beside a result | Named under Method when it belongs to the question, and under Adjusted only if it is not as usual |
