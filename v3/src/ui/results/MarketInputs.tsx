// What a result of Market Analysis is about: where, how far around it, and what the map shows.
import { Footprints, MapPinned, Ruler } from 'lucide-react'
import { isPlace, isPoint, middayOf } from '../../analyses/index.ts'
import { yearsAhead } from '../../project/forecast.ts'
import { hasRoutes } from '../../project/routes.ts'
import { amountOf, isAllPolygons, measureOf, MOST, nearOf, remeasured, ruleOf, USUAL_WITHIN } from '../../project/near.ts'
import type { DemandResult, Id, NearRule, Project } from '../../project/types.ts'
import { AmountField } from '../controls/AmountField.tsx'
import { ChoiceField } from '../controls/Choice.tsx'
import { Switch } from '../controls/Switch.tsx'
import { useField } from '../details/useField.ts'
import { useProject } from '../hooks.ts'
import { AddPoint, DayField, edit, FieldGroup, PartField, PlacesPicker, RoutesFields, setDay, setTime, withUsed, YearField } from './fields.tsx'
import { allocationsOf, GeographyFields, GeographySettings } from './Geography.tsx'
import { Inputs, LEAST } from './inputs.tsx'
import { addPointTo } from './setupDraft.ts'

type Inputs = DemandResult['inputs']
/** A polygon by itself is the area of the result, which is then listed under it. */
function setPlaces(inputs: Inputs, chosen: readonly string[], project: Project): void {
  delete inputs.areaId
  delete inputs.around
  if (chosen.length === 1 && project.features[chosen[0]!]?.type === 'polygon' && !inputs.separate) inputs.areaId = chosen[0]!
  else inputs.around = [...chosen]
  if (chosen.length < 2) delete inputs.separate
}
/** What a result was about before it was about the entire project, for when it goes back. */
const before = new Map<Id, readonly string[]>()
const WAYS = [{ value: 'straight', label: 'Straight', full: 'Straight line', icon: Ruler }, { value: 'walk', label: 'Walk', full: 'Walk along streets', icon: Footprints }] as const
const OWN = { value: 'own', label: 'Own', full: 'Own distance of each place', icon: MapPinned } as const
function AreaFields({ result }: { result: DemandResult }) {
  const project = useProject((current) => current)
  const { id, inputs: { areaId, around, buffers, separate } } = result
  const chosen = around ?? (areaId ? [areaId] : null)
  const place = (keys: readonly string[]) => edit('Set area', result, ({ inputs }, draft) => setPlaces(inputs, keys, draft))
  const all = (isAll: boolean) => {
    if (isAll) before.set(id, chosen ?? [])
    edit('Set area', result, ({ inputs }, draft) => {
      const back = (before.get(id) ?? (draft.study.areaId ? [draft.study.areaId] : [])).filter((key) => isPlace(draft, key))
      if (!isAll) return setPlaces(inputs, back, draft)
      for (const name of ['areaId', 'around', 'buffers', 'separate'] as const) delete inputs[name]
    })
  }
  return (
    <>
      <Switch label="Entire project" checked={!chosen} onChange={all} />
      {chosen && <PlacesPicker label="Around" withRoutes sections={withUsed(project, (key) => isPlace(project, key))} chosen={chosen} onChange={place}
        beside={<AddPoint onClick={() => addPointTo(id, (draft, points) => { const own = draft.results[id]; if (own?.kind === 'demand') setPlaces(own.inputs, [...new Set([...own.inputs.around ?? (own.inputs.areaId ? [own.inputs.areaId] : []), ...points.filter((key) => isPoint(draft, key))])], draft) })} />} />}
      {!(chosen && isAllPolygons(project, chosen)) && <DistanceFields result={result} canBeOwn={!!buffers || differ(project, chosen ?? [])} />}
      {chosen && (chosen.length > 1 || separate) && <Switch label="Separate areas" checked={!!separate} onChange={(on) => edit('Set areas', result, ({ inputs }) => {
        if (!on) return void delete inputs.separate
        inputs.separate = true
        if (inputs.allocation === 'whole') delete inputs.allocation
      })} />}
    </>
  )
}
/** Whether the places have distances of their own that are not all the same. */
const differ = (project: Project, ids: readonly string[]): boolean => new Set(ids.filter((id) => project.features[id] && project.features[id].type !== 'polygon').map((id) => JSON.stringify(nearOf(project, id)))).size > 1
function DistanceFields({ result, canBeOwn }: { result: DemandResult; canBeOwn: boolean }) {
  const { id, inputs } = result
  const rule = inputs.within ?? USUAL_WITHIN
  const measure = measureOf(rule)
  const amount = useField<number | null>('Set distance', [id], ({ results }) => amountOf((results[id] as DemandResult | undefined)?.inputs.within ?? USUAL_WITHIN), (draft, _, value) => {
    const own = (draft.results[id] as DemandResult).inputs
    if (value !== null) own.within = ruleOf(measureOf(own.within ?? USUAL_WITHIN), value)
  })
  const [isWalk, isTimed] = [measure !== 'straight', measure === 'minutes']
  const choose = (way: 'straight' | 'walk' | 'own') => edit('Set distance', result, ({ inputs: own }, { study }) => {
    if (way === 'own') { own.buffers = true; return }
    delete own.buffers
    const next: NearRule = own.within ?? USUAL_WITHIN
    if ((measureOf(next) !== 'straight') !== (way === 'walk')) own.within = remeasured(next, way === 'walk' ? 'minutes' : 'straight', study.walking.speedMph)
  })
  const range = isTimed ? { min: 1, max: MOST.minutes, from: 1, to: 30, step: 1, decimals: 0, unit: 'min' } : { min: 0.05, max: MOST[measure], from: 0.25, to: 3, step: 0.25, decimals: 2, unit: 'mi' }
  return (
    <>
      <ChoiceField label="Distance" value={inputs.buffers ? 'own' : isWalk ? 'walk' : 'straight'} options={canBeOwn ? [...WAYS, OWN] : WAYS} onChange={choose} />
      {!inputs.buffers && <AmountField label={isWalk ? 'Walk' : 'Buffer'} numberLabel={isTimed ? 'Distance in minutes' : 'Distance in miles'} {...range} {...amount} />}
    </>
  )
}

