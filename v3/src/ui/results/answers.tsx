// What each analysis found.
import type { KeyboardEvent, ReactNode } from 'react'
import { classesOn } from '../../legend.ts'
import type { Figure } from '../../engines/people.ts'
import { FIGURES, figureOf, type Amount, type FigureKind } from '../../engines/profile.ts'
import { shownResult } from '../../analyses/looks.ts'
import { FREQUENCIES, frequencyOf, SHADES, shadeOf } from '../../analyses/shades.ts'
import { SUPPORTED } from '../../engines/demand.ts'
import { HEXAGON_ACRES } from '../../engines/hexagons.ts'
import { amount, dollars, feet, percent, short, shortDollars, shortWay, squareMiles, whole } from '../../format.ts'
import type { AreaProfile, AreaProfileResult, CostResult, Coverage, CoverageResult, Demand, DemandResult, Frequencies, FrequencyResult, HexagonFigures, Id, NetworkCost, Project, Reach, ReachResult, RouteScores, RouteScoresResult, StopsFound, StopsResult, Times, TimesResult, TransferWait } from '../../project/types.ts'
import { store } from '../../session.ts'
import { select, view } from '../../view.ts'
import { Strip } from '../controls/RampField.tsx'
import { nextIndex } from '../controls/roving.ts'
import { Section } from '../controls/Section.tsx'
import { useView } from '../hooks.ts'
import { leaveDrawing } from '../actions.ts'
import { useTooltip } from '../controls/Tooltip.tsx'
import { Swatch, usePaper } from '../Legend.tsx'
import { marginText, Num } from '../Num.tsx'
import { DAYS } from '../days.ts'
import { Value } from '../details/Value.tsx'
import { Badge } from '../list/Mark.tsx'
import { timeLabel } from '../schedule/times.ts'
import { nameByKey, RATIOS, riddenBy } from './resultTable.ts'
import { RidersChart, type Dot } from './RidersChart.tsx'
import { routeShown, titleOf } from '../../feeds.ts'

const count = (figure: Figure) => (figure.value === null ? '' : <Num margin={marginText(figure.margin)}>{whole(figure.value)}</Num>)

const COUNTED = [{ key: 'residents', label: 'Residents' }, { key: 'jobs', label: 'Jobs' }] as const
const lessOf = (from: Figure, taken: Figure | undefined): Figure => (!taken || from.value === null || taken.value === null ? from : { value: Math.max(0, from.value - taken.value), years: from.years, areas: from.areas })

