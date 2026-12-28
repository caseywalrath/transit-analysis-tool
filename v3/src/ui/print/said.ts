// What a page says about how its figures came about: what the result is about, each setting that is not as usual, and the sources.
import { hasPeople, ON_THE_PAGE, peaksOf, questionOf } from '../../analyses/index.ts'
import { farOf } from '../../analyses/stopShades.ts'
import { placeFtOf } from '../../project/transfers.ts'
import { openedFeed, routeShown, routesMeant, stopShown } from '../../feeds.ts'
import { deadheadText, dollars, exactly, layoverText, whole } from '../../format.ts'
import { creditsOf, surveysText, yearsText } from '../../legend.ts'
import { ASSUMPTIONS, assumed, assume, GROUPS, type AssumptionGroupId } from '../../project/assumptions.ts'
import { asAnswered } from '../../project/asAnswered.ts'
import { defaultStudy } from '../../project/create.ts'
import { USUAL_ADA } from '../../engines/serviceHours.ts'
import { HEXAGON_ACRES } from '../../engines/hexagons.ts'
import { GROUP_NAMES, limitText, LOW_INCOME, policyOf, RULE_NAMES, setPolicy } from '../../project/equity.ts'
import { linkedSide } from '../../project/costing.ts'
import { futureOf } from '../../project/forecast.ts'
import { kindOfMode, nearOf } from '../../project/near.ts'
import { hasTrips, PAYS, payOf, ridesFor, SHOWS, sideOf, sizedOf, splitOf, tripsIn, USUAL_MINUTES } from '../../project/flows.ts'
import { serviceFor } from '../../project/microtransit.ts'
import { overOf, periodsShown, shownText } from '../../project/overTime.ts'
import { agencyOf, setAgency, yearOf as countedTo } from '../../project/paratransit.ts'
import { feedsIn, hasTwoNetworks, networkMeant, routesOf } from '../../project/routes.ts'
import type { SettingsId } from '../../project/settings.ts'
import { travelLabel } from '../../project/travelshed.ts'
import type { AnalysisKind, DayType, FutureYear, Id, NearRule, Project, ReachByTransit, Result, RoutesChosen, Study } from '../../project/types.ts'
import { yearOf } from '../../resultNames.ts'
import { SOURCES } from '../../sources.ts'
import { costFrom } from '../costWords.ts'
import { showNumber } from '../controls/number.ts'
import { DAY_NAMES } from '../days.ts'
import { ADA_BASIS } from '../details/ada.ts'
import { AROUND, assumedText, bufferTexts, LEVELS, PARTIAL, ruleText, TRACT_RATE } from '../details/words.ts'
import { LINES } from '../results/flowWords.ts'
import { agencySaid } from '../results/paratransitRows.ts'
import { period, serviceSaid, short } from '../results/zoneWords.ts'
import { METRICS, TARGET } from '../../project/serviceLevels.ts'
import { dateText } from '../warnings.ts'

export type Said = readonly [label: string, value: string]
const MOST_NAMES = 8
const listed = (names: readonly string[]) => `${names.slice(0, MOST_NAMES).join(', ')}${names.length > MOST_NAMES ? ` +${names.length - MOST_NAMES}` : ''}`

const nameOf = (project: Project, key: string): string => {
  const route = routeShown(project, key)
  return route ? route.number || route.name : project.features[key]?.name ?? stopShown(project, key)?.name ?? ''
}
const names = (project: Project, keys: readonly string[]) => listed(keys.map((key) => nameOf(project, key)).filter(Boolean))

