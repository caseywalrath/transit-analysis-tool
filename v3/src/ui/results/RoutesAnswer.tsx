// What Market Analysis found for transit routes and lines: the rating of each as a whole, or of its segments.
import { useState } from 'react'
import { isDarkPaper } from '../../baseMaps.ts'
import { RATINGS } from '../../engines/demand.ts'
import { routeShown, titleOf } from '../../feeds.ts'
import { whole } from '../../format.ts'
import { classesOn } from '../../legend.ts'
import { limitsOf } from '../../project/assumptions.ts'
import { noDataOn } from '../../project/colorBy.ts'
import { segmentsShown } from '../../project/reached.ts'
import { boardingsAt } from '../../project/riders.ts'
import type { Id, Project, RouteReach, RouteReached, RouteReachResult, RouteSegment } from '../../project/types.ts'
import { select } from '../../view.ts'
import { leaveDrawing } from '../actions.ts'
import { ChoiceField } from '../controls/Choice.tsx'
import { Section } from '../controls/Section.tsx'
import { figureName } from '../FigureName.tsx'
import { useTooltip } from '../controls/Tooltip.tsx'
import { Value } from '../details/Value.tsx'
import { Swatch, useIsPrinted, usePaper } from '../Legend.tsx'
import { Badge } from '../list/Mark.tsx'
import { timeLabel } from '../schedule/times.ts'
import { useChosen } from './answers.tsx'
import { ClassName } from './ClassName.tsx'
import { LongList, useRows } from './LongList.tsx'
import { RatingPanel } from './RatingPanel.tsx'
import { nameByKey } from './resultTable.ts'

const FEW_ROUTES = 12
const NO_STOPS = 'No stops'
const placeOf = (name: string, mi: number) => name || `${mi.toFixed(1)} mi`
const nameOf = ({ start, end, from, to }: RouteSegment) => `${placeOf(start, from)} to ${placeOf(end, to)}`
const shareText = (share: number) => `${whole(100 * share)}%`
const milesText = (miles: number) => `${miles.toFixed(1)} mi`
const lengthOf = ({ segments }: RouteReached) => segments?.all.at(-1)?.to ?? 0

const SORTS = [{ value: 'number', label: 'Number', full: 'Route number' }, { value: 'density', label: 'Density' }, { value: 'every', label: 'Scheduled' }] as const
type Sort = (typeof SORTS)[number]['value']
/** The last one, for the next result. */
let usualSort: Sort = 'number'

/** One of the routes, with its place in the answer and the place of its first segment among all of them. */
interface Listed { route: RouteReached; at: number; first: number }
function sorted(project: Project, routes: readonly Listed[], sort: Sort): Listed[] {
  const numberOf = ({ route: { key } }: Listed) => { const shown = routeShown(project, key); return shown?.number || shown?.name || nameByKey(project, key) }
  return routes.toSorted((a, b) => (sort === 'density' ? (b.route.density ?? 0) - (a.route.density ?? 0) : sort === 'every' ? (a.route.every ?? Infinity) - (b.route.every ?? Infinity) || 0 : 0) || numberOf(a).localeCompare(numberOf(b), undefined, { numeric: true }))
}