const SHOWN = [{ value: 'all', label: 'All', full: 'Everywhere' }, { value: 'not', label: 'Not near', full: 'Not near transit' }, { value: 'under', label: 'Underserved' }] as const
export function DemandSubject({ result }: { result: DemandResult }) {
  const project = useProject((current) => current)
  const { without } = result.inputs
  const show = (value: (typeof SHOWN)[number]['value']) => edit('Set places', result, (draft) => {
    const { inputs } = draft
    // What a place could have says more there than how much demand it has.
    if (value === 'under') draft.shade = 'supported'
    const { routes = 'all', network, day } = inputs.without ?? {}
    if (value === 'all') delete inputs.without
    else inputs.without = { routes, ...(network && { network }), ...(day && { day }), ...(value === 'under' && { under: true as const, time: middayOf(project.study) }) }
  })
  return (
    <>
      <FieldGroup title="Area"><AreaFields result={result} /></FieldGroup>
      <FieldGroup title="Results">
        {!result.inputs.separate && <GeographyFields result={result} />}
        {(without || hasRoutes(project)) && <ChoiceField label="Service filter" value={without ? without.under ? 'under' : 'not' : 'all'} options={[...SHOWN]} onChange={show} />}
        {without && <RoutesFields result={result} of={(inputs) => (inputs as DemandResult['inputs']).without} />}
      </FieldGroup>
    </>
  )
}
export function DemandInputs({ result }: { result: DemandResult }) {
  const project = useProject((current) => current)
  const { without } = result.inputs
  if (!without && !allocationsOf(project, result).length && !yearsAhead(project).length) return null
  const change = (label: string, set: (own: NonNullable<DemandResult['inputs']['without']>) => void) => edit(label, result, ({ inputs }) => { if (inputs.without) set(inputs.without) })
  return (
    <Inputs result={result}>
      <GeographySettings result={result} />
      {without && (
        <>
          {!without.under && <ChoiceField label="Frequency" unit="min" value={String(without.frequentMin ?? 'any')} options={LEAST} onChange={(value) => change('Set frequency', (own) => { if (value === 'any') delete own.frequentMin; else own.frequentMin = Number(value) })} />}
          <DayField day={without.day} onChange={(day) => change('Set day', (own) => setDay(own, day))} />
          <PartField time={without.time} onChange={(time) => change('Set time', (own) => setTime(own, time))} />
        </>
      )}
      <YearField result={result} />
    </Inputs>
  )
}
