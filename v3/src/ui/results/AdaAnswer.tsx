// The ADA service area: how large it is, who is inside, and what each transit route adds. A transit route can be made exempt here.
import { Check } from 'lucide-react'
import { ClassName } from './ClassName.tsx'
import { useState } from 'react'
import { figureOf } from '../../engines/profile.ts'
import { isToday, tripsOfPiece } from '../../paratransit.ts'
import { USUAL_ADA, type Run } from '../../engines/serviceHours.ts'
import { corridors } from '../../corridors.ts'
import { routeShown, routesMeant, titleOf, type RouteShown } from '../../feeds.ts'
import { kindOfMode } from '../../project/near.ts'
import { view } from '../../view.ts'
import { DAYS } from '../days.ts'
import { useChosen } from './answers.tsx'
import { oneMile as size, percent, short, threeDigits, timeLabel } from '../../format.ts'
import { classesOn, momentText } from '../../legend.ts'
import { adaOf, adaSides, setAda } from '../../project/ada.ts'
import { CHANGED, isCompared } from '../../project/changes.ts'
import { agencyOf } from '../../project/paratransit.ts'
import { membershipOf } from '../../project/routes.ts'
import type { AdaArea, AdaAreaResult, AdaRoute, AdaStatus, Project, RouteKey } from '../../project/types.ts'
import { isFrozen } from '../../results.ts'
import { store } from '../../session.ts'
import type { Shown } from '../../timeline.ts'
import { Section } from '../controls/Section.tsx'
import { ADA_BASIS } from '../details/ada.ts'
import { useMoment, useStore } from '../hooks.ts'
import { Swatch, usePaper } from '../Legend.tsx'
import { Badge } from '../list/Mark.tsx'
import { FigureName } from '../FigureName.tsx'
import { Estimate, Num } from '../Num.tsx'
import { ComparedTable, type ComparedRow } from './ComparedTable.tsx'
import { SettingsRow } from '../details/SettingsSection.tsx'
import { adaFigures, comparedRow } from './figures.ts'
import { ADA_GROUPS, changeRows, tripsLabel } from './paratransitRows.ts'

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
      <Piece result={result} output={output} />
      <MadeBy project={project} result={result} output={output} />
      {before && isCompared(result) ? <Change project={project} result={result} output={output} moment={moment} /> : <Now result={result} output={output} moment={moment} />}
      {routes.length > 0 && <RouteList key={`${result.id} now`} title={before && result.inputs.network === 'compare' ? 'Proposed transit routes' : 'Transit routes'} project={project} routes={routes} found={output.routes} isFixed={isFrozen(result)} />}
      {olds.length > 0 && <RouteList key={`${result.id} before`} title="Existing transit routes" project={project} routes={olds} found={before!.routes} isFixed={isFrozen(result)} />}
    </>
  )
}

