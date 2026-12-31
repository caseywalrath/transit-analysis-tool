// Where the figures of the selected points or result come from, how they were worked out, and what they leave out. The only place besides
// exports that names the datasets. What someone can change is a link to where: only what is fixed is plain text.
import { EVEN } from '../engines/connections.ts'
import { PER_JOB } from '../engines/demand.ts'
import { PEERS } from '../engines/ridership.ts'
import { changeFt } from '../engines/transfers.ts'
import { hasPeople, hoursOf, middayOf, peaksOf } from '../analyses/index.ts'
import { METRICS, TARGET } from '../project/serviceLevels.ts'
import { HEXAGON_ACRES } from '../engines/hexagons.ts'
import type { Counts, Figure } from '../engines/people.ts'
import { MOST } from '../engines/reliability.ts'
import { deadheadText, dollars, layoverText, percent, whole } from '../format.ts'
import { SOURCES, type Source } from '../sources.ts'
import { asAnswered } from '../project/asAnswered.ts'
import { ADA_DAYS } from '../engines/commingling.ts'
import { longestWaitOf } from '../engines/dispatch.ts'
import { DETOUR } from '../engines/paths.ts'
import { WALKED_MIN } from '../engines/connected.ts'
import { FEWEST } from '../engines/flows.ts'
import { isConnections, tripsIn } from '../project/flows.ts'
import { serviceFor, waitFor } from '../project/microtransit.ts'
import { SPAN } from '../engines/overTime.ts'
import { overOf } from '../project/overTime.ts'
import { yearsText } from '../legend.ts'
import { NATIONAL } from '../engines/paratransit.ts'
import { placeFtOf, showsTransfers } from '../project/transfers.ts'
import { assumed, GROUPS, type AssumptionGroupId, type AssumptionId } from '../project/assumptions.ts'
import { LOW_INCOME, policyOf, RULE_NAMES } from '../project/equity.ts'
import { censusFor, futureOf } from '../project/forecast.ts'
import { feedKey, feedsIn } from '../project/routes.ts'
import type { AnalysisKind, EquityPolicy, FutureYear, Result, RouteChoice } from '../project/types.ts'
import { view } from '../view.ts'
import { SidePanel } from './SidePanel.tsx'
import { showNumber } from './controls/number.ts'
import { Row } from './controls/Row.tsx'
import { Section } from './controls/Section.tsx'
import { AssumptionRows } from './details/AssumptionSection.tsx'
import { SettingsRow } from './details/SettingsSection.tsx'
import { Value } from './details/Value.tsx'
import { LEVELS, PARTIAL, ruleText, TRACT_RATE } from './details/words.ts'
import { costFrom } from './costWords.ts'
import { useNearby, useProject, useView } from './hooks.ts'
import { DAYS } from './days.ts'
import { agencySaid } from './results/paratransitRows.ts'
import { VEHICLES } from './results/resultTable.ts'
import { timeLabel } from './schedule/times.ts'
import { countsOf } from './warnings.ts'

/** What is near a stop, by the distances of the project. Service Levels has its own. */
const NEAR_STOPS: AnalysisKind[] = ['equity', 'ridership', 'routeReach']
/** A trip to one place ends with a walk as long as the first. */
const BOTH_ENDS: Partial<Record<AssumptionId, AssumptionId>> = { walkFromStop: 'walkToStop' }
const DEMAND = `Adjusted residents + ${PER_JOB} × jobs`
/** These go by who lives in each block, whatever the setting. */
const BY_BLOCK: AnalysisKind[] = ['microtransit', 'commingling', 'demand', 'equity', 'ridership', 'routeReach', 'times']
/** By how much each of these has to change. */
const majorOf = ({ major }: EquityPolicy) => (['miles', 'hours', 'span'] as const).flatMap((rule) => (major[rule] === null ? [] : `${RULE_NAMES[rule]} ${showNumber(major[rule])}%`)).join(', ') || (major.whole ? 'New or discontinued' : 'None')
const close = () => view.set({ sourcesOpen: false })
const Link = ({ name, link }: Source) => <a href={link} target="_blank" rel="noreferrer">{name}</a>
const labelOf = <T extends string>(options: readonly { value: T; label: string }[], value: T) => options.find((option) => option.value === value)!.label
const countOf = (figure: Figure | undefined, unit: string) => (figure && figure.value !== null && figure.areas ? `${whole(figure.areas)} ${figure.areas === 1 ? unit.replace(/s$/, '') : unit}` : unit)

