import { useState as useChoice } from 'react'
import { ClassName } from './ClassName.tsx'
import { LongList, useRows } from './LongList.tsx'
import { Segmented as Choice } from '../controls/Segmented.tsx'
// What each analysis found.
import type { KeyboardEvent, ReactNode } from 'react'
import { classesOn } from '../../legend.ts'
import type { Counts, Figure } from '../../engines/people.ts'
import { canMapCount, FIGURES, figureOf, type Amount, type FigureKind } from '../../engines/profile.ts'
import { shadeBy, shownResult } from '../../analyses/looks.ts'
import { changeText, exactChange } from './profileRows.ts'
import { frequencies, frequencyOf, HOW_OFTEN, minutesSupported, SHADES, shadeOf } from '../../analyses/shades.ts'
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
import type { StopFigures, AreaProfile, AreaProfileResult, CostResult, Coverage, CoverageResult, Demand, DemandResult, Frequencies, FrequencyResult, Id, NetworkCost, OverTime, Project, Reach, Reached, ReachResult, Result, RouteCostFigures, RouteReach, RouteReachResult, StopsFound, StopsResult, Street, Times, TimesResult, TransferWait } from '../../project/types.ts'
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
import { nameByKey, riddenBy } from './resultTable.ts'
import { byId, comparedRow, costFigures, coverageFigures, demandChanges, demandText, idleHours, isKnown, profileFigures, serviceFigures, stopsFigures, timesFigures, timesText, withoutText, type ResultFigure } from './figures.ts'
import { HoursChart } from './HoursChart.tsx'
import { RidersChart, type Dot } from './RidersChart.tsx'
import { routeShown, routesMeant, titleOf } from '../../feeds.ts'

const count = (figure: Figure) => (figure.value === null ? '' : <Estimate of={figure}>{whole(figure.value)}</Estimate>)

