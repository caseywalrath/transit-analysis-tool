import { useState as useChoice } from 'react'
import { ClassName } from './ClassName.tsx'
import { LongList, useRows } from './LongList.tsx'
import { Segmented as Choice } from '../controls/Segmented.tsx'
import { useTip } from '../controls/tips.ts'
// What each analysis found.
import type { KeyboardEvent, ReactNode } from 'react'
import { segmentsIn } from '../../project/reached.ts'
import { isDarkPaper } from '../../baseMaps.ts'
import { classesOn } from '../../legend.ts'
import { noDataOn } from '../../project/colorBy.ts'
import type { Counts, Figure } from '../../engines/people.ts'
import { canMapCount, FIGURES, figureOf, type Amount, type FigureKind } from '../../engines/profile.ts'
import { shadeBy, shownResult } from '../../analyses/looks.ts'
import { changeText, exactChange } from './profileRows.ts'
import { frequencies, frequencyOf, minutesSupported, SHADES, shadeOf } from '../../analyses/shades.ts'
import { SPACINGS, spacingLabels, spacingOf, TRANSFERS, transfersOf } from '../../analyses/stopShades.ts'
import { FT_PER_MI } from '../../engines/paths.ts'
import { routesClose } from '../../engines/transfers.ts'
import { assumed } from '../../project/assumptions.ts'
import { ridersOf } from '../../project/riders.ts'
import { EDGES, classOf as classOfEvery } from '../../engines/frequency.ts'
import { accessDistribution, mappedAcres, togetherIn, zoneOf } from '../../project/geography.ts'
import { demandPairs, isCompared, timesPairs } from '../../project/changes.ts'
import { SUPPORTED } from '../../engines/demand.ts'
import { amount, feet, percent, short, shortDollars, shortWay, squareMiles, whole, signed } from '../../format.ts'
import { changeIn, figureShown, isWorked, periodsOf, periodsShown, totalIn, type PeriodsShown } from '../../project/overTime.ts'
import type { Corridor, CorridorWay, StopFigures, AreaProfile, AreaProfileResult, CostResult, Coverage, CoverageResult, Demand, DemandResult, Equity, Frequencies, FrequencyResult, Id, NetworkCost, OverTime, Project, Reach, Reached, ReachResult, Result, RouteCostFigures, RouteReach, RouteReachResult, StopsFound, StopsResult, Street, Times, TimesResult, TransferWait } from '../../project/types.ts'
import { kindOfMode } from '../../project/near.ts'
import { hasOwnAreas, placesOf } from '../../project/travelshed.ts'
import { store } from '../../session.ts'
import { select, view } from '../../view.ts'
import { Strip } from '../controls/RampField.tsx'
import { nextIndex } from '../controls/roving.ts'
import { FigureName } from '../FigureName.tsx'
import { Section } from '../controls/Section.tsx'
import { useProject, useView } from '../hooks.ts'
import { leaveDrawing } from '../actions.ts'
import { useTooltip } from '../controls/Tooltip.tsx'
import { Swatch, usePaper } from '../Legend.tsx'
import { doubtOf, Estimate, estimateText, Num } from '../Num.tsx'
import { DAYS } from '../days.ts'
import { SettingsRow } from '../details/SettingsSection.tsx'
import { Value } from '../details/Value.tsx'
import { ruleText } from '../details/words.ts'
import { Badge } from '../list/Mark.tsx'
import { timeLabel } from '../schedule/times.ts'
import { levelsOf } from '../../project/serviceLevels.ts'
import { ComparedTable } from './ComparedTable.tsx'
import { nameByKey, riddenBy, spanOf } from './resultTable.ts'
import { byId, comparedRow, costFigures, coverageFigures, demandChanges, demandText, idleHours, isKnown, profileFigures, serviceFigures, stopsFigures, timesFigures, timesText, withoutText, type ResultFigure } from './figures.ts'
import { HoursChart } from './HoursChart.tsx'
import { RidersChart, type Dot } from './RidersChart.tsx'
import { routeShown, routesMeant, titleOf } from '../../feeds.ts'

const count = (figure: Figure) => (figure.value === null ? '' : <Estimate of={figure}>{whole(figure.value)}</Estimate>)

const COUNTED = [{ key: 'residents', label: 'Residents' }, { key: 'jobs', label: 'Jobs' }] as const
/** What runs along streets without trips in the hours asked about. */
const IDLE = 'None'
const lessOf = (from: Figure, taken: Figure | undefined): Figure => (!taken || from.value === null || taken.value === null ? from : { value: Math.max(0, from.value - taken.value), years: from.years, areas: from.areas })