/** Whether it is about the trips that commutes have. */
const isTripped = (result: Result) => result.kind === 'flows' && !!tripsIn(result.output)
/** How a result was worked out, as far as its own settings do not show it. */
/** How many days the fleet was found from. It depends on the trips, so cases, days and zones can differ. */
function SimulatedDays({ days }: { days: { trips: number; adaTrips?: number; simulated?: number }[] | null | undefined }) {
  const counts = (days ?? []).filter(({ trips, adaTrips }) => trips > 0 || (adaTrips ?? 0) > 0).map(({ simulated }) => simulated ?? 3)
  if (!counts.length) return null
  const [least, most] = [Math.min(...counts), Math.max(...counts)]
  return <Value label="Vehicles in service">{`${least === most ? most : `${least} to ${most}`} simulated days, every trip dispatched`}</Value>
}

function MethodSection({ result }: { result: Result }) {
  const project = useProject((current) => current)
  const { walking, near, cost, census: { level } } = project.study
  const over = result.kind === 'areaProfile' ? overOf(result) : null
  const isIn = (routes: RouteChoice, inFeed: boolean) => (routes === 'all' ? inFeed ? feedsIn(project).length > 0 : Object.keys(project.transitRoutes).length > 0 : routes.some((key) => !!feedKey(key) === inFeed))
  const isWalked = !!streetsOf(result) || result.kind === 'times' || result.kind === 'routeReach' || isTripped(result) || (result.kind === 'reach' && !!result.inputs.transit) || (result.kind === 'stops' && !!result.output?.waits)
  const isOften = (result.kind === 'coverage' || result.kind === 'frequency') && ['frequency', 'standard'].includes(result.inputs.metric ?? 'frequency')
  const isNear = NEAR_STOPS.includes(result.kind) || (result.kind === 'demand' && !!result.inputs.without)
  return (
    <div className="c-section">
      {result.kind === 'coverage' && (
        <>
          {isOften ? <Together stop time={result.inputs.time} /> : <><Value label="Measure">{METRICS[result.inputs.metric!]}</Value><Value label="At a stop">Streets of each transit route there</Value></>}
          {result.inputs.metric === 'standard' && <Value label="Target">{'Every ' + (result.inputs.target ?? TARGET) + ' min or better'}</Value>}
          <Value label="Counted once">Places near several transit routes</Value>
          <Value label="Equity populations">Whole census areas</Value>
        </>
      )}
      {result.kind === 'adaArea' && (
        <>
          <Row label="Rule"><Link name="49 CFR 37.131" link="https://www.ecfr.gov/current/title-49/section-37.131" /></Row>
          <Value label="Bus corridors">Both sides of the whole path</Value>
          <Value label="Rail corridors">Circles around stations</Value>
          <Value label="Distance">Straight line, water and highways included</Value>
          {!result.inputs.basis && <Value label="Peak extent">In service at either weekday peak</Value>}
          {!result.inputs.basis && peaksOf(project.study).map(({ from }) => <PartRow key={from} name={project.study.dayParts.findLast((part) => part.from === from)!.name} />)}
          <Value label="In service">First departure to last arrival</Value>
          <Value label="Only this transit route">Lost without it, gaps filled again</Value>
          <Value label="Disability, walking and age">Census rates of the residents inside</Value>
          {level === 'blockGroup' && <Value label="Disability, difficulty walking">{TRACT_RATE}</Value>}
          {result.estimate && <Value label="Trips gained">Difficulty walking gained × response</Value>}
          {result.estimate && <Value label="Trips lost">Either end in what is lost</Value>}
          <Value label="Paratransit eligibility">Not measured</Value>
          <Value label="ADA compliance">Not determined</Value>
        </>
      )}
      {result.kind === 'paratransit' && (
        <>
          {result.shows === 'demand' && <Value label="65 and over">Rate of the census area</Value>}
          <Value label="Rider destinations">Not known, jobs used instead</Value>
          <Value label="Rider homes">{result.output?.byResidents ? 'All residents' : 'Residents with difficulty walking'}</Value>
          <Value label="Trips kept">Both ends inside the area</Value>
          <Value label="New trips">Residents gained × response</Value>
          <Value label="Trips/rev hr">Lower as the area grows</Value>
          <Value label="Savings from a smaller area">Low case is the most cautious</Value>
          <Value label="Vehicles without a count">{`One per ${whole(NATIONAL.hoursPerVehicle)} revenue hours`}</Value>
          <Value label="Fares, eligibility, drivers">As today</Value>
          <Value label="Difficulty walking">Rate of the tract, ages 5+</Value>
          <Row label="Rule"><Link name="49 CFR 37.131" link="https://www.ecfr.gov/current/title-49/section-37.131" /></Row>
          <Row label="U.S. medians"><Link name={`National Transit Database, ${NATIONAL.year}`} link="https://www.transit.dot.gov/ntd/ntd-data" /></Row>
          {agencySaid(project.study).map(({ label, text }) => <SettingsRow key={label} label={label} section="paratransit">{text}</SettingsRow>)}
        </>
      )}
      {result.kind === 'microtransit' && (
        <>
          <Value label="Trips">Residents and jobs × trip rate</Value>
          {result.inputs.zones.some((id) => serviceFor(project, id, result.inputs).pattern) && <Value label="Rate for hubs, set points">Your judgment, no published rate</Value>}
          <Value label="Shorter days">Fewer trips, by hour</Value>
          <Value label="Places of trips">{DEMAND}</Value>
          <SimulatedDays days={result.output?.zones.flatMap(({ cases }) => cases.flatMap((one) => Object.values(one)))} />
          <Value label="Longest wait">{[...new Set(result.inputs.zones.map((id) => `${showNumber(longestWaitOf(waitFor(serviceFor(project, id, result.inputs))))} min`))].join(', ')}</Value>
          <Value label="Average wait">About 4 min longer in operation</Value>
          <Value label="Vehicles during the day">The same at all hours</Value>
          <Value label="Travel">{`Straight line × ${DETOUR}`}</Value>
          <Value label="Revenue hours">Vehicles in service × hours + time after closing</Value>
          <Value label="Vehicles needed">In service × allowance, without spares</Value>
          <SettingsRow label="Days per year" section="cost">{DAYS.map(({ value, label }) => `${label}s ${(result.estimate?.days ?? cost.days)[value]}`).join(', ')}</SettingsRow>
        </>
      )}
      {result.kind === 'commingling' && (
        <>
          <Value label="Zone trips">Typical case of Microtransit</Value>
          <Value label="ADA trips inside">Both ends in the zone</Value>
          <Value label="Rider homes">{result.output?.byResidents ? 'All residents' : 'Residents with difficulty walking'}</Value>
          <Value label="Rider destinations">Jobs, fewer trips with distance</Value>
          <Value label="Saturday ADA trips">{`${percent(100 * ADA_DAYS.saturday)} of a weekday`}</Value>
          <Value label="Sunday ADA trips">{`${percent(100 * ADA_DAYS.sunday)} of a weekday`}</Value>
          <SimulatedDays days={result.output && Object.values(result.output.days)} />
          <Value label="ADA trips">Booked the day before, never refused</Value>
          <Value label="Average wait">About 4 min longer in operation</Value>
          <Value label="Paratransit hours">ADA trips ÷ trips/rev hr</Value>
          <Value label="Hours saved">No published value</Value>
          <Value label="Vehicle access">Every zone vehicle accessible</Value>
          <Value label="ADA rights">The same on shared vehicles</Value>
          <Row label="Rule"><Link name="49 CFR 37.131" link="https://www.ecfr.gov/current/title-49/section-37.131" /></Row>
          <Value label="Travel">{`Straight line × ${DETOUR}`}</Value>
          <SettingsRow label="Days per year" section="cost">{DAYS.map(({ value, label }) => `${label}s ${(result.estimate?.days ?? cost.days)[value]}`).join(', ')}</SettingsRow>
          {agencySaid(project.study).filter(({ name }) => name !== 'vehicles').map(({ label, text }) => <SettingsRow key={label} label={label} section="paratransit">{text}</SettingsRow>)}
        </>
      )}
      {result.kind === 'frequency' && (
        <>
          {isOften ?
            <Together time={result.inputs.time} /> : <>
              <Value label="Measure">{METRICS[result.inputs.metric!]}</Value>
              <Value label="Directions">Both directions combined</Value>
            </>}
          {result.inputs.metric === 'standard' && <Value label="Target">{'Every ' + (result.inputs.target ?? TARGET) + ' min or better'}</Value>}
          <Value label="Same street">Parallel paths within 90 ft</Value>
          {!!result.output?.corridors && <Value label="Corridor figures">Half of its length or more</Value>}
          {(result.inputs.names || !!result.output?.corridors) && <Value label="Street names">Closest parallel street within 60 ft</Value>}
          <Value label="Modes">Buses and BRT together, rail separately</Value>
          <SettingsRow label="Revenue hours" section="cost">Layover included, by running time</SettingsRow>
        </>
      )}
      {result.kind === 'flows' && result.output && (
        <>
          <Row label="Source"><Link {...SOURCES.jobs} /></Row>
          <Value label="Year">{result.output.years.join(', ')}</Value>
          <Value label="Counted">Workers, by main job</Value>
          <Value label="Not counted">Self-employed, without unemployment insurance</Value>
          <Value label="One worker, two jobs">The job that pays more</Value>
          <Value label="Share of workers">Of the workers living there</Value>
          {!isConnections(result.output) && result.inputs.show !== 'home' && <Value label="Survey figures">American Community Survey, B08008 and B08301</Value>}
          <Value label="Workplaces">Address the employer reports</Value>
          <Value label="Tracts cut by the area, homes">By residents in each block</Value>
          <Value label="Tracts cut by the area, workplaces">By jobs in each block</Value>
          <Value label="Places">Cities and census-designated places</Value>
          <Value label="Rounding">{`Two digits, none below ${FEWEST}`}</Value>
          {isTripped(result) && (
            <>
              <Value label="Trip">Walk, wait, ride, walk</Value>
              <Value label="From">Middle of each block group’s residents</Value>
              <Value label="To">Each block with jobs</Value>
              <Value label="Leaving">Every 5 minutes of the period</Value>
              <Value label="Travel time">Median of those</Value>
              <Value label="Transfers">Fewest within the limit</Value>
              <Value label="On foot instead">{`Up to ${WALKED_MIN} min`}</Value>
              {!isConnections(result.output) && <Value label="Places at the other end">Up to 30 mi away</Value>}
            </>
          )}
          {!isConnections(result.output) && (
            <>
              <Row label="Working from home"><Link {...SOURCES.residents} /></Row>
              <SettingsRow label="Years of that survey" section="census">{`${project.study.census.year - 4}–${project.study.census.year}`}</SettingsRow>
            </>
          )}
        </>
      )}
      {result.kind === 'areaProfile' && (
        <>
          <Value label="Percentages">Whole census areas</Value>
          {result.inputs.geography && !over && <Value label={result.inputs.geography.kind === 'hex' ? 'People in a hexagon' : 'People in a polygon'}>Census areas divided by block residents</Value>}
          <Value label="Income">Median of all households inside</Value>
          {level === 'blockGroup' && <Value label="Disability, difficulty walking">{TRACT_RATE}</Value>}
          {over && <>
            <Value label="Surveys compared">{over.periods.map((one) => `${one - SPAN + 1}–${one}`).join(', ')}</Value>
            {'years' in over.jobs && <Value label="Jobs by year">{yearsText(over.jobs.years)}</Value>}
            <Value label="Unclear">Change within the margin of error</Value>
            <Value label="Margin of error, jobs">Not published</Value>
            <Value label="Dollars">{`Of ${over.periods.at(-1)}, by R-CPI-U-RS`}</Value>
            <Value label="Surveys to 2019">Census areas of 2010</Value>
            <Value label="Hexagon">{`${showNumber((over.cellAcres ?? HEXAGON_ACRES) / 640)} sq mi, all of it`}</Value>
            <Value label="People in a hexagon">Census areas divided by block residents</Value>
          </>}
        </>
      )}
      {result.kind === 'reach' && result.inputs.transit && (
        <>
          <Value label="Trip">Walk, wait, ride, walk</Value>
          {isIn(result.inputs.transit.routes, true) && <Value label="Rides, feeds">Every trip in the timetable</Value>}
          {isIn(result.inputs.transit.routes, false) && <Value label="Rides, drawn">Trips at even intervals</Value>}
          <Value label={result.inputs.to ? 'Arriving' : 'Leaving'}>Every 2 minutes of the period</Value>
          <Value label="Travel time">Median of those</Value>
        </>
      )}
      {result.kind === 'equity' && (
        <>
          <Value label="Residents">Near a stop, by their group</Value>
          <Value label="Minority">All but White, not Hispanic</Value>
          <SettingsRow label="Low-income" section="equity">{LOW_INCOME[project.study.lowIncome]}</SettingsRow>
          <Value label="Weekly trips">5 weekdays, a Saturday, a Sunday</Value>
          <Value label="Counted once">Trips with several stops nearby</Value>
          {result.output?.before && <Value label="Lost and gained">All transit routes together</Value>}
          {result.output?.before && <Value label="Ratio">Below 1, the group does worse</Value>}
          {result.output?.before && <SettingsRow label="Layover" section="cost">{layoverText(cost)}</SettingsRow>}
          {result.output?.before && <SettingsRow label="Major change" section="major">{majorOf(policyOf(project.study))}</SettingsRow>}
        </>
      )}
      {result.kind === 'demand' && (
        <>
          <Value label="Transit demand">{DEMAND}</Value>
          <Riders ratios={result.output!.ratios} />
          {result.output?.areas ? <Value label="Area">Measured acres, water and parks included</Value> : <Value label="Hexagon">{String(result.output?.cellAcres ?? HEXAGON_ACRES) + ' acres, water and parks included'}</Value>}
          <Value label="At the boundary">Counts inside, density of the whole</Value>
          {result.inputs.without && <Together stop time={result.inputs.without.time} />}
          {result.inputs.without?.under && <Value label="Underserved">Half its rating’s trips or fewer</Value>}
        </>
      )}
      {result.kind === 'routeReach' && (
        <>
          <Value label="Within">{`${result.inputs.minutes} min of the average resident`}</Value>
          <Value label="Trip">Walk, wait, ride, walk</Value>
          <Value label="Same for all">{`Every ${EVEN.every} min, ${EVEN.mph} mph`}</Value>
          <Value label="Supported service">Average density near its stops</Value>
          {result.output?.routes.some(({ ranks }) => ranks) && <Value label="Percentile">Share of the network below it</Value>}
          <PartRow name={middayOf(project.study)} />
          <Value label="Transfers">Not counted</Value>
        </>
      )}
      {result.kind === 'times' && (
        <>
          <Value label="Trip">Walk, wait, ride, walk</Value>
          <Value label={result.inputs.measure === 'to' ? 'Arriving' : 'Leaving'}>{`Every ${result.inputs.measure === 'jobs' ? 5 : 2} minutes of the period`}</Value>
          {result.inputs.measure !== 'between' && <Value label="At the boundary">Only people inside counted</Value>}
          <Value label="Travel time">Median of those</Value>
        </>
      )}
      {result.kind === 'cost' && (
        <>
          {isIn(result.inputs.routes, false) && <Value label="Vehicles, drawn">{VEHICLES.drawn}</Value>}
          {isIn(result.inputs.routes, true) && <Value label="Vehicles, feeds">{VEHICLES.feed}</Value>}
          <RateRows result={result} />
          <SettingsRow label="Spare ratio" section="cost">{`${showNumber(cost.sparePercent)}%`}</SettingsRow>
          <SettingsRow label="Days per year" section="cost">{DAYS.map(({ value, label }) => `${label}s ${cost.days[value]}`).join(', ')}</SettingsRow>
          {cost.hours === 'platform' && <SettingsRow label="Deadhead" section="cost">{deadheadText(cost)}</SettingsRow>}
          <PartRow name={middayOf(project.study)} />
        </>
      )}
      {result.kind === 'ridership' && (
        <>
          <Value label="New transit routes">Riders per hour of similar ones</Value>
          <Value label="Similar">Demand per acre and trips</Value>
          <Value label="Compared with">{`${PEERS} at most`}</Value>
          <Value label={`Fewer than ${PEERS}`}>Range 10% to 40% wider</Value>
          <Value label="Range, new transit routes">Half to double, at least</Value>
          <Value label="Together">Differences partly cancel out</Value>
          <RateRows result={result} />
          <Value label="Transit demand">{DEMAND}</Value>
        </>
      )}
      {result.kind === 'stops' && (
        <>
          {!showsTransfers(result) && <Value label="Frequency">Best of the day, best direction</Value>}
          {!showsTransfers(result) && <Value label="Combined">The one with fewer trips</Value>}
          {showsTransfers(result) && <Value label="Transfer place">{`Stops within ${whole(placeFtOf(result.inputs))} ft`}</Value>}
          {showsTransfers(result) && <Value label="Crossing without transfer">No transfer within half a mile</Value>}
          <Value label="Transfers">{`Up to ${whole(changeFt(assumed(project.study, 'walkBetweenStops')))} ft apart`}</Value>
          {(result.output?.waits || showsTransfers(result)) && (
            <>
              <Value label="Longest wait">2 hours</Value>
              {isIn(result.inputs.routes, false) && <Value label="Drawn transit routes">{showsTransfers(result) ? 'Half the headway' : 'No clock times'}</Value>}
            </>
          )}
        </>
      )}
      {isNear && <SettingsRow label="Near bus stops" section="near">{ruleText(near.bus)}</SettingsRow>}
      {isNear && <SettingsRow label="Near rail stations" section="near">{ruleText(near.rail)}</SettingsRow>}
      {isWalked && <SettingsRow label="Walking" section="walking">{`${showNumber(walking.speedMph)} mph`}</SettingsRow>}
    </div>
  )
}
/** What the method takes as given, in the sections of Settings. */
function GivenSections({ result }: { result: Result }) {
  if ((result.kind === 'reach' && !result.inputs.transit) || (result.kind === 'flows' && !isTripped(result)) || (result.kind === 'stops' && !result.output?.waits)) return null
  const instead = (result.kind === 'times' && result.inputs.measure !== 'jobs') || isTripped(result) ? BOTH_ENDS : undefined
  return (Object.keys(GROUPS) as AssumptionGroupId[]).map((id) => <AssumptionRows key={id} id={id} kind={result.kind} instead={instead} />)
}

