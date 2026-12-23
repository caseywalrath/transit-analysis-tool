// Riders on a weekday: the range that is likely, before what is in its middle.
import { X } from 'lucide-react'
import { perHour, type Range } from '../../engines/ridership.ts'
import { routeShown } from '../../feeds.ts'
import { percent, short, whole } from '../../format.ts'
import type { Project, RidershipResult } from '../../project/types.ts'
import { ridersFor, ridersInAll, type RiderEstimate } from '../../ridership.ts'
import { view } from '../../view.ts'
import { IconButton } from '../controls/IconButton.tsx'
import { Section } from '../controls/Section.tsx'
import { Value } from '../details/Value.tsx'
import { Badge } from '../list/Mark.tsx'
import { ComparedTable } from './ComparedTable.tsx'
import { leavePeers } from './resultTable.ts'

/** No estimate is surer than three digits. */
const about = (value: number) => whole(Number(value.toPrecision(3)))
const money = (value: number) => `$${value.toFixed(2)}`
const between = (low: number, high: number, text: (value: number) => string) => (text(low) === text(high) ? text(low) : `${text(low)}–${text(high)}`)
const rangeText = ({ low, middle, high }: Range) => (low === high ? whole(middle) : between(low, high, about))
/** The rest are in the table. */
const MOST = 12

export function RidershipAnswer({ project, result }: { project: Project; result: RidershipResult }) {
  const found = ridersFor(project, result)
  const all = ridersInAll(found)
  if (!all) return null
  const { before, after, cost, trips, hours } = all
  const isNew = found.every(({ existing }) => existing === null)
  const [only] = found
  const peers = found.length === 1 ? only!.peers : null
  const changes = found.filter((one): one is RiderEstimate & { before: number; after: Range } => one.after !== null && one.before !== null && one.status !== 'same')
  const size = ({ before: was, after: is }: (typeof changes)[number]) => Math.abs(is.middle - was)
  const nameOf = (key: string) => { const route = routeShown(project, key); return route && <span><Badge route={route} /><span title={route.name}>{route.name}</span></span> }
  return (
    <>
      <div className="c-section">
        <div className="headline"><span>Weekday riders</span><strong className="num">{rangeText(after)}</strong></div>
        {after.low > 0 && <div className="headline"><span>Cost per rider</span><strong className="num">{between(cost.after / after.high, cost.after / after.low, money)}</strong></div>}
        {isNew ? (
          <div className="more-values">
            <Value label="Middle">{about(after.middle)}</Value>
            <Value label="Trips">{whole(trips.after)}</Value>
            <Value label="Revenue hours">{whole(hours.after)}</Value>
            {peers && only!.is?.covered !== undefined && <Value label="Already near transit">{percent(only!.is.covered * 100)}</Value>}
          </div>
        ) : (
          <ComparedTable
            rows={[
              { label: 'Riders', before, after: after.middle, text: about }, { label: 'Trips', before: trips.before, after: trips.after },
              { label: 'Revenue hours', before: hours.before, after: hours.after }, { label: 'Cost per rider', before: before ? cost.before / before : null, after: after.middle ? cost.after / after.middle : null, text: money },
            ].map((row) => ({ text: short, ...row }))}
          />
        )}
      </div>
      {peers && (
        <Section title="Similar transit routes">
          <table className="figures ranked">
            <thead><tr><td /><th scope="col">Riders per hour</th><td /></tr></thead>
            <tbody>
              {peers.map((peer) => (
                <tr key={peer.key}>
                  <th scope="row">{nameOf(peer.key)}</th>
                  <td className="num">{perHour(peer).toFixed(1)}</td>
                  <td><IconButton icon={X} label="Leave out" onClick={() => leavePeers(result.id, [peer.key], true)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}
      {found.length > 1 && changes.length > 0 && (
        <Section title="Changes">
          <table className="figures ranked">
            <thead><tr><td /><th scope="col">Existing</th><th scope="col">Proposed</th></tr></thead>
            <tbody>
              {changes.toSorted((a, b) => size(b) - size(a)).slice(0, MOST).map(({ existing, proposed, before: was, after: is }) => (
                <tr key={`${existing} ${proposed}`}>
                  <th scope="row">{nameOf(proposed ?? existing!)}</th>
                  <td className="num">{existing ? whole(was) : ''}</td>
                  <td className="num">{proposed ? rangeText(is) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {changes.length > MOST && <button type="button" className="link" onClick={() => view.set({ tableOpen: true, resultPart: 0 })}>All transit routes</button>}
        </Section>
      )}
    </>
  )
}