const spanText = (runs: readonly Run[]) => runs.map(({ from, to }) => `${timeLabel(from)}–${timeLabel(to)}`).join(', ')
/** From its first trip to the end of its last, whatever is between them. */
const wholeSpan = (runs: readonly Run[]) => (runs.length ? spanText([{ from: runs[0]!.from, to: runs.at(-1)!.to }]) : 'No service')
/** The transit routes that make the part of the area that was clicked, with when each is in service. One of them can be looked at by itself. */
function MadeBy({ project, result, output }: { project: Project; result: AdaAreaResult; output: AdaArea }) {
  const { id, all, here, isGap } = useStore(corridors)
  const [was, is] = adaSides(result)
  const chosen = useChosen(result.id)
  if (id !== result.id || !here.length || !chosen.length) return null
  const only = chosen.length === 1 ? all[chosen[0]!] : undefined
  const runsOf = (key: RouteKey) => (output.routes[key] ?? output.before?.routes[key])?.runs
  const [own, route] = only ? [runsOf(only.key), routeShown(project, only.key)] : []
  return (
    <Section name="Chosen" title={isGap ? 'Transit routes around this gap' : 'Transit routes here'}>
      <table className="figures ranked">
        <thead><tr><td /><th scope="col">Weekday</th></tr></thead>
        <tbody>
          {here.map((at) => {
            const { key, only, of: own } = all[at]!
            const side = only ?? own
            const [shown, runs, isOnly] = [routeShown(project, key), runsOf(key), chosen.length === 1 && chosen[0] === at]
            return shown && (
              <tr key={key}>
                <th scope="row">
                  <button type="button" className="ranked-name" aria-pressed={isOnly} title={titleOf(shown)} onClick={() => view.set({ shapes: isOnly ? here : [at] })}>
                    <Badge route={shown} /><span>{shown.name}{side && <small>{`${side === 'existing' ? was : is} only`}</small>}</span>
                  </button>
                </th>
                <td className="num">{runs === null ? 'No schedule' : runs ? wholeSpan(runs.weekday) : ''}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {only && route && (
        <table className="figures">
          <tbody>
            <tr><th scope="row">Buffer</th><td>{`${(only.of ?? only.only) === 'existing' ? output.before?.miles ?? USUAL_ADA.miles : output.miles ?? USUAL_ADA.miles} mi around ${kindOfMode(route.mode) === 'rail' ? 'stations' : 'route'}`}</td></tr>
            {own && DAYS.map(({ value, label }) => <tr key={value}><th scope="row">{label}</th><td className="num">{own[value].length ? spanText(own[value]) : 'No service'}</td></tr>)}
          </tbody>
        </table>
      )}
    </Section>
  )
}

/** Beside the figures of the answer, those of the time that the timeline is at and how much of the answer they are. */
function Now({ result, output, moment }: { result: AdaAreaResult; output: AdaArea; moment: Shown | null }) {
  const now = moment?.step?.now
  const atMoment: Record<string, number | null | undefined> = { sqMi: now?.sqMi, residents: now?.residents, jobs: now?.jobs, ...Object.fromEntries(output.groups.map(({ id }, i) => [id, now?.groups[i]])) }
  const { residents } = output.counts
  return (
    <div className="c-section">
      <table className="figures timed">
        <thead><tr><td /><th scope="col">{result.inputs.basis === 'all' ? ADA_BASIS.all : 'Peak extent'}</th>{moment && <><th scope="col">{timeLabel(moment.at)}</th><th scope="col">Share</th></>}</tr></thead>
        <tbody>
          {adaFigures(output).map(({ id, label, sides, write }) => {
            const [{ text, value }, at] = [sides[0]!, atMoment[id]]
            return (
              <tr key={id}>
                <th scope="row"><FigureName label={label} /></th><td>{id === 'residents' ? <Estimate of={residents}>{text}</Estimate> : <Num>{text}</Num>}</td>
                {moment && <><td className="num">{at == null ? '' : write(at)}</td><td className="num">{at == null || !value ? '' : percent((100 * at) / value)}</td></>}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** The piece of what is gained or lost that was clicked on the map. */
function Piece({ result, output }: { result: AdaAreaResult; output: AdaArea }) {
  const { id, piece } = useStore(corridors)
  if (id !== result.id || !piece) return null
  const { found, at } = piece
  if (found === 'failed') return null
  const { estimate } = result
  const rows: [string, number | null | undefined, (value: number) => string][] = [
    ['Square miles', found?.sqMi, size], ['Residents', found?.residents.value, short], ...ADA_GROUPS.map((group, i): [string, number | null | undefined, typeof short] => [figureOf(group).label, found?.groups[i], short]), ['Jobs', found?.jobs.value, short],
    ...(estimate && output.shift ? [[tripsLabel(result), found && tripsOfPiece(estimate, output.shift, found, at === 0), threeDigits] as [string, number | null, typeof short]] : []),
  ]
  return (
    <Section name="Chosen area" title={`${CHANGED.adaArea[at]!} here`}>
      <table className="figures" aria-busy={!found || undefined}>
        <tbody>{rows.map(([label, value, text]) => <tr key={label}><th scope="row"><FigureName label={label} /></th><td className="num">{value == null ? '' : text(value)}</td></tr>)}</tbody>
      </table>
    </Section>
  )
}
function Change({ project, result, output, moment }: { project: Project; result: AdaAreaResult; output: AdaArea; moment: Shown | null }) {
  const [was, is] = adaSides(result)
  const of = result.inputs.basis === 'all' ? ADA_BASIS.all : 'Peak extent'
  const { now, before: then } = moment?.step ?? {}
  const timed: ComparedRow[] = now && then ? [
    { label: 'Square miles', before: then.sqMi, after: now.sqMi, text: size },
    { label: 'Residents', before: then.residents, after: now.residents },
    ...output.groups.map(({ id }, i) => ({ label: figureOf(id).label, before: then.groups[i] ?? null, after: now.groups[i] ?? null })),
    { label: 'Jobs', before: then.jobs, after: now.jobs },
  ] : []
  const isKnown = (row: ComparedRow) => row.before !== null || row.after !== null
  const classes = classesOn(result, usePaper())
  return (
    <>
      <Section title="Change in area">
        <table className="figures changed">
          <thead><tr><td />{CHANGED.adaArea.map((label, i) => <th key={label} scope="col"><ClassName id={result.id} at={i} color={classes[i]?.color} label={label} /></th>)}</tr></thead>
          <tbody>
            {changeRows(result).map(({ label, values, text }) => (
              <tr key={label}><th scope="row"><FigureName label={label} /></th>{values.map((value, i) => <td key={CHANGED.adaArea[i]} className="num">{value === null ? '' : text(value)}</td>)}</tr>
            ))}
          </tbody>
        </table>
        {!result.estimate && agencyOf(project.study).trips === null && isToday(result, project) && <SettingsRow label="Trips per year" section="paratransit">None</SettingsRow>}
      </Section>
      <div className="c-section"><ComparedTable of={of} first={was} beside={is} rows={adaFigures(output).map((figure) => comparedRow(figure))} /></div>
      {timed.length > 0 && <div className="c-section"><ComparedTable of={momentText(moment!)} first={was} beside={is} rows={timed.filter(isKnown)} /></div>}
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