/** What a result is about, from its inputs. */
export function askedOf(project: Project, of: Result): Said[] {
  const result = asAnswered(of)
  const { study } = project
  const said: Said[] = []
  const add = (label: string, value: string | false | undefined) => { if (value) said.push([label, value]) }
  const day = (own: DayType | undefined) => add('Day', DAY_NAMES[own ?? study.day])
  const time = (own: string | undefined) => {
    const at = study.dayParts.findIndex(({ name }) => name === own)
    add('Time', at < 0 ? 'Best of the day' : `${own}, ${period(study.dayParts[at]!.from, study.dayParts[at + 1]?.from ?? 1440)}`)
  }
  const routes = (chosen: RoutesChosen, isAlwaysBoth = false) => {
    const meant = networkMeant(project, isAlwaysBoth ? 'compare' : chosen.network)
    if (hasTwoNetworks(project)) add('Network', meant === 'compare' ? 'Existing and proposed' : meant === 'existing' ? 'Existing' : 'Proposed')
    add('Transit routes', chosen.routes === 'all' ? 'All' : names(project, chosen.routes))
  }
  const transit = (own: ReachByTransit, label: string) => { routes(own); day(own.day); add(label, period(own.from, own.to)) }
  const area = ({ areaId, around, buffers }: { areaId?: Id; around?: Id[]; buffers?: true }, none?: string) => {
    add('Area', around ? `${buffers ? 'Buffers of' : '1 mi around'} ${names(project, around)}` : project.features[areaId ?? '']?.name ?? none)
    if (around && buffers) add('Buffer distance', bufferTexts(project, around).join(', '))
  }
  const near = (label: string, rule: NearRule) => add(label, ruleText(rule))
  const kinds = (chosen: RoutesChosen, own: Partial<Record<'bus' | 'rail', NearRule>> = {}) => {
    const used = new Set(routesMeant(project, chosen).map(({ mode }) => kindOfMode(mode)))
    if (used.has('bus')) near('Near bus stops', own.bus ?? study.near.bus)
    if (used.has('rail')) near('Near rail stations', own.rail ?? study.near.rail)
  }
  const tractRate = (of: string) => add(of, study.census.level === 'blockGroup' && TRACT_RATE)
  switch (result.kind) {
    case 'adaArea': case 'paratransit': {
      const { inputs } = result
      routes(inputs)
      const isCost = result.kind === 'paratransit' ? result.shows === 'cost' : !!result.estimate
      add('Distance', `${inputs.miles ?? agencyOf(study).miles} mi`)
      if (result.kind === 'adaArea') add('Compared with', inputs.wasMiles !== undefined && `${inputs.wasMiles} mi`)
      if (isCost) for (const { label, text } of agencySaid(study)) add(label, text)
      add('Basis', ADA_BASIS[inputs.basis ?? 'peak'])
      if (!inputs.basis) add('Peaks', peaksOf(study).map(({ from, to }) => period(from, to)).join(', '))
      add('Filled gaps', `Up to ${inputs.gapSqMi ?? USUAL_ADA.gapSqMi} sq mi`)
      area(inputs)
      add('Out-of-service gap', `${inputs.breakMin ?? USUAL_ADA.breakMin} min, between trips`)
      tractRate('Disability, difficulty walking')
      if (isCost) {
        const { growth, keepsRiders } = result.inputs
        add('Growth', !!growth && `${growth}% per year to ${countedTo(result.inputs, study)}`)
        add('Current riders', !!keepsRiders && 'Kept')
      }
      break
    }
    case 'microtransit': case 'commingling': {
      const { inputs, estimate } = result
      add(result.kind === 'commingling' ? 'Zone' : 'Zones', names(project, inputs.zones))
      // Once for zones that share it.
      const services = new Map<string, Id[]>()
      for (const id of inputs.zones) { const own = JSON.stringify(serviceSaid(project, serviceFor(project, id, inputs))); services.set(own, [...(services.get(own) ?? []), id]) }
      for (const [text, zones] of services) {
        const own = JSON.parse(text) as Said[]
        if (services.size > 1) add(names(project, zones), own.map(([label, value]) => `${label}: ${value}`).join(', '))
        else for (const [label, value] of own) add(label, value)
      }
      if (result.kind === 'commingling') {
        const { trips } = agencyOf(study)
        const count = result.inputs.adaTrips ?? result.output?.estimated
        add('Weekday ADA trips in zone', count != null && `${showNumber(Math.round(count * 10) / 10)}${result.inputs.adaTrips === undefined ? `, estimated from ${whole(trips ?? 0)} per year` : ''}`)
        add('Growth', result.inputs.adaTrips === undefined && !!result.inputs.growth && `${result.inputs.growth}% per year to ${countedTo(result.inputs, study)}`)
        add('Paratransit', result.estimate && `${showNumber(result.estimate.adaPerRevenueHour)} trips/rev hr, $${showNumber(result.estimate.adaRate)} per hour`)
        add('Distance in use', result.inputs.adaTrips === undefined && `${showNumber(agencyOf(study).miles)} mi`)
      }
      const { weekday, saturday, sunday } = estimate?.days ?? study.cost.days
      add('Days per year', `${weekday}, ${saturday}, ${sunday}`)
      break
    }
    case 'areaProfile': {
      const { ids, near: own, whole } = result.inputs
      add('Around', names(project, ids))
      add('Within', bufferTexts(project, ids, own).join(', '))
      add('From', !!whole && 'Whole line')
      const over = overOf(result)
      const shown = over && periodsShown(result, over)
      if (over && shown) {
        add('Period', shownText(shown))
        add('Dollars', `Of ${over.periods.at(-1)}`)
        add('Unclear', 'Change within the margin of error')
      }
      tractRate('Disability, difficulty walking')
      break
    }
    case 'coverage': { const { inputs } = result; routes(inputs); area(inputs); day(inputs.day); time(inputs.time); kinds(inputs, inputs.near); break }
    case 'reach': {
      const { ids, transit: own } = result.inputs
      add('From', names(project, ids))
      add('Travel', travelLabel(result.inputs))
      if (own) transit(own, 'Leaving')
      break
    }
    case 'equity': routes(result.inputs); kinds(result.inputs); add('Low-income', LOW_INCOME[study.lowIncome]); if (networkMeant(project, result.inputs.network) === 'compare') add('Limit', limitText(policyOf(study).limit)); add('Shown on map', !!result.only && `${GROUP_NAMES[result.only]} at or above average`); break
    case 'demand': {
      const { without, ...inputs } = result.inputs
      area(inputs, AROUND)
      if (!without) break
      add('Service filter', without.under ? 'Underserved' : 'Not near transit')
      routes(without)
      add('Frequency', !!without.frequentMin && `Every ${without.frequentMin} min or better`)
      day(without.day)
      time(without.time)
      kinds(without)
      break
    }
    case 'flows': {
      const { show, between = [], split: _, minutes = USUAL_MINUTES, ...inputs } = result.inputs
      const parts = splitOf(result.inputs)
      add('Commutes', SHOWS[show === 'connections' ? show : sideOf(result)])
      add(between.length > 1 ? 'Locations' : 'Location', names(project, show === 'connections' ? between.filter((id) => !parts.includes(id)) : inputs.areaId ? [inputs.areaId] : []))
      if (show === 'connections') add('Each city in', names(project, parts))
      add('Pay', PAYS[payOf(result)])
      const sized = sizedOf(result)
      if (sized && sized !== 'change') add('Transit', LINES[sized])
      const trips = tripsIn(result.output)
      if (!hasTrips(result.inputs) || (result.output && !trips)) break
      add('Travel time limit', `${trips?.minutes ?? minutes} min`)
      transit(ridesFor(inputs), 'Leaving')
      break
    }
    case 'routeReach': { const { inputs } = result; routes(inputs); add('Lines', names(project, inputs.lines ?? [])); add('Within', `${inputs.minutes} min`); day(inputs.day); break }
    case 'times': {
      const { measure, ids, minutes, transit: own, ...inputs } = result.inputs
      if (measure === 'between') add('Between', names(project, ids))
      else area(inputs, AROUND)
      if (measure === 'to') add('To', names(project, ids))
      if (measure === 'jobs') add('Travel time limit', `${minutes} min`)
      transit(own, measure === 'to' ? 'Arriving' : 'Leaving')
      break
    }
    case 'frequency': {
      const { metric = 'frequency', target = TARGET } = result.inputs
      routes(result.inputs)
      if (metric !== 'frequency') add('Measure', METRICS[metric])
      if (metric !== 'days') day(result.inputs.day)
      if (metric === 'frequency' || metric === 'standard') time(result.inputs.time)
      if (metric === 'standard') add('Target', `Every ${target} min or better`)
      if (result.inputs.lines?.length) { add('Corridors', names(project, result.inputs.lines)); break }
      area(result.inputs)
      if (result.inputs.people) kinds(result.inputs)
      break
    }
    case 'cost': {
      const { perHour, hours, days } = study.cost
      routes(result.inputs)
      add('Cost from', costFrom(project, of) ?? '')
      add('Rate', `${dollars(perHour)} per ${hours} hour`)
      // Only where it differs from the others.
      for (const { key, number, name } of routesMeant(project, result.inputs)) { const own = project.transitRoutes[key]?.costPerHour; add(`Rate, ${number || name}`, own !== undefined && own !== perHour && dollars(own)) }
      add('Layover', layoverText(study.cost))
      add('Days per year', `${days.weekday}, ${days.saturday}, ${days.sunday}`)
      break
    }
    case 'ridership': routes({ routes: result.inputs.routes }, true); kinds({ routes: result.inputs.routes, network: 'compare' }); add('Left out of similar', names(project, result.inputs.without ?? [])); break
    case 'stops': { const { inputs } = result; routes(inputs); add('Stops', names(project, inputs.stops ?? [])); if (inputs.show) add('Show', 'Transfers'); day(inputs.day); if (inputs.show) add('Transfer place', `Stops within ${placeFtOf(inputs)} ft`); else { add('Near threshold', `${inputs.closeFt} ft`); add('Far threshold', `${farOf(inputs)} ft`) } break }
  }
  add('Residents and jobs', yearOf(project, result)?.toString())
  return said
}

