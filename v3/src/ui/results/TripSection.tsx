// The trip to a spot that someone clicked in a Travelshed by transit: each walk, wait and ride of a typical departure.
import { routeShown, titleOf } from '../../feeds.ts'
import type { TripTo } from '../../data/tripTo.ts'
import { whole } from '../../format.ts'
import { store } from '../../session.ts'
import type { Project, ReachResult } from '../../project/types.ts'
import { askTrip, hasTrips, tripShown } from '../../tripTo.ts'
import { view } from '../../view.ts'
import { Notice } from '../controls/Notice.tsx'
import { Progress } from '../controls/Progress.tsx'
import { Section } from '../controls/Section.tsx'
import { Value } from '../details/Value.tsx'
import { useStore } from '../hooks.ts'
import { Badge } from '../list/Mark.tsx'
import { timeLabel } from '../schedule/times.ts'
import { warnings } from '../warnings.ts'
import { nameByKey } from './resultTable.ts'

const minutes = (value: number) => (value < 1 && value > 0 ? 'Under 1 min' : `${whole(value)} min`)
export function TripSection({ project, result }: { project: Project; result: ReachResult }) {
  const { one } = useStore(tripShown)
  if (!hasTrips(result)) return null
  const own = one?.id === result.id ? one : null
  return (
    <Section name="Trip" title={result.inputs.to ? 'Trip from a place' : 'Trip to a place'}>
      {!own ? <Value label="Place">Not chosen</Value>
        : own.hasFailed ? <Notice kind="error" text={warnings.tripFailed} action={{ label: 'Retry', onClick: () => void askTrip(store.get(), result, own.spot, view.get().shapes) }} />
          : !own.found ? <Progress label="Loading" share={null} />
            : !own.found.trip ? <><Value label="Travel time">No typical trip</Value>{own.found.before && <Value label="Existing">{minutes(own.found.before.minutes)}</Value>}</>
              : <Trip project={project} trip={own.found.trip} isTo={!!result.inputs.to} before={own.found.before} />}
    </Section>
  )
}
function Trip({ project, trip, isTo, before }: { project: Project; trip: TripTo; isTo: boolean; before: TripTo | null | undefined }) {
  const { from, range: [low, high], leaves, steps, last, early = 0 } = trip
  const walk = steps.reduce((sum, one) => sum + one.walk, last)
  const sums: [string, number][] = [['Walking', walk], ['Waiting', steps.reduce((sum, one) => sum + one.wait, early)], ['Riding', steps.reduce((sum, one) => sum + one.ride, 0)]]
  return (
    <>
      <Value label="Travel time">{minutes(trip.minutes)}</Value>
      {before !== undefined && <Value label="Existing">{before ? minutes(before.minutes) : 'No typical trip'}</Value>}
      {whole(low) !== whole(high) && <Value label="Range">{`${whole(low)} to ${whole(high)} min`}</Value>}
      {steps.length > 0 && sums.map(([label, value]) => <Value key={label} label={label}>{minutes(value)}</Value>)}
      <Value label={isTo ? 'To' : 'From'}>{nameByKey(project, from)}</Value>
      {leaves !== null && <Value label="Leaves">{timeLabel(leaves)}</Value>}
      <ol className="trip-steps">
        {steps.map((step, i) => {
          const route = routeShown(project, step.route)
          return [
            step.walk > 0.05 && <li key={`walk ${i}`}><span>Walk</span><span className="num">{minutes(step.walk)}</span></li>,
            step.wait > 0.05 && <li key={`wait ${i}`}><span>Wait<small>{step.from}</small></span><span className="num">{minutes(step.wait)}</span></li>,
            <li key={`ride ${i}`}><span>{route ? <span title={titleOf(route)}><Badge route={route} /></span> : 'Ride'}<small>{`To ${step.to}`}</small></span><span className="num">{minutes(step.ride)}</span></li>,
          ]
        })}
        {last > 0.05 && <li><span>Walk</span><span className="num">{minutes(last)}</span></li>}
        {early > 0.05 && <li><span>Early arrival</span><span className="num">{minutes(early)}</span></li>}
      </ol>
    </>
  )
}