/** When a part of the day is. */
function PartRow({ name }: { name: string }) {
  const study = useProject((project) => project.study)
  const hours = hoursOf(study, name)
  return hours && <SettingsRow label={name} section="dayParts">{`${timeLabel(hours.from)} to ${timeLabel(hours.to)}`}</SettingsRow>
}
/** What an hour of a transit route costs, and how much of one is layover. */
function RateRows({ result }: { result: Result }) {
  const project = useProject((current) => current)
  const { cost } = project.study
  const from = costFrom(project, result)
  return (
    <>
      {from && <Value label="Cost from">{from}</Value>}
      <SettingsRow label="Rate" section="cost">{`${dollars(cost.perHour)} per ${cost.hours} hour`}</SettingsRow>
      <SettingsRow label="Layover" section="cost">{layoverText(cost)}</SettingsRow>
    </>
  )
}
/** How the trips of several transit routes become one frequency. */
const Together = ({ time, stop }: { time: string | undefined; stop?: boolean }) => (
  <>
    <Value label="Frequency">{`${time ?? 'Best of the day'}, one direction`}</Value>
    {time && <PartRow name={time} />}
    <Value label={stop ? 'Shared stops' : 'Shared streets'}>Combine trips heading the same way</Value>
    <Value label="Map">More frequent direction</Value>
  </>
)
const VEHICLES_AT_HOME = ['No vehicle', 'One vehicle', 'More vehicles']
/** How much people ride by the vehicles at home, where the average is 1. */
const Riders = ({ ratios }: { ratios: readonly (readonly number[])[] }) => VEHICLES_AT_HOME.map((label, i) => {
  const [least, most] = [Math.min, Math.max].map((of) => of(...ratios.map((one) => one[i]!)).toFixed(1))
  return <Value key={i} label={label}>{`Rides ${least === most ? least : `${least}–${most}`} × the region’s average`}</Value>
})

