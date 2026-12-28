// Microtransit: what the zones take in three cases, then what one vehicle more or less would do, or each zone of several.
import { Play } from 'lucide-react'
import { IN_OPERATION } from '../../engines/microtransit.ts'
import { DAY_NAMES, oneMile as size, threeDigits, whole } from '../../format.ts'
import { playDay, replay } from '../../replay.ts'
import { nameOf } from '../../project/items.ts'
import { dayShown } from '../../project/microtransit.ts'
import type { Microtransit, MicrotransitResult, Project } from '../../project/types.ts'
import { Button } from '../controls/Button.tsx'
import { Section } from '../controls/Section.tsx'
import { Value } from '../details/Value.tsx'
import { useResults, useStore } from '../hooks.ts'
import { timeLabel } from '../schedule/times.ts'
import { warnings } from '../warnings.ts'
import { microtransitFigures } from './figures.ts'
import { CASES, ZONE_ROWS } from './microtransitRows.ts'

export function MicrotransitAnswer({ project, result, output }: { project: Project; result: MicrotransitResult; output: Microtransit }) {
  const { zones, sqMi, counts: { residents, jobs } } = output
  const { estimate } = result
  const [only] = zones
  const waits = zones.length === 1 ? only!.waits : []
  const found = only?.cases[1]?.[dayShown(output)]?.vehicles
  const cell = (value: number | null | undefined, text: (value: number) => string) => <td className="num">{value === null || value === undefined ? '' : text(value)}</td>
  const row = (id: string) => ZONE_ROWS.find((one) => one.id === id)!
  return (
    <>
      {estimate && (
        <div className="c-section">
          <table className="figures">
            <thead><tr><td />{CASES.map((name) => <th key={name} scope="col">{name}</th>)}</tr></thead>
            <tbody>
              {microtransitFigures(result).map(({ id, label, sides }) => (
                <tr key={id}><th scope="row">{label}</th>{sides.map(({ name, text }) => <td key={name} className="num">{text}</td>)}</tr>
              ))}
            </tbody>
          </table>
          <div className="more-values"><Value label="Most zones in operation">{`${IN_OPERATION.join(' to ')} trips/rev hr`}</Value></div>
        </div>
      )}
      <SimulatedDay project={project} result={result} output={output} />
      {waits.length > 0 && (
        <Section name="Wait" title={`${DAY_NAMES[dayShown(output)]} wait, typical trips`}>
          <table className="figures scenarios">
            <thead><tr><td>Vehicles in service</td><th scope="col">Average wait</th><th scope="col">Trips served</th><th scope="col">Cost per year</th></tr></thead>
            <tbody>
              {waits.map(({ vehicles, averageWait, served }, i) => (
                <tr key={vehicles} aria-current={vehicles === found || undefined}>
                  <th scope="row">{vehicles === found ? <strong>{vehicles}</strong> : vehicles}</th>
                  {cell(averageWait, (value) => `${whole(value)} min`)}
                  {cell(100 * served, (value) => `${whole(value)}%`)}
                  {cell(estimate?.zones[0]?.waitCosts[i], row('cost').text)}
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}
      {zones.length > 1 && estimate && (
        <Section title="Zones, typical">
          <table className="figures">
            <thead><tr><td>Zone</td><th scope="col">Trips</th><th scope="col">Vehicles in service</th><th scope="col">Cost per trip</th></tr></thead>
            <tbody>
              {estimate.zones.map(({ id, cases }) => (
                <tr key={id}><th scope="row">{project.features[id] ? nameOf(project.features[id]) : ''}</th>{(['weekdayTrips', 'vehicles', 'perTrip'] as const).map((name) => <td key={name} className="num">{row(name).of(cases[1]!) === null ? '' : row(name).text(row(name).of(cases[1]!)!)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}
      <Section name="Zone" title={zones.length > 1 ? 'All zones' : 'Zone'}>
        <Value label="Square miles">{size(sqMi)}</Value>
        {residents.value !== null && <Value label="Residents">{threeDigits(residents.value)}</Value>}
        {jobs.value !== null && <Value label="Jobs">{threeDigits(jobs.value)}</Value>}
        {zones.some(({ near }) => near !== undefined) && <Value label="People near set points">{threeDigits(zones.reduce((all, { near = 0 }) => all + near, 0))}</Value>}
      </Section>
    </>
  )
}
/** Plays one of the days that the vehicles were worked out from. An answer that is out of date has no trips of its own to show. */
function SimulatedDay({ project, result, output }: { project: Project; result: MicrotransitResult; output: Microtransit }) {
  const { one, at, failed } = useStore(replay)
  const { stale, kept } = useResults()
  const day = dayShown(output)
  if (stale.has(result.id) || kept.has(result.id) || !output.zones.some(({ cases }) => cases[1]?.[day]?.trips && cases[1][day].vehicles)) return null
  const isOn = one?.id === result.id
  return (
    <div className="c-section replay">
      <Button icon={Play} onClick={() => void playDay(project, result)}>{`Simulated ${day === 'weekday' ? day : DAY_NAMES[day]}`}</Button>
      <span className="num">{isOn && at !== null ? timeLabel(at) : failed === result.id ? warnings.noReplay : ''}</span>
    </div>
  )
}