export function RouteReachAnswer({ project, result, output }: { project: Project; result: RouteReachResult; output: RouteReach }) {
  const chosen = useChosen(result.id)
  const paper = usePaper()
  const isPrinted = useIsPrinted()
  const [sort, setSort] = useState(usualSort)
  const segments = segmentsShown(result)
  const colors = classesOn(result, paper).map(({ color }) => color)
  const gap = noDataOn(isDarkPaper(paper))
  const colorOf = (supports: number | null) => (supports === null ? gap : colors[supports]!)
  let before = 0
  const all = output.routes.map((route, at): Listed => { const first = before; before += route.segments?.all.length ?? 0; return { route, at, first } })
  const rowsOf = ({ route, at, first }: Listed) => (segments ? (route.segments?.all ?? []).map((_, i) => first + i) : [at])
  const listed = useRows(sorted(project, all, sort), FEW_ROUTES)

  // With only one route, there is nothing to sum up.
  const shown = chosen.length ? all.findLast(({ first, at }) => (segments ? first : at) <= chosen[0]!) : all.length === 1 ? all[0] : undefined
  const isWhole = !!shown && (!chosen.length || chosen.length === rowsOf(shown).length) && chosen.every((row) => rowsOf(shown).includes(row))
  const one = segments && !isWhole && chosen.length === 1 ? segments[chosen[0]!] : undefined
  const own = isWhole || one ? shown : undefined
  // Those chosen are let go again.
  const choose = (rows: readonly number[]) => { leaveDrawing(); select([result.id], rows.length === chosen.length && rows.every((row) => chosen.includes(row)) ? [] : rows) }
  const day = result.inputs.day ?? project.study.day
  const limits = output.limits ?? limitsOf(project.study).map(({ density }) => density)
  const panel = { limits, colors }
  return (
    <>
      {one ? <RatingPanel {...panel} title={`Segment of ${numberIn(project, one.route)}`} length={milesText(one.to - one.from)} ends={[placeOf(one.start, one.from), placeOf(one.end, one.to)]} rated={one} among="route miles" />
        : own ? <RatingPanel {...panel} title={nameByKey(project, own.route.key)} length={lengthOf(own.route) ? milesText(lengthOf(own.route)) : null} rated={own.route} among="routes" />
        : <Summary id={result.id} routes={output.routes} isAll={result.inputs.routes === 'all'} hasSegments={!!segments} colors={colors} gap={gap} />}
      {!(all.length === 1 && !segments) && (
        <div className="c-section">
          {all.length > 3 && !isPrinted && <ChoiceField label="Sort by" value={sort} options={[...SORTS]} onChange={(next) => { usualSort = next; setSort(next) }} />}
          <LongList count={all.length} few={FEW_ROUTES} of="All transit routes"><table className="figures ranked">
            <thead><tr><td /><th scope="col">{figureName('Scheduled')}</th><th scope="col">{figureName(segments ? 'Rating' : 'Per acre')}</th></tr></thead>
            {listed.map((each) => {
              const { route: { key, every, supports, density, segments: parts }, first } = each
              const route = routeShown(project, key)
              const name = route ? route.name : nameByKey(project, key)
              return (
                <tbody key={key}>
                  <tr aria-selected={each === own}>
                    <th scope="row">
                      <button type="button" className="ranked-name" title={`${route ? titleOf(route) : name}, ${RATINGS[supports]}`} onClick={() => choose(rowsOf(each))}>
                        {!segments && <Swatch color={colorOf(supports)} />}
                        {route && <Badge route={route} />}
                        <span>{name}</span>
                      </button>
                    </th>
                    <td className="num">{every === null ? '' : `${whole(every)} min`}</td>
                    <td className="num">{segments ? RATINGS[supports] : density?.toFixed(1)}</td>
                  </tr>
                  {segments && (
                    <tr className="strip-row" aria-selected={each === own}>
                      <td colSpan={3}><div className="strip-track">
                        {parts?.all.map((segment, i) => <Stretch key={i} label={`${nameOf(segment)}, ${segment.supports === null ? NO_STOPS : RATINGS[segment.supports]}`} width={(100 * (segment.to - segment.from)) / lengthOf(each.route)} color={colorOf(segment.supports)} isChosen={!isWhole && chosen.includes(first + i)} onClick={() => choose([first + i])} />)}
                      </div></td>
                    </tr>
                  )}
                </tbody>
              )
            })}
          </table></LongList>
        </div>
      )}
      {one && <SegmentService project={project} segment={one} day={day} />}
      {own && !one && <RouteService route={own.route} />}
      {own && segments && (own.route.segments?.all.length ?? 0) > 1 && (
        <Section name="Segments" title={`Segments of ${numberIn(project, own.route.key)}`}>
          <SegmentsTable project={project} parts={own.route.segments!.all} first={own.first} day={day} chosen={isWhole ? [] : chosen} colorOf={colorOf} choose={(row) => choose([row])} />
        </Section>
      )}
      {own && segments && own.route.segments?.off && (
        <Section title="Other branches">
          <Value label="Residents nearby">{whole(own.route.segments.off.residents)}</Value>
          <Value label="Jobs nearby">{whole(own.route.segments.off.jobs)}</Value>
        </Section>
      )}
    </>
  )
}
const numberIn = (project: Project, key: string) => routeShown(project, key)?.number || nameByKey(project, key)