/** Which columns of which layer a future year is from, and what its change left out. */
function ForecastPart({ own, counts, withShares }: { own: FutureYear | null | undefined; counts: Counts | null; withShares: boolean }) {
  const project = useProject((current) => current)
  const [future, columns] = [futureOf(project, own), censusFor(project, own).future?.columns]
  if (!future || !columns) return null
  const added = (kind: 'residents' | 'jobs') => {
    const [from, to] = [columns.from?.[kind], columns.to[kind]]
    if (!to || (columns.from && !from)) return 'As today'
    return from ? `${to} − ${from}` : to
  }
  const held = counts ? (['residents', 'jobs'] as const).flatMap((kind) => { const figure = counts[kind]; return figure.value !== null && figure.held ? [`${whole(figure.held)} ${kind}`] : [] }) : []
  return (
    <Section title="Forecast">
      <Value label="Source">{project.layers[future.layerId]!.name}</Value>
      <Value label="Year">{String(future.year)}</Value>
      <Value label="Residents added">{added('residents')}</Value>
      <Value label="Jobs added">{added('jobs')}</Value>
      <Value label="Within a zone">Where residents and jobs are today</Value>
      <Value label="Household size">As today</Value>
      {withShares && <Value label="Percentages">As today</Value>}
      {held.length > 0 && <Value label="Held at zero">{held.join(', ')}</Value>}
    </Section>
  )
}
const streetsOf = ({ output }: Result) => (output && 'streetsFrom' in output ? output.streetsFrom : undefined)

