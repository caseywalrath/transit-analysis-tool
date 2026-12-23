// Where the figures of the selected points or result come from, and what they leave out. The only place besides exports that names the datasets.
import { EVEN } from '../engines/connections.ts'
import { SUPPORTED } from '../engines/demand.ts'
import { RESPONSE, RIDE } from '../engines/ridership.ts'
import { hasPeople } from '../analyses/index.ts'
import { HEXAGON_ACRES } from '../engines/hexagons.ts'
import type { Counts, Figure } from '../engines/people.ts'
import { whole } from '../format.ts'
import { SOURCES, type Source } from '../sources.ts'
import { LOW_INCOME } from '../project/equity.ts'
import { censusFor, futureOf } from '../project/forecast.ts'
import { feedKey, feedsIn } from '../project/routes.ts'
import type { AnalysisKind, FutureYear, Result, RouteChoice } from '../project/types.ts'
import { view } from '../view.ts'
import { Dialog } from './controls/Dialog.tsx'
import { showNumber } from './controls/number.ts'
import { Row } from './controls/Row.tsx'
import { Section } from './controls/Section.tsx'
import { LEVELS, PARTIAL } from './details/StudySections.tsx'
import { Value } from './details/Value.tsx'
import { useNearby, useProject, useView } from './hooks.ts'
import { VEHICLES } from './results/resultTable.ts'
import { countsOf } from './warnings.ts'

/** These go by who lives in each block, whatever the setting. */
const BY_BLOCK: AnalysisKind[] = ['demand', 'equity', 'ridership', 'routeScores', 'times']
const between = ({ low, high }: { low: number; high: number }) => [low, high].map((value) => value.toFixed(1).replace('-', '−')).join(' to ')
const close = () => view.set({ sourcesOpen: false })
const openSettings = () => view.set({ sourcesOpen: false, settingsOpen: true })
const Link = ({ name, link }: Source) => <a href={link} target="_blank" rel="noreferrer">{name}</a>
const labelOf = <T extends string>(options: readonly { value: T; label: string }[], value: T) => options.find((option) => option.value === value)!.label
const countOf = (figure: Figure | undefined, unit: string) => (figure && figure.value !== null && figure.areas ? `${whole(figure.areas)} ${figure.areas === 1 ? unit.replace(/s$/, '') : unit}` : unit)

