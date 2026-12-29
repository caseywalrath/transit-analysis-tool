// The trips between places in Travel Times. Of areas, the trips of everyone in them, from the shortest to the longest.
import { percent, signed, whole } from '../../format.ts'
import { hasAreas, tripsShown, type TripShown } from '../../project/journeys.ts'
import type { Project, Times, TimesResult, TravelTime } from '../../project/types.ts'
import { view } from '../../view.ts'
import { Section } from '../controls/Section.tsx'
import { FigureName } from '../FigureName.tsx'
import { useChosen } from './answers.tsx'
import { pointing } from './ConnectionsAnswer.tsx'
import { LongList, useRows } from './LongList.tsx'
import { nameByKey } from './resultTable.ts'

/** On paper. The rest are in the table. */
const FEW_PAIRS = 12
type Shown = TravelTime | null
const minutesText = (pair: Shown) => (!pair || pair.minutes === null ? 'Over 120' : whole(pair.minutes))
/** A trip between two points is one, so that it is the shortest and the longest as well. */
const spreadText = (pair: Shown, of: 'shortest' | 'most' | 'longest') => (!pair || pair.minutes === null ? '—' : whole(pair.spread ? pair.spread[of] : pair.minutes))
const shareText = (pair: Shown) => (!pair ? '—' : percent(100 * (pair.spread?.share ?? (pair.minutes === null ? 0 : 1))))
type Columns = [name: string, of: (trip: TripShown) => string][]
const NOW: Columns = [['Minutes', ({ pair }) => minutesText(pair)]]
const AREAS: Columns = [['Shortest', ({ pair }) => spreadText(pair, 'shortest')], ['Median', ({ pair }) => minutesText(pair)], ['Longest', ({ pair }) => spreadText(pair, 'longest')]]
const COMPARED: Columns = [['Existing', ({ before }) => minutesText(before)], ['Proposed', ({ pair }) => minutesText(pair)], ['Change', ({ pair, before }) => (pair.minutes === null || before?.minutes == null ? '' : signed(pair.minutes - before.minutes, whole))]]
export function TripsAnswer({ project, result, output }: { project: Project; result: TimesResult; output: Times }) {
  const trips = tripsShown(output)
  const listed = useRows(trips, FEW_PAIRS)
  const chosen = useChosen(result.id).flatMap((at) => trips[at] ?? [])
  const nameOf = ({ pair }: TripShown) => `${nameByKey(project, pair.from)} to ${nameByKey(project, pair.to)}`
  const isAreas = hasAreas(output)
  const columns = output.before ? COMPARED : isAreas ? AREAS : NOW
  return (
    <>
      <div className="c-section">
        <LongList count={trips.length} few={FEW_PAIRS} of={isAreas ? 'All trips' : 'Walk, wait and ride'} hasMore><table className={`figures trips${output.before ? ' compared' : ''}`}>
          <thead><tr><td>{output.before && isAreas ? 'Median minutes' : ''}</td>{columns.map(([name]) => <th key={name} scope="col"><FigureName label={name} /></th>)}</tr></thead>
          <tbody>
            {listed.map((trip) => (
              <tr key={`${trip.pair.from} ${trip.pair.to}`} {...pointing(result.id, trips.indexOf(trip))}>
                <th scope="row"><button type="button" className="link" onClick={() => view.set({ shapes: [trips.indexOf(trip)] })}>{nameOf(trip)}</button></th>
                {columns.map(([name, of]) => <td key={name} className="num">{of(trip)}</td>)}
              </tr>
            ))}
          </tbody>
        </table></LongList>
      </div>
      {chosen.length === 1 && <ChosenTrip title={nameOf(chosen[0]!)} trip={chosen[0]!} isCompared={!!output.before} />}
    </>
  )
}
function ChosenTrip({ title, trip: { pair, before }, isCompared }: { title: string; trip: TripShown; isCompared: boolean }) {
  const part = (id: 'walk' | 'wait' | 'ride' | 'transfers') => (one: Shown) => (!one || one.minutes === null ? '—' : whole(one[id]))
  const rows: [string, (one: Shown) => string][] = pair.spread
    ? [['Shortest', (one) => spreadText(one, 'shortest')], ['Median', minutesText], ['9 in 10 within', (one) => spreadText(one, 'most')], ['Longest', (one) => spreadText(one, 'longest')], ['With a trip', shareText]]
    : [['Total', minutesText], ['Walk', part('walk')], ['Wait', part('wait')], ['Ride', part('ride')], ['Transfers', part('transfers')]]
  return (
    <Section name="Chosen" title={title}>
      <table className="figures">
        <thead><tr><td />{isCompared && <th scope="col">Existing</th>}<th scope="col">{isCompared ? 'Proposed' : 'Minutes'}</th></tr></thead>
        <tbody>{rows.map(([label, of]) => <tr key={label}><th scope="row"><FigureName label={label} /></th>{isCompared && <td className="num">{of(before)}</td>}<td className="num">{of(pair)}</td></tr>)}</tbody>
      </table>
    </Section>
  )
}
