// The ADA service area: how large it is, who is inside, and what each transit route adds. A transit route can be made exempt here.
import { Check } from 'lucide-react'
import { ClassName } from './ClassName.tsx'
import { useState } from 'react'
import { figureOf } from '../../engines/profile.ts'
import { routesMeant, titleOf, type RouteShown } from '../../feeds.ts'
import { oneMile as size, percent, short, timeLabel } from '../../format.ts'
import { classesOn, momentText } from '../../legend.ts'
import { adaOf, setAda } from '../../project/ada.ts'
import { isCompared } from '../../project/changes.ts'
import { membershipOf } from '../../project/routes.ts'
import type { AdaArea, AdaAreaResult, AdaRoute, AdaStatus, Project, RouteKey } from '../../project/types.ts'
import { isFrozen } from '../../results.ts'
import { store } from '../../session.ts'
import type { Shown } from '../../timeline.ts'
import { Section } from '../controls/Section.tsx'
import { ADA_BASIS } from '../details/ada.ts'
import { useMoment } from '../hooks.ts'
import { Swatch, usePaper } from '../Legend.tsx'
import { Badge } from '../list/Mark.tsx'
import { FigureName } from '../FigureName.tsx'
import { marginText, Num } from '../Num.tsx'
import { ComparedTable, type ComparedRow } from './ComparedTable.tsx'
import { adaFigures, comparedRow } from './figures.ts'

export function AdaAnswer({ project, result, output }: { project: Project; result: AdaAreaResult; output: AdaArea }) {
  const { before } = output
  const found = useMoment()
  // Also on paper, where what is printed is another project than the one that is open.
  const moment = found?.step && found.result.id === result.id ? found : null
  // Those of the answer, also when they are in no network by now.
  const shown = routesMeant(project, { routes: Object.keys({ ...output.routes, ...before?.routes }) })
  // One that is in both networks is listed once, with what it adds to the proposed one.
  const [routes, olds] = [shown.filter(({ key }) => key in output.routes), shown.filter(({ key }) => !(key in output.routes))]
  return (
    <>
      {before && isCompared(result) ? <Change result={result} output={output} moment={moment} /> : <Now result={result} output={output} moment={moment} />}
      {routes.length > 0 && <RouteList key={`${result.id} now`} title={before ? 'Proposed transit routes' : 'Transit routes'} project={project} routes={routes} found={output.routes} isFixed={isFrozen(result)} />}
      {olds.length > 0 && <RouteList key={`${result.id} before`} title="Existing transit routes" project={project} routes={olds} found={before!.routes} isFixed={isFrozen(result)} />}
    </>
  )
}

/** Beside the figures of the answer, those of the time that the timeline is at and how much of the answer they are. */
function Now({ result, output, moment }: { result: AdaAreaResult; output: AdaArea; moment: Shown | null }) {
  const now = moment?.step?.now
  const atMoment: Record<string, number | null | undefined> = { sqMi: now?.sqMi, residents: now?.residents, jobs: now?.jobs, ...Object.fromEntries(output.groups.map(({ id }, i) => [id, now?.groups[i]])) }
  const { residents } = output.counts
  const margins: Record<string, string | undefined> = residents.value === null ? {} : { residents: marginText(residents.margin) }
  return (
    <div className="c-section">
      <table className="figures timed">
        <thead><tr><td /><th scope="col">{result.inputs.basis === 'all' ? ADA_BASIS.all : 'Peak extent'}</th>{moment && <><th scope="col">{timeLabel(moment.at)}</th><th scope="col">Share</th></>}</tr></thead>
        <tbody>
          {adaFigures(output).map(({ id, label, sides, write }) => {
            const [{ text, value }, margin, at] = [sides[0]!, margins[id], atMoment[id]]
            return (
              <tr key={id}>
                <th scope="row"><FigureName label={label} /></th><td><Num {...(margin && { margin })}>{text}</Num></td>
                {moment && <><td className="num">{at == null ? '' : write(at)}</td><td className="num">{at == null || !value ? '' : percent((100 * at) / value)}</td></>}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function Change({ result, output, moment }: { result: AdaAreaResult; output: AdaArea; moment: Shown | null }) {
  const of = result.inputs.basis === 'all' ? ADA_BASIS.all : 'Peak extent'
  const { now, before: was } = moment?.step ?? {}
  const then: ComparedRow[] = now && was ? [
    { label: 'Square miles', before: was.sqMi, after: now.sqMi, text: size },
    { label: 'Residents', before: was.residents, after: now.residents },
    ...output.groups.map(({ id }, i) => ({ label: figureOf(id).label, before: was.groups[i] ?? null, after: now.groups[i] ?? null })),
    { label: 'Jobs', before: was.jobs, after: now.jobs },
  ] : []
  const isKnown = (row: ComparedRow) => row.before !== null || row.after !== null
  const classes = classesOn(result, usePaper())
  return (
    <>
      <div className="c-section"><ComparedTable of={of} rows={adaFigures(output).map((figure) => comparedRow(figure))} /></div>
      {then.length > 0 && <div className="c-section"><ComparedTable of={momentText(moment!)} rows={then.filter(isKnown)} /></div>}
      <Section title="Change in area">
        <table className="figures">
          <thead><tr><td>{of}</td><th scope="col">Sq mi</th><th scope="col">Residents</th><th scope="col">Jobs</th></tr></thead>
          <tbody>
            {output.changed!.map(({ sqMi, residents, jobs }, i) => (
              <tr key={classes[i]!.label}>
                <th scope="row"><ClassName id={result.id} at={i} color={classes[i]!.color} label={classes[i]!.label} /></th>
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
                      type="button" role="checkbox" className="ranked-name" aria-checked={status === 'required'} disabled={isFixed || !membershipOf(project, key)} title={titleOf(route)}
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
