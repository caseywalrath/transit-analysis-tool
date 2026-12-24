import { saveCsv } from './save.ts'
import { DataTable, type Column } from './table/DataTable.tsx'
import { areaColumns, comparisonRow, type AreaRow } from './table/areaComparison.ts'
import { toCSV } from './table/tableModel.ts'
import { useEffect, useRef, useState } from 'react'
import { areaState, closeArea, rememberArea } from '../areaState.ts'
import { boundaryAt } from '../data/boundaries.ts'
import { searchPlaces, type Place } from '../data/placeSearch.ts'
import { areaSqMi } from '../engines/areas.ts'
import type { Counts } from '../engines/people.ts'
import { whole } from '../format.ts'
import { layerData } from '../layerData.ts'
import { addFeature } from '../project/add.ts'
import { dropEmptyGroups, removeItems } from '../project/arrange.ts'
import { censusFor } from '../project/forecast.ts'
import { isShapes } from '../project/routes.ts'
import { isStudyArea, moveToArea, parentArea, setStudyArea, studyAreas } from '../project/studyAreas.ts'
import type { Id, Parts, PolygonFeature, Project } from '../project/types.ts'
import { hasUsualName, newName } from '../resultNames.ts'
import { store } from '../session.ts'
import { mapCommands, select, view } from '../view.ts'
import { run } from '../worker/run.ts'
import { Button } from './controls/Button.tsx'
import { Dialog } from './controls/Dialog.tsx'
import { SelectField } from './controls/SelectField.tsx'
import { Switch } from './controls/Switch.tsx'
import { Value } from './details/Value.tsx'
import { useProject, useStore, useView } from './hooks.ts'
import { stopAdding } from './add/adding.ts'

const cached = new Map<string, Counts>()
function AreaComparison({ project, onClose }: { project: Project; onClose: () => void }) {
  const areas = studyAreas(project)
  const census = censusFor(project)
  const keys = areas.map(area => JSON.stringify([project.id, area.parts, census]))
  const [answers, setAnswers] = useState(new Map<string, Counts | null>())
  const [selected, setSelected] = useState<string[]>([])
  const order = useRef<{ columns: Column<AreaRow>[]; rows: AreaRow[] } | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    // One boundary at a time keeps large county requests from competing for data.
    async function load() {
      for (const [i, area] of areas.entries()) {
        const key = keys[i]!
        const counts = cached.get(key) ?? await run('countIn', { parts: area.parts, census }, { signal }).catch(() => null)
        if (signal.aborted) return
        setAnswers(previous => new Map(previous).set(key, counts))
      }
    }
    void load()
    return () => controller.abort()
  }, [JSON.stringify(keys)])
  const rows = areas.map((area, i) => comparisonRow(area.id, area.name, areaSqMi(area.parts), answers.get(keys[i]!)))
  const download = () => {
    if (order.current) saveCsv(project.name + ' - Study areas', toCSV(order.current.columns, order.current.rows))
  }
  return <Dialog title="Compare study areas" onClose={onClose} actions={
    <Button kind="main" disabled={keys.some(key => !answers.has(key))} onClick={download}>Export CSV</Button>
  }>
    <div className="area-comparison">
      <DataTable label="Study areas" columns={areaColumns} rows={rows} rowId={row => row.id} selected={selected} onSelect={setSelected} order={order} />
    </div>
  </Dialog>
}

export function AreaSummary({ area }: { area: PolygonFeature }) {
  const project = useProject(p => p)
  const census = censusFor(project)
  const [comparing, setComparing] = useState(false)
  const key = JSON.stringify([project.id, area.parts, census])
  const [answer, setAnswer] = useState<{ key: string; counts?: Counts }>()
  useEffect(() => {
    if (cached.has(key)) return
    const controller = new AbortController()
    run('countIn', { parts: area.parts, census }, { signal: controller.signal }).then(counts => {
      if (controller.signal.aborted) return
      if (counts.jobs.value !== null && counts.residents.value !== null) {
        if (cached.size >= 24) cached.delete(cached.keys().next().value!)
        cached.set(key, counts)
      }
      setAnswer({ key, counts })
    }, () => { if (!controller.signal.aborted) setAnswer({ key }) })
    return () => controller.abort()
  }, [key])
  const counts = cached.get(key) ?? (answer?.key === key ? answer.counts : undefined)
  const size = areaSqMi(area.parts)
  const value = (n: number | null | undefined, density = false) => n == null ? (counts || answer?.key === key ? 'Unavailable' : '…') : density && !size ? '—' : whole(density ? n / size : n)
  return <>
    <Value label="Residents">{value(counts?.residents.value)}</Value>
    <Value label="Jobs">{value(counts?.jobs.value)}</Value>
    <Value label="Residents per sq mi">{value(counts?.residents.value, true)}</Value>
    <Value label="Jobs per sq mi">{value(counts?.jobs.value, true)}</Value>
    {studyAreas(project).length > 1 && <Button onClick={() => setComparing(true)}>Compare study areas</Button>}
    {comparing && <AreaComparison project={project} onClose={() => setComparing(false)} />}
    <Switch label="Boundary" checked={!area.boundaryHidden} onChange={show => store.edit('Show boundary', draft => {
      const polygon = draft.features[area.id]
      if (polygon?.type === 'polygon') {
        if (show) delete polygon.boundaryHidden
        else polygon.boundaryHidden = true
      }
    })} />
  </>
}

