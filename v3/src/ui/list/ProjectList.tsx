import { Search } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { boundaryAt } from '../../data/boundaries.ts'
import type { Listed } from '../../data/catalog.ts'
import { searchPlaces, type Place } from '../../data/placeSearch.ts'
import { parse } from '../../engines/coordParse.ts'
import { addFeature } from '../../project/add.ts'
import { store } from '../../session.ts'
import { mapCommands, select, view } from '../../view.ts'
import { run } from '../../worker/run.ts'
import { leaveDrawing } from '../actions.ts'
import { runCommand } from '../commands.ts'
import { nextIndex } from '../controls/roving.ts'
import { useAllFeeds, useFeeds, useProject, useReads, useStore, useTheme, useView } from '../hooks.ts'
import { prepareLayers, ready } from '../search/contents.ts'
import { appEntries, entriesOf, figureEntries, findApp, findFigures, findItems, findStops, findValues } from '../search/entries.ts'
import { Agencies, Group, Places, type Agencies as Agency, type Looked, type Outline } from '../search/SearchResults.tsx'
import { usedLately } from '../search/used.ts'
import { Tree } from './Tree.tsx'

const goTo = ({ at, zoom, bounds }: Place) => mapCommands.send({ do: 'goTo', at, zoom, bounds })
/** Of what was used, in each part. */
const MOST_USED = 5
/** Rows that Enter can choose. */
const CHOICES = '.found:not([aria-disabled="true"], [data-late] *)'

