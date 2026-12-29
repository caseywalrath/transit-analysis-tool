// What a paratransit result is about, what the agency says about itself, and how the estimate is made.
import { Accessibility, Briefcase, Combine, DollarSign, House, PersonStanding, Shapes, Users } from 'lucide-react'
import { ANALYSES } from '../../analyses/index.ts'
import { forgetBreaks } from '../../analyses/looks.ts'
import { USUAL_ADA } from '../../engines/serviceHours.ts'
import { brokenLinks } from '../../project/check.ts'
import { microtransitZones } from '../../project/microtransit.ts'
import { agencyOf, MOST_PARATRANSIT_MILES, WHO, yearOf } from '../../project/paratransit.ts'
import type { ComminglingResult, Id, Result, Study } from '../../project/types.ts'
import { showAs } from '../../results.ts'
import { store } from '../../session.ts'
import { AmountField } from '../controls/AmountField.tsx'
import { ChoiceField } from '../controls/Choice.tsx'
import { NumberField } from '../controls/NumberField.tsx'
import { Section } from '../controls/Section.tsx'
import { Switch } from '../controls/Switch.tsx'
import { SettingsRow } from '../details/SettingsSection.tsx'
import { useField } from '../details/useField.ts'
import { useProject } from '../hooks.ts'
import { edit, ownRoutes, RoutesFields, YearField } from './fields.tsx'
import { type AdaLike, AdaRules, hasAdaRules, Inputs, resetAdaRules } from './inputs.tsx'
import { agencySaid } from './paratransitRows.ts'

const VIEWS = [{ value: 'area', label: 'Area', icon: Shapes }, { value: 'demand', label: 'Demand', icon: Users }, { value: 'cost', label: 'Cost', icon: DollarSign }, { value: 'commingling', label: 'Commingling', icon: Combine }] as const
/** What a result had in the views that work with an area, or with a zone, until the page is closed. */
const left = new Map<string, Result['inputs']>()
const keyOf = (id: Id, isZone: boolean) => `${id} ${isZone}`
/** The inputs that a view had before, if everything in them is still there. */
function inputsBefore(result: Result, isZone: boolean): Result['inputs'] | null {
  const inputs = left.get(keyOf(result.id, isZone))
  const candidate = { ...result, kind: isZone ? 'commingling' : 'adaArea', inputs } as Result
  return inputs && !brokenLinks({ ...store.get(), results: { [result.id]: candidate } }).length ? structuredClone(inputs) : null
}
export function ParatransitView({ result }: { result: AdaLike | ComminglingResult }) {
  const hasZones = useProject((project) => result.kind === 'commingling' || microtransitZones(project).length > 0)
  const view = result.kind === 'adaArea' ? 'area' : result.kind === 'commingling' ? 'commingling' : result.shows
  const show = (next: (typeof VIEWS)[number]['value']) => {
    const [was, now] = [result.kind === 'commingling', next === 'commingling']
    const changeInputs = (own: { inputs: object }) => {
      if (was === now) return
      left.set(keyOf(result.id, was), result.inputs)
      own.inputs = inputsBefore(result, now) ?? ANALYSES[now ? 'commingling' : 'adaArea'].start(store.get(), [])?.inputs ?? own.inputs
    }
    if (next === 'commingling') showAs('Show commingling', result, next, changeInputs)
    else if (next === 'area') showAs('Show area', result, 'adaArea', changeInputs)
    else showAs(`Show ${next}`, result, 'paratransit', (own) => { changeInputs(own); own.shows = next; own.who ??= 'walking'; if (result.kind === 'paratransit') forgetBreaks(own) })
  }
  return <ChoiceField label="Show" look="icons" value={view} options={VIEWS.map((one) => (one.value === 'commingling' && !hasZones ? { ...one, disabled: 'Needs a microtransit zone' } : one))} onChange={show} />
}
/** In little room, with what each is called elsewhere. */
const ON_MAP = [{ value: 'walking', label: 'Walking', icon: Accessibility }, { value: 'over64', label: '65+', icon: PersonStanding }, { value: 'residents', label: 'Residents', icon: House }, { value: 'jobs', label: 'Jobs', icon: Briefcase }] as const
const WHO_BUTTONS = ON_MAP.map((one) => ({ ...one, full: WHO.find(({ value }) => value === one.value)!.label }))
/** The distances, of which only one that is not the usual is saved. */
const useMiles = ({ id }: AdaLike) => useField<number | null>('Set distance', [id], ({ results, study }) => (results[id] as AdaLike | undefined)?.inputs.miles ?? agencyOf(study).miles, (draft, _, value) => {
  const { inputs } = draft.results[id] as AdaLike
  if (value === agencyOf(draft.study).miles) delete inputs.miles
  else if (value !== null) inputs.miles = value
})
const useWasMiles = ({ id }: AdaLike) => useField<number | null>('Set distance to compare', [id], ({ results }) => (results[id] as AdaLike | undefined)?.inputs.wasMiles ?? null, (draft, _, value) => {
  const { inputs } = draft.results[id] as AdaLike
  if (value === null) delete inputs.wasMiles
  else inputs.wasMiles = value
})