/** How a result was worked out, as far as its own settings do not show it. */
function MethodSection({ result }: { result: Result }) {
  const project = useProject((current) => current)
  const { walking } = project.study
  const isIn = (routes: RouteChoice, inFeed: boolean) => (routes === 'all' ? inFeed ? feedsIn(project).length > 0 : Object.keys(project.transitRoutes).length > 0 : routes.some((key) => !!feedKey(key) === inFeed))
  const isWalked = !!streetsOf(result) || (result.kind === 'stops' && !!result.output?.waits)
  return (
    <Section title="Method">
      {result.kind === 'coverage' && (
        <>
          <Together stop time={result.inputs.time} />
          <Value label="Counted once">Places near several transit routes</Value>
          <Value label="Groups">Whole census areas</Value>
        </>
      )}
      {result.kind === 'frequency' && (
        <>
          <Together time={result.inputs.time} />
          <Value label="Same street">Within 90 ft, buses with buses</Value>
        </>
      )}
      {result.kind === 'areaProfile' && (
        <>
          <Value label="Percentages">Whole census areas</Value>
          <Value label="Income">Median of all households inside</Value>
        </>
      )}
      {result.kind === 'reach' && result.inputs.transit && (
        <>
          <Value label="Trip">Walk, wait, ride, walk</Value>
          {isIn(result.inputs.transit.routes, true) && <Value label="Rides, feeds">Every trip in the timetable</Value>}
          {isIn(result.inputs.transit.routes, false) && <Value label="Rides, drawn">Trips at even intervals</Value>}
          <Value label="Leaving">Every 2 minutes of the period</Value>
          <Value label="Travel time">Median of those</Value>
          <Value label="Walk to a stop">½ mi at most</Value>
          <Value label="Walk from a stop">¼ mi at most</Value>
          <Value label="Transfers">2 at most</Value>
        </>
      )}
      {result.kind === 'equity' && (
        <>
          <Value label="Residents">Near a stop, by their group</Value>
          <Value label="Minority">All but White, not Hispanic</Value>
          <Value label="Low-income">{LOW_INCOME[project.study.lowIncome]}</Value>
          <Value label="Weekly trips">5 weekdays, a Saturday, a Sunday</Value>
          <Value label="Counted once">Trips with several stops nearby</Value>
          {result.output?.before && <Value label="Lost and gained">All transit routes together</Value>}
          {result.output?.before && <Value label="Ratio">Below 1, the group does worse</Value>}
        </>
      )}
      {result.kind === 'demand' && (
        <>
          <Value label="Demand">Adjusted residents + 2 × jobs</Value>
          <Riders ratios={result.output!.ratios} />
          <Value label="Hexagon">{`${HEXAGON_ACRES} acres, water and parks included`}</Value>
          {SUPPORTED.map(({ every, homes, jobs }) => <Value key={every} label={`Every ${every} min`}>{`${homes} households or ${jobs} jobs`}</Value>)}
          {result.inputs.without && <Together stop time={result.inputs.without.time} />}
          {result.inputs.without?.under && <Value label="Underserved">Comes less often than supported</Value>}
        </>
      )}
      {result.kind === 'routeScores' && (
        <>
          <Value label="Score">Demand an average rider can reach</Value>
          <Value label="Same for all">{`Every ${EVEN.every} min, ${EVEN.mph} mph`}</Value>
          <Value label="Supported frequency">Average near its stops</Value>
          <Value label="Walk and wait">Each minute counts 5% less</Value>
          <Value label="Transfers">Not counted</Value>
          <Value label="Demand">Adjusted residents + 2 × jobs</Value>
        </>
      )}
      {result.kind === 'times' && (
        <>
          <Value label="Trip">Walk, wait, ride, walk</Value>
          <Value label="Leaving">{`Every ${result.inputs.measure === 'jobs' ? 5 : 2} minutes of the period`}</Value>
          <Value label="Travel time">Median of those</Value>
          <Value label="Walk to a stop">½ mi at most</Value>
          <Value label="Walk from a stop">{result.inputs.measure === 'jobs' ? '¼ mi at most' : '½ mi at most'}</Value>
          <Value label="Transfers">2 at most</Value>
          <Row label="Walking"><button type="button" className="link" onClick={openSettings}>{`${showNumber(walking.speedMph)} mph`}</button></Row>
        </>
      )}
      {result.kind === 'cost' && (
        <>
          {isIn(result.inputs.routes, false) && <Value label="Vehicles, drawn">{VEHICLES.drawn}</Value>}
          {isIn(result.inputs.routes, true) && <Value label="Vehicles, feeds">{VEHICLES.feed}</Value>}
        </>
      )}
      {result.kind === 'ridership' && (
        <>
          <Value label="Elasticity, trips">{between(RESPONSE)}</Value>
          <Value label="Elasticity, demand nearby">{between(RESPONSE)}</Value>
          <Value label="Elasticity, minutes per mile">{between(RIDE)}</Value>
          <Value label="New transit routes">Riders per hour of similar ones</Value>
          <Value label="Similar">Demand per acre and trips</Value>
          <Value label="Compared with">8 at most</Value>
          <Value label="Fewer than 8">Range 10% to 40% wider</Value>
          <Value label="Together">Differences partly cancel out</Value>
          <Value label="Demand">Adjusted residents + 2 × jobs</Value>
        </>
      )}
      {result.kind === 'stops' && (
        <>
          <Value label="Frequency">Best of the day, one direction</Value>
          <Value label="Combined">The one with fewer trips</Value>
          {result.output?.waits && (
            <>
              <Value label="Transfers">Up to 660 ft apart</Value>
              <Value label="Shortest transfer">2 min or the walk</Value>
              <Value label="Longest wait">2 hours</Value>
              {isIn(result.inputs.routes, false) && <Value label="Drawn transit routes">No clock times</Value>}
            </>
          )}
        </>
      )}
      {isWalked && (
        <Row label="Walking">
          <button type="button" className="link" onClick={openSettings}>{`${showNumber(walking.speedMph)} mph`}</button>
        </Row>
      )}
    </Section>
  )
}

/** How the trips of several transit routes become one frequency. */
const Together = ({ time, stop }: { time: string | undefined; stop?: boolean }) => (
  <>
    <Value label="Frequency">{`${time ?? 'Best of the day'}, one direction`}</Value>
    <Value label={stop ? 'Shared stops' : 'Shared streets'}>Trips the same way added up</Value>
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
  const isAhead = !!futureOf(project, own)
  const margin = residents && residents.value !== null ? residents.margin : undefined
  return (
    <Dialog title={result ? 'Method' : 'Sources'} onClose={close}>
      <div className="sources">
        {result?.output && <MethodSection result={result} />}
        {(!result || hasPeople(result)) && <><Section title="Residents">
          <Row label="Source"><Link {...SOURCES.residents} /></Row>
          <Value label="Years">{`${year - 4}–${year}`}</Value>
          <Value label="Areas">{countOf(residents, labelOf(LEVELS, level).toLowerCase())}</Value>
          {!(result && BY_BLOCK.includes(result.kind)) && (
            <Row label="Partly inside">
              <button type="button" className="link" onClick={openSettings}>{labelOf(PARTIAL, partial)}</button>
            </Row>
          )}
          {!isAhead && <Value label="Margin of error">{margin ? `± ${whole(margin)}, 90% confidence` : '90% confidence'}</Value>}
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
    </Dialog>
  )
}