type Shape = { name: string; parts: Parts }
function AddArea({ project }: { project: Project }) {
  const [mode, setMode] = useState('draw')
  const [query, setQuery] = useState('')
  const [places, setPlaces] = useState<Place[]>([])
  const [message, setMessage] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [source, setSource] = useState('')
  const [records, setRecords] = useState<Shape[]>([])
  const task = useRef<AbortController | null>(null)
  useEffect(() => () => task.current?.abort(), [])
  const start = () => {
    task.current?.abort()
    task.current = new AbortController()
    setMessage('Loading…')
    return task.current.signal
  }
  const finish = (shapes: Shape[], ids: string[] = []) => {
    if (project.id !== store.get().id) return
    closeArea()
    stopAdding()
    view.set({ tool: 'select', listOpen: true })
    const made = [...ids]
    store.edit('Add study area', draft => {
      for (const shape of shapes) made.push(addFeature(draft, { type: 'polygon', ...shape }))
      for (const id of made) setStudyArea(draft, id, true)
      dropEmptyGroups(draft)
    })
    select(made)
    mapCommands.send({ do: 'fit', ids: made })
  }
  const search = async () => {
    const signal = start()
    setPlaces([])
    try {
      const found = (await searchPlaces(query, view.get().center, signal)).filter(p => p.boundary)
      if (signal.aborted) return
      setPlaces(found)
      setMessage(found.length ? '' : 'No city or county found')
    } catch { if (!signal.aborted) setMessage('Search unavailable') }
  }
  const boundary = async (place: Place) => {
    const signal = start()
    const shape = await boundaryAt(place.boundary!, place.name, place.at).catch(() => null)
    if (!signal.aborted) shape ? finish([shape]) : setMessage('Boundary unavailable')
  }
  const load = async (id: string) => {
    setSource(id)
    setSelected([])
    setRecords([])
    const layer = project.layers[id]
    if (!isShapes(layer)) return
    const signal = start()
    const collection = await layerData(layer).catch(() => null)
    if (signal.aborted) return
    const column = layer.source.nameColumn
    const shapes = collection?.features.flatMap(({ geometry, properties }, i) => {
      const parts = geometry?.type === 'MultiPolygon' ? geometry.coordinates : geometry?.type === 'Polygon' ? [geometry.coordinates] : null
      const name = properties?.[column ?? 'name'] ?? properties?.NAME ?? layer.name + ' ' + (i + 1)
      return parts?.length ? [{ name: String(name), parts: parts as Parts }] : []
    }) ?? []
    setRecords(shapes)
    setMessage(shapes.length ? '' : 'No polygon records available')
  }
  const add = () => {
    if (mode === 'draw') {
      closeArea()
      stopAdding()
      view.set({ tool: 'select' })
      areaState.set({ drawing: project.id })
      view.set({ tool: 'polygon', listOpen: true })
    } else if (mode === 'polygon') finish([], selected)
    else finish(selected.map(index => records[Number(index)]!))
  }
  const polygons = Object.values(project.features).filter(f => f.type === 'polygon' && !isStudyArea(project, f.id) && !f.locked)
  const options = mode === 'polygon' ? polygons : records.map(({ name }, i) => ({ id: String(i), name }))
  return <Dialog title="Add study area" onClose={closeArea} actions={<>
    <Button onClick={closeArea}>Cancel</Button>
    {mode !== 'city' && <Button kind="main" onClick={add} disabled={mode !== 'draw' && !selected.length}>{mode === 'draw' ? 'Draw' : 'Add'}</Button>}
  </>}>
    <SelectField label="Source" options={[{ value: 'draw', label: 'Draw' }, { value: 'city', label: 'City or county' }, { value: 'polygon', label: 'Existing polygon' }, { value: 'layer', label: 'From layer' }]} value={mode}
      onChange={value => { task.current?.abort(); setMode(value); setMessage(''); setSelected([]); setPlaces([]); setSource(''); setRecords([]) }} />
    {mode === 'city' && <>
      <div className="area-search"><input className="c-input" aria-label="City or county" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && query.trim()) void search() }} /><Button disabled={!query.trim()} onClick={() => void search()}>Search</Button></div>
      {places.map((p, i) => <Button key={i} kind="quiet" onClick={() => void boundary(p)}>{[p.name, p.context].filter(Boolean).join(', ')}</Button>)}
    </>}
    {mode === 'layer' && <SelectField label="Layer" value={source} options={[{ value: '', label: 'Select layer', disabled: true }, ...Object.values(project.layers).filter(l => isShapes(l) && l.source.has.includes('polygon')).map(l => ({ value: l.id, label: l.name }))]} onChange={id => void load(id)} />}
    {mode === 'polygon' && !options.length && <div>No other polygons</div>}
    {!!options.length && <div className="area-options">{options.map(({ id, name }) => <label key={id}><input type="checkbox" checked={selected.includes(id)} onChange={e => setSelected(e.target.checked ? [...selected, id] : selected.filter(k => k !== id))} /> {name}</label>)}</div>}
    {message && <div role="status">{message}</div>}
  </Dialog>
}