/** The same settings for the area, who is in it, and what its trips come to. */
export function ParatransitSubject({ result }: { result: AdaLike }) {
  const [miles, was] = [useMiles(result), useWasMiles(result)]
  const view = result.kind === 'adaArea' ? 'area' : result.shows
  const range = { min: USUAL_ADA.miles, max: MOST_PARATRANSIT_MILES, step: 0.25, decimals: 2 }
  return (
    <>
      <ParatransitView result={result} />
      <RoutesFields result={result} of={ownRoutes} canCompare={view === 'area'} compareLabel="Change" />
      <AmountField label="Distance" numberLabel="Distance in miles" unit="mi" from={range.min} to={range.max} {...range} {...miles} />
      {view === 'area' && <NumberField label="Compared with" unit="mi" placeholder="None" optional {...range} {...was} />}
      {result.kind === 'paratransit' && view === 'demand' && (
        <ChoiceField label="Map" look="icons" value={result.who} options={WHO_BUTTONS} onChange={(who) => edit('Set map', result, (own) => { own.who = who; forgetBreaks(own) })} />
      )}
    </>
  )
}
export function ParatransitInputs({ result }: { result: AdaLike }) {
  const project = useProject((current) => current)
  const { growth, year, keepsRiders } = result.inputs
  // Of the area alone they change nothing.
  const hasTrips = result.kind === 'paratransit' ? result.shows === 'cost' : !!result.estimate
  const isChanged = hasAdaRules(result) || (hasTrips && (growth !== undefined || year !== undefined || !!keepsRiders))
  return (
    <>
      {result.kind === 'paratransit' && hasTrips && (
        <Section title="Agency data">
          {agencySaid(project.study).map(({ label, text }) => <SettingsRow key={label} label={label} section="paratransit">{text}</SettingsRow>)}
        </Section>
      )}
      <Inputs result={result} onReset={isChanged && (() => edit('Reset inputs', result, ({ inputs }) => { resetAdaRules(inputs); if (hasTrips) { delete inputs.growth; delete inputs.year; delete inputs.keepsRiders } }))}>
        <AdaRules result={result} />
        {hasTrips && <GrowthFields result={result} />}
        {hasTrips && <Switch label="Keep current riders" checked={!!keepsRiders} onChange={(checked) => edit('Keep current riders', result, ({ inputs }) => { if (checked) inputs.keepsRiders = true; else delete inputs.keepsRiders })} />}
        <YearField result={result} />
      </Inputs>
    </>
  )
}
type Growing = AdaLike | ComminglingResult
/** From the year that the agency's trips were counted in to another one. */
export function GrowthFields({ result }: { result: Growing }) {
  return (
    <>
      <OwnNumber result={result} name="growth" usual={() => 0} label="Growth per year" unit="%" min={-20} max={20} step={0.5} decimals={1} />
      <OwnNumber result={result} name="year" usual={(study) => yearOf({}, study)} label="Year" min={2000} max={2100} decimals={0} plain />
    </>
  )
}
interface OwnProps { result: Growing; name: 'growth' | 'year'; usual: (study: Study) => number; label: string; unit?: string; min: number; max: number; step?: number; decimals: number; plain?: boolean }
function OwnNumber({ result: { id }, name, usual, label, ...rules }: OwnProps) {
  const field = useField<number | null>(`Set ${label.toLowerCase()}`, [id], ({ results, study }) => (results[id] as Growing | undefined)?.inputs[name] ?? usual(study), (draft, _, value) => {
    const { inputs } = draft.results[id] as Growing
    if (value === usual(draft.study)) delete inputs[name]
    else if (value !== null) inputs[name] = value
  })
  return <NumberField label={label} {...rules} {...field} />
}
