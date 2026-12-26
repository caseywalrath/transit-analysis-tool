import { Search, SquarePlus } from 'lucide-react'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { boundaryAt } from '../../data/boundaries.ts'
import { searchPlaces, type Place } from '../../data/placeSearch.ts'
import { parse } from '../../engines/coordParse.ts'
import { addFeature } from '../../project/add.ts'
import { membersOf, usedBy } from '../../project/items.ts'
import { isPart, search, type Row } from '../../project/list.ts'
import { store } from '../../session.ts'
import { mapCommands, select, view } from '../../view.ts'
import { leaveDrawing } from '../actions.ts'
import { Button } from '../controls/Button.tsx'
import { Notice } from '../controls/Notice.tsx'
import { Progress } from '../controls/Progress.tsx'
import { nextIndex } from '../controls/roving.ts'
import { useAllFeeds, useFeeds, useProject, useReads, useView } from '../hooks.ts'
import { warnings } from '../warnings.ts'
import { placeOf, searchFeeds, searchParts } from './feedRows.ts'
import { Mark } from './Mark.tsx'
import { Tree } from './Tree.tsx'

type Looked = 'waiting' | 'failed' | 'none' | Place[] | null

const goTo = ({ at, zoom, bounds }: Place) => mapCommands.send({ do: 'goTo', at, zoom, bounds })

/** The left panel: the search field, then the project's things or what the search found. */
export function ProjectList() {
  const project = useProject((current) => current)
  const renaming = useView((current) => current.renaming)
  const [text, setText] = useState('')
  const [looked, setLooked] = useState<Looked>(null)
  /** The place whose outline is being fetched, or could not be. */
  const [outline, setOutline] = useState<{ place: Place; failed: boolean } | null>(null)
  const request = useRef<AbortController>(null)
  const results = useRef<HTMLDivElement>(null)
  const layers = useAllFeeds()
  const { opened } = useFeeds()
  const read = useReads()
  const rows = useMemo(() => [...search(project, text), ...searchFeeds(project, layers, text), ...searchParts(project, text)], [project, text, opened, read])
  const used = usedBy(project)

  const change = (next: string) => {
    request.current?.abort()
    setLooked(null)
    setOutline(null)
    setText(next)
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
    try {
      const places = await searchPlaces(text, view.get().center, controller.signal)
      if (controller.signal.aborted) return
      setLooked(places.length ? places : 'none')
      if (places.length === 1 && (parse(text) || !rows.length)) goTo(places[0]!)
    } catch {
      if (!controller.signal.aborted) setLooked('failed')
    }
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

  const open = (row: Row) => {
    const place = isPart(row.kind) ? placeOf(project, row.id) : null
    const ids = place ? [place.layer.id] : row.kind === 'group' ? membersOf(project, row.id) : [row.id]
    leaveDrawing()
    select(ids, place ? place.shapes : undefined)
    mapCommands.send({ do: 'fit', ids })
  }

  const field = () => document.querySelector<HTMLInputElement>('.search input')!
  const buttons = () => [...(results.current?.querySelectorAll<HTMLButtonElement>('.found') ?? [])]

  const onFieldKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Enter' && text.trim()) void lookUp()
    else if (event.key === 'ArrowDown') {
      const first = text.trim() ? buttons()[0] : document.querySelector<HTMLElement>('.tree [tabindex="0"]')
      first?.focus()
    } else if (event.key === 'Escape') {
      if (text) change('')
      else event.currentTarget.blur()
    } else return
    event.preventDefault()
  }

  const onResultKey = (event: KeyboardEvent) => {
    const all = buttons()
    const index = all.indexOf(event.target as HTMLButtonElement)
    if (index < 0 || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return
    event.preventDefault()
    if (index === 0 && event.key === 'ArrowUp') field().focus()
    else all[nextIndex(event.key, index, all.length)!]!.focus()
  }

  return (
    <>
      <div className="search">
        <Search size={14} strokeWidth={1.75} aria-hidden />
        <input type="text" className="c-input" aria-label="Search" placeholder="Search" value={text} onChange={(event) => change(event.target.value)} onKeyDown={onFieldKey} />
      </div>
      <div className="list-body">
        {!text.trim() ? (
          <Tree key={project.id} />
        ) : (
          <div ref={results} className="results" onKeyDown={onResultKey}>
            {rows.map((row) => {
              const numbers = (used.get(row.id) ?? []).map((id) => project.transitRoutes[id]!.number).filter(Boolean)
              return (
                <button key={row.id} type="button" className="row found" onClick={() => open(row)}>
                  <Mark kind={row.kind} item={row.item} />
                  <span className="row-name">{row.item.name || ('number' in row.item && row.item.number)}</span>
                  {numbers.length > 0 && <span className="row-routes">{numbers.join(', ')}</span>}
                </button>
              )
            })}
            {looked === null && (
              <button type="button" className="row found" onClick={() => { field().focus(); void lookUp() }}>
                <Search className="mark" size={16} strokeWidth={1.75} aria-hidden />
                <span className="row-name">Search places</span>
              </button>
            )}
            {looked === 'waiting' && <Progress label="Searching" share={null} />}
            {looked === 'failed' && <Notice kind="error" text={warnings.searchFailed} action={{ label: 'Retry', onClick: () => void lookUp() }} />}
            {looked === 'none' && <Notice kind="error" text={warnings.noPlaces} />}
            {Array.isArray(looked) && (
              <>
                <h2 className="heading">Places</h2>
                {looked.map((place) => (
                  <Fragment key={`${place.name}|${place.context}`}>
                    <button type="button" className="row found place" onClick={() => goTo(place)}>
                      <span className="row-name">{place.name}</span>
                      {place.context && <span className="row-context" title={place.context}>{place.context}</span>}
                    </button>
                    {place.boundary && (
                      <div className="place-action">
                        <Button kind="quiet" icon={SquarePlus} disabled={outline?.failed === false} onClick={() => void addBoundary(place)}>
                          Add boundary<span className="sr-only"> of {place.name}</span>
                        </Button>
                      </div>
                    )}
                    {outline?.place === place && (outline.failed ? <Notice kind="error" text={warnings.noBoundary} /> : <Progress label="Adding boundary" share={null} />)}
                  </Fragment>
                ))}
              </>
            )}
          </div>
        )}
      </div>
    </>
  )
}
