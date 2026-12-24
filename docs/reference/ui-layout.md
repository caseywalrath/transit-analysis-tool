# UI layout

## The screen

```
+--------------------------------------------------------------------------------+
| Toolbar: workflow | draw tools/actions | view controls | location search       |
+------------+------------------------------------------------+------------------+
| Attributes |              Live map (flex)                   | Feature/Layers   |
| dock       |                                                | panel (250px)    |
| (320px)    |    Floating analysis panel docks right over the map               |
+------------+------------------------------------------------+------------------+
```

The attributes dock (`#attr-dock`, `--ad-width`) overlays the map's left edge only while open; it never resizes the map.

The right panel's width is the `--fp-width` custom property in `:root` (`css/style.css`, currently 250px). `#feature-panel` uses it directly and `.module-popup`'s right gutter is `calc(var(--fp-width) + 25px)`, so change the variable, never the individual rules. The map controls (zoom, basemap switcher), floating legends and the panel's collapse tab are all positioned relative to `#map` or the panel itself, so they follow the width automatically; the collapsed (24px) and present-mode rules deliberately stay explicit.

## Dormant legacy sidebar

`#sidebar-wrap` ships `display:none`; nothing calls `App.sidebar.render()`. It is retained code, not navigation. Data actions live in the toolbar Add Data menu; analyses in the toolbar Analysis menu (General / Access / Demand & Land Use / Service & Cost, set by each module's `menuGroup`). Selecting an analysis opens a non-modal floating panel over the live map; active choropleths show a floating legend at bottom-left.

## Feature panel (right)

Width is `--fp-width` in `css/style.css` `:root` (250px); `.module-popup`'s right gutter derives from it — change the variable, not individual rules.

- Rows: `div.fp-item-wrapper` holds `div.fp-item` plus a hidden `div.fp-delete-confirm` strip (shown on trash click). Row click selects on the map and opens the attributes dock (`#attr-dock`, see `drawing-and-features.md`); rows have no gear icon.
- **Features | Layers tabs:** `.fp-header` holds `.fp-tab-btn[data-fptab="features"|"layers"]`. Panes `#fp-tab-features` (feature list, Labels/Text, Feature Settings) and `#fp-tab-layers` (rendered by `js/core/layers-panel.js`, see `layers-and-styling.md`). `#fp-slider-popover` sits outside both panes so the scrubber works from either. All drawn-feature appearance editing (`App.featureSettings` defaults + per-feature overrides) lives in the Layers tab / Appearance popover; per-feature buffer radius is in the attributes dock.
- **Sorting:** `#fp-sort-btn` (Features tab only) and right-click on the header open one `App.showContextMenu` menu (items may carry `checked`/`divider`): Name/Type/Date added/Group, Ascending, Show groups. **Display-only** — sorts a copy from `collectAllFeatures()` (`App.collectDrawnFeatures`); never reorders `App.points`/`lines`/`routes`/`polygons` or map draw order. Missing values sink to the bottom in both directions; name is the final tiebreaker; descending reverses only the primary key. "Date added" reads a lazily stamped `properties.seq`. Persisted as additive cache fields `featureSortMode`/`featureSortAsc`/`featureShowGroups`. Labels and Text always sort by name.

**Shared panel chrome** (`css/style.css`): every disclosure caret (`.lp-caret`, `.fp-section-toggle`, `.fp-group-toggle`, `.module-inputs-caret`, `.ad-caret`) is the same ▾ glyph, pointing right when closed and down when open (`.open`, or the container's collapsed class). Section headings (`.ad-section-head`, `.module-inputs-label`, `.fp-section-header`, `.fp-settings-header`) share one type rule, and panel header icon buttons (`.module-popup-collapse`/`-close`, `.ad-btn`) share one size/hover rule. Extend those grouped rules rather than restyling one panel.