const COUNTED = [{ key: 'residents', label: 'Residents' }, { key: 'jobs', label: 'Jobs' }] as const
/** What runs along streets without trips in the hours asked about. */
const IDLE = 'Not at this time'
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
  const served = byId(coverageFigures(output))
  const last = near.length - 1
  return (
    <>
      <div className="c-section"><ChangedClasses result={result} counts={changed!} /></div>
      {COUNTED.filter(({ key }) => near[last]![key].value !== null).map(({ key, label }) => (
        <Section key={key} title={label}>
          <ComparedTable rows={[...near.slice(0, last).map((one, at) => ({ label: `Every ${EDGES[at]} min or better`, before: before!.near[at]![key].value, after: one[key].value })), comparedRow(served[key]!, 'Near transit')]} />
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
/** Who is near transit of each class of frequency, out of everyone in the area. */
export const CoverageAnswer = (props: { result: CoverageResult; output: Coverage }) => (props.output.before ? <CoverageChange {...props} /> : <CoverageNow {...props} />)
function CoverageNow({ result, output }: { result: CoverageResult; output: Coverage }) {
  const { near, whole: all, groups } = output
  const served = byId(coverageFigures(output))
  const classes = classesOn(result, usePaper())
  const [style, setStyle] = useChoice<'bands' | 'cumulative'>('bands')
  const cumulative = style === 'cumulative'
  const last = near.at(-1)!
  const bar = (upTo: readonly number[], everyone: number) => (
    <span className="bar" aria-hidden>
      {upTo.map((value, i) => <span key={i} style={{ width: `${(100 * Math.max(0, value - (upTo[i - 1] ?? 0))) / everyone}%`, background: classes[i]!.color }} />)}
    </span>
  )
  const rows = [
    ...classes.map(({ label, color }, i) => ({ label: cumulative ? (i === EDGES.length ? 'Any frequency' : `Every ${EDGES[i]} min or better`) : label, color, residents: cumulative ? near[i]!.residents : lessOf(near[i]!.residents, near[i - 1]?.residents), jobs: cumulative ? near[i]!.jobs : lessOf(near[i]!.jobs, near[i - 1]?.jobs) })),
    ...(all ? [{ label: 'Not near', color: undefined, residents: lessOf(all.residents, last.residents), jobs: lessOf(all.jobs, last.jobs) }] : []),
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
        <div className="figures-choice"><Choice label="Coverage totals" value={style} onChange={setStyle} options={[{ value: 'bands', label: 'By frequency' }, { value: 'cumulative', label: 'Cumulative' }]} /></div>
        <table className="figures">
          <thead><tr><td>Frequency</td><th scope="col">Residents</th><th scope="col">Jobs</th></tr></thead>
          <tbody>
            {rows.map(({ label, color, residents, jobs }, i) => (
              <tr key={label}>
                <th scope="row"><ClassName id={result.id} at={cumulative || !classes[i] ? null : i} color={color} label={label} /></th>
                <td>{count(residents)}</td>
                <td>{count(jobs)}</td>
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

/** Miles of street in each class. With a street chosen, what runs there. */
/** Who is only near transit of this class and no better one. `best` has the classes from the best. */
const nearOnly = (near: readonly Counts[], best: readonly number[], at: number): Counts => {
  const rank = best.indexOf(at)
  const [own, better] = [near[rank]!, near[rank - 1]]
  return { residents: lessOf(own.residents, better?.residents), jobs: lessOf(own.jobs, better?.jobs) }
}
/** How far from each kind of stop the residents and jobs are counted. */
function NearRules({ project, result }: { project: Project; result: FrequencyResult }) {
  const kinds = new Set(routesMeant(project, result.inputs).map(({ mode }) => kindOfMode(mode)))
  const { near } = project.study
  return (
    <>
      {kinds.has('bus') && <SettingsRow label="Near bus stops" section="near">{ruleText(near.bus)}</SettingsRow>}
      {kinds.has('rail') && <SettingsRow label="Near rail stations" section="near">{ruleText(near.rail)}</SettingsRow>}
    </>
  )
}
export function FrequencyAnswer({ project, result, output }: { project: Project; result: FrequencyResult; output: Frequencies }) {
  const { streets, idle, byHour } = output
  const people = output.people && 'near' in output.people ? output.people : null
  const isFrequency = (result.output?.metric ?? 'frequency') === 'frequency'
  const { heading, text, best, labels, at: classAt } = levelsOf(result)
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
  const { hours: allHours, miles: allMiles } = byId(serviceFigures(result, output))
  return (
    <>
      {one && (
        <Section name="Street" title={!isFrequency ? heading : isChange || one.every === null ? 'Street' : `Every ${whole(one.every)} min`}>
          {!isFrequency && isChange && <Value label="Existing">{String(text(one, true) ?? 'No trips')}</Value>}
          {!isFrequency && <Value label={isChange ? 'Proposed' : 'Street'}>{String(text(one) ?? 'No trips')}</Value>}
          {isFrequency && isChange && <ComparedTable rows={[{ label: 'Every (min)', before: one.before ?? null, after: one.every }]} />}
          {one.routes.map((key) => { const route = routeShown(project, key); return route && <div key={key} className="street-route"><Badge route={route} /><span>{route.name}</span></div> })}
        </Section>
      )}
      <div className="c-section">
        <table className="figures">
          <thead><tr><td /><th scope="col">Miles</th>{!isChange && people && COUNTED.map(({ label }) => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>
            {classes.map(({ label, color }, i) => (
              <tr key={label}>
                <th scope="row"><ClassName id={result.id} at={i} color={color} label={label} /></th>
                <td className="num">{oneMile(miles[i]!)}</td>
                {!isChange && people && COUNTED.map(({ key }) => <td key={key}>{count(nearOnly(people.near, best, i)[key])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {people && <NearRules project={project} result={result} />}
      </div>
      {isChange && (
        <Section title={isFrequency ? 'Frequency' : heading}>
          <ComparedTable of="Miles" rows={labels.map((label, at) => ({ label, before: sumIn(at, true, ({ miles: own }) => own), after: sumIn(at, false, ({ miles: own }) => own), text: oneMile }))} />
        </Section>
      )}
      {isChange && people?.before && COUNTED.map(({ key, label: title }) => (
        <Section key={key} title={title}>
          <ComparedTable rows={labels.map((label, at) => ({ label, before: nearOnly(people.before!, best, at)[key].value, after: nearOnly(people.near, best, at)[key].value }))} />
        </Section>
      ))}
      {idle && (
        <Section title="Revenue service">
          {isChange ? (
            <ComparedTable of="Revenue hours" rows={[...labels.map((label, at) => ({ label, before: sumIn(at, true, ({ oldTrips }) => oldTrips?.hours), after: sumIn(at, false, ({ trips }) => trips?.hours), text: oneMile })), ...(idleHours(output, false) || idleHours(output, true) ? [{ label: IDLE, before: idleHours(output, true), after: idleHours(output, false), text: oneMile }] : []), comparedRow(allHours!, 'Total')]} />
          ) : (
            <table className="figures">
              <thead><tr><td /><th scope="col"><FigureName label="Revenue hours" /></th><th scope="col"><FigureName label="Revenue miles" /></th></tr></thead>
              <tbody>
                {[...classes.map(({ label, color }, i) => ({ label, color, hours: sumIn(i, false, ({ trips }) => trips?.hours), miles: sumIn(i, false, ({ trips }) => trips?.miles) })), ...(idle.hours || idle.miles ? [{ label: IDLE, color: undefined, ...idle }] : [])].map(({ label, color, hours, miles: own }, i) => (
                  <tr key={label}>
                    <th scope="row"><ClassName id={result.id} at={classes[i] ? i : null} color={color} label={label} /></th>
                    <td className="num">{whole(hours)}</td>
                    <td className="num">{whole(own)}</td>
                  </tr>
                ))}
                <tr><th scope="row">Total</th><td className="num">{allHours!.sides[0]!.text}</td><td className="num">{allMiles!.sides[0]!.text}</td></tr>
              </tbody>
            </table>
          )}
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
function reportingTitle(output: Demand | Times, chosen: { id: number }[], first: number) {
  if (!output.areas && !output.before?.areas) return hexagonsTitle(chosen.length, first)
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
export function RouteReachAnswer({ project, result, output: { routes } }: { project: Project; result: RouteReachResult; output: RouteReach }) {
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
    ['Frequency', one.every === null ? null : `Every ${whole(one.every)} min`],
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
          <thead><tr><td /><th scope="col">Residents</th><th scope="col">Jobs</th><th scope="col">Every</th><th scope="col">Supported</th></tr></thead>
          <tbody>
            {listed.map(({ key, reached, every, supports }, i) => {
              const route = routeShown(project, key)
              const name = route ? route.name : nameByKey(project, key)
              const supported = minutesSupported(supports, result.output?.tenMinute)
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
                  <td className="num">{reached && whole(reached.residents)}</td>
                  <td className="num">{reached && whole(reached.jobs)}</td>
                  <td className="num">{every === null ? '' : `${whole(every)} min`}</td>
                  <td className="num">{supported ? `${supported} min` : `Over ${SUPPORTED.at(-1)!.every}`}</td>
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

const WaitEnd = ({ project, end: { route, way } }: { project: Project; end: TransferWait['from'] }) => {
  const shown = routeShown(project, route)
  return <span className="wait-end">{shown && <Badge route={shown} />}<abbr title={way}>{shortWay(way)}</abbr></span>
}
/** On paper. The rest are in the table. */
const FEW_WAITS = 10
/** How many stops are in each class. A click shows those on the map, and colors it by them first. */
function StopClasses({ result, shade, labels, counts }: { result: StopsResult; shade: 'spacing' | 'transfers'; labels: readonly string[]; counts: readonly number[] }) {
  const classes = classesOn(result, usePaper())
  const isShown = result.shade === shade
  const color = () => store.edit('Color map', (draft) => { shadeBy(draft.results[result.id] as StopsResult, shade) })
  return (
    <table className="figures">
      <thead><tr><td /><th scope="col">Stops</th></tr></thead>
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
/** One stop, by the transit routes there: how far the stops before and after it are, and what else is a short walk away. */
function StopChosen({ project, result, stop, stops }: { project: Project; result: StopsResult; stop: StopFigures; stops: readonly StopFigures[] }) {
  const { key, at, routes, apart, trips, every, into, transfers } = stop
  const riders = ridersOf(project, key)?.[result.inputs.day ?? project.study.day]
  const others = stop.others ?? [...routesClose([at], stops, assumed(project.study, 'walkBetweenStops') * FT_PER_MI)].filter((route) => !routes.includes(route))
  const away = (value: number | null | undefined) => (value == null ? '—' : feet(value))
  return (
    <Section name="Chosen" title={nameByKey(project, key)}>
      <Value label="Trips per day">{whole(trips)}</Value>
      {every !== null && <Value label="Best frequency">{`Every ${whole(every)} min`}</Value>}
      {riders !== undefined && <Value label="Riders">{whole(riders)}</Value>}
      {into && <Value label="Combine with">{nameByKey(project, into)}</Value>}
      <table className="figures ranked">
        <thead><tr><td>Transit route</td><th scope="col">From last stop</th><th scope="col">To next stop</th></tr></thead>
        <tbody>
          {routes.map((id, i) => {
            const route = routeShown(project, id)
            return route && <tr key={id}><th scope="row"><span title={titleOf(route)}><Badge route={route} /><span>{route.name}</span></span></th><td className="num">{away(apart?.[i]?.[0])}</td><td className="num">{away(apart?.[i]?.[1])}</td></tr>
          })}
        </tbody>
      </table>
      {transfers !== undefined && <Value label="Available transfers">{whole(transfers)}</Value>}
      {others.length > 0 && <Value label="At nearby stops">{whole(others.length)}</Value>}
      {others.length > 0 && <div className="badges">{others.map((id) => { const route = routeShown(project, id); return route && <span key={id} title={titleOf(route)}><Badge route={route} /></span> })}</div>}
    </Section>
  )
}
export function StopsAnswer({ project, result, output }: { project: Project; result: StopsResult; output: StopsFound }) {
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
      {isKnown && <Section title="Other transit routes nearby"><StopClasses result={result} shade="transfers" labels={TRANSFERS.map(({ label }) => label)} counts={others} /></Section>}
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
