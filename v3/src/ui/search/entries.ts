// What Search finds besides places, with what choosing each does.
import { Settings, type LucideIcon } from 'lucide-react'
import { find } from '../../engines/find.ts'
import { membersOf } from '../../project/items.ts'
import { isPart, search, type Row } from '../../project/list.ts'
import type { FeedLayer, ShapesLayer } from '../../project/routes.ts'
import type { Id, Project } from '../../project/types.ts'
import { mapCommands, openSettings, select } from '../../view.ts'
import { analysesNow, leaveDrawing } from '../actions.ts'
import { stopAdding } from '../add/adding.ts'
import { commandsNow } from '../commands.ts'
import { placeOf, rowOf, searchFeeds, searchParts } from '../list/feedRows.ts'
import { figuresOf, type Side } from '../results/figures.ts'
import { searchStops, searchValues, shapesWith } from './contents.ts'
import { settingsNow } from './settings.ts'
import { noteUse } from './used.ts'
import { FIGURE_WORDS, WORDS } from './words.ts'

export type AppGroup = 'analyses' | 'commands' | 'settings'
/** Something of the app itself. */
export interface AppEntry {
  group: AppGroup
  id: string
  name: string
  words?: readonly string[] | undefined
  /** Where it is, in the app's own words. */
  part?: string | undefined
  /** The heading of an analysis in its menu, which says too little to be found by. */
  heading?: string
  icon: LucideIcon
  value?: string | null
  /** Shown on hover. */
  about?: string | undefined
  disabled?: boolean | undefined
  run: () => void
}
/** Something in the project. */
export interface ItemEntry { group: 'items'; id: string; row: Row; run: () => void }
/** A figure of a result, as its panel writes it. */
export interface FigureEntry {
  group: 'figures'
  id: string
  name: string
  words?: readonly string[] | undefined
  /** What its panel says above it. */
  part?: string | undefined
  sides: readonly Side[]
  /** The result that it is from. */
  from: { id: Id; name: string }
  run: () => void
}
/** A stop of a feed, or a value in the table of a layer. */
export interface ContentEntry {
  group: 'contents'
  id: string
  name: string
  /** Where it is. */
  part: string
  /** How many shapes have the value, when it is more than one. */
  count?: number | undefined
  layer: FeedLayer | ShapesLayer
  isStop: boolean
  run: () => void
}
/** The first of some entries, and how many there are in all. */
export interface FoundContents { entries: ContentEntry[]; total: number }
export type FoundEntry = AppEntry | ItemEntry | FigureEntry | ContentEntry

const ITEM = 'item.'
/** Selects something and brings it into view. */
function openRow(project: Project, row: Row): void {
  const place = isPart(row.kind) ? placeOf(project, row.id) : null
  const ids = place ? [place.layer.id] : row.kind === 'group' ? membersOf(project, row.id) : [row.id]
  // A place in a layer is known by its name, which is not to be kept, so its layer stands for it.
  noteUse(ITEM + (row.kind === 'place' && place ? place.layer.id : row.id))
  leaveDrawing()
  select(ids, place ? place.shapes : undefined)
  mapCommands.send({ do: 'fit', ids })
}
const itemEntry = (project: Project, row: Row): ItemEntry => ({ group: 'items', id: ITEM + row.id, row, run: () => openRow(project, row) })

export const findItems = (project: Project, feeds: readonly FeedLayer[], text: string): ItemEntry[] =>
  [...search(project, text), ...searchFeeds(project, feeds, text), ...searchParts(project, text)].map((row) => itemEntry(project, row))