/** Who is in each part of a map of changes. */
function ChangedClasses({ result, counts }: { result: Result; counts: readonly Counts[] }) {
  const classes = classesOn(result, usePaper())
  return (
    <table className="figures">
      <thead><tr><td /><th scope="col">Residents</th><th scope="col">Jobs</th></tr></thead>
      <tbody>
        {classes.map(({ label, color }, i) => (
          <tr key={label}><th scope="row"><ClassName id={result.id} at={i} color={color} label={label} /></th><td>{count(counts[i]!.residents)}</td><td>{count(counts[i]!.jobs)}</td></tr>
        ))}
      </tbody>
    </table>
  )
}
function CoverageChange({ result, output }: { result: CoverageResult; output: Coverage }) {
  const { changed, before, near, groups } = output
  const { upTo } = levelsOf(result)
  const served = byId(coverageFigures(output))
  const last = near.length - 1
  return (
    <>
      <div className="c-section"><ChangedClasses result={result} counts={changed!} /></div>
      {COUNTED.filter(({ key }) => near[last]![key].value !== null).map(({ key, label }) => (
        <Section key={key} title={label}>
          <ComparedTable rows={[...near.slice(0, last).map((one, at) => ({ label: upTo[at]!, before: before!.near[at]![key].value, after: one[key].value })), comparedRow(served[key]!, 'Near transit')]} />
        </Section>
      ))}
      {groups.length > 0 && (
        <Section title="Equity populations">
          <ComparedTable of="Near transit" rows={groups.map(({ id, near: own }, i) => ({ label: figureOf(id).label, before: before!.groups[i]?.near.at(-1) ?? null, after: own.at(-1)! }))} />
        </Section>
      )}
    </>
  )
}
/** Who is near transit of each class of the measure, out of everyone in the area. */
export const CoverageAnswer = (props: { result: CoverageResult; output: Coverage }) => (props.output.before ? <CoverageChange {...props} /> : <CoverageNow {...props} />)
function CoverageNow({ result, output }: { result: CoverageResult; output: Coverage }) {
  const { near, whole: all, groups } = output
  const served = byId(coverageFigures(output))
  const classes = classesOn(result, usePaper())
  const { best, upTo, measure } = levelsOf(result)
  const isFrequency = !output.metric || output.metric === 'frequency'
  const [style, setStyle] = useChoice<'bands' | 'cumulative'>('bands')
  const [unit, setUnit] = useChoice<'number' | 'percent'>('number')
  const dark = isDarkPaper(usePaper())
  const cumulative = style === 'cumulative'
  const last = near.at(-1)!
  const bar = (upTo: readonly number[], everyone: number) => (
    <span className="bar" aria-hidden>
      {upTo.map((value, i) => <span key={i} style={{ width: `${(100 * Math.max(0, value - (upTo[i - 1] ?? 0))) / everyone}%`, background: classes[best[i]!]!.color }} />)}
    </span>
  )
  /** Of everyone in the area. */
  const inUnit = (key: 'residents' | 'jobs', figure: Figure) => { const everyone = all?.[key].value; return unit === 'percent' && everyone && figure.value !== null ? <span className="num">{percent((100 * figure.value) / everyone)}</span> : count(figure) }
  const rows = [
    ...(cumulative ? best.map((one, i) => ({ at: null, label: isFrequency && i === best.length - 1 ? 'Any frequency' : upTo[i]!, color: classes[one]!.color, ...near[i]! }))
      : classes.map(({ label, color }, i) => ({ at: i, label, color, ...nearOnly(near, best, i) }))),
    ...(all ? [{ at: output.outside ? classes.length : null, label: 'Not near', color: output.outside && noDataOn(dark), residents: lessOf(all.residents, last.residents), jobs: lessOf(all.jobs, last.jobs) }] : []),
  ]
  return (
    <>
      <div className="c-section">
        {COUNTED.map(({ key }) => {
          const [everyone, figure] = [all?.[key].value, served[key]]
          return figure && (
            <div key={key} className="headline">
              <span>{figure.label}</span>
              <strong><Estimate of={last[key]}>{figure.sides[0]!.text}</Estimate></strong>
              {!!everyone && bar(near.map((one) => one[key].value ?? 0), everyone)}
            </div>
          )
        })}
        <div className="figures-choice"><Choice label="Coverage totals" value={style} onChange={setStyle} options={[{ value: 'bands', label: isFrequency ? 'By frequency' : 'By class' }, { value: 'cumulative', label: 'Cumulative' }]} />
          {all && <Choice label="Units" value={unit} onChange={setUnit} options={[{ value: 'number', label: 'Number' }, { value: 'percent', label: 'Percent' }]} />}</div>
        <table className="figures">
          <thead><tr><td>{measure}</td><th scope="col">Residents</th><th scope="col">Jobs</th></tr></thead>
          <tbody>
            {rows.map(({ at, label, color, residents, jobs }) => (
              <tr key={label}>
                <th scope="row"><ClassName id={result.id} at={at} color={color} label={label} /></th>
                <td>{inUnit('residents', residents)}</td>
                <td>{inUnit('jobs', jobs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {groups.length > 0 && (
        <Section title="Equity populations">
          {groups.map(({ id, near: own, whole: everyone }) => (
            <div key={id} className="headline headline-small">
              <span><FigureName label={figureOf(id).label} /></span>
              <span className="num">{everyone ? percent((own.at(-1)! / everyone) * 100) : whole(own.at(-1)!)}</span>
              {!!everyone && bar(own, everyone)}
            </div>
          ))}
        </Section>
      )}
    </>
  )
}

/** Who is only near transit of this class and no better one. `best` has the classes from the best. */
const nearOnly = (near: readonly Counts[], best: readonly number[], at: number): Counts => {
  const rank = best.indexOf(at)
  const [own, better] = [near[rank]!, near[rank - 1]]
  return { residents: lessOf(own.residents, better?.residents), jobs: lessOf(own.jobs, better?.jobs) }
}
/** The name of a row, with what it means where that is said. */
function Tipped({ label }: { label: string }) {
  const tip = useTip(label)
  const tooltip = useTooltip(tip)
  return tip ? <span {...tooltip} data-tip="" tabIndex={0}>{label}</span> : label
}
/** What runs along a line that was asked about, each way. */
function CorridorSection({ project, corridor: { id, miles, ways, routes } }: { project: Project; corridor: Corridor }) {
  const clock = (value: number | null) => (value === null ? 'None' : timeLabel(value))
  const rows: { label: string; text: (way: CorridorWay) => string }[] = [
    { label: 'Every (min)', text: ({ every }) => (every === null ? 'None' : whole(every)) },
    { label: 'Best to worst', text: ({ best, worst }) => (best === null ? 'None' : `${whole(best)} to ${worst === null ? 'none' : whole(worst)}`) },
    { label: 'First trip', text: ({ first }) => clock(first) }, { label: 'Last trip', text: ({ last }) => clock(last) },
    { label: 'Span (h)', text: (way) => spanOf(way)?.toFixed(1) ?? 'None' }, { label: 'Trips', text: ({ trips }) => whole(trips) },
    ...(ways.some(({ now, before }) => (now ?? before)?.meets !== undefined) ? [{ label: 'Meets target', text: ({ meets = 0 }: CorridorWay) => percent(meets * 100) }] : []),
  ]
  return (
    <Section name="Corridor" title={nameByKey(project, id)}>
      {!ways.length && <Value label="Transit">None along it</Value>}
      {ways.some(({ before }) => before !== undefined) ? ways.map(({ name, now, before = null }) => (
        <table key={name} className="figures">
          <thead><tr><td>{name}</td><th scope="col">Existing</th><th scope="col">Proposed</th></tr></thead>
          <tbody>{rows.map(({ label, text }) => <tr key={label}><th scope="row"><Tipped label={label} /></th>{[before, now].map((way, i) => <td key={i} className="num">{way ? text(way) : 'None'}</td>)}</tr>)}</tbody>
        </table>
      )) : ways.length > 0 && (
        <table className="figures">
          <thead><tr><td />{ways.map(({ name }) => <th key={name} scope="col">{name}</th>)}</tr></thead>
          <tbody>{rows.map(({ label, text }) => <tr key={label}><th scope="row"><Tipped label={label} /></th>{ways.map(({ name, now }) => <td key={name} className="num">{now ? text(now) : 'None'}</td>)}</tr>)}</tbody>
        </table>
      )}
      <Value label="Length">{`${miles.toFixed(1)} mi`}</Value>
      {routes.map(({ id: key, miles: own }) => { const route = routeShown(project, key); return route && <div key={key} className="street-route"><Badge route={route} /><span className="grows">{route.name}</span><span className="num">{`${own.toFixed(1)} mi`}</span></div> })}
    </Section>
  )
}
/** What runs in each class. With a street chosen, what runs there. */
export function FrequencyAnswer({ project, result, output }: { project: Project; result: FrequencyResult; output: Frequencies }) {
  const { streets, idle, byHour } = output
  const isFrequency = (result.output?.metric ?? 'frequency') === 'frequency'
  const { measure, heading, text, labels, at: classAt } = levelsOf(result)
  const classes = classesOn(result, usePaper())
  const { lines } = shownResult(result)
  const chosen = useChosen(result.id)
  const one = chosen.length === 1 ? streets[chosen[0]!] : undefined
  const miles = classes.map((_, at) => streets.reduce((sum, street, i) => sum + (lines[i]!.at === at ? street.miles : 0), 0))
  const isChange = isCompared(result)
  /** Adds up something over the streets of a class, now or in the existing network. */
  const sumIn = (at: number, isOld: boolean, of: (street: Street) => number | undefined) => streets.reduce((sum, street) => {
    const own = isOld ? { ...street, every: street.before ?? null, level: street.oldLevel ?? null } : street
    return sum + ((own.level ?? own.every) != null && classAt(own) === at ? of(street) ?? 0 : 0)
  }, 0)
  const oneMile = (value: number) => value.toFixed(value < 100 ? 1 : 0)
  /** What the trips of the classes take is beside their miles. Of two networks it has a table of its own. */
  const runs = isChange ? null : idle
  const { hours: allHours, miles: allMiles } = byId(serviceFigures(result, output))
  return (
    <>
      {one && (
        <Section name="Street" title={!isFrequency ? heading : isChange || one.every === null ? 'Street' : `Every ${whole(one.every)} min`}>
          {!isFrequency && isChange && <Value label="Existing">{String(text(one, true) ?? 'No trips')}</Value>}
          {!isFrequency && <Value label={isChange ? 'Proposed' : 'Street'}>{String(text(one) ?? 'No trips')}</Value>}
          {isFrequency && isChange && <ComparedTable rows={[{ label: 'Every (min)', before: one.before ?? null, after: one.every }]} />}
          {!!one.names?.length && <Value label="Street">{one.names.join(', ')}</Value>}
          {one.routes.map((key) => { const route = routeShown(project, key); return route && <div key={key} className="street-route"><Badge route={route} /><span>{route.name}</span></div> })}
        </Section>
      )}
      {output.corridors?.map((corridor) => <CorridorSection key={corridor.id} project={project} corridor={corridor} />)}
      <div className="c-section">
        <table className="figures">
          <thead><tr><td>{measure}</td><th scope="col">Miles</th>{runs && <><th scope="col"><FigureName label="Revenue hours" /></th><th scope="col"><FigureName label="Revenue miles" /></th></>}</tr></thead>
          <tbody>
            {classes.map(({ label, color }, i) => (
              <tr key={label}>
                <th scope="row"><ClassName id={result.id} at={i} color={color} label={label} /></th>
                <td className="num">{oneMile(miles[i]!)}</td>
                {runs && <><td className="num">{whole(sumIn(i, false, ({ trips }) => trips?.hours))}</td><td className="num">{whole(sumIn(i, false, ({ trips }) => trips?.miles))}</td></>}
              </tr>
            ))}
            {runs && !!(runs.hours || runs.miles) && <tr><th scope="row"><span><Swatch color={undefined} /><Tipped label={IDLE} /></span></th><td /><td className="num">{whole(runs.hours)}</td><td className="num">{whole(runs.miles)}</td></tr>}
            {runs && <tr><th scope="row">Total</th><td className="num">{oneMile(miles.reduce((sum, one) => sum + one, 0))}</td><td className="num">{allHours!.sides[0]!.text}</td><td className="num">{allMiles!.sides[0]!.text}</td></tr>}
          </tbody>
        </table>
      </div>
      {isChange && (
        <Section title={isFrequency ? 'Frequency' : heading}>
          <ComparedTable of="Miles" rows={labels.map((label, at) => ({ label, before: sumIn(at, true, ({ miles: own }) => own), after: sumIn(at, false, ({ miles: own }) => own), text: oneMile }))} />
        </Section>
      )}
      {isChange && idle && (
        <Section title="Revenue service">
          <ComparedTable of="Revenue hours" rows={[...labels.map((label, at) => ({ label, before: sumIn(at, true, ({ oldTrips }) => oldTrips?.hours), after: sumIn(at, false, ({ trips }) => trips?.hours), text: oneMile })), ...(idleHours(output, false) || idleHours(output, true) ? [{ label: IDLE, before: idleHours(output, true), after: idleHours(output, false), text: oneMile }] : []), comparedRow(allHours!, 'Total')]} />
        </Section>
      )}
      {isFrequency && !isChange && byHour && <Section title="By hour"><HoursChart byHour={byHour} classes={classes} /></Section>}
    </>
  )
}

function ReachChange({ result, output: { changed, before, times } }: { result: ReachResult; output: Reach }) {
  return (
    <>
      <div className="c-section"><ChangedClasses result={result} counts={changed!} /></div>
      {COUNTED.map(({ key, label }) => (
        <Section key={key} title={label}>
          <ComparedTable rows={times.map(({ minutes, [key]: figure }, at) => ({ label: `${minutes} min`, before: before!.times[at]![key].value, after: figure.value }))} />
        </Section>
      ))}
    </>
  )
}
export const ReachAnswer = (props: { result: ReachResult; output: Reach }) => (props.output.before ? <ReachChange {...props} /> : <ReachNow {...props} />)
function ReachNow({ result, output }: { result: ReachResult; output: Reach }) {
  const project = useProject((current) => current)
  const chosen = useChosen(result.id)
  const own = hasOwnAreas(result) && chosen.length === 1 ? placesOf(result)[chosen[0]!] : undefined
  return (
    <>
      <div className="c-section"><ReachTable result={result} times={output.times} /></div>
      {own !== undefined && <Section name="Chosen" title={nameByKey(project, own)}><ReachTable result={result} times={output.times.map(({ minutes }, i) => ({ minutes, ...output.each[own]![i]! }))} /></Section>}
    </>
  )
}
function ReachTable({ result, times }: { result: ReachResult; times: readonly ({ minutes: number } & Reached)[] }) {
  const classes = classesOn(result, usePaper())
  return (
    <table className="figures">
      <thead><tr><td /><th scope="col">Residents</th><th scope="col">Jobs</th><th scope="col">Area</th></tr></thead>
      <tbody>
        {times.map(({ minutes, residents, jobs, sqMi }, i) => (
          <tr key={minutes}>
            <th scope="row"><ClassName id={result.id} at={i} color={classes[i]!.color} label={classes[i]!.label} /></th>
            <td>{count(residents)}</td>
            <td>{count(jobs)}</td>
            <td><Num>{squareMiles(sqMi)}</Num></td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function ShadeRow({ figure, found, text, colors, isStop, onChoose }: { figure: FigureKind; found: Amount; text: string; /** Of the map, when it is colored by this. */ colors: readonly string[] | null; isStop: boolean; onChoose: () => void }) {
  const tooltip = useTooltip(estimateText(found, (margin) => amount(figure.unit, margin)))
  return (
    <button {...tooltip} type="button" role="radio" aria-checked={colors !== null} tabIndex={isStop ? 0 : -1} className="shade" data-id={figure.id} onClick={onChoose}>
      <span><FigureName label={figure.label} inButton /></span>
      {colors && <Strip colors={colors} />}
      <span className="num" {...doubtOf(found)}>{text}</span>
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
/** Every figure in the first period, in that where the timeline is, and what it changed. Jobs have years of their own, so they are apart. */
function ProfileOver({ result, over, sqMi }: { result: AreaProfileResult; over: OverTime; sqMi: number | null }) {
  const colors = classesOn(result, usePaper()).map(({ color }) => color)
  const selected = figureShown(result.shade)
  const known = FIGURES.filter(({ id }) => periodsOf(over, id).length > 0)
  const choices = [...known.filter(({ id }) => !isWorked(id)), ...known.filter(({ id }) => isWorked(id))].map(({ id }) => id)
  const stop = choices.includes(selected) ? selected : choices[0]
  const choose = (id: string) => { if (id !== result.shade) store.edit('Color map', (draft) => { shadeBy(draft.results[result.id] as AreaProfileResult, id) }) }
  /** A figure that began later than the others has their periods all the same. */
  const shownFor = (worked: boolean) => periodsShown(result, over, isWorked(selected) === worked ? selected : worked ? 'jobs' : 'residents')
  const head = (shown: PeriodsShown) => (
    <div className="shade shade-over shade-head" aria-hidden><span />{shown.from < shown.to ? <><span>{shown.all[shown.from]!.label}</span><span>{shown.all[shown.to]!.label}</span><span>Change</span></> : <span>{shown.all[shown.to]!.label}</span>}</div>
  )
  const row = (figure: FigureKind, shown: PeriodsShown) => <OverRow key={figure.id} figure={figure} over={over} shown={shown} colors={figure.id === selected ? colors : null} isStop={figure.id === stop} onChoose={() => choose(figure.id)} />
  const [people, jobs] = [shownFor(false), shownFor(true)]
  const surveyed = known.filter(({ id }) => !isWorked(id))
  const themes = [...new Set(surveyed.flatMap(({ theme }) => theme ?? []))]
  return (
    <div role="radiogroup" aria-label="Map" onKeyDown={choosing(choices, choose)}>
      {people && <div className="c-section">
        {head(people)}
        {surveyed.filter(({ theme }) => !theme).map((figure) => row(figure, people))}
        {sqMi !== null && <div className="shade"><span>{figureOf('sqMi').label}</span><span className="num">{amount('sqMi', sqMi)}</span></div>}
      </div>}
      {people && themes.map((theme) => <Section key={theme} title={theme}>{surveyed.filter((figure) => figure.theme === theme).map((figure) => row(figure, people))}</Section>)}
      {jobs && <Section title="Jobs">{head(jobs)}{known.filter(({ id }) => isWorked(id)).map((figure) => row(figure, jobs))}</Section>}
    </div>
  )
}
function OverRow({ figure, over, shown, colors, isStop, onChoose }: { figure: FigureKind; over: OverTime; shown: PeriodsShown; colors: readonly string[] | null; isStop: boolean; onChoose: () => void }) {
  const { id, unit } = figure
  const [before, after] = [shown.all[shown.from]!, shown.all[shown.to]!]
  const [was, is] = [totalIn(over, id, before), totalIn(over, id, after)]
  const change = shown.from < shown.to ? changeIn(over, id, before, after) : null
  const margin = was.margin === undefined || is.margin === undefined ? undefined : Math.hypot(was.margin, is.margin)
  const text = ({ value }: Amount) => (value === null ? '' : amount(unit, value))
  const tooltip = useTooltip(change ? exactChange(unit, change, margin) : estimateText(is, (some) => amount(unit, some)))
  return (
    <button {...tooltip} type="button" role="radio" aria-checked={colors !== null} tabIndex={isStop ? 0 : -1} className="shade shade-over" data-id={id} onClick={onChoose}>
      <span><FigureName label={figure.label} inButton />{colors && <Strip colors={colors} />}</span>
      {shown.from < shown.to && <span className="num" {...doubtOf(was)}>{text(was)}</span>}
      <span className="num" {...doubtOf(is)}>{text(is)}</span>
      {shown.from < shown.to && <span className="num" data-unclear={change?.isClear === false || undefined}>{change && was.value !== null ? changeText(unit, was.value, change) : ''}</span>}
    </button>
  )
}
/** Every figure. Choosing one colors the map by it. */
export function ProfileAnswer({ result, output }: { result: AreaProfileResult; output: AreaProfile }) {
  return output.over ? <ProfileOver result={result} over={output.over} sqMi={output.total.sqMi?.value ?? null} /> : <ProfileNow result={result} output={output} />
}
function ProfileNow({ result, output }: { result: AreaProfileResult; output: AreaProfile }) {
  const colors = classesOn(result, usePaper()).map(({ color }) => color)
  const written = byId(profileFigures(output))
  const known = FIGURES.flatMap((figure) => { const found = output.total[figure.id]; return found && found.value !== null ? [{ figure, found, text: written[figure.id]!.sides[0]!.text }] : [] })
  const choices = known.filter(({ figure }) => figure.unit !== 'sqMi').map(({ figure }) => figure.id)
  const selected = result.shade.replace(/Count$/, '')
  const asCount = selected !== result.shade
  const stop = choices.includes(selected) ? selected : choices[0]

  const shade = (id: string) => {
    if (id !== result.shade) store.edit('Color map', (draft) => { shadeBy(draft.results[result.id] as AreaProfileResult, id) })
  }
  const choose = (id: string) => shade(asCount && canMapCount(output, id) ? id + 'Count' : id)
  const themes = [...new Set(known.flatMap(({ figure }) => figure.theme ?? []))]
  const row = ({ figure, found, text }: (typeof known)[number]): ReactNode =>
    (figure.unit === 'sqMi'
      ? <div key={figure.id} className="shade"><span>{figure.label}</span><span className="num">{text}</span></div>
      : <ShadeRow text={text} key={figure.id} figure={figure} found={found} colors={figure.id === selected ? colors : null} isStop={figure.id === stop} onChoose={() => choose(figure.id)} />)
  const rowsOf = (theme?: string) => known.filter(({ figure }) => figure.theme === theme).map(row)
  return (
    <div role="radiogroup" aria-label="Map" onKeyDown={choosing(choices, choose)}>
      <div className="c-section">{rowsOf()}</div>
      {themes.map((theme) => <Section key={theme} title={theme}>{rowsOf(theme)}</Section>)}
    </div>
  )
}

/** The rows chosen on the map or in the table, by their places. None while something else is. */
const NONE: readonly number[] = []
export const useChosen = (id: Id): readonly number[] => useView(({ selected, shapes }) => (selected.length === 1 && selected[0] === id ? shapes : NONE))
const chooseRow = (id: Id, row: number) => {
  leaveDrawing()
  select([id], [row])
}
const Median = ({ label, children }: { label: string; children: string }) => <div className="headline"><span>{label}</span><strong className="num">{children}</strong></div>

export const hexagonsTitle = (chosen: number, first: number) => (chosen > 1 ? `${chosen} hexagons` : chosen ? `Hexagon ${first + 1}` : 'All hexagons')
export function reportingTitle(output: Demand | Times | Equity, chosen: { id: number }[], first: number) {
  if (!output.areas && !(output.before && 'areas' in output.before && output.before.areas)) return hexagonsTitle(chosen.length, first)
  if (chosen.length === 1) return zoneOf(output, chosen[0]!.id)?.name || 'Selected area'
  return chosen.length ? 'Selected areas' : 'All areas'
}

function Footprint({ output, rows }: { output: Demand | Times; rows: { id: number }[] }) {
  const acres = mappedAcres(output, rows)
  return acres > 0 ? <Value label="Mapped area">{squareMiles(acres / 640)}</Value> : null
}

/** Who is left out by either network. With hexagons chosen, the figures are theirs. */
function DemandChange({ result, output }: { result: DemandResult; output: Demand }) {
  const pairs = demandPairs(output)
  const places = useChosen(result.id)
  const chosen = places.flatMap((at) => pairs[at] ?? [])
  const of = chosen.length ? chosen : pairs
  return (
    <Section name="Chosen" title={reportingTitle(output, chosen, places[0] ?? 0)}>
      <Footprint output={output} rows={of} />
      <ComparedTable
        of={withoutText(result)}
        rows={demandChanges(result, output, of).map((figure) => comparedRow(figure))}
      />
    </Section>
  )
}
export const DemandAnswer = (props: { result: DemandResult; output: Demand }) => (props.output.before ? <DemandChange {...props} /> : <DemandNow {...props} />)
/** Who is in each class of the map, and what else can color it. With hexagons chosen, the figures are theirs. */
function DemandNow({ result, output: { hexagons, counts } }: { result: DemandResult; output: Demand }) {
  const classes = classesOn(result, usePaper())
  const chosen = useChosen(result.id).flatMap((at) => hexagons[at] ?? [])
  const classAt = classTotals(result, result.output!)
  const shown = shadeOf(result.shade)
  // The most comes first, as frequencies already have it.
  const listed = classes.map(({ label, color: one }, i) => ({ label, one, i }))
  const rows = shown.id === 'supported' ? listed : listed.toReversed()
  const of = chosen.length ? chosen : hexagons
  const ids = SHADES.map(({ id }) => id)
  const color = (id: string) => { if (id !== result.shade) store.edit('Color map', (draft) => { shadeBy(draft.results[result.id] as DemandResult, id) }) }
  const { residents } = counts
  const value = ({ id, of: figure }: (typeof SHADES)[number]) => {
    if (!figure) return of.length === 1 ? frequencies(result.output?.tenMinute)[frequencyOf(of[0]!)]! : ''
    return demandText(result.output!, of, { id, of: figure })
  }
  const title = reportingTitle(result.output!, chosen, hexagons.indexOf(chosen[0]!))
  return (
    <>
      <div className="c-section">
        <table className="figures">
          <thead><tr><td>{shown.unit}</td><th scope="col">Residents</th><th scope="col">Jobs</th></tr></thead>
          <tbody>
            {rows.map(({ label, one, i }) => (
              <tr key={label}>
                <th scope="row"><ClassName id={result.id} at={i} color={one} label={label} /></th>
                <td className="num">{whole(classAt[i]!.residents)}</td>
                <td className="num">{whole(classAt[i]!.jobs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Section name="Chosen" title={title}>
        <Footprint output={result.output!} rows={of} />
        <div role="radiogroup" aria-label="Map" onKeyDown={choosing(ids, color)}>
          {SHADES.map((shade) => (
            <button key={shade.id} type="button" role="radio" aria-checked={shade.id === shown.id} tabIndex={shade.id === shown.id ? 0 : -1} className="shade" data-id={shade.id} onClick={() => color(shade.id)}>
              <span><FigureName label={shade.label} inButton /></span>
              {shade.id === shown.id && <Strip colors={classes.map(({ color: one }) => one)} />}
              {shade.id === 'residents' && !chosen.length && residents.value !== null ? <Estimate of={residents}>{value(shade)}</Estimate> : <span className="num">{value(shade)}</span>}
            </button>
          ))}
        </div>
      </Section>
    </>
  )
}
/** Residents and jobs in each class of the colors. Areas that overlap have the people they share once in a class. */
function classTotals(result: DemandResult, { hexagons, overlaps }: Demand) {
  const { classOf } = shadeOf(result.shade)
  return shownResult(result).classes.map((_, at) => {
    const own = hexagons.filter((one) => classOf(one) === at)
    return { residents: togetherIn(own, overlaps, ({ residents }) => residents), jobs: togetherIn(own, overlaps, ({ jobs }) => jobs) }
  })
}

/** On paper. The rest are in the table. */
const FEW_ROUTES = 12
const NO_STOPS = 'No stops'
type RouteReachProps = { project: Project; result: RouteReachResult; output: RouteReach }
export const RouteReachAnswer = (props: RouteReachProps) => { const segments = segmentsIn(props.output); return segments ? <SegmentsAnswer {...props} segments={segments} /> : <RoutesAnswer {...props} /> }
const supportedText = (supports: number | null, tenMinute?: boolean) => { if (supports === null) return NO_STOPS; const supported = minutesSupported(supports, tenMinute); return supported ? `${supported} min` : `Over ${SUPPORTED.at(-1)!.every}` }
/** Each route as a strip of its stretches, all to one scale, and the stretches of one of them. */
function SegmentsAnswer({ project, result, output, segments }: RouteReachProps & { segments: NonNullable<ReturnType<typeof segmentsIn>> }) {
  const chosen = useChosen(result.id)
  const listed = useRows(output.routes, FEW_ROUTES)
  const paper = usePaper()
  const classes = classesOn(result, paper)
  const longest = Math.max(...output.routes.map(({ segments: own }) => own?.all.at(-1)?.to ?? 0))
  const one = chosen.length === 1 ? segments[chosen[0]!] : undefined
  const shown = output.routes.find(({ key }) => key === (one?.route ?? segments[chosen[0] ?? 0]?.route))
  const first = shown ? segments.findIndex(({ route }) => route === shown.key) : 0
  const placeOf = (name: string, mi: number) => name || `${mi.toFixed(1)} mi`
  const nameOf = ({ start, end, from, to }: (typeof segments)[number]) => `${placeOf(start, from)} to ${placeOf(end, to)}`
  const open = (rows: readonly number[]) => { leaveDrawing(); select([result.id], rows) }
  const lookOf = (supports: number | null) => (supports === null ? { label: NO_STOPS, color: noDataOn(isDarkPaper(paper)) } : classes[supports]!)
  let before = 0
  return (
    <>
      <div className="c-section">
        <LongList count={output.routes.length} few={FEW_ROUTES} of="All segments"><div className="strips">
          {listed.map(({ key, segments: own }) => {
            const route = routeShown(project, key)
            const name = route ? route.name : nameByKey(project, key)
            const [all, start] = [own?.all ?? [], before]
            before += all.length
            return (
              <div key={key} className="strip-row" aria-current={key === shown?.key || undefined}>
                <button type="button" className="ranked-name" title={route ? titleOf(route) : name} onClick={() => open(all.map((_, i) => start + i))}>{route && <Badge route={route} />}<span>{name}</span></button>
                <span className="num">{`${(all.at(-1)?.to ?? 0).toFixed(1)} mi`}</span>
                <div className="strip-track">
                  {all.map((segment, i) => <Stretch key={i} label={`${nameOf({ ...segment, route: key })}, ${lookOf(segment.supports).label}`} width={(100 * (segment.to - segment.from)) / longest} color={lookOf(segment.supports).color} isChosen={chosen.includes(start + i)} onClick={() => chooseRow(result.id, start + i)} />)}
                </div>
              </div>
            )
          })}
        </div></LongList>
      </div>
      {shown?.segments && (
        <Section title={nameByKey(project, shown.key)}>
          <table className="figures ranked">
            <thead><tr><td /><th scope="col">Scheduled</th><th scope="col">Supported</th></tr></thead>
            <tbody>
              {shown.segments.all.map((segment, i) => (
                <tr key={i} aria-selected={chosen.includes(first + i)}>
                  <th scope="row"><button type="button" className="ranked-name segment-name" title={nameOf({ ...segment, route: shown.key })} onClick={() => chooseRow(result.id, first + i)}><Swatch color={lookOf(segment.supports).color} /><span>{placeOf(segment.start, segment.from)}<small>{placeOf(segment.end, segment.to)}</small></span></button></th>
                  <td className="num">{segment.every === null ? '' : `${whole(segment.every)} min`}</td>
                  <td className="num">{supportedText(segment.supports, output.tenMinute)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}
      {one && (
        <Section name="Chosen" title="Segment">
          <Value label="From">{placeOf(one.start, one.from)}</Value>
          <Value label="To">{placeOf(one.end, one.to)}</Value>
          <Value label="Length">{`${(one.to - one.from).toFixed(1)} mi`}</Value>
          <Value label="Residents nearby">{whole(one.residents)}</Value>
          <Value label="Jobs nearby">{whole(one.jobs)}</Value>
          {one.hours !== null && <Value label="Revenue hours per year">{whole(one.hours)}</Value>}
        </Section>
      )}
      {shown?.segments?.off && (
        <Section title="Other branches">
          <Value label="Residents nearby">{whole(shown.segments.off.residents)}</Value>
          <Value label="Jobs nearby">{whole(shown.segments.off.jobs)}</Value>
        </Section>
      )}
    </>
  )
}
function Stretch({ label, width, color, isChosen, onClick }: { label: string; width: number; color: string; isChosen: boolean; onClick: () => void }) {
  return <button type="button" {...useTooltip(label)} aria-label={label} aria-pressed={isChosen} style={{ width: `${width}%`, background: color }} onClick={onClick} />
}
function RoutesAnswer({ project, result, output: { routes } }: RouteReachProps) {
  const chosen = useChosen(result.id)
  const listed = useRows(routes, FEW_ROUTES)
  const paper = usePaper()
  const classes = classesOn(result, paper)
  const { lines } = shownResult(result)
  const one = chosen.length === 1 ? routes[chosen[0]!] : undefined
  const percentage = (value: number | null) => (value === null ? null : `${whole(value * 100)}%`)
  const values: [string, string | null][] = !one ? [] : [
    ['Residents reached', one.reached && whole(one.reached.residents)],
    ['Jobs reached', one.reached && whole(one.reached.jobs)],
    ['Residents nearby', whole(one.residents)],
    ['Jobs nearby', whole(one.jobs)],
    ['Scheduled frequency', one.every === null ? null : `Every ${whole(one.every)} min`],
    ['Supported frequency', frequencies(result.output?.tenMinute)[one.supports]!],
    ['Trips', one.from === null || one.to === null ? null : `${timeLabel(Math.round(one.from))}–${timeLabel(Math.round(one.to))}`],
    ['Both ways', percentage(one.both)],
    ['Directness', percentage(one.direct)],
    ['Speed', one.mph === null ? null : `${one.mph.toFixed(1)} mph`],
  ]
  return (
    <>
      {one && <Section name="Chosen" title={nameByKey(project, one.key)}>{values.map(([label, text]) => text !== null && <Value key={label} label={label}>{text}</Value>)}</Section>}
      <div className="c-section">
        <LongList count={routes.length} few={FEW_ROUTES} of="All transit routes"><table className="figures ranked">
          <thead><tr><td /><th scope="col">Scheduled</th><th scope="col">Supported</th><th scope="col" className="two-lines">Residents reached</th><th scope="col" className="two-lines">Jobs reached</th></tr></thead>
          <tbody>
            {listed.map(({ key, reached, every, supports }, i) => {
              const route = routeShown(project, key)
              const name = route ? route.name : nameByKey(project, key)
              const at = lines[i]?.at ?? null
              return (
                <tr key={key} aria-selected={chosen.includes(i)}>
                  <th scope="row">
                    <button type="button" className="ranked-name" title={route ? titleOf(route) : name} onClick={() => chooseRow(result.id, i)}>
                      <Swatch color={at === null ? undefined : classes[at]?.color} />
                      {route && <Badge route={route} />}
                      <span>{name}</span>
                    </button>
                  </th>
                  <td className="num">{every === null ? '' : `${whole(every)} min`}</td>
                  <td className="num">{supportedText(supports, result.output?.tenMinute)}</td>
                  <td className="num">{reached && whole(reached.residents)}</td>
                  <td className="num">{reached && whole(reached.jobs)}</td>
                </tr>
              )
            })}
          </tbody>
        </table></LongList>
      </div>
    </>
  )
}

/** On paper. The rest are in the table. */
const FEW_PAIRS = 12
type TimesProps = { project: Project; result: TimesResult; output: Times }
/** What the average of everyone and of each group reaches, or how long it takes half of the residents. */
function TimesChange({ project, result, output }: TimesProps) {
  const { pairs, before, averages = [] } = output
  const listed = useRows(pairs, FEW_PAIRS)
  const classes = classesOn(result, usePaper())
  const chosen = useChosen(result.id)
  const { measure } = result.inputs
  if (measure === 'between') {
    return (
      <div className="c-section">
        <LongList count={pairs.length} few={FEW_PAIRS} of="Walk, wait and ride" hasMore><table className="figures trips compared">
          <thead><tr><th scope="col">From</th><th scope="col">To</th><th scope="col">Existing</th><th scope="col">Proposed</th><th scope="col">Change</th></tr></thead>
          <tbody>
            {listed.map(({ from, to, minutes }, i) => {
              const old = before!.pairs[i]?.minutes ?? null
              return (
                <tr key={`${from} ${to}`}>
                  <th scope="row">{nameByKey(project, from)}</th><th scope="row">{nameByKey(project, to)}</th>
                  {[old, minutes].map((value, side) => <td key={side} className="num">{value === null ? 'Over 120' : whole(value)}</td>)}
                  <td className="num">{old === null || minutes === null ? '' : signed(minutes - old, whole)}</td>
                </tr>
              )
            })}
          </tbody>
        </table></LongList>
      </div>
    )
  }
  const isJobs = measure === 'jobs'
  const found = timesPairs(output, measure)
  const one = chosen.length === 1 ? found[chosen[0]!] : undefined
  const residents = classes.map((_, at) => togetherIn(found.filter((own) => own.at === at), output.overlaps, ({ residents: some }) => some))
  const minutes = (value: number) => `${whole(value)} min`
  return (
    <>
      <div className="c-section">
        <table className="figures">
          <thead><tr><td /><th scope="col">Residents</th></tr></thead>
          <tbody>{classes.map(({ label, color }, i) => <tr key={label}><th scope="row"><ClassName id={result.id} at={i} color={color} label={label} /></th><td className="num">{whole(residents[i]!)}</td></tr>)}</tbody>
        </table>
      </div>
      {(isJobs || one) && <Section title={isJobs ? 'Average jobs within reach' : 'Minutes'}>
        <ComparedTable
          rows={[
            ...(isJobs ? averages.map(({ id, value }) => (id === 'residents' ? comparedRow(timesFigures(result)[0]!, 'All residents') : { label: figureOf(id).label, before: before!.averages?.find((other) => other.id === id)?.value ?? null, after: value })) : []),
            ...(one ? [{ label: reportingTitle(output, [one], chosen[0]!), before: one.before, after: one.after, ...(!isJobs && { text: minutes }) }] : []),
          ]}
        />
      </Section>}
    </>
  )
}
export function TimesAnswer(props: TimesProps) {
  const { output, result } = props
  const chosen = useChosen(result.id)
  const selected = chosen.flatMap(i => output.hexagons[i] ?? [])
  const rows = selected.length ? selected : output.hexagons
  const jobs = result.inputs.measure === 'jobs'
  const answer = output.before ? <TimesChange {...props} /> : <TimesNow {...props} />
  if (result.inputs.measure === 'between' || !rows.length) return answer
  const ids = new Set(rows.map(row => row.id))
  const after = accessDistribution(rows, jobs, output.overlaps)
  const before = output.before && accessDistribution(output.before.hexagons.filter(row => ids.has(row.id)), jobs, output.before.overlaps)
  const show = (value: number | null) => value === null ? jobs ? '—' : '>120 min' : jobs ? whole(value) + (before ? ' jobs' : '') : whole(value) + ' min'
  // Of everyone, the middle one is the headline already.
  const thresholds = ([['10%', 'bestTenth'], ['50%', 'median'], ['90%', 'nineTenths']] as const).filter(([, key]) => key !== 'median' || before || selected.length)
  return <>
    {answer}
    <Section name="Chosen" title={reportingTitle(output, selected, chosen[0] ?? 0)}>
      <Footprint output={output} rows={rows} />
      <Value label="Residents">{whole(after.residents)}</Value>
      {after.residents > 0 && <table className="figures">
        <thead><tr><th scope="col">Residents</th>{before && <th scope="col">Existing</th>}<th scope="col">{before ? 'Proposed' : jobs ? 'Jobs within reach' : 'Travel time'}</th></tr></thead>
        <tbody>{thresholds.map(([label, key]) => <tr key={key}>
          <th scope="row">At least {label}</th>
          {before && <td className="num">{before.residents ? show(before[key]) : '—'}</td>}
          <td className="num">{show(after[key])}</td>
        </tr>)}</tbody>
      </table>}
    </Section>
  </>
}
const residentsOf = (rows: readonly Times['hexagons'][number][], overlaps: Times['overlaps']) => togetherIn(rows, overlaps, ({ residents }) => residents)
function TimesNow({ project, result, output: { pairs, hexagons, overlaps } }: TimesProps) {
  const listed = useRows(pairs, FEW_PAIRS)
  const classes = classesOn(result, usePaper())
  const chosen = useChosen(result.id).flatMap((at) => hexagons[at] ?? [])
  if (result.inputs.measure === 'between') {
    return (
      <div className="c-section">
        <LongList count={pairs.length} few={FEW_PAIRS} of="Walk, wait and ride" hasMore><table className="figures trips">
          <thead><tr><th scope="col">From</th><th scope="col">To</th><th scope="col">Minutes</th></tr></thead>
          <tbody>
            {listed.map(({ from, to, minutes }) => (
              <tr key={`${from} ${to}`}>
                <th scope="row">{nameByKey(project, from)}</th>
                <th scope="row">{nameByKey(project, to)}</th>
                <td className="num">{minutes === null ? 'Over 120' : whole(minutes)}</td>
              </tr>
            ))}
          </tbody>
        </table></LongList>
      </div>
    )
  }
  const { shapes } = shownResult(result)
  const residents = classes.map((_, own) => residentsOf(shapes.flatMap(({ at, row }) => (at === own ? hexagons[row]! : [])), overlaps))
  const isJobs = result.inputs.measure === 'jobs'
  return (
    <div className="c-section">
      <Median label="Median resident">{timesFigures(result)[0]?.sides[0]!.text ?? '—'}</Median>
      {chosen.length === 1 && <Median label={reportingTitle(result.output!, chosen, hexagons.indexOf(chosen[0]!))}>{timesText(chosen[0]!.value, isJobs)}</Median>}
      <table className="figures">
        <thead><tr><td>{shownResult(result).unit}</td><th scope="col">Residents</th></tr></thead>
        <tbody>
          {classes.map(({ label, color }, i) => (
            <tr key={label}>
              <th scope="row"><ClassName id={result.id} at={i} color={color} label={label} /></th>
              <td className="num">{whole(residents[i]!)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
/** Fewer say more as numbers. */
const FEWEST_DOTS = 4
function CostChange({ project, result, output: { before, ...after } }: { project: Project; result: CostResult; output: NetworkCost }) {
  const { cost, hours, trips, vehicles, fleet } = byId(costFigures(project, result))
  const pair = (label: string, of: (one: RouteCostFigures) => number | null) => ({ label, before: of(before!), after: of(after) })
  return (
    <>
      <div className="c-section">
        <ComparedTable of="Year" rows={[comparedRow(cost!, 'Cost'), ...[hours, trips, vehicles, fleet].map((figure) => comparedRow(figure!))]} />
      </div>
      <Section title="Revenue hours">
        <ComparedTable rows={DAYS.filter(({ value }) => before!.days[value] ?? after.days[value]).map(({ value, label }) => pair(label, ({ days }) => days[value]?.hours ?? 0))} />
      </Section>
      <div className="c-section"><button type="button" className="link" onClick={() => view.set({ tableOpen: true })}>Open Table</button></div>
    </>
  )
}
export const CostAnswer = (props: { project: Project; result: CostResult; output: NetworkCost }) => (props.output.before ? <CostChange {...props} /> : <CostNow {...props} />)
function CostNow({ project, result, output }: { project: Project; result: CostResult; output: NetworkCost }) {
  const { each } = riddenBy(project, result)
  const { cost, vehicles: atOnce, fleet, hours: ofYear, trips: inYear, ...others } = byId(costFigures(project, result))
  const text = (figure: ResultFigure | undefined) => figure!.sides[0]!.text
  const ratios = Object.values(others).filter((one) => one && isKnown(one))
  const dots = [...each].flatMap(([key, one]): Dot[] => {
    const [every, shown] = [output.routes[key]?.every, routeShown(project, key)]
    return one?.hours && every && Number.isFinite(every) && shown ? [{ key, name: titleOf(shown), every, perHour: one.riders / one.hours }] : []
  })
  const rows = [
    ...DAYS.flatMap(({ value, label }) => { const day = output.days[value]; return day ? [{ label, trips: short(day.trips), hours: short(day.hours), vehicles: String(day.vehicles), cost: day.cost }] : [] }),
    { label: 'Year', trips: text(inYear), hours: text(ofYear), vehicles: '', cost: output.year.cost },
  ]
  return (
    <div className="c-section">
      <div className="headline"><span>{cost!.label}</span><strong className="num">{text(cost)}</strong></div>
      <div className="headline"><span>{atOnce!.label}</span><strong className="num">{text(atOnce)}</strong></div>
      <table className="figures">
        <thead><tr><td /><th scope="col">Trips</th><th scope="col">Hours</th><th scope="col">Vehicles</th><th scope="col">Cost</th></tr></thead>
        <tbody>
          {rows.map(({ label, trips, hours, vehicles, cost }) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td className="num">{trips}</td>
              <td className="num">{hours}</td>
              <td className="num">{vehicles}</td>
              <td className="num">{shortDollars(cost)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="more-values">
        {[fleet, ...ratios].map((figure) => <Value key={figure!.id} label={figure!.label}>{text(figure)}</Value>)}
      </div>
      {dots.length >= FEWEST_DOTS && <RidersChart dots={dots} />}
    </div>
  )
}