/** How much of the network has each rating, by routes or by miles. */
function Summary({ id, routes, isAll, hasSegments, colors, gap }: { id: Id; routes: readonly RouteReached[]; isAll: boolean; hasSegments: boolean; colors: readonly string[]; gap: string }) {
  const parts = routes.flatMap((route) => (hasSegments ? (route.segments?.all ?? []).map(({ supports, from, to }) => ({ supports, amount: to - from })) : [{ supports: route.supports as number | null, amount: 1 }]))
  const amountOf = (at: number | null) => parts.reduce((sum, { supports, amount }) => (supports === at ? sum + amount : sum), 0)
  const rows = [...RATINGS.map((label, at) => ({ label, at: at as number | null, color: colors[at]!, amount: amountOf(at) })), { label: NO_STOPS, at: null, color: gap, amount: amountOf(null) }].filter(({ amount }) => amount > 0)
  const total = rows.reduce((sum, { amount }) => sum + amount, 0)
  const miles = routes.reduce((sum, route) => sum + lengthOf(route), 0)
  if (!rows.length) return null
  return (
    <Section name="Summary" title={isAll ? 'All routes' : 'Selected routes'} actions={<span className="beside-title num">{[`${routes.length} routes`, miles > 0 && `${whole(miles)} mi`].filter(Boolean).join(', ')}</span>}>
      <div className="bar rated" aria-hidden>{rows.map(({ label, color, amount }) => <span key={label} style={{ width: `${(100 * amount) / total}%`, background: color }} />)}</div>
      <table className="figures">
        <thead><tr><td /><th scope="col">{hasSegments ? 'Route miles' : 'Routes'}</th><th scope="col">Share</th></tr></thead>
        <tbody>{rows.map(({ label, at, color, amount }) => <tr key={label}><th scope="row"><ClassName id={id} at={at} color={color} label={label} /></th><td className="num">{whole(amount)}</td><td className="num">{shareText(amount / total)}</td></tr>)}</tbody>
      </table>
    </Section>
  )
}
function Stretch({ label, width, color, isChosen, onClick }: { label: string; width: number; color: string; isChosen: boolean; onClick: () => void }) {
  return <button type="button" {...useTooltip(label)} aria-label={label} aria-pressed={isChosen} style={{ width: `${width}%`, background: color }} onClick={onClick} />
}
function RouteService({ route: { reached, every, from, to, both, direct, mph } }: { route: RouteReached }) {
  const values: [string, string | null][] = [
    ['Scheduled frequency', every === null ? null : `Every ${whole(every)} min`],
    ['Trips', from === null || to === null ? null : `${timeLabel(Math.round(from))}–${timeLabel(Math.round(to))}`],
    ['Speed', mph === null ? null : `${mph.toFixed(1)} mph`],
    ['Both ways', both === null ? null : shareText(both)],
    ['Directness', direct === null ? null : shareText(direct)],
    ['Residents reached', reached && whole(reached.residents)],
    ['Jobs reached', reached && whole(reached.jobs)],
  ]
  return values.some(([, text]) => text !== null) && <Section name="Operations" title="Operations and reach">{values.map(([label, text]) => text !== null && <Value key={label} label={label}>{text}</Value>)}</Section>
}
type Day = Parameters<typeof boardingsAt>[2]
function SegmentService({ project, segment: { every, hours, stops = [] }, day }: { project: Project; segment: RouteSegment; day: Day }) {
  const ridden = boardingsAt(project, stops, day)
  if (every === null && hours === null && !ridden) return null
  return (
    <Section title="Operations">
      {every !== null && <Value label="Scheduled frequency">{`Every ${whole(every)} min`}</Value>}
      {ridden && <Value label="Stop boardings">{whole(ridden.boardings)}</Value>}
      {ridden && ridden.counted < stops.length && <Value label="Stops with counts">{`${ridden.counted} of ${stops.length}`}</Value>}
      {hours !== null && <Value label="Revenue hours per year">{whole(hours)}</Value>}
    </Section>
  )
}
function SegmentsTable({ project, parts, first, day, chosen, colorOf, choose }: { project: Project; parts: readonly RouteSegment[]; first: number; day: Day; chosen: readonly number[]; colorOf: (supports: number | null) => string; choose: (row: number) => void }) {
  const boardings = parts.map(({ stops = [] }) => boardingsAt(project, stops, day))
  const isCounted = boardings.some(Boolean)
  return (
    <table className="figures ranked">
      <thead><tr><td /><th scope="col">{figureName('Scheduled')}</th><th scope="col">{figureName('Rating')}</th>{isCounted && <th scope="col" className="two-lines">{figureName('Stop boardings')}</th>}</tr></thead>
      <tbody>
        {parts.map((segment, i) => (
          <tr key={i} aria-selected={chosen.includes(first + i)}>
            <th scope="row"><button type="button" className="ranked-name segment-name" title={nameOf(segment)} onClick={() => choose(first + i)}><Swatch color={colorOf(segment.supports)} /><span>{placeOf(segment.start, segment.from)}<small>{placeOf(segment.end, segment.to)}</small></span></button></th>
            <td className="num">{segment.every === null ? '' : `${whole(segment.every)} min`}</td>
            <td className="num">{segment.supports === null ? NO_STOPS : RATINGS[segment.supports]}</td>
            {isCounted && <td className="num">{boardings[i] && whole(boardings[i].boardings)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