/** Who is near transit of each class of frequency, out of everyone in the area. */
export function CoverageAnswer({ result, output: { near, whole: all, groups } }: { result: CoverageResult; output: Coverage }) {
  const classes = classesOn(result, usePaper())
  const last = near.at(-1)!
  const bar = (upTo: readonly number[], everyone: number) => (
    <span className="bar" aria-hidden>
      {upTo.map((value, i) => <span key={i} style={{ width: `${(100 * Math.max(0, value - (upTo[i - 1] ?? 0))) / everyone}%`, background: classes[i]!.color }} />)}
    </span>
  )
  const rows = [
    ...classes.map(({ label, color }, i) => ({ label, color, residents: lessOf(near[i]!.residents, near[i - 1]?.residents), jobs: lessOf(near[i]!.jobs, near[i - 1]?.jobs) })),
    ...(all ? [{ label: 'Not near', color: undefined, residents: lessOf(all.residents, last.residents), jobs: lessOf(all.jobs, last.jobs) }] : []),
  ]
  return (
    <>
      <div className="c-section">
        {COUNTED.filter(({ key }) => last[key].value !== null).map(({ key, label }) => {
          const everyone = all?.[key].value
          return (
            <div key={key} className="headline">
              <span>{label}</span>
              <strong className="num">{everyone ? percent((last[key].value! / everyone) * 100) : whole(last[key].value!)}</strong>
              {!!everyone && bar(near.map((one) => one[key].value ?? 0), everyone)}
            </div>
          )
        })}
        <table className="figures">
          <thead><tr><td /><th scope="col">Residents</th><th scope="col">Jobs</th></tr></thead>
          <tbody>
            {rows.map(({ label, color, residents, jobs }) => (
              <tr key={label}>
                <th scope="row"><span><Swatch color={color} />{label}</span></th>
                <td>{count(residents)}</td>
                <td>{count(jobs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {groups.length > 0 && (
        <Section title="Groups">
          {groups.map(({ id, near: own, whole: everyone }) => (
            <div key={id} className="headline headline-small">
              <span>{figureOf(id).label}</span>
              <span className="num">{everyone ? percent((own.at(-1)! / everyone) * 100) : whole(own.at(-1)!)}</span>
              {!!everyone && bar(own, everyone)}
            </div>
          ))}
        </Section>
      )}
    </>
  )
}

/** Miles of street in each class. With a street chosen, what runs there. */
export function FrequencyAnswer({ project, result, output: { streets } }: { project: Project; result: FrequencyResult; output: Frequencies }) {
  const classes = classesOn(result, usePaper())
  const { lines } = shownResult(result)
  const chosen = useChosen(result.id)
  const one = chosen.length === 1 ? streets[chosen[0]!] : undefined
  const miles = classes.map((_, at) => streets.reduce((sum, street, i) => sum + (lines[i]!.at === at ? street.miles : 0), 0))
  return (
    <>
      {one && (
        <Section title={`Every ${whole(one.every)} min`}>
          {one.routes.map((key) => { const route = routeShown(project, key); return route && <div key={key} className="street-route"><Badge route={route} /><span>{route.name}</span></div> })}
        </Section>
      )}
      <div className="c-section">
        <table className="figures">
          <thead><tr><td /><th scope="col">Miles</th></tr></thead>
          <tbody>
            {classes.map(({ label, color }, i) => (
              <tr key={label}>
                <th scope="row"><span><Swatch color={color} />{label}</span></th>
                <td className="num">{miles[i]!.toFixed(miles[i]! < 100 ? 1 : 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

export function ReachAnswer({ result, output }: { result: ReachResult; output: Reach }) {
  const classes = classesOn(result, usePaper())
  return (
    <div className="c-section">
      <table className="figures">
        <thead><tr><td /><th scope="col">Residents</th><th scope="col">Jobs</th><th scope="col">Area</th></tr></thead>
        <tbody>
          {output.times.map(({ minutes, residents, jobs, sqMi }, i) => (
            <tr key={minutes}>
              <th scope="row"><span><Swatch color={classes[i]!.color} />{classes[i]!.label}</span></th>
              <td>{count(residents)}</td>
              <td>{count(jobs)}</td>
              <td><Num>{squareMiles(sqMi)}</Num></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ShadeRow({ figure, found, colors, isStop, onChoose }: { figure: FigureKind; found: Amount; /** Of the map, when it is colored by this. */ colors: readonly string[] | null; isStop: boolean; onChoose: () => void }) {
  const tooltip = useTooltip(marginText(found.margin, (margin) => amount(figure.unit, margin)))
  return (
    <button {...tooltip} type="button" role="radio" aria-checked={colors !== null} tabIndex={isStop ? 0 : -1} className="shade" data-id={figure.id} onClick={onChoose}>
      <span>{figure.label}</span>
      {colors && <Strip colors={colors} />}
      <span className="num">{amount(figure.unit, found.value!)}</span>
    </button>
  )
}
/** Arrow keys choose another of some rows that act as one choice. */
const choosing = (choices: readonly string[], choose: (id: string) => void) => (event: KeyboardEvent<HTMLElement>) => {
  const next = nextIndex(event.key, choices.indexOf((event.target as HTMLElement).dataset.id ?? ''), choices.length)
  if (next === null) return
  event.preventDefault()
  choose(choices[next]!)
  event.currentTarget.querySelector<HTMLElement>(`[data-id="${choices[next]}"]`)?.focus()
}
/** Every figure. Choosing one colors the map by it. */
export function ProfileAnswer({ result, output }: { result: AreaProfileResult; output: AreaProfile }) {
  const colors = classesOn(result, usePaper()).map(({ color }) => color)
  const known = FIGURES.flatMap((figure) => { const found = output.total[figure.id]; return found && found.value !== null ? [{ figure, found }] : [] })
  const choices = known.filter(({ figure }) => figure.unit !== 'sqMi').map(({ figure }) => figure.id)
  const stop = choices.includes(result.shade) ? result.shade : choices[0]
  const shade = (id: string) => {
    if (id !== result.shade) store.edit('Color map', (draft) => { (draft.results[result.id] as AreaProfileResult).shade = id })
  }
  const themes = [...new Set(known.flatMap(({ figure }) => figure.theme ?? []))]
  const row = ({ figure, found }: (typeof known)[number]): ReactNode =>
    (figure.unit === 'sqMi'
      ? <div key={figure.id} className="shade"><span>{figure.label}</span><span className="num">{squareMiles(found.value!)}</span></div>
      : <ShadeRow key={figure.id} figure={figure} found={found} colors={figure.id === result.shade ? colors : null} isStop={figure.id === stop} onChoose={() => shade(figure.id)} />)
  const rowsOf = (theme?: string) => known.filter(({ figure }) => figure.theme === theme).map(row)
  return (
    <div role="radiogroup" aria-label="Map" onKeyDown={choosing(choices, shade)}>
      <div className="c-section">{rowsOf()}</div>
      {themes.map((theme) => <Section key={theme} title={theme}>{rowsOf(theme)}</Section>)}
    </div>
  )
}

/** The rows chosen on the map or in the table, by their places. None while something else is. */
const NONE: readonly number[] = []
const useChosen = (id: Id): readonly number[] => useView(({ selected, shapes }) => (selected.length === 1 && selected[0] === id ? shapes : NONE))
const chooseRow = (id: Id, row: number) => {
  leaveDrawing()
  select([id], [row])
}
const Median = ({ label, children }: { label: string; children: string }) => <div className="headline"><span>{label}</span><strong className="num">{children}</strong></div>

/** Who is in each class of the map, and what else can color it. With hexagons chosen, the figures are theirs. */
export function DemandAnswer({ result, output: { hexagons, counts } }: { result: DemandResult; output: Demand }) {
  const classes = classesOn(result, usePaper())
  const chosen = useChosen(result.id).flatMap((at) => hexagons[at] ?? [])
  const { at: classAt } = classTotals(result, hexagons)
  const shown = shadeOf(result.shade)
  // The most comes first, as frequencies already have it.
  const listed = classes.map(({ label, color: one }, i) => ({ label, one, i }))
  const rows = shown.id === 'supported' ? listed : listed.toReversed()
  const of = chosen.length ? chosen : hexagons
  const ids = SHADES.map(({ id }) => id)
  const color = (id: string) => { if (id !== result.shade) store.edit('Color map', (draft) => { (draft.results[result.id] as DemandResult).shade = id }) }
  const margin = chosen.length || counts.residents.value === null ? undefined : marginText(counts.residents.margin)
  const value = ({ id, of: figure }: (typeof SHADES)[number]) => {
    if (!figure) return of.length === 1 ? FREQUENCIES[frequencyOf(of[0]!)]! : ''
    const sum = of.reduce((all, one) => all + figure(one), 0)
    return id === 'demand' ? `${(of.length ? sum / of.length / HEXAGON_ACRES : 0).toFixed(1)} per acre` : whole(sum)
  }
  const title = chosen.length > 1 ? `${chosen.length} hexagons` : chosen.length ? `Hexagon ${hexagons.indexOf(chosen[0]!) + 1}` : 'All hexagons'
  return (
    <>
      <div className="c-section">
        <table className="figures">
          <thead><tr><td>{shown.unit}</td><th scope="col">Residents</th><th scope="col">Jobs</th></tr></thead>
          <tbody>
            {rows.map(({ label, one, i }) => (
              <tr key={label}>
                <th scope="row"><span><Swatch color={one} />{label}</span></th>
                <td className="num">{whole(classAt[i]!.residents)}</td>
                <td className="num">{whole(classAt[i]!.jobs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Section title={title}>
        <div role="radiogroup" aria-label="Map" onKeyDown={choosing(ids, color)}>
          {SHADES.map((shade) => (
            <button key={shade.id} type="button" role="radio" aria-checked={shade.id === shown.id} tabIndex={shade.id === shown.id ? 0 : -1} className="shade" data-id={shade.id} onClick={() => color(shade.id)}>
              <span>{shade.label}</span>
              {shade.id === shown.id && <Strip colors={classes.map(({ color: one }) => one)} />}
              {shade.id === 'residents' ? <Num margin={margin}>{value(shade)}</Num> : <span className="num">{value(shade)}</span>}
            </button>
          ))}
        </div>
      </Section>
    </>
  )
}
/** Residents and jobs in each class of the colors. */
function classTotals(result: DemandResult, hexagons: readonly HexagonFigures[]) {
  const { classes, classOf } = { classes: shownResult(result).classes, classOf: shadeOf(result.shade).classOf }
  const at = classes.map(() => ({ residents: 0, jobs: 0 }))
  for (const one of hexagons) {
    const own = at[classOf(one)]!
    own.residents += one.residents
    own.jobs += one.jobs
  }
  return { at }
}

/** The rest are in the table. */
const MOST_ROUTES = 12
export function ScoresAnswer({ project, result, output: { routes } }: { project: Project; result: RouteScoresResult; output: RouteScores }) {
  const chosen = useChosen(result.id)
  const paper = usePaper()
  const classes = classesOn(result, paper)
  const { lines } = shownResult(result)
  const one = chosen.length === 1 ? routes[chosen[0]!] : undefined
  const percentage = (value: number | null) => (value === null ? null : `${whole(value * 100)}%`)
  const values: [string, string | null][] = !one ? [] : [
    ['Score', one.score === null ? null : whole(one.score)],
    ['Demand', `${one.demand.toFixed(1)} per acre`],
    ['Residents', whole(one.residents)],
    ['Jobs', whole(one.jobs)],
    ['Frequency', one.every === null ? null : `Every ${whole(one.every)} min`],
    ['Supported frequency', FREQUENCIES[one.supports]!],
    ['Trips', one.from === null || one.to === null ? null : `${timeLabel(Math.round(one.from))}–${timeLabel(Math.round(one.to))}`],
    ['Both ways', percentage(one.both)],
    ['Directness', percentage(one.direct)],
    ['Speed', one.mph === null ? null : `${one.mph.toFixed(1)} mph`],
  ]
  return (
    <>
      {one && <Section title={nameByKey(project, one.key)}>{values.map(([label, text]) => text !== null && <Value key={label} label={label}>{text}</Value>)}</Section>}
      <div className="c-section">
        <table className="figures ranked">
          <thead><tr><td /><th scope="col">Score</th><th scope="col">Every</th><th scope="col">Supported</th></tr></thead>
          <tbody>
            {routes.slice(0, MOST_ROUTES).map(({ key, score, every, supports }, i) => {
              const route = routeShown(project, key)
              const name = route ? route.name : nameByKey(project, key)
              const at = lines[i]?.at ?? null
              return (
                <tr key={key} aria-selected={chosen.includes(i)}>
                  <th scope="row">
                    <button type="button" className="ranked-name" onClick={() => chooseRow(result.id, i)}>
                      <Swatch color={at === null ? undefined : classes[at]?.color} />
                      {route && <Badge route={route} />}
                      <span title={name}>{name}</span>
                    </button>
                  </th>
                  <td className="num">{score === null ? '' : whole(score)}</td>
                  <td className="num">{every === null ? '' : `${whole(every)} min`}</td>
                  <td className="num">{SUPPORTED[supports] ? `${SUPPORTED[supports].every} min` : `Over ${SUPPORTED.at(-1)!.every}`}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {routes.length > MOST_ROUTES && <button type="button" className="link" onClick={() => view.set({ tableOpen: true })}>All transit routes</button>}
      </div>
    </>
  )
}

/** The rest are in the table. */
const MOST_PAIRS = 12
export function TimesAnswer({ project, result, output: { pairs, hexagons } }: { project: Project; result: TimesResult; output: Times }) {
  const classes = classesOn(result, usePaper())
  const chosen = useChosen(result.id).flatMap((at) => hexagons[at] ?? [])
  if (result.inputs.measure === 'between') {
    return (
      <div className="c-section">
        <table className="figures trips">
          <thead><tr><th scope="col">From</th><th scope="col">To</th><th scope="col">Minutes</th></tr></thead>
          <tbody>
            {pairs.slice(0, MOST_PAIRS).map(({ from, to, minutes }) => (
              <tr key={`${from} ${to}`}>
                <th scope="row">{nameByKey(project, from)}</th>
                <th scope="row">{nameByKey(project, to)}</th>
                <td className="num">{minutes === null ? 'Over 120' : whole(minutes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" className="link" onClick={() => view.set({ tableOpen: true })}>Walk, wait and ride</button>
      </div>
    )
  }
  const { shapes } = shownResult(result)
  const residents = classes.map(() => 0)
  shapes.forEach(({ at }, i) => { if (at !== null) residents[at]! += hexagons[i]!.residents })
  const isJobs = result.inputs.measure === 'jobs'
  const text = (value: number | null) => (value === null ? 'Over 120 min' : isJobs ? `${whole(value)} jobs` : `${whole(value)} min`)
  return (
    <div className="c-section">
      <Median label="Median resident">{text(medianOf(hexagons, isJobs))}</Median>
      {chosen.length === 1 && <Median label="Hexagon">{text(chosen[0]!.value)}</Median>}
      <table className="figures">
        <thead><tr><td>{shownResult(result).unit}</td><th scope="col">Residents</th></tr></thead>
        <tbody>
          {classes.map(({ label, color }, i) => (
            <tr key={label}>
              <th scope="row"><span><Swatch color={color} />{label}</span></th>
              <td className="num">{whole(residents[i]!)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
/** Half of the residents have as much or better. One who does not get there is worse than any who does. */
function medianOf(hexagons: Times['hexagons'], isMoreBetter: boolean): number | null {
  const worst = isMoreBetter ? -Infinity : Infinity
  const all = hexagons.toSorted((a, b) => ((a.value ?? worst) - (b.value ?? worst) || 0) * (isMoreBetter ? -1 : 1))
  let left = all.reduce((sum, { residents }) => sum + residents, 0) / 2
  return all.find(({ residents }) => (left -= residents) <= 0)?.value ?? null
}

/** Fewer say more as numbers. */
const FEWEST_DOTS = 4
export function CostAnswer({ project, result, output }: { project: Project; result: CostResult; output: NetworkCost }) {
  const { all: ridden, each } = riddenBy(project, result)
  const dots = [...each].flatMap(([key, one]): Dot[] => {
    const [every, shown] = [output.routes[key]?.every, routeShown(project, key)]
    return one?.hours && every && Number.isFinite(every) && shown ? [{ key, name: titleOf(shown), every, perHour: one.riders / one.hours }] : []
  })
  const ratios = ridden ? RATIOS.flatMap(({ id, label, of, digits }) => { const value = of(ridden); return value === null ? [] : [{ id, label, text: `${id === 'costPerRider' ? '$' : ''}${value.toFixed(digits)}` }] }) : []
  const rows = [...DAYS.flatMap(({ value, label }) => (output.days[value] ? [{ label, ...output.days[value], vehicles: String(output.days[value].vehicles) }] : [])), { label: 'Year', ...output.year, vehicles: '' }]
  return (
    <div className="c-section">
      <div className="headline"><span>Cost per year</span><strong className="num">{dollars(output.year.cost)}</strong></div>
      <div className="headline"><span>Vehicles</span><strong className="num">{whole(output.vehicles)}</strong></div>
      <table className="figures">
        <thead><tr><td /><th scope="col">Trips</th><th scope="col">Hours</th><th scope="col">Vehicles</th><th scope="col">Cost</th></tr></thead>
        <tbody>
          {rows.map(({ label, trips, hours, vehicles, cost }) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td className="num">{short(trips)}</td>
              <td className="num">{short(hours)}</td>
              <td className="num">{vehicles}</td>
              <td className="num">{shortDollars(cost)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {ratios.length > 0 && <div className="more-values">{ratios.map(({ id, label, text }) => <Value key={id} label={label}>{text}</Value>)}</div>}
      {dots.length >= FEWEST_DOTS && <RidersChart dots={dots} />}
    </div>
  )
}

const WaitEnd = ({ project, end: { route, way } }: { project: Project; end: TransferWait['from'] }) => {
  const shown = routeShown(project, route)
  return <span className="wait-end">{shown && <Badge route={shown} />}<abbr title={way}>{shortWay(way)}</abbr></span>
}
/** The rest are in the table. */
const MOST_WAITS = 10
export function StopsAnswer({ project, result, output: { stops, spacing, waits } }: { project: Project; result: StopsResult; output: StopsFound }) {
  const close = stops.filter(({ into }) => into).length
  return (
    <>
      <div className="c-section">
        <Value label="Stops">{whole(stops.length)}</Value>
        {spacing !== null && <Value label="Median spacing">{feet(spacing)}</Value>}
        <Value label={`Within ${feet(result.inputs.closeFt)}`}>{whole(close)}</Value>
      </div>
      {waits && waits.length > 0 && (
        <Section title="Transfers">
          <table className="figures">
            <thead><tr><td /><td /><th scope="col">Median</th><th scope="col">Range</th></tr></thead>
            <tbody>
              {waits.slice(0, MOST_WAITS).map(({ from, to, usual, shortest, longest }, i) => (
                <tr key={i}>
                  <th scope="row"><WaitEnd project={project} end={from} /></th>
                  <th scope="row"><WaitEnd project={project} end={to} /></th>
                  <td className="num">{`${whole(usual)} min`}</td>
                  <td className="num">{`${whole(shortest)}–${whole(longest)}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {waits.length > MOST_WAITS && <button type="button" className="link" onClick={() => view.set({ tableOpen: true, resultPart: 1 })}>All transfers</button>}
        </Section>
      )}
    </>
  )
}
