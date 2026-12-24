# Phase 1: frame and map

> Record of a finished phase, not a current rule. The [archive](README.md) says what changed afterward and where each part is now.

**Afterward you can:** open the app on a map, search for a place, see a project's transit routes, features and layers in one list, select on the map or in the list, rename, reorder, group, hide and delete, read details on the right and a table along the bottom.

## Choices

1. **The map fills the space right of the list.** Details and the table lie over it, so opening them never shifts or resizes the map. If the thing you clicked would end up covered, the map glides just enough to show it.
2. **Nothing selected means no right panel.** Clicking the project's name opens the project there.
3. **The map draws from a description.** `src/map/scene.ts` turns the project into map data and layers, a pure function. `src/map/apply.ts` sends only what changed. No other file adds a source or a layer, so order and leftovers cannot go wrong.
4. **Order on the map, bottom to top:** base map, reference layers, results, polygons, selection glow, transit route casing, lines, points, text, editing handles. Within one kind, the list decides: higher in the list is on top.
5. **What the list leaves out:** drawings and stops that belong to a transit route. The transit route stands for them. Search, the map and the table still reach them.
6. **Deleting a transit route** deletes its path drawings and stops unless another transit route uses them. Undo brings all of it back.
7. **Groups are one level deep** and can mix transit routes and features. A group with any transit route sits under Transit routes, otherwise under Features. Selecting a group selects its members.
8. **Clicking the same spot again** picks the next thing underneath.
9. **Text on the map** is drawn by the map in Inter from the page. No font downloads.
10. **Camera, base map, folded panels** are remembered per project in this browser, not in the project file and not in undo.
11. **Base maps:** Light, Dark, Streets, OpenStreetMap, Satellite, and Esri's grays instead of Light and Dark when CARTO refuses the key. Light and Dark swap with the theme.

## Shapes others build on

| File | Holds |
|---|---|
| `src/view.ts` | `view` store: `selected`, `hover`, `tool`, `projectOpen`, `listOpen`, `table`, `menu`, `renaming`, `baseMap`. `mapCommands`: zoom in, zoom out, fit to things, go to a place |
| `src/project/items.ts` | `itemOf`, `kindOf`, `nameOf`, `isUsedByRoute`, `extentOf`: read any listed thing by id |
| `src/project/list.ts` | `sections(project)` and `search(project, text)`: what the list shows |
| `src/project/arrange.ts` | `removeItems`, `moveItems`, `groupItems`, `ungroup`, `setHidden`, `rename`: edits that touch several places at once |
| `src/map/` | Map, scene, hit testing, base maps |
| `src/ui/table/` | `DataTable`, used by every later table |

`map` and `ui` never import each other. `main.tsx` hands the map to the frame.

## Differences from the main plan

- The free width rule in 6.1 becomes "what is visible between the panels", since panels lie over the map.
- `Restore` for panels is a small handle at the panel's edge, not a menu entry.

## Tasks

| Task | Class |
|---|---|
| 1.1 View store, items, list, arrange, with tests | P |
| 1.2 Map: scene, applying, base maps, selection, hover, camera | P |
| 1.3 Frame, header, list with renaming, dragging and menus, details panel, project panel, search, shortcuts | I |
| 1.4 `DataTable`: sort, edit in place, copy and paste, long lists, export hook | I |
| 1.5 Location search client | S |

## Done when

Section 9.1 of the main plan, plus: selecting 500 features at once stays under 100 ms, and every part works by keyboard.