export function SourcesDialog() {
  const project = useProject((current) => current)
  const { level, year, partial } = project.study.census
  const near = useNearby()
  const selected = useView((current) => current.selected)
  const result = project.results[selected[0] ?? '']
  const { counts, streetsFrom } = result ? { counts: countsOf(result), streetsFrom: streetsOf(result) } : near
  const { residents, jobs } = counts ?? {}
  const jobYears = !jobs || jobs.value === null ? [] : jobs.years
  const own = result && 'future' in result.inputs ? result.inputs.future : undefined
  const isAhead = !(result?.kind === 'areaProfile' && result.inputs.overTime) && !!futureOf(project, own)
  const margin = residents && residents.value !== null ? residents.margin : undefined
  return (
    <SidePanel title={result ? 'Method and sources' : 'Sources'} onClose={close}>
      <div className="sources">
        {result?.output && <><MethodSection result={asAnswered(result)} /><GivenSections result={result} /></>}
        {(!result || hasPeople(result)) && <><Section title="Residents">
          <Row label="Source"><Link {...SOURCES.residents} /></Row>
          <SettingsRow label="Years" section="census">{`${year - 4}–${year}`}</SettingsRow>
          <SettingsRow label="Areas" section="census">{countOf(residents, labelOf(LEVELS, level).toLowerCase())}</SettingsRow>
          {!(result && BY_BLOCK.includes(result.kind)) && <SettingsRow label="Apportion by" section="census">{labelOf(PARTIAL, partial)}</SettingsRow>}
          {!isAhead && <Value label="Margin of error">{margin ? `± ${whole(margin)}, 90% confidence` : '90% confidence'}</Value>}
          {!isAhead && <Value label="High reliability">{`Standard error to ${100 * MOST.high}%`}</Value>}
          {!isAhead && <Value label="Low reliability">{`Standard error over ${100 * MOST.medium}%`}</Value>}
        </Section>
        <Section title="Jobs">
          <Row label="Source"><Link {...SOURCES.jobs} /></Row>
          {jobYears.length > 0 && <Value label={jobYears.length > 1 ? 'Years' : 'Year'}>{jobYears.join(', ')}</Value>}
          <Value label="Areas">{countOf(jobs, 'blocks')}</Value>
          <Value label="Leaves out">Self-employed, military, railroad</Value>
          <Value label="Place">Address the employer reports</Value>
        </Section>
        <ForecastPart own={own} counts={counts ?? null} withShares={result?.kind === 'areaProfile'} /></>}
        {streetsFrom && (
          <Section title="Streets">
            <Row label="Source"><Link {...SOURCES.openStreetMap} /></Row>
            {streetsFrom === 'overture' && <Row label="Published by"><Link {...SOURCES.overture} /></Row>}
          </Section>
        )}
      </div>
    </SidePanel>
  )
}
