// Riders on a weekday, as scenarios of equal weight: a figure that stands out would be read as the answer.
import { X } from 'lucide-react'
import { LongList, useRows } from './LongList.tsx'
import { perHour, type Range } from '../../engines/ridership.ts'
import { routeShown, titleOf } from '../../feeds.ts'
import { percentChange } from '../../engines/routePairs.ts'
import { percent, whole, signed } from '../../format.ts'
import type { Project, RidershipResult } from '../../project/types.ts'
import { comparedRunTime, frequencyRows, ridersFor, ridersInAll, roughly, type RiderEstimate } from '../../ridership.ts'
import { view } from '../../view.ts'
import { IconButton } from '../controls/IconButton.tsx'
import { Section } from '../controls/Section.tsx'
import { Value } from '../details/Value.tsx'
import { Badge } from '../list/Mark.tsx'
import { Num } from '../Num.tsx'
import { ComparedTable } from './ComparedTable.tsx'
import { riderFigures } from './figures.ts'
import { leavePeers, numbersOf } from './resultTable.ts'

const hoursText = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 1 })
const money = (value: number) => `$${value.toFixed(2)}`
const share = (value: number) => `${whole(value)}%`
const rangeText = ({ low, high }: Range, isFromPeers: boolean) => [...new Set([low, high].map((value) => whole(roughly(value, isFromPeers))))].join('–')
/** The rest are in the table. */
/** On paper. */
const FEW = 12

export function RidershipAnswer({ project, result }: { project: Project; result: RidershipResult }) {
  const found = ridersFor(project, result)
  const all = ridersInAll(project, found)
  const changes = found.filter((one): one is RiderEstimate & { before: number; after: Range } => one.after !== null && one.before !== null && one.status !== 'same')
  const size = ({ before: was, after: is }: (typeof changes)[number]) => Math.abs(is.middle - was)
  const listed = useRows(changes.toSorted((a, b) => size(b) - size(a)), FEW)
  if (!all) return null
  const { before, cost, trips, hours } = all
  const isNew = found.every(({ existing }) => existing === null)
  const [only] = found
  const peers = found.length === 1 ? only!.peers : null
  const frequency = frequencyRows(project, found)
  const run = found.length === 1 ? comparedRunTime(project, only!) : null
  const nameOf = (key: string) => { const route = routeShown(project, key); return route && <span title={titleOf(route)}><Badge route={route} /><span>{route.name}</span></span> }
  const [riders] = riderFigures(all, isNew)
  const cases = riders!.sides.slice(isNew ? 0 : 1)
  return (
    <>
      <div className="c-section">
        <table className="figures scenarios">
          <thead><tr><td /><th scope="col">Weekday riders</th>{!isNew && <th scope="col">Change</th>}<th scope="col">Cost per rider</th></tr></thead>
          <tbody>
            {!isNew && <tr><th scope="row">Existing</th><td className="num">{riders!.sides[0]!.text}</td><td /><td className="num">{before ? money(cost.before / before) : ''}</td></tr>}
            {cases.map(({ name, value, text }) => {
              const riders = value!
              const change = percentChange(before, riders)
              return (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td className="num"><strong>{text}</strong></td>
                  {!isNew && <td>{change !== null && <Num margin={signed(roughly(riders - before, false), whole)}>{signed(change, share)}</Num>}</td>}
                  <td className="num">{riders ? money(cost.after / riders) : ''}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {isNew ? (
          <div className="more-values">
            <Value label="Trips">{whole(trips.after)}</Value>
            <Value label="Revenue hours">{frequency.length ? hoursText(hours.after) : whole(hours.after)}</Value>
            {peers && only!.is?.covered !== undefined && <Value label="Already near transit">{percent(only!.is.covered * 100)}</Value>}
          </div>
        ) : <ComparedTable rows={[
          { label: 'Trips', before: trips.before, after: trips.after },
          { label: 'Revenue hours', before: hours.before, after: hours.after },
          ...(run ? [{ label: 'One-way run time', ...run, text: (minutes: number) => `${whole(minutes)} min` }] : []),
        ]} />}
      </div>
      {frequency.length > 0 && (
        <Section title="Frequency">
          <table className="figures scenarios">
            <thead><tr><th scope="col">Weekday trips</th><th scope="col">Typical boardings</th><th scope="col">Revenue hours</th><th scope="col">Cost per rider</th></tr></thead>
            <tbody>
              {frequency.map(({ current, trips, boardings, hours, perRider }) => (
                <tr key={trips} aria-current={current || undefined}>
                  <th scope="row">{current ? <strong>{trips}</strong> : trips}</th>
                  <td className="num">{riders!.write(boardings)}</td>
                  <td className="num">{hoursText(hours)}</td>
                  <td className="num">{perRider === null ? '' : money(perRider)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}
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
          <LongList count={changes.length} few={FEW} of="All transit routes"><table className="figures ranked">
            <thead><tr><td /><th scope="col">Existing</th><th scope="col">Proposed</th></tr></thead>
            <tbody>
              {listed.map(({ existing, proposed, group, before: was, after: is, peers: like }) => (
                <tr key={`${existing} ${proposed}`}>
                  <th scope="row">{group ? `${numbersOf(project, group.existing)}, as a group` : nameOf(proposed ?? existing!)}</th>
                  <td className="num">{existing ? whole(was) : ''}</td>
                  <td className="num">{proposed ? rangeText(is, !!like) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table></LongList>
        </Section>
      )}
    </>
  )
}
