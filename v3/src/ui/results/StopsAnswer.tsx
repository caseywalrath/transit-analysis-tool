// What Stop Analysis found: how the stops of a network are spaced, or where riders change between transit routes.
import { spacingLabels, SPACINGS, spacingOf, TRANSFERS, transfersOf } from '../../analyses/stopShades.ts'
import { shadeBy, shownResult } from '../../analyses/looks.ts'
import { routeShown, titleOf } from '../../feeds.ts'
import { feet, shortWay, timeLabel, whole } from '../../format.ts'
import { classesOn } from '../../legend.ts'
import { ridersOf } from '../../project/riders.ts'
import { changesAtPlace, NO_TRANSFER, WAIT_CLASSES, waitClass } from '../../project/transfers.ts'
import type { Project, RouteCrossing, RouteKey, StopFigures, StopsFound, StopsResult, TransferPlace, TransferWait, TransfersFound } from '../../project/types.ts'
import { store } from '../../session.ts'
import { view } from '../../view.ts'
import { Section } from '../controls/Section.tsx'
import { StopAround } from '../details/StopAround.tsx'
import { Value } from '../details/Value.tsx'
import { useProject } from '../hooks.ts'
import { usePaper } from '../Legend.tsx'
import { Badge } from '../list/Mark.tsx'
import { useChosen } from './answers.tsx'
import { ClassName } from './ClassName.tsx'
import { stopsFigures } from './figures.ts'
import { LongList, useRows } from './LongList.tsx'
import { nameByKey } from './resultTable.ts'