/** The left panel: the search field, then the project's things or what the search found. */
export function ProjectList() {
  const project = useProject((current) => current)
  const renaming = useView((current) => current.renaming)
  const [text, setText] = useState('')
  /** The field was entered while empty, so what was used shows until something is typed or the field is left. */
  const [entered, setEntered] = useState(false)
  const [looked, setLooked] = useState<Looked>(null)
  const [outline, setOutline] = useState<Outline>(null)
  const [agencies, setAgencies] = useState<Agency>(null)
  const request = useRef<AbortController>(null)
  const field = useRef<HTMLInputElement>(null)
  const results = useRef<HTMLDivElement>(null)
  const layers = useAllFeeds()
  const { opened } = useFeeds()
  const read = useReads()
  const isTyped = !!text.trim()

  // Which commands are there, and which is chosen, follows these too.
  const selected = useView((current) => current.selected)
  const shapes = useView((current) => current.shapes)
  const tableOpen = useView((current) => current.tableOpen)
  const theme = useTheme()
  const isOpen = isTyped || entered
  const entries = useMemo(() => (isOpen ? appEntries(project) : []), [isOpen, project, selected, shapes, tableOpen, theme, opened])
  const items = useMemo(() => findItems(project, layers, text), [project, text, opened, read])
  const stops = useMemo(() => findStops(layers, text), [project.layers, text, opened])
  // Reading the tables of layers waits until something is typed.
  const { layers: allLayers } = project
  useEffect(() => { if (isTyped) void prepareLayers({ layers: allLayers }) }, [isTyped, allLayers, read])
  const { count: prepared } = useStore(ready)
  const values = useMemo(() => findValues(project, text), [allLayers, project.order, text, prepared, read])
  const { analyses, commands, settings } = useMemo(() => findApp(entries, text), [entries, text])
  const known = useMemo(() => (isTyped ? figureEntries(project) : []), [isTyped, project, opened])
  const figures = useMemo(() => findFigures(known, text), [known, text])
  const used = useMemo(() => {
    if (!entered) return null
    const { recent, before } = usedLately()
    const lists = { recent: entriesOf(project, entries, recent, MOST_USED), before: entriesOf(project, entries, before, MOST_USED) }
    return lists.recent.length || lists.before.length ? lists : null
  }, [entered, project, entries])
  const isFound = items.length + stops.total + figures.length + analyses.length + commands.length + settings.length + values.total > 0

  const change = (next: string) => {
    request.current?.abort()
    setLooked(null)
    setAgencies(null)
    setOutline(null)
    setText(next)
    setEntered(false)
  }
  // Renaming happens in the tree, which a search covers.
  useEffect(() => {
    if (renaming) change('')
  }, [renaming])
  useEffect(() => () => request.current?.abort(), [])

  const lookUp = async () => {
    request.current?.abort()
    const controller = (request.current = new AbortController())
    setLooked('waiting')
    setOutline(null)
    if (!parse(text)) void lookUpAgencies(controller.signal)
    try {
      const places = await searchPlaces(text, view.get().center, controller.signal)
      if (controller.signal.aborted) return
      setLooked(places.length ? places : 'none')
      if (places.length === 1 && (parse(text) || !isFound)) goTo(places[0]!)
    } catch {
      if (!controller.signal.aborted) setLooked('failed')
    }
  }

  const lookUpAgencies = async (signal = request.current!.signal) => {
    setAgencies('waiting')
    const found = await run('timetablesNamed', { text }).catch(() => null)
    if (!signal.aborted) setAgencies(found ?? 'failed')
  }
  /** Where an agency runs, with the feeds there to choose from. */
  const goToAgency = ({ box: [west, south, east, north] }: Listed) => {
    runCommand('add.gtfs')
    mapCommands.send({ do: 'goTo', at: [(west + east) / 2, (south + north) / 2], bounds: [[west, south], [east, north]] })
  }

  /** Adds the outline of a city or county as a polygon. */
  const addBoundary = async (place: Place) => {
    setOutline({ place, failed: false })
    const projectId = project.id
    const found = await boundaryAt(place.boundary!, place.name, place.at).catch(() => null)
    setOutline(found ? null : { place, failed: true })
    if (!found || store.get().id !== projectId) return
    let id = ''
    store.edit('Add boundary', (draft) => { id = addFeature(draft, { type: 'polygon', ...found }) })
    leaveDrawing()
    select([id])
    mapCommands.send({ do: 'fit', ids: [id] })
  }

  const buttons = (which = '.found') => [...(results.current?.querySelectorAll<HTMLButtonElement>(which) ?? [])]
  // What Enter chooses is marked while the field has the focus, and read out with it.
  useLayoutEffect(() => {
    const first = isTyped && !parse(text) ? buttons(CHOICES)[0] : undefined
    for (const row of buttons('[data-first]')) if (row !== first) { delete row.dataset.first; row.removeAttribute('id') }
    if (first) { first.dataset.first = ''; first.id = 'search-first' }
    if (first) field.current!.setAttribute('aria-describedby', first.id)
    else field.current!.removeAttribute('aria-describedby')
  })
  const onEnter = (isPlaces: boolean) => {
    const first = isPlaces || parse(text) ? undefined : buttons(CHOICES)[0]
    if (first) first.click()
    // Asked already.
    else if (looked !== 'waiting') void lookUp()
  }

  const onFieldKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    const isMod = event.ctrlKey || event.metaKey
    // Held down, it would choose the same row again and again.
    if (event.key === 'Enter' && event.repeat) event.preventDefault()
    else if (event.key === 'Enter' && isTyped) onEnter(isMod)
    else if (isMod && ['f', 'k'].includes(event.key.toLowerCase())) event.currentTarget.select()
    else if (event.key === 'ArrowDown') {
      const first = isTyped || used ? buttons()[0] : document.querySelector<HTMLElement>('.tree [tabindex="0"]')
      first?.focus()
    } else if (event.key === 'Escape') {
      if (text) change('')
      else event.currentTarget.blur()
    } else return
    event.preventDefault()
  }

  const onResultKey = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && event.repeat) return event.preventDefault()
    if (event.key === 'Escape' && !isTyped) {
      event.preventDefault()
      event.stopPropagation()
      return field.current!.focus()
    }
    const all = buttons()
    const index = all.indexOf(event.target as HTMLButtonElement)
    if (index < 0 || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return
    event.preventDefault()
    if (index === 0 && event.key === 'ArrowUp') field.current!.focus()
    else all[nextIndex(event.key, index, all.length)!]!.focus()
  }

  return (
    <div
      className="list"
      onBlur={({ currentTarget, relatedTarget }) => { if (!currentTarget.contains(relatedTarget)) setEntered(false) }}
    >
      <div className="search">
        <Search size={14} strokeWidth={1.75} aria-hidden />
        <input
          ref={field} type="text" className="c-input" aria-label="Search" placeholder="Search" value={text}
          onFocus={() => { if (!text) setEntered(true) }} onChange={(event) => change(event.target.value)} onKeyDown={onFieldKey}
        />
      </div>
      <div className="list-body">
        {isTyped ? (
          <div ref={results} className="results" onKeyDown={onResultKey}>
            <Group project={project} title="In this project" text={text} entries={[...items, ...stops.entries]} total={items.length + stops.total} />
            <Group project={project} title="Figures" text={text} entries={figures} />
            <Group project={project} title="Analyses" text={text} entries={analyses} />
            <Group project={project} title="Commands" text={text} entries={commands} />
            <Group project={project} title="Settings" text={text} entries={settings} />
            <Places looked={looked} outline={outline} onLookUp={() => { field.current!.focus(); void lookUp() }} onGo={goTo} onAddBoundary={(place) => void addBoundary(place)} />
            <Agencies key={text} agencies={agencies} onChoose={goToAgency} onRetry={() => void lookUpAgencies()} />
            {/* Below the rest, since a layer can take a moment to be read, and Enter is not to change what it does meanwhile. */}
            <Group project={project} title="Layer values" text={text} entries={values.entries} total={values.total} isLate />
          </div>
        ) : used ? (
          <div
            ref={results} className="results" onKeyDown={onResultKey}
            // Some browsers take the focus from the field without giving it to the button, which would close this before the click.
            onMouseDown={(event) => event.preventDefault()}
            // Choosing one brings the list back.
            onClick={() => { setEntered(false); (document.activeElement as HTMLElement | null)?.blur() }}
          >
            <Group project={project} title="Recent" entries={used.recent} />
            <Group project={project} title="Used before" entries={used.before} />
          </div>
        ) : <Tree key={project.id} />}
      </div>
    </div>
  )
}