function RemoveArea({ project, ids }: { project: Project; ids: readonly Id[] }) {
  const options = studyAreas(project).filter(area => !ids.includes(area.id))
  const [to, setTo] = useState(options[0]?.id ?? '')
  const dependent = Object.values(project.results).filter(r => ids.includes(parentArea(project, r) ?? '') && !ids.includes(r.id))
  const remove = () => {
    store.edit('Remove study area', draft => {
      for (const item of dependent) {
        if (to) {
          const result = draft.results[item.id]!
          const automatic = hasUsualName(draft, result)
          moveToArea(result, to)
          if (automatic) result.name = newName(draft, result, result.id)
        }
      }
      removeItems(draft, [...ids, ...(!to ? dependent.map(r => r.id) : [])])
    })
    closeArea()
    select([])
  }
  return <Dialog title="Delete study area?" onClose={closeArea} actions={<><Button onClick={closeArea}>Cancel</Button><Button kind="danger" disabled={dependent.some(r => r.locked)} onClick={remove}>{to ? 'Move results and delete area' : 'Delete area and results'}</Button></>}>
    <div className="area-options">{dependent.map(r => <span key={r.id}>{r.name}{r.locked ? ' (locked)' : ''}</span>)}</div>
    <SelectField label="Results" value={to} options={[...options.map(a => ({ value: a.id, label: 'Move to ' + a.name })), { value: '', label: 'Delete with area' }]} onChange={setTo} />
  </Dialog>
}

export function StudyAreas() {
  const project = useProject(p => p)
  const selected = useView(v => v.selected)
  const { request } = useStore(areaState)
  useEffect(() => {
    if (selected.length !== 1) return
    const id = selected[0]!
    const result = project.results[id]
    rememberArea(project, result ? parentArea(project, result) ?? '' : id)
  }, [project, selected])
  useEffect(() => () => areaState.set({ request: null, drawing: null, setup: null }), [project.id])
  if (!request) return null
  if (request.type === 'demote') {
    const convert = () => {
      store.edit('Convert to polygon', draft => setStudyArea(draft, request.id, false))
      closeArea()
    }
    return <Dialog title="Convert to polygon?" onClose={closeArea} actions={<>
      <Button onClick={closeArea}>Cancel</Button>
      <Button kind="main" onClick={convert}>Keep results and convert</Button>
    </>}>
      <div className="area-options">{Object.values(project.results).filter(result => parentArea(project, result) === request.id).map(result => <span key={result.id}>{result.name}</span>)}</div>
    </Dialog>
  }
  if (request.type === 'add') return <AddArea project={project} />
  if (request.type === 'remove') return <RemoveArea project={project} ids={request.ids} />
  return null
}