/** Its layer stands for it in what was used, since that keeps no names. */
function openShapes({ id }: FeedLayer | ShapesLayer, shapes: readonly number[]): void {
  noteUse(ITEM + id)
  leaveDrawing()
  select([id], shapes)
  mapCommands.send({ do: 'fit', ids: [id] })
}
export function findStops(feeds: readonly FeedLayer[], text: string): FoundContents {
  const { some, total } = searchStops(feeds, text)
  return { total, entries: some.map(({ key, name, code, layer, shape }) => ({ group: 'contents', id: `stop.${key}`, name, part: [code, layer.name].filter(Boolean).join(', '), layer, isStop: true, run: () => openShapes(layer, [shape]) })) }
}
/** In the tables of layers that are open. */
export function findValues(project: Project, text: string): FoundContents {
  const { some, total } = searchValues(project, text)
  return { total, entries: some.map(({ layer, column, value, count }) => ({
    group: 'contents', id: `value.${JSON.stringify([layer.id, column, value])}`, name: String(value), part: `${column}, ${layer.name}`, count: count > 1 ? count : undefined, layer, isStop: false,
    run: () => openShapes(layer, shapesWith({ layer, column, value })),
  })) }
}

/** The figures of every result with an answer, in the order of the results. */
export const figureEntries = (project: Project): FigureEntry[] => project.order.flatMap((id) => {
  const result = project.results[id]
  return result ? figuresOf(project, result).map(({ id: figure, label, part, sides }): FigureEntry => ({
    group: 'figures', id: `figure.${id}.${figure}`, name: label, words: FIGURE_WORDS[figure], part, sides: sides.filter(({ text }) => text), from: { id, name: result.name },
    run: () => openRow(project, { id, kind: 'result', item: result }),
  })) : []
})
/** Some of the words may be of the result, as in "downtown residents", but not all of them: the result itself is found by those. */
export function findFigures(entries: readonly FigureEntry[], text: string): FigureEntry[] {
  const own = new Set(text.trim().split(/\s+/).flatMap((word) => find(entries, word)))
  return find(entries.map((entry) => ({ entry, id: entry.id, name: entry.name, words: entry.words, part: `${entry.part ?? ''} ${entry.from.name}` })), text).flatMap(({ entry }) => (own.has(entry) ? [entry] : []))
}

/** Everything of the app that can be found, in the order of its menus. */
export const appEntries = (project: Project): AppEntry[] => [
  ...analysesNow(project).map(({ id, label, heading, about, needs, disabled, icon, onSelect }): AppEntry =>
    ({ group: 'analyses', id, name: label, heading, icon, about: disabled ? needs : about, disabled, run: onSelect })),
  ...commandsNow(project).map(({ id, label, name = label, part, about, icon, disabled, run }): AppEntry => ({ group: 'commands', id, name, part, about, icon, disabled, run })),
  ...settingsNow(project).map(({ id, section, field, name, value, leadsTo }, _, all): AppEntry => ({
    group: 'settings', id, name, value, icon: Settings, part: field === null ? undefined : all.find((one) => one.section === section)!.name,
    run() {
      noteUse(id)
      // They show only with Select, and leaving a tool may select what it drew, which closes them.
      leaveDrawing()
      stopAdding()
      openSettings(section, leadsTo ?? field)
    },
  })),
].map((entry) => (WORDS[entry.id] ? { ...entry, words: WORDS[entry.id] } : entry))

export const findApp = (entries: readonly AppEntry[], text: string): Record<AppGroup, AppEntry[]> => {
  const found = find(entries, text)
  const of = (group: AppGroup) => found.filter((entry) => entry.group === group)
  return { analyses: of('analyses'), commands: of('commands'), settings: of('settings') }
}

/** Those of some ids that are here now, at most so many. */
export function entriesOf(project: Project, entries: readonly AppEntry[], ids: readonly string[], most: number): FoundEntry[] {
  const known = new Map(entries.map((entry) => [entry.id, entry]))
  const found: FoundEntry[] = []
  for (const id of ids) {
    const row = id.startsWith(ITEM) ? rowOf(project, id.slice(ITEM.length)) : null
    const entry = row ? itemEntry(project, row) : known.get(id)
    if (entry) found.push(entry)
    if (found.length === most) break
  }
  return found
}
