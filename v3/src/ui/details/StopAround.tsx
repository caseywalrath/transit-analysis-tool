// What is around one stop: how far the stops before and after it are on each transit route, the closest others, and what riders can change to.
import { useEffect, useSyncExternalStore } from 'react'
import { routeShown, stopPlace, titleOf } from '../../feeds.ts'
import { feet, shortWay, whole } from '../../format.ts'
import type { NextStop } from '../../data/stops.ts'
import type { DayType, RouteKey, StopKey } from '../../project/types.ts'
import { askStop, stopAnswered } from '../../stopDetails.ts'
import { select } from '../../view.ts'
import { Notice } from '../controls/Notice.tsx'
import { Progress } from '../controls/Progress.tsx'
import { Section } from '../controls/Section.tsx'
import { useProject } from '../hooks.ts'
import { Badge } from '../list/Mark.tsx'
import { nameByKey } from '../results/resultTable.ts'
import { warnings } from '../warnings.ts'
import { Value } from './Value.tsx'

/** A path that is this much longer than a straight line is worth saying. */
const LONGER = 1.1
/** `onChoose` is what a click on another stop does. Without it, that one is selected. */
export function StopAround({ id, day, onChoose }: { id: StopKey; day: DayType; onChoose?: (key: StopKey) => (() => void) | undefined }) {
  const project = useProject((current) => current)
  const { one } = useSyncExternalStore(stopAnswered.subscribe, stopAnswered.get)
  useEffect(() => { void askStop(project, id, day) }, [project, id, day])
  if (one?.question.key !== id) return <Progress label="Loading" share={null} />
  if (one.hasFailed) return <div className="c-section"><Notice kind="error" text={warnings.stopFailed} action={{ label: 'Retry', onClick: () => void askStop(project, id, day) }} /></div>
  if (!one.details) return <Progress label="Loading" share={null} />
  const { ways, near, others } = one.details
  const name = (key: StopKey) => nameByKey(project, key)
  const away = (next: NextStop | null) => {
    if (!next) return '—'
    const isLonger = next.along !== undefined && next.along >= next.feet * LONGER
    return <span title={name(next.key)}>{feet(next.feet)}{isLonger && <small className="along">{`${feet(next.along!)} by route`}</small>}</span>
  }
  const badges = (routes: readonly RouteKey[]) => routes.map((key) => { const route = routeShown(project, key); return route && <span key={key} title={titleOf(route)}><Badge route={route} /></span> })
  const choose = (key: StopKey) => (onChoose ? onChoose(key) : () => select(...stopPlace(project, key)))
  return (
    <>
      {ways.length > 0 && (
        <Section title="Distance along each route">
          <table className="figures stop-ways">
            <thead><tr><td>Direction</td><th scope="col">From last stop</th><th scope="col">To next stop</th></tr></thead>
            <tbody>
              {ways.map(({ route: key, way, last, next }, i) => {
                const route = routeShown(project, key)
                return route && <tr key={i}><th scope="row"><span title={[titleOf(route), way].filter(Boolean).join(', ')}><Badge route={route} />{way && <span>{shortWay(way)}</span>}</span></th><td className="num">{away(last)}</td><td className="num">{away(next)}</td></tr>
              })}
            </tbody>
          </table>
        </Section>
      )}
      {near.length > 0 && (
        <Section title="Nearest stops">
          <table className="figures">
            <tbody>
              {near.map(({ key, feet: far, routes }) => {
                const onClick = choose(key)
                return (
                  <tr key={key}>
                    <th scope="row"><div className="near-stop">{onClick ? <button type="button" className="link" onClick={onClick}>{name(key)}</button> : <span>{name(key)}</span>}<div className="badges">{badges(routes)}</div></div></th>
                    <td className="num">{feet(far)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Section>
      )}
      <Section title="Transfer routes">
        <Value label="Within transfer distance">{whole(others.length)}</Value>
        {others.length > 0 && <div className="badges">{badges(others)}</div>}
      </Section>
    </>
  )
}
