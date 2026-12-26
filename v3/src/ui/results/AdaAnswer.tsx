// The ADA service area: how large it is, who is inside, and what each transit route adds. A transit route can be made exempt here.
import { Check } from 'lucide-react'
import { useState } from 'react'
import { figureOf } from '../../engines/profile.ts'
import { routesMeant, type RouteShown } from '../../feeds.ts'
import { short, whole } from '../../format.ts'
import { classesOn } from '../../legend.ts'
import { adaOf, setAda } from '../../project/ada.ts'
import { isCompared } from '../../project/changes.ts'
import { membershipOf } from '../../project/routes.ts'
import type { AdaArea, AdaAreaResult, AdaRoute, AdaStatus, Project, RouteKey } from '../../project/types.ts'
import { isFrozen } from '../../results.ts'
import { store } from '../../session.ts'
import { Section } from '../controls/Section.tsx'
import { ADA_BASIS } from '../details/ada.ts'
import { Swatch, usePaper } from '../Legend.tsx'
import { Badge } from '../list/Mark.tsx'
import { marginText, Num } from '../Num.tsx'
import { ComparedTable, type ComparedRow } from './ComparedTable.tsx'

/** Square miles in a column of square miles. */
const size = (value: number) => (value < 0.05 && value > 0 ? '< 0.1' : value.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }))

export function AdaAnswer({ project, result, output }: { project: Project; result: AdaAreaResult; output: AdaArea }) {
  const { before } = output
  // Those of the answer, also when they are in no network by now.
  const shown = routesMeant(project, { routes: Object.keys({ ...output.routes, ...before?.routes }) })
  // One that is in both networks is listed once, with what it adds to the proposed one.
  const [routes, olds] = [shown.filter(({ key }) => key in output.routes), shown.filter(({ key }) => !(key in output.routes))]
  return (
    <>
      {before && isCompared(result) ? <Change result={result} output={output} before={before} /> : <Now result={result} output={output} />}
      {routes.length > 0 && <RouteList key={`${result.id} now`} title={before ? 'Proposed transit routes' : 'Transit routes'} project={project} routes={routes} found={output.routes} isFixed={isFrozen(result)} />}
      {olds.length > 0 && <RouteList key={`${result.id} before`} title="Existing transit routes" project={project} routes={olds} found={before!.routes} isFixed={isFrozen(result)} />}
    </>
  )
}

function Now({ result, output: { sqMi, gapsSqMi, counts: { residents, jobs }, groups } }: { result: AdaAreaResult; output: AdaArea }) {
  const rows = [
    { label: 'Square miles', text: size(sqMi) },
    ...(gapsSqMi ? [{ label: 'Filled gaps, included', text: size(gapsSqMi) }] : []),
    ...(residents.value === null ? [] : [{ label: 'Residents', text: whole(residents.value), margin: marginText(residents.margin) }]),
    ...groups.flatMap(({ id, value }) => (value === null || residents.value === null ? [] : [{ label: figureOf(id).label, text: whole(value) }])),
    ...(jobs.value === null ? [] : [{ label: 'Jobs', text: whole(jobs.value) }]),
  ]
  return (
    <div className="c-section">
      <table className="figures">
        <thead><tr><td /><th scope="col">{result.inputs.basis === 'all' ? ADA_BASIS.all : 'Peak extent'}</th></tr></thead>
        <tbody>
          {rows.map(({ label, text, margin }: { label: string; text: string; margin?: string | undefined }) => <tr key={label}><th scope="row">{label}</th><td><Num {...(margin && { margin })}>{text}</Num></td></tr>)}
        </tbody>
      </table>
    </div>
  )
}

function Change({ result, output, before }: { result: AdaAreaResult; output: AdaArea; before: AdaArea }) {
  const classes = classesOn(result, usePaper())
  const rows: ComparedRow[] = [
    { label: 'Square miles', before: before.sqMi, after: output.sqMi, text: size },
    ...(before.gapsSqMi || output.gapsSqMi ? [{ label: 'Filled gaps, included', before: before.gapsSqMi, after: output.gapsSqMi, text: size }] : []),
    { label: 'Residents', before: before.counts.residents.value, after: output.counts.residents.value },
    ...output.groups.map(({ id, value }, i) => ({ label: figureOf(id).label, before: before.groups[i]?.value ?? null, after: value })),
    { label: 'Jobs', before: before.counts.jobs.value, after: output.counts.jobs.value },
  ]
  return (
    <>
      <div className="c-section"><ComparedTable of={result.inputs.basis === 'all' ? ADA_BASIS.all : 'Peak extent'} rows={rows.filter((row) => row.before !== null || row.after !== null)} /></div>
      <Section title="Change in area">
        <table className="figures">
          <thead><tr><td /><th scope="col">Sq mi</th><th scope="col">Residents</th><th scope="col">Jobs</th></tr></thead>
          <tbody>
            {output.changed!.map(({ sqMi, residents, jobs }, i) => (
              <tr key={classes[i]!.label}>
                <th scope="row"><span><Swatch color={classes[i]!.color} />{classes[i]!.label}</span></th>
                <td className="num">{size(sqMi)}</td>
                <td className="num">{residents.value === null ? '' : short(residents.value)}</td>
                <td className="num">{jobs.value === null ? '' : short(jobs.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
    </>
  )
}

interface ListProps { title: string; project: Project; routes: readonly RouteShown[]; found: Record<RouteKey, AdaRoute>; isFixed: boolean }
/** Those with a requirement come first, as they were when the list came up: none moves away from the pointer that changed it. */
function RouteList({ title, project, routes, found, isFixed }: ListProps) {
  const [first] = useState(() => new Map<RouteKey, AdaStatus>())
  for (const { key } of routes) if (!first.has(key)) first.set(key, found[key]!.ada)
  const sorted = routes.toSorted((a, b) => Number(first.get(a.key) === 'exempt') - Number(first.get(b.key) === 'exempt'))
  return (
    <Section title={title}>
      <div className="ada-routes">
        <table className="figures ranked">
          <thead>
            <tr><td rowSpan={2}>ADA paratransit</td><th scope="colgroup" colSpan={2}>Only this transit route</th></tr>
            <tr><th scope="col">Sq mi</th><th scope="col">Residents</th></tr>
          </thead>
          <tbody>
            {sorted.map((route) => {
              const { key, name, mode } = route
              const { ada, alone, peakOnly } = found[key]!
              const status = isFixed ? ada : adaOf(project, key, mode)
              return (
                <tr key={key}>
                  <th scope="row">
                    <button
                      type="button" role="checkbox" className="ranked-name" aria-checked={status === 'required'} disabled={isFixed || !membershipOf(project, key)} title={name}
                      onClick={() => store.edit('Set ADA paratransit', (draft) => setAda(draft, key, mode, status === 'required' ? 'exempt' : 'required'))}
                    >
                      <span className="c-pick-box" aria-hidden>{status === 'required' && <Check size={12} strokeWidth={3} />}</span>
                      <Badge route={route} />
                      <span>{name}{peakOnly && <small>Peak only</small>}</span>
                    </button>
                  </th>
                  <td className="num">{alone ? size(alone.sqMi) : ''}</td>
                  <td className="num">{alone && alone.residents !== null ? short(alone.residents) : ''}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Section>
  )
}