interface Row { label: string; value: string; /** Makes it usual again. */ reset: (study: Study, usual: Study) => void; /** For what the question leaves out. */ onPage?: readonly AnalysisKind[]; /** A page of this one says it anyway. */ saidBy?: readonly AnalysisKind[] }
/** Every setting of the project, as it is now. */
function rowsOf(study: Study): Row[] {
  const { walking, census, near, cost, dayParts } = study
  const { limit, major } = policyOf(study)
  const percent = (value: number) => exactly('percent', value)
  const pageOf = (id: SettingsId) => (Object.keys(ON_THE_PAGE) as AnalysisKind[]).filter((kind) => ON_THE_PAGE[kind]!.includes(id))
  const policy = (change: Parameters<typeof setPolicy>[1]) => (draft: Study) => setPolicy({ study: draft }, change)
  const usualPolicy = policyOf({})
  return [
    ...([['point', 'Near points'], ['bus', 'Near bus stops'], ['rail', 'Near rail stations']] as const).map(([kind, label]): Row => ({ label, value: ruleText(near[kind]), reset: (draft, usual) => { draft.near[kind] = usual.near[kind] } })),
    ...([['speedMph', 'Walking', 'mph'], ['majorCrossingSec', 'Major crossing', 'sec'], ['minorCrossingSec', 'Minor crossing', 'sec']] as const).map(([id, label, unit]): Row => ({ label, value: `${walking[id]} ${unit}`, reset: (draft, usual) => { draft.walking[id] = usual.walking[id] } })),
    { label: 'Closed streets', value: String(walking.closedStreets.length), reset: (draft) => { draft.walking.closedStreets = [] } },
    ...dayParts.map(({ name, from }, i): Row => ({ label: name, value: `From ${short(from)}`, reset: (draft, usual) => { draft.dayParts[i]!.from = usual.dayParts[i]!.from } })),
    { label: 'Census areas', value: LEVELS.find(({ value }) => value === census.level)!.label, reset: (draft, usual) => { draft.census.level = usual.census.level } },
    { label: 'Census year', value: String(census.year), reset: (draft, usual) => { draft.census.year = usual.census.year } },
    { label: 'Apportion by', value: PARTIAL.find(({ value }) => value === census.partial)!.label, reset: (draft, usual) => { draft.census.partial = usual.census.partial } },
    { label: 'Rate', value: `${dollars(cost.perHour)} per hour`, reset: (draft, usual) => { draft.cost.perHour = usual.cost.perHour } },
    { label: 'Rate covers', value: cost.hours === 'platform' ? 'Platform hours' : 'Revenue hours', reset: (draft, usual) => { draft.cost.hours = usual.cost.hours } },
    ...(cost.hours === 'platform' ? [{ label: 'Deadhead', value: deadheadText(cost), reset: (draft: Study, usual: Study) => { draft.cost.deadheadPercent = usual.cost.deadheadPercent } }] : []),
    { label: 'Layover', value: layoverText(cost), reset: (draft, usual) => { draft.cost.layover = usual.cost.layover } },
    { label: 'Spare ratio', value: percent(cost.sparePercent), onPage: ['cost'], reset: (draft, usual) => { draft.cost.sparePercent = usual.cost.sparePercent } },
    ...([['weekday', 'Weekdays'], ['saturday', 'Saturdays'], ['sunday', 'Sundays']] as const).map(([day, label]): Row => ({ label, value: `${cost.days[day]} per year`, saidBy: ['microtransit', 'commingling'], reset: (draft, usual) => { draft.cost.days[day] = usual.cost.days[day] } })),
    { label: 'Low-income', value: LOW_INCOME[study.lowIncome], onPage: pageOf('equity'), reset: (draft, usual) => { draft.lowIncome = usual.lowIncome } },
    { label: 'Limit', value: limitText(limit), onPage: pageOf('equity'), reset: policy((own) => { own.limit = { ...usualPolicy.limit } }) },
    ...(['miles', 'hours', 'span'] as const).map((rule): Row => ({ label: `Major change, ${RULE_NAMES[rule].toLowerCase()}`, value: major[rule] === null ? 'None' : percent(major[rule]), onPage: pageOf('major'), reset: policy((own) => { own.major[rule] = usualPolicy.major[rule] }) })),
    { label: 'Major change, whole transit route', value: major.whole ? 'Yes' : 'No', onPage: pageOf('major'), reset: policy((own) => { own.major.whole = usualPolicy.major.whole }) },
    ...agencySaid(study).map(({ name, label, text }): Row => ({ label: `Paratransit, ${label.toLowerCase()}`, value: text, saidBy: ['paratransit', 'commingling'], onPage: ['adaArea'], reset: (draft) => setAgency({ study: draft }, name, null) })),
    ...(Object.keys(GROUPS) as AssumptionGroupId[]).flatMap((group) => GROUPS[group].rows.map((row): Row => ({
      label: group === 'riding' ? row.label : `${GROUPS[group].title}, ${row.label.toLowerCase()}`, value: assumedText(study, group, row), ...((group === 'elasticity' || group === 'paratransitDemand' || row.ids.includes('savedLow')) && { onPage: pageOf(group) }), ...(row.ids.includes('vehicleAllowance') && { onPage: pageOf(group) }),
      reset: (draft) => { for (const id of row.ids) if (assumed(draft, id) !== ASSUMPTIONS[id].usual) assume({ study: draft }, id, ASSUMPTIONS[id].usual) },
    }))),
  ]
}
/** Of what a result is asked, those in its folded settings. */
const FOLDED: Partial<Record<AnalysisKind, readonly string[]>> = {
  microtransit: ['Rate per hour', 'Minimum vehicles'], commingling: ['Rate per hour', 'Minimum vehicles'], adaArea: ['Basis', 'Filled gaps', 'Area', 'Growth'], paratransit: ['Basis', 'Filled gaps', 'Area', 'Growth'], areaProfile: ['Within', 'From'], coverage: ['Day', 'Time', 'Near bus stops', 'Near rail stations'], reach: ['Day', 'Leaving'], equity: ['Low-income', 'Limit'],
  demand: ['Frequency', 'Day', 'Time'], routeReach: ['Day'], times: ['Day', 'Leaving', 'Arriving'], flows: ['Day', 'Leaving'], frequency: ['Day', 'Time'], stops: ['Day', 'Near threshold'],
}
/** How large the places of a map are, where that is one of its settings. */
function cellsOf({ kind, inputs }: Result): string[] {
  if (kind !== 'demand' && (kind !== 'times' || inputs.measure === 'between')) return []
  const geography = inputs.geography ?? { kind: 'hex', acres: HEXAGON_ACRES }
  switch (geography.kind) {
    case 'hex': return [`${geography.acres} acres`]
    case 'census': return [geography.level === 'tract' ? 'Tracts' : 'Block groups']
    case 'walk': return [ruleText(geography.rule)]
    case 'custom': return []
  }
}
/** The settings of a result in a line, for when they are folded. */
export function settingsText(project: Project, result: Result): string {
  const said = new Map(askedOf(project, { ...result, said: undefined } as unknown as Result))
  const own = (FOLDED[result.kind] ?? []).flatMap((label) => {
    const value = said.get(label)
    // Which hours a part of the day has is in its field.
    return value ? [label === 'Time' ? value.split(',')[0]! : label === 'Near bus stops' ? `bus ${value}` : label === 'Near rail stations' ? `rail ${value}` : label === 'Filled gaps' ? `gaps ${value.toLowerCase()}` : label === 'Rate per hour' ? `${value} per hour` : label === 'Minimum vehicles' ? `at least ${value} vehicles` : value] : []
  })
  const year = yearOf(project, result)
  return [...cellsOf(result), ...own, ...(year ? [String(year)] : [])].join(', ')
}
/** Every setting that is not as usual, of those that a result goes by. Without a result, of all. */
export function adjustedFor(project: Project, result?: Result): Said[] {
  const usual = defaultStudy()
  const asked = result && JSON.stringify(questionOf(project, result))
  return rowsOf(project.study).flatMap(({ label, value, reset, onPage, saidBy }): Said[] => {
    if (result && saidBy?.includes(result.kind)) return []
    const study = structuredClone(project.study)
    reset(study, structuredClone(usual))
    // A share that an older project gave can be a hair from the usual one.
    if (JSON.stringify(study) === JSON.stringify(project.study) || rowsOf(study).some((row) => row.label === label && row.value === value)) return []
    const isUsed = !result || onPage?.includes(result.kind) || JSON.stringify(questionOf({ ...project, study }, result)) !== asked
    return isUsed ? [[label, value]] : []
  })
}