const WaitEnd = ({ project, end: { route, way } }: { project: Project; end: TransferWait['from'] }) => {
  const shown = routeShown(project, route)
  return <span className="wait-end" title={shown ? [titleOf(shown), way].filter(Boolean).join(', ') : undefined}>{shown && <Badge route={shown} />}<span>{shortWay(way)}</span></span>
}
/** On paper. The rest are in the table. */
const FEW_WAITS = 10
const FEW_PLACES = 8
/** How many stops are in each class. A click shows those on the map, and colors it by them first. */
function StopClasses({ result, shade, labels, counts, of = 'Stops' }: { result: StopsResult; shade: 'spacing' | 'transfers' | null; labels: readonly string[]; counts: readonly number[]; of?: string }) {
  const classes = classesOn(result, usePaper())
  const isShown = shade === null || result.shade === shade
  const color = () => store.edit('Color map', (draft) => { shadeBy(draft.results[result.id] as StopsResult, shade!) })
  return (
    <table className="figures">
      <thead><tr><td /><th scope="col">{of}</th></tr></thead>
      <tbody>
        {labels.map((label, i) => (
          <tr key={label}>
            <th scope="row"><ClassName id={result.id} at={i} color={isShown ? classes[i]?.color : undefined} label={label} onShade={isShown ? undefined : color} /></th>
            <td className="num">{whole(counts[i]!)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
/** One stop, with what is around it. */
function StopChosen({ project, result, stop, stops }: { project: Project; result: StopsResult; stop: StopFigures; stops: readonly StopFigures[] }) {
  const { key, trips, every, into } = stop
  const day = result.inputs.day ?? project.study.day
  const riders = ridersOf(project, key)?.[day]
  const choose = (other: string) => { const at = stops.findIndex((one) => one.key === other); return at < 0 ? undefined : () => view.set({ shapes: [at] }) }
  return (
    <>
      <Section name="Chosen" title={nameByKey(project, key)}>
        <Value label="Trips per day">{whole(trips)}</Value>
        {every !== null && <Value label="Best frequency">{`Every ${whole(every)} min`}</Value>}
        {riders !== undefined && <Value label="Riders">{whole(riders)}</Value>}
        {into && <Value label="Combine with">{nameByKey(project, into)}</Value>}
      </Section>
      <StopAround id={key} day={day} onChoose={choose} />
    </>
  )
}

const Badges = ({ project, routes }: { project: Project; routes: readonly RouteKey[] }) => (
  <div className="badges">{routes.map((key) => { const route = routeShown(project, key); return route && <span key={key} title={titleOf(route)}><Badge route={route} /></span> })}</div>
)
const waitText = (wait: number | null): string => (wait === null ? '—' : `${whole(wait)} min`)
/** One place, by the connections there. */
function PlaceChosen({ project, found, at, place }: { project: Project; found: TransfersFound; at: number; place: TransferPlace }) {
  const changes = changesAtPlace(found, at)
  const listed = useRows(changes, FEW_WAITS)
  return (
    <Section name="Chosen" title={nameByKey(project, place.key)}>
      <Value label="Trips per day">{whole(place.trips)}</Value>
      <Value label="Stops">{whole(place.stops.length)}</Value>
      <Value label="Median wait">{waitText(place.wait)}</Value>
      <Badges project={project} routes={place.routes} />
      {changes.length > 0 && (
        <LongList count={changes.length} few={FEW_WAITS} of="All connections" part={1}><table className="figures connections">
          <thead><tr><td>From</td><th scope="col">To</th><th scope="col">Wait</th><th scope="col">Walk</th></tr></thead>
          <tbody>
            {listed.map(({ from, to, usual, shortest, longest, feet: walk, last, isEstimate }, i) => (
              <tr key={i}>
                <th scope="row"><WaitEnd project={project} end={from} /></th>
                <th scope="row"><WaitEnd project={project} end={to} /></th>
                <td className="num" title={`${whole(shortest)}–${whole(longest)} min`}>{`${isEstimate ? '~' : ''}${whole(usual)} min`}</td>
                <td className="num" title={`Last at ${timeLabel(last)}`}>{feet(walk)}</td>
              </tr>
            ))}
          </tbody>
        </table></LongList>
      )}
    </Section>
  )
}
function CrossingChosen({ project, crossing }: { project: Project; crossing: RouteCrossing }) {
  return (
    <Section name="Chosen" title={NO_TRANSFER}>
      <table className="figures">
        <thead><tr><td>Transit routes</td><th scope="col">Nearest transfer</th></tr></thead>
        <tbody>{crossing.pairs.map(([a, b, far], i) => <tr key={i}><th scope="row"><Badges project={project} routes={[a, b]} /></th><td className="num">{far === null ? 'None' : feet(far)}</td></tr>)}</tbody>
      </table>
    </Section>
  )
}
function TransfersAnswer({ project, result, output, found }: { project: Project; result: StopsResult; output: StopsFound; found: TransfersFound }) {
  const { places, crossings, along } = found
  const order = along ?? places.map((_, i) => i)
  const listed = useRows(order, FEW_PLACES)
  const without = useRows(crossings, FEW_PLACES)
  const chosen = useChosen(result.id)
  const at = chosen.length === 1 ? chosen[0]! : -1
  const show = (row: number) => view.set({ shapes: [row] })
  const counts = shownResult(result).classes.map((_, i) => (i === WAIT_CLASSES.length ? crossings.length : places.filter(({ wait }) => waitClass(wait) === i).length))
  return (
    <>
      {places[at] && <PlaceChosen project={project} found={found} at={at} place={places[at]} />}
      {crossings[at - places.length] && <CrossingChosen project={project} crossing={crossings[at - places.length]!} />}
      <div className="c-section">
        {stopsFigures(output).map(({ id, label, sides }) => <Value key={id} label={label}>{sides[0]!.text}</Value>)}
      </div>
      <Section title="Median wait to transfer"><StopClasses result={result} shade={null} labels={[...WAIT_CLASSES, NO_TRANSFER]} counts={counts} of="Places" /></Section>
      {places.length > 0 && (
        <Section title={along ? 'Transfer places in order' : 'Busiest transfer places'}>
          <LongList count={order.length} few={FEW_PLACES} of="All transfer places"><table className="figures">
            <thead><tr><td /><th scope="col">Trips</th><th scope="col">Wait</th></tr></thead>
            <tbody>
              {listed.map((row) => {
                const { key, trips, wait } = places[row]!
                return <tr key={row}><th scope="row"><button type="button" className="link" onClick={() => show(row)}>{nameByKey(project, key)}</button></th><td className="num">{whole(trips)}</td><td className="num">{waitText(wait)}</td></tr>
              })}
            </tbody>
          </table></LongList>
        </Section>
      )}
      {crossings.length > 0 && (
        <Section title="Crossings without transfer">
          <LongList count={crossings.length} few={FEW_PLACES} of="All crossings"><table className="figures">
            <thead><tr><td>Transit routes</td><th scope="col">Nearest transfer</th></tr></thead>
            <tbody>
              {without.map(({ pairs }, i) => {
                const [[, , far]] = pairs as [RouteCrossing['pairs'][number]]
                return <tr key={i}><th scope="row"><button type="button" className="ranked-name" onClick={() => show(places.length + i)}><Badges project={project} routes={[...new Set(pairs.flatMap(([a, b]) => [a, b]))]} /></button></th><td className="num">{far === null ? 'None' : feet(far)}</td></tr>
              })}
            </tbody>
          </table></LongList>
        </Section>
      )}
    </>
  )
}
export function StopsAnswer({ result, output }: { result: StopsResult; output: StopsFound }) {
  const project = useProject((current) => current)
  return output.transfers ? <TransfersAnswer project={project} result={result} output={output} found={output.transfers} /> : <Spacing project={project} result={result} output={output} />
}
function Spacing({ project, result, output }: { project: Project; result: StopsResult; output: StopsFound }) {
  const { stops, waits } = output
  const listed = useRows(waits ?? [], FEW_WAITS)
  const spacings = SPACINGS.map((_, at) => stops.filter(({ next }) => spacingOf(next, result.inputs) === at).length)
  const others = TRANSFERS.map((_, at) => stops.filter(({ transfers }) => transfersOf(transfers) === at).length)
  const isKnown = stops.some(({ transfers }) => transfers !== undefined)
  const chosen = useChosen(result.id)
  const one = chosen.length === 1 ? stops[chosen[0]!] : undefined
  return (
    <>
      {one && <StopChosen project={project} result={result} stop={one} stops={stops} />}
      <div className="c-section">
        {stopsFigures(output).map(({ id, label, sides }) => <Value key={id} label={label}>{sides[0]!.text}</Value>)}
      </div>
      <Section title="Distance to next stop"><StopClasses result={result} shade="spacing" labels={spacingLabels(result.inputs)} counts={spacings} /></Section>
      {isKnown && result.shade === 'transfers' && <Section title="Transfer routes nearby"><StopClasses result={result} shade="transfers" labels={TRANSFERS.map(({ label }) => label)} counts={others} /></Section>}
      {waits && waits.length > 0 && (
        <Section title="Transfers">
          <LongList count={waits.length} few={FEW_WAITS} of="All transfers" part={1}><table className="figures">
            <thead><tr><td /><td /><th scope="col">Median</th><th scope="col">Range</th></tr></thead>
            <tbody>
              {listed.map(({ from, to, usual, shortest, longest }, i) => (
                <tr key={i}>
                  <th scope="row"><WaitEnd project={project} end={from} /></th>
                  <th scope="row"><WaitEnd project={project} end={to} /></th>
                  <td className="num">{`${whole(usual)} min`}</td>
                  <td className="num">{`${whole(shortest)}–${whole(longest)}`}</td>
                </tr>
              ))}
            </tbody>
          </table></LongList>
        </Section>
      )}
    </>
  )
}