/** The dates of the feeds that some transit routes are from. */
export const timetables = (project: Project, layerIds: ReadonlySet<Id>, day: DayType): string[] =>
  feedsIn(project).filter((layer) => layerIds.has(layer.id) && openedFeed(layer)).map(({ id, name, source: { dates } }) => [name, linkedSide(project, id) ? 'costing tool' : dates[day] && dateText(dates[day])].filter(Boolean).join(', '))
/** Where the figures of some results come from, with their years. */
export function sourcesOf(project: Project, results: readonly Result[]): string[] {
  const { residents, jobs, streetsFrom } = creditsOf(project, results)
  const found = [
    ...(residents.length ? [`${SOURCES.residents.name} ${surveysText(residents)}`] : []),
    ...(jobs.length ? [`${SOURCES.jobs.name} ${yearsText(jobs)}`] : []),
    ...(streetsFrom ? [streetsFrom === 'overture' ? `${SOURCES.openStreetMap.name}, ${SOURCES.overture.name}` : SOURCES.openStreetMap.name] : []),
  ]
  for (const result of results) {
    const { inputs } = result
    const future = hasPeople(result) && !('overTime' in inputs && inputs.overTime) && futureOf(project, (inputs as { future?: FutureYear | null }).future)
    if (future && project.layers[future.layerId]) found.push(project.layers[future.layerId]!.name)
    const about = result.kind === 'reach' || result.kind === 'times' || result.kind === 'flows' ? result.inputs.transit : result.kind === 'demand' ? result.inputs.without : inputs
    // ADA trips are estimated from the ADA area of today.
    const isShared = result.kind === 'commingling' && result.inputs.adaTrips === undefined
    const chosen = isShared ? { routes: 'all' as const, network: 'existing' as const } : routesOf(result)
    if (!chosen) continue
    const meant = [...routesMeant(project, result.kind === 'ridership' ? { ...chosen, network: 'compare' } : chosen), ...(result.kind === 'paratransit' ? routesMeant(project, { routes: 'all', network: 'existing' }) : [])]
    const layers = new Set(meant.flatMap(({ key }) => { const cut = key.indexOf('/'); return cut > 0 ? [key.slice(0, cut)] : [] }))
    found.push(...timetables(project, layers, isShared || result.kind === 'adaArea' || result.kind === 'paratransit' ? 'weekday' : (about as { day?: DayType } | undefined)?.day ?? project.study.day))
  }
  return [...new Set(found)]
}
