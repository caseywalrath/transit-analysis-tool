// The saved project. One plain, immutable object that every screen, analysis, export and undo reads.
// Change it only through edit() in store.ts.

import type { AssumptionId } from './assumptions.ts'
import type { LinkBasis, LinkCost, LinkFigures, LinkSide, Named, PublishedRoute } from './costingRecord.ts'
import type { Geography, ProfileGeography, Zone } from './geography.ts'
import type { PlaceKind } from './places.ts'
import type { ClassMethod } from '../engines/classBreaks.ts'
import type { CostSettings as CostRates } from '../engines/cost.ts'
import type { Filter } from '../engines/gpkgFilter.ts'
import type { JobCount, Pay } from '../engines/flows.ts'
import type { Forecast } from '../engines/forecast.ts'
import type { TripPattern, ZoneDays, ZoneFigures, ZoneHours } from '../engines/microtransit.ts'
import type { ParatransitCase } from '../engines/paratransit.ts'
import type { Counts, Figure } from '../engines/people.ts'
import type { LngLat } from '../engines/paths.ts'
import type { Profile } from '../engines/profile.ts'
import type { Ranks } from '../engines/ranks.ts'
import type { MajorChange } from '../engines/routePairs.ts'
import type { Band, DayType, Schedule } from '../engines/schedule.ts'
import type { RunsByDay } from '../engines/serviceHours.ts'
import type { AllDay } from '../engines/sharedStreets.ts'
import type { EquityLimit, EquitySums } from '../engines/serviceEquity.ts'
import type { Standard } from '../engines/standards.ts'

export type { Band, DayType, LngLat, Schedule }
/** Random and permanent. Never a position in a list, never reused. */
export type Id = string
/** Minutes after midnight. May pass 1440 for service that runs into the next day. */
export type Minutes = number

export interface Project {
  format: 'transit-analysis'
  version: 26
  id: Id
  name: string
  study: Study
  features: Record<Id, Feature>
  transitRoutes: Record<Id, TransitRoute>
  groups: Record<Id, Group>
  layers: Record<Id, Layer>
  results: Record<Id, Result>
  /** Every listed thing, first in the list and on top of the map first. */
  order: Id[]
  /** Feeds and other large files. Their contents are stored apart. */
  files: Record<Id, FileRef>
  /** Of the last GTFS export. */
  feedDetails?: FeedDetails
  /** What the costing tool said about its two trip profiles that this is about, when it was last asked. */
  costing?: CostingPair
}
/** A project here is about one pair: a baseline and a proposal. See docs/costing-link.md. */
export interface CostingPair {
  /** Of the record that both apps share. */
  linkId: Id
  /** The project there. */
  project: Named
  /** Chosen though both sides have blocks. */
  costFrom?: 'estimate'
  cost: LinkCost | null
  /** Null where there is none, or where its layer was deleted. */
  existing: LinkedSide | null
  proposed: LinkedSide | null
}
export interface LinkedSide extends LinkSide {
  /** Its feed. Null until one of its transit routes can be drawn. */
  layerId: Id | null
  figures: Record<LinkBasis, LinkFigures | null>
  routes: LinkedRoute[]
}
export type LinkedRoute = Omit<PublishedRoute, 'patterns'>
/** Whose a feed is, and its first and last day, as YYYY-MM-DD. */
export interface FeedDetails { name: string; url: string; timezone: string; start: string; end: string }

/** How something is drawn. A missing value means the default for its kind. */
export interface Look {
  color?: string
  /** Of a polygon, only its outline. */
  opacity?: number
  /** The opacity of a polygon's inside. */
  fill?: number
  /** Line width, or the outline of a polygon. */
  width?: number
  dash?: 'dashed' | 'dotted'
  icon?: string
  /** Point or text size. */
  size?: number
  /** Of text that grows and shrinks with the map: the zoom at which it has its size. */
  atZoom?: number
}

interface HasLegend {
  /** Shows its legend whatever is selected. */
  keepsLegend?: boolean
}
interface Listed {
  locked?: boolean
  unselectable?: boolean
  id: Id
  name: string
  hidden?: boolean
}
interface Drawn extends Listed {
  groupId?: Id
  look?: Look
  notes?: string
}

export interface PointFeature extends Drawn {
  type: 'point'
  at: LngLat
  role: 'stop' | null
  stopCode?: string
  /** Its own distance. Otherwise the study's is used. */
  near?: NearRule
  riders?: Riders
}
export interface LineFeature extends Drawn {
  type: 'line'
  path: LngLat[]
  /** A walking connection the street map is missing. */
  walkLink?: boolean
  /** Its own distance, as a point has. Of no use while a transit route follows it. */
  near?: NearRule
}
/** A line that follows streets or bends for at least one leg. The app calls it a line too. */
export interface RouteFeature extends Drawn {
  type: 'route'
  path: LngLat[]
  /** The points that were clicked, as positions in `path`. Always holds the first and the last. The legs between them follow streets. */
  waypoints: number[]
  /** Legs that do not follow streets. Leg 0 joins the first two waypoints. */
  straight?: number[]
  /** Legs that are drawn straight until the streets between their ends are known. */
  pending?: number[]
  /** Legs that are curves instead, and by how much: see `src/engines/arcs.ts`. */
  bends?: { leg: number; bend: number }[]
  near?: NearRule
}
export interface PolygonFeature extends Drawn {
  studyArea?: true
  boundaryHidden?: true
  /** It is a microtransit zone, which runs like this in every result about it. */
  zone?: ZoneService
  type: 'polygon'
  /** One or more areas. Each is its outer ring, then any holes. Rings end where they start. */
  parts: LngLat[][][]
  /** Sides that are curves, from one position in a ring to another. */
  bends?: { part: number; ring: number; from: number; to: number; bend: number }[]
}
export interface TextFeature extends Drawn {
  type: 'text'
  at: LngLat
  text: string
  /** How wide its lines may get, in pixels. Otherwise in proportion to its size. */
  width?: number
}
export type Feature = PointFeature | LineFeature | RouteFeature | PolygonFeature | TextFeature
export type FeatureType = Feature['type']

/** Average boardings on a type of day. */
export type Riders = Partial<Record<DayType, number>>
/** A transit route: the id of a drawn one, or that of a feed's layer, a slash, and its id in the feed. */
export type RouteKey = string
/** A stop: the id of a point, or that of a feed's layer, a hash, and its id in the feed. */
export type StopKey = string

/** Whether federal rules ask for paratransit along a transit route. */
export type AdaStatus = 'required' | 'exempt'
export type Mode = 'bus' | 'brt' | 'lightRail' | 'streetcar' | 'subway' | 'commuterRail' | 'ferry' | 'gondola'

/** The thing riders use, as opposed to the lines it follows, which are drawings. */
export interface TransitRoute extends Listed {
  number: string
  mode: Mode
  color: string
  groupId?: Id
  look?: Pick<Look, 'width' | 'opacity' | 'dash'>
  notes?: string
  /** One if it runs one way, such as around a loop, otherwise two. */
  directions: Direction[]
  schedule: Schedule
  speedMph: number
  /** Only when it differs from the project's rate. */
  costPerHour?: number
  riders?: Riders
  /** The class it is in, when someone chose it. */
  standard?: Id
  /** Only when it differs from what is usual for its mode. */
  ada?: AdaStatus
  /** The transit routes of feeds that this one stands in for, alone or with others, in the networks it is in. A copy has its original first. */
  replaces?: RouteKey[]
  /** Of a copy from the costing tool: how it was, so that what was changed here can be sent there. */
  copied?: Copied
  /** Otherwise the proposed one. */
  network?: 'existing' | 'both'
}
export interface Copied {
  /** A fingerprint of all that the costing tool does not take from here, such as the schedule. */
  rest: string
  /** Its patterns: their ids there, a fingerprint of the drawing, and the stops in order. */
  patterns: Record<Id, { ids: string[]; line: string; stops: Id[] }>
  /** Those stops, by their points. `records` are what each stands for there. */
  stops: Record<Id, { id: string; name: string; at: LngLat; records?: string[] }>
}
export interface Direction {
  id: 0 | 1
  /** Only when it was renamed. Otherwise it is named by where the path goes. */
  name?: string
  /** At least one. */
  patterns: Pattern[]
}
export interface Pattern {
  id: Id
  name?: string
  /** One line or route feature can serve both directions: the second uses it reversed. */
  path: {
    featureId: Id
    reversed: boolean
    /** The first and last stop of a short turn, which runs along part of the path. */
    from?: Id
    to?: Id
  }
  /** Point features. Their order comes from the path. */
  stopIds: Id[]
  /** Only where it differs from the transit route's. */
  schedule?: Schedule
  runMinutes?: number
}
export interface Group extends Listed {}

/** What runs today, and what is planned. */
export type NetworkName = 'existing' | 'proposed'
/** The networks that a transit route is in. */
export type Membership = NetworkName | 'both'

/** Something from a file, drawn below everything else: reference shapes, too many or too plain to be features, or a transit feed. */
export interface Layer extends Listed, HasLegend {
  source: ShapesSource | FeedSource
  look?: LayerLook
  /** The shapes of which all of these are true are the ones that show. */
  filter?: Filter
}
export interface LayerLook extends Look { by?: ColorBy }
/** One color for each class of the values in a column. */
/** How values are put into classes. Without anything, by natural breaks at round numbers. */
export interface Classing {
  /** 'manual' is where someone said that they end. */
  method?: ClassMethod | 'manual' | undefined
  /** How many, unless there are fewer values or they were typed. */
  count?: number | undefined
}
export interface ColorBy extends Classing {
  column: string
  /** They have an order, so they get a palette. */
  numbers?: boolean
  /** Where the classes end, from the least value to the most. */
  edges?: number[]
  /** Or a class for each of these, as text. */
  values?: string[]
  /** Some shapes have yet other values. */
  more?: boolean
  /** The name of a palette. */
  ramp?: string
  reverse?: boolean
  /** In place of the palette's, one for each class. */
  colors?: string[]
}
export interface ShapesSource {
  kind: 'shapes'
  /** GeoJSON, whatever the original was. */
  fileId: Id
  has: ('point' | 'line' | 'polygon')[]
  /** The column that names each shape. */
  nameColumn?: string
  /** The columns with residents or jobs by year. */
  forecast?: Forecast
  /** What was asked of OpenStreetMap, to ask again. */
  from?: { places: PlaceKind; box: [west: number, south: number, east: number, north: number] }
  /** Its places that are not on the map, by what the list calls them, since a refresh brings other shapes. */
  hiddenPlaces?: string[]
}
/** One year of the forecast in a layer. */
export interface FutureYear { layerId: Id; year: number }
/** An agency's timetable. The file is the GTFS as it came. */
export interface FeedSource {
  kind: 'feed'
  fileId: Id
  /** The date, as YYYYMMDD, that stands for each type of day. Null when nothing runs on any. */
  dates: Record<DayType, string | null>
  /** Transit routes that are not on the map. They still count. */
  hiddenRouteIds?: string[]
  /** Otherwise all of it is in both. */
  network?: NetworkName
  /** The transit routes that are in others than the rest of the feed, or in none, as one that a proposal drops from a copy of the layer. */
  networks?: Record<string, Membership | 'none'>
  /** By their ids in the feed. */
  riders?: { routes: Record<string, Riders>; stops: Record<string, Riders> }
  /** The classes that someone chose, by transit route. */
  standards?: Record<string, Id>
  /** By transit route, only what differs from what is usual for its mode. */
  ada?: Record<string, AdaStatus>
  /** Which one it is in the public catalog, and the address of its terms. */
  from?: { id: string; license?: string }
}

export interface FileRef {
  id: Id
  name: string
  kind: 'gtfs' | 'geopackage' | 'data'
  bytes: number
}

/** One analysis: what was asked, and the last answer. */
export type Result = FlowsResult | AdaAreaResult | ParatransitResult | MicrotransitResult | ComminglingResult | AreaProfileResult | CoverageResult | ReachResult | EquityResult | DemandResult | RouteReachResult | TimesResult | FrequencyResult | CostResult | RidershipResult | StopsResult
export type AnalysisKind = Result['kind']
export type ResultOf<K extends AnalysisKind> = Extract<Result, { kind: K }>

interface Answered<Inputs, Output> extends Listed, HasLegend {
  /** Only what was chosen here. Everything else comes from the study. */
  inputs: Inputs
  /** Identifies everything the output was worked out from. A mismatch means that it is out of date. */
  inputsHash: string
  /** Null until it has been worked out once. */
  output: Output | null
  /** What the output was asked, since the inputs can be others by now. */
  said?: Said
  look?: ResultLook
}
export interface Said { basis?: 'all' | undefined; measure?: TimesMeasure; minutes?: number; under?: boolean }
export interface ResultLook extends Classing {
  /** Where classes end that were typed, from the least. */
  breaks?: number[] | undefined
  /** The name of a palette. */
  ramp?: string
  reverse?: boolean
  /** In place of the palette's, one for each class. */
  colors?: string[] | undefined
  opacity?: number
}
export type Parts = LngLat[][][]
/** In place of the study's year. Null is today. */
interface InYear { future?: FutureYear | null }
/** Two networks side by side, or the existing one. Without either, or where the project has only one, it is what is proposed. */
export type NetworkChoice = 'existing' | 'compare'
/** What about the same in the existing network, when two were compared. */
interface Compared<Output> { before?: Output }
/** Where the streets came from, and which points or paths had none close by and were measured in a straight line. */
interface Walked { streetsFrom: 'overture' | 'openStreetMap' | null; far: Id[] }
/** `time` is the name of a part of the study's day. Without one, a transit route is as frequent as in its best. */
interface AtTime { day?: DayType; time?: string }

export interface AreaProfileResult extends Answered<InYear & {
  /** Features, and transit routes by their keys. */
  ids: Id[]
  /** For all of them but polygons. Otherwise each has its own distance, or the study's. */
  near?: NearRule
  /** Around the whole length of transit routes, and not only their stops. */
  whole?: true
  /** At several times, and not only as the study's year has it. */
  overTime?: true
  /** What the map is divided into. Without it, the census areas that residents are counted by. */
  geography?: ProfileGeography
}, AreaProfile> {
  kind: 'areaProfile'
  /** The figure that colors the map. */
  shade: string
  /** Where the timeline is. Without it, at the last period. */
  period?: PeriodShown
}
/** What a map over time is of: one period, or what `change` it is between two. `from` is the first year of the one and `to` the last year of the other, so that
    a figure of five years and one of a single year go by the same. */
export interface PeriodShown { change?: true; from?: number; to?: number }
export interface AreaProfile extends Walked {
  /** Everywhere around any of them, each spot once. */
  total: Profile
  each: Record<Id, Profile>
  /** Of the total: which years they are from, and what is missing. */
  counts: Counts
  /** The census areas at least partly inside: the part inside, and the figures of the whole census area. */
  areas: { geoid: string; /** Of a polygon. */ name?: string; parts: Parts; values: Record<string, number | null> }[]
  /** Then the map is of its hexagons and there are no census areas. */
  over?: OverTime
}
/** An area at several times. */
export interface OverTime {
  /** The last year of each five-year survey, from the first, and the whole area in each. All dollars are those of the last. */
  periods: number[]
  totals: Profile[]
  jobs: { years: number[]; totals: Profile[] } | { value: null; problem: 'failed' | 'none' }
  grid: LngLat
  /** Where hexagons are not of the usual size. */
  cellAcres?: number
  /** The figures that hexagons have, in their order. */
  surveyed: string[]
  worked: string[]
  /** `cut` is the part inside. `survey` has the value and margin of error of each figure in turn, for each survey, and `jobs` the value of each year, for each figure. All are of the whole hexagon. */
  hexagons: { id: number; cut?: Parts; survey: (number | null)[][]; jobs: (number | null)[][] }[]
}

/** All are those of a network. */
export type RouteChoice = RouteKey[] | 'all'
export interface RoutesChosen { routes: RouteChoice; network?: NetworkChoice }
/** For what says little about two networks side by side. */
export interface RoutesOfOne { routes: RouteChoice; network?: 'existing' }

/** What the service of a place is judged by, and the least of a frequency target in minutes. Without either, it is the frequency. */
export type ServiceMetric = 'frequency' | AllDay | 'standard'
export interface ServiceMeasure { metric?: ServiceMetric; target?: number }
export interface CoverageResult extends Answered<InYear & AtTime & RoutesChosen & ServiceMeasure & {
  /** Omitted for unbounded coverage. */
  areaId?: Id
  near?: Partial<Record<'bus' | 'rail', NearRule>>
}, Coverage> { kind: 'coverage' }
export interface Coverage extends Walked, Compared<Coverage>, ServiceMeasure {
  /** What is drawn: near transit of each class of the measure, without what is near a better one. The best comes first: see `best` in project/serviceLevels.ts. For two networks, what changed instead. */
  parts: Parts[]
  /** The part of the area that is not near transit, which the map only shows alone. */
  outside?: Parts
  /** Who is in each part of what changed. */
  changed?: Counts[]
  /** Near transit of each class or a better one, so the last is near any. */
  near: Counts[]
  /** Of the whole area. Null without one. */
  whole: Counts | null
  /** Residents and households of some kinds, by their figures in the area profile, counted like the others. Empty when the survey has none. */
  groups: { id: string; near: number[]; whole: number | null }[]
  /** `alone` are the residents near no other of them. `every` is the average of both directions at the time asked about, and null when it does not run then. */
  routes: Record<RouteKey, { every: number | null; residents: Figure; jobs: Figure; alone: number | null }>
}

/** Without `basis` it is what weekday peak service requires, otherwise that of all service hours. The rest is saved only when it is not as usual: see engines/serviceHours.ts. */
/** The settings of a result about paratransit, which are the same in all of its views. */
export type AdaInputs = InYear & AdaGrowth & RoutesChosen & {
  basis?: 'all'
  /** On each side of a bus route, and around a rail station. That of today, when none is chosen. */
  miles?: number
  /** What the area is compared with: the same at this distance, or for two networks the existing one. */
  wasMiles?: number
  /** Gaps between corridors up to this size are filled. */
  gapSqMi?: number
  /** Minutes without a trip after which a transit route is out of service. */
  breakMin?: number
  /** The area is limited to it. */
  areaId?: Id
  /** For trips and costs: whoever rides today still does, outside the new area too. */
  keepsRiders?: true
}
/** The area itself. How many are in it, and what its trips come to, is another view of the same: see ParatransitResult. */
export interface AdaAreaResult extends Answered<AdaInputs, AdaArea> {
  kind: 'adaArea'
  /** From the answer and Settings, where two areas are compared and the trips were counted in the first. src/results.ts keeps it up to date. */
  estimate?: ShiftEstimate
}
/** Trips a year in what is gained, kept and lost, and what a piece of it is worked out with: all trips of today, and for each part of those who have difficulty walking today how many come for one that is gained. */
export interface ShiftEstimate { trips: [gained: number, kept: number, lost: number]; all: number; response: number }
export type AdaGroup = 'ambulatory' | 'disability' | 'over64'
export interface AdaArea extends Compared<AdaArea> {
  /** The distance that it is for. */
  miles?: number
  /** All that is required, with the gaps filled. Empty where two networks are compared. */
  parts: Parts
  /** What of that was filled. */
  gaps: Parts
  sqMi: number
  gapsSqMi: number
  counts: Counts
  /** Null where the survey has no figure. */
  groups: { id: AdaGroup; value: number | null }[]
  routes: Record<RouteKey, AdaRoute>
  /** Transit routes with a requirement that are in service only at other times than the area is for. */
  outside: RouteKey[]
  /** Those that are without a path or a station, so they have no corridor. */
  bare: RouteKey[]
  /** What two networks do not share, and what they do. In the order of `CHANGED.adaArea`. */
  changed?: ({ parts: Parts; sqMi: number; /** In the order of `groups`. */ groups?: (number | null)[] } & Counts)[]
  /** Between the two, for trips. */
  shift?: TripShift
}
/** Out of what is inside today: residents who have difficulty walking in what is gained and in what is lost, and jobs in what is lost. */
export interface TripShift { homes: number; jobs: number; gained: number; lostHomes: number; lostJobs: number }
export interface AdaRoute {
  ada: AdaStatus
  /** Of its own corridor, when the area is for. */
  sqMi: number
  /** What the area would lose without it. Null for those that are exempt. */
  alone: { sqMi: number; residents: number | null } | null
  /** When it is in service. Null without a schedule. */
  runs: RunsByDay | null
  peakOnly: boolean
}

export interface AdaGrowth {
  /** Of trips, in percent a year, from the year of the count to `year`. */
  growth?: number
  year?: number
}
/** Always about the agency's paratransit of today beside what is chosen here. Distances that are not chosen are that of today. */
export interface ParatransitResult extends Answered<AdaInputs, Paratransit> {
  kind: 'paratransit'
  /** Who is in the area, or what its trips come to. Both have the same answer. */
  shows: 'demand' | 'cost'
  /** Who the map is about, when it shows them. */
  who: ParatransitWho
  /** From the answer, the inputs and Settings. src/results.ts keeps it up to date. None without a count of trips. */
  estimate?: ParatransitEstimate
}
export interface Paratransit {
  /** The area that the agency serves today. */
  base: ParatransitArea
  scenario: ParatransitArea
  /** Those of the scenario. */
  counts: Counts
  /** What the shares and the hexagons are parts of: who has difficulty walking today, block by block, or all residents without data on them. */
  homes: number
  /** Whether nothing else is asked about than what runs today. */
  isSame?: true
  /** Whoever rides today still does, outside the new area too. */
  keepsRiders?: true
  /** That of the scenario, with today's when riders are kept. */
  servedSqMi: number
  /** Out of what is inside today: residents who have difficulty walking in the new area and in what is lost, and jobs in what is lost. */
  gained: number
  lostHomes: number
  lostJobs: number
  /** The survey has nothing about walking here, so all residents count instead. */
  byResidents?: true
  /** As in an ADA service area, of both networks. */
  outside: RouteKey[]
  bare: RouteKey[]
  untimed: RouteKey[]
  grid: LngLat
  /** Residents who have difficulty walking in what is served, the most first. `perSqMi` is that of all of the hexagon. */
  hexagons: { id: number; kept: number; gained: number; perSqMi: number; over64?: ParatransitCount; residents?: ParatransitCount; jobs?: ParatransitCount }[]
  /** What is inside of the hexagons at the edge. */
  cuts?: Record<number, { parts: Parts; acres: number }>
}
export interface ParatransitArea { sqMi: number; residents: Figure; jobs: Figure; /** In the order of those of an AdaArea. */ groups: (number | null)[] }
export type ParatransitWho = 'walking' | 'over64' | 'residents' | 'jobs'
/** In a hexagon: in the area of today, and in what is new. */
export interface ParatransitCount { kept: number; gained?: number; perSqMi: number }
export interface ParatransitEstimate {
  base: ParatransitCase
  /** Low, typical and high, or one where they are the same. None where nothing changes. */
  cases: ParatransitCase[]
  /** Typical trips a year for each resident who has difficulty walking: in the area of today, and in what is new. */
  each: { kept: number; gained: number }
}

/** How a zone runs. Only what is not usual is saved, but for the hours. */
export interface ZoneService {
  hours: ZoneHours
  waitMin?: number
  /** In service, when someone chose them. The wait is then what comes of it, and `waitMin` and `leastVehicles` say nothing. */
  vehicles?: number
  /** Anywhere when it is not there. */
  pattern?: Exclude<TripPattern, 'anywhere'>
  /** Points that many trips, or with a pattern all of them, go to and from. */
  points?: Id[]
  /** Weekday trips for each 1,000 people in the typical case of a pattern, which is a judgment. */
  per1000?: number
  /** Nobody rides with anyone else. */
  alone?: true
  /** Use the full ride limits in Settings. */
  longDetours?: true
  /** Dollars per revenue hour. */
  perHour?: number
  leastVehicles?: number
}
/** What a result says about the service is for those polygons that say nothing of their own. */
export interface ZoneDesign extends InYear, ZoneService {
  /** Polygons. */
  zones: Id[]
}
export interface MicrotransitResult extends Answered<ZoneDesign, Microtransit> {
  kind: 'microtransit'
  /** From the answer, the inputs and Settings. src/results.ts keeps it up to date. */
  estimate?: MicrotransitEstimate
}
export interface Microtransit {
  zones: MicrotransitZone[]
  /** Of all zones, shared land once. */
  sqMi: number
  counts: Counts
  overlap?: true
  grid: LngLat
  /** Where trips begin or end in the typical case, the most first. `perSqMi` is that of all of the hexagon. */
  hexagons: { id: number; trips: number; perSqMi: number }[]
  /** What is inside of the hexagons at the edge. */
  cuts?: Record<number, { parts: Parts; acres: number }>
}
export interface MicrotransitZone {
  id: Id
  /** As it was when it was answered. */
  parts: Parts
  sqMi: number
  residents: Figure
  jobs: Figure
  /** Residents and jobs within a walk of a set point, where trips only go between those. */
  near?: number
  /** Low, typical and high. */
  cases: ZoneDays[]
  /** What other numbers of vehicles would do in the typical case, on a weekday or else on the first day with service. Shares are from 0 to 1. */
  waits: { vehicles: number; averageWait: number; served: number; extraHours?: number }[]
}
export interface MicrotransitEstimate {
  /** Those it was worked out with. */
  days: Record<DayType, number>
  /** `waitCosts` are for a year, in the order of `waits`. */
  zones: { id: Id; cases: ZoneFigures[]; waitCosts: (number | null)[] }[]
  total: ZoneFigures[]
}

/** ADA trips on the vehicles of a zone, beside paratransit as it is. Always about one zone at most. */
export interface ComminglingResult extends Answered<ZoneDesign & AdaGrowth & {
  /** ADA trips with both ends in the zone in its hours of a weekday. The estimate unless someone typed them. */
  adaTrips?: number
}, Commingling> {
  kind: 'commingling'
  /** From the answer, the inputs and Settings. src/results.ts keeps it up to date. */
  estimate?: ComminglingEstimate
}
export interface Commingling {
  zone: Pick<MicrotransitZone, 'id' | 'parts' | 'sqMi' | 'residents' | 'jobs'>
  counts: Counts
  days: Partial<Record<DayType, ComminglingDay>>
  /** ADA trips inside in the hours of a weekday, from those of the agency. Null without a count of them. */
  estimated: number | null
  /** The share of the agency's trips with both ends in the zone. */
  inside: number
  /** The share of the zone's land where paratransit is required. */
  required: number
  /** Transit routes that the ADA area goes without, or counts at all times. */
  outside: RouteKey[]
  bare: RouteKey[]
  untimed: RouteKey[]
  /** Nothing is known about difficulty walking, so everyone counts. */
  byResidents?: true
}
/** `apart` are vehicles for the zone's own trips, `shared` for ADA trips too. Vehicles are null where there would have to be too many. Minutes. */
export interface ComminglingDay {
  hours: number
  trips: number
  adaTrips: number
  /** Days simulated for both fleets. Absent without trips, and on older results, which had three. */
  simulated?: number
  apart: { vehicles: number | null; averageWait: number; extraHours?: number }
  shared: { vehicles: number | null; averageWait: number; extraHours?: number; /** Of ADA trips. */ averageRide?: number; longestRide?: number }
}
/** In a year, but for vehicles. Paratransit is that of the ADA trips inside the zone. */
export interface ComminglingSide { vehicles: number; needed: number; zoneHours: number; zoneCost: number; adaHours: number; adaCost: number; total: number }
export interface ComminglingEstimate {
  /** What it was worked out with. */
  days: Record<DayType, number>
  adaRate: number
  adaPerRevenueHour: number
  adaTrips: number
  apart: ComminglingSide
  /** One for each share of the paratransit hours that is saved, from the least. */
  cases: (ComminglingSide & { saved: number; change: number })[]
  /** The share that has to be saved for the same cost. Over 1 when none is enough, and null without ADA trips. */
  breakEven: number | null
}

export interface ReachResult extends Answered<InYear & {
  /** Points and stops. */
  ids: StopKey[]
  /** People travel to them, not from them. */
  to?: true
  /** Up to three. */
  minutes: number[]
  /** Otherwise on foot only. */
  transit?: ReachByTransit
}, Reach> { kind: 'reach' }
export interface ReachByTransit extends RoutesChosen {
  /** Only what rides reach. Otherwise also what is as near on foot. */
  only?: true
  day?: DayType
  /** When people leave: any time in this period. */
  from: Minutes
  to: Minutes
}
export interface Reach extends Walked, Compared<Reach> {
  /** What changed for two networks, which is what is drawn then, and who is there. */
  changed?: ({ parts: Parts } & Counts)[]
  /** From the shortest. Of each, what is drawn leaves out what is reached sooner; the figures do not. */
  times: ({ minutes: number; parts: Parts } & Reached)[]
  /** The same figures from each place, in the order of `times`. `parts` are drawn like those of all of them, and only there with several places. */
  each: Record<Id, (Reached & { parts?: Parts })[]>
  /** Those from where no ride leads anywhere in time. */
  idle?: Id[]
}
export interface Reached extends Counts { sqMi: number }

/** Whose share of what changes is compared with that of everyone else. */
export type EquityGroup = 'minority' | 'lowIncome'
export interface EquityResult extends Answered<InYear & RoutesChosen & { /** Hexagons of the usual size without it. */ geography?: Geography }, Equity> {
  kind: 'equity'
  /** Whose hexagons or areas the map shows: those where the group's share is at least its average. All of them without it. */
  only?: EquityGroup
}
/** The trips of a week near those who live near one of the networks. */
export interface Equity extends Walked {
  residents: Figure
  everyone: EquitySums
  groups: Record<EquityGroup, EquitySums>
  /** Where the grid is anchored; see hexagons.ts. */
  grid: LngLat
  /** Where hexagons are not of the usual size. */
  cellAcres?: number
  /** Census areas or polygons in place of hexagons, by their numbers: the part of each that is near one of the networks. */
  areas?: Record<number, Zone>
  /** Those where someone lives. `trips` are near the average resident, and the shares are from 0 to 1. */
  hexagons: ({ id: number; residents: number; trips: number; before?: number } & Record<EquityGroup, number>)[]
  routes: Record<RouteKey, RouteRuns>
  before?: { routes: Record<RouteKey, RouteRuns> }
}
/** What says whether a change to a transit route is a major one. */
export interface RouteRuns {
  /** Of street, there and back counted once. */
  miles: number
  /** Revenue hours in a year. */
  hours: number
  trips: number
  /** Hours from the start of the first trip to the end of the last on a weekday. Null without trips that day. */
  span: number | null
  /** The hour of the first trip, for the span of several together. */
  from?: number
}

/** What a map covers: a polygon, or what is within a mile of some features and transit routes, by their keys. Otherwise everything within a mile of what is drawn. */
interface Mapped { areaId?: Id; around?: Id[]; geography?: Geography; allocation?: 'land' | 'whole' }
export interface DemandResult extends Answered<InYear & Mapped & {
  /** How far from points, lines and transit routes the map goes. A polygon counts as it is. 1 mile without it. */
  within?: NearRule
  /** Each of them by its own distance instead. */
  buffers?: true
  /** Each place in `around` is an area with totals of its own. */
  separate?: true
  /** Only what these do not reach. */
  without?: AtTime & RoutesChosen & {
    /** Only those with a trip every this many minutes. */
    frequentMin?: number
    /** Or those that run half as often as each place supports, or less, leave it out. */
    under?: true
  }
}, Demand> {
  kind: 'demand'
  /** What colors the map: one of the figures below, or `demand` or `supported`. */
  shade: string
}
/** Who and what is in one hexagon. `riders` are the residents, adjusted for how much they ride. */
export interface PeopleFigures { residents: number; riders: number; homes: number; jobs: number; noVehicle: number; poverty: number; over64: number; young: number }
/** One that the boundary cuts counts who is inside. How dense it is goes by all of it, `whole`: a sliver with one building says nothing about a place. */
export interface HexagonFigures extends PeopleFigures { acres?: number; whole?: PeopleFigures & { acres: number } }
export interface Demand extends Walked, Compared<Demand>, ReportingAreas {
  overlaps?: Overlap<PeopleFigures>[]
  counts: Counts
  /** Where the grid is anchored; see hexagons.ts. */
  grid: LngLat
  /** Those with anybody or any job, the most demand first. `supports` is the rating of its residents and jobs, or when only underserved places are asked for, of all of it, as a place in `RATINGS`. */
  hexagons: ({ id: number; supports?: number } & HexagonFigures)[]
  /** How much people ride with no vehicle at home, one, and more, compared with everyone in the region. One set for each region. */
  ratios: [none: number, one: number, more: number][]
}

export interface RouteReachResult extends Answered<InYear & RoutesOfOne & AtTime & {
  /** Lines that are no transit routes. */
  lines?: Id[]
  /** What is within them does not depend on the day and the time, which are of what runs. */
  minutes: number
  /** Each of them in stretches, with none shorter than these miles. `hidden` while whole routes show. Without it, whole routes show as well. */
  segments?: { leastMi: number; hidden?: true }
}, RouteReach> { kind: 'routeReach' }
export interface RouteReach extends Walked {
  counts: Counts
  /** What the ratings started at, in residents and jobs per acre. Older answers have none. */
  limits?: number[]
  /** Those that reach the most first. */
  routes: RouteReached[]
}
/** The stretches of the path that most of a route's trips take one way. */
export interface RouteSegments {
  all: RouteSegment[]
  /** Near its branches, which are in none of the stretches. */
  off?: { residents: number; jobs: number }
}
export interface RouteSegment {
  /** The stops where it starts and ends, or nothing without any. */
  start: string
  end: string
  /** Miles from the start of the path. */
  from: number
  to: number
  /** Each person and job near the route is on the stretch closest to them. */
  residents: number
  jobs: number
  /** The rating, as a place in `RATINGS`. Null for a long way without stops. */
  supports: number | null
  /** Residents and jobs per acre near it, a job counting as two residents. Answers from before version 24 have none. */
  density?: number | null
  /** Around it. Older answers have none. */
  acres?: number
  /** Where it stands among all miles of the network. None in a small network, or in older answers. */
  ranks?: Ranks
  /** Those of any trip on it, both ways. Answers from before version 24 have none. */
  stops?: StopKey[]
  /** Of every trip that rides at least half of it. */
  every: number | null
  /** In service in a year. Null for a line that is no transit route. */
  hours: number | null
  path: LngLat[]
}
export interface RouteReached {
  key: RouteKey
  /** What is near it that the average resident near it gets to within the minutes, if every transit route ran as often and as fast. Null without two stops or residents. */
  reached: { residents: number; jobs: number } | null
  /** The rating of the residents and jobs near it, as a place in `RATINGS`. */
  supports: number
  /** Those per acre, a job counting as two residents. Answers from before version 24 have none. */
  density?: number
  /** Around it. Older answers have none. */
  acres?: number
  /** Where it stands among the routes of the network. None in a small network, or in older answers. */
  ranks?: Ranks
  /** Near it. */
  residents: number
  jobs: number
  /** The average of both directions at the time asked about. */
  every: number | null
  trips: number
  /** When its first and last trips leave. */
  from: Minutes | null
  to: Minutes | null
  /** Of its trips between places, the share that also runs the other way, from 0 to 1. */
  both: number | null
  /** The straight line between places, out of the miles ridden there and back. */
  direct: number | null
  mph: number | null
  paths: LngLat[][]
  segments?: RouteSegments
}

/** `from` and `to` are the minutes from some places and to them, of the residents of each hexagon. */
export type TimesMeasure = 'between' | 'from' | 'to' | 'jobs'
export interface TimesResult extends Answered<InYear & Mapped & {
  measure: TimesMeasure
  /** Points and stops, and between places polygons as well. Unused for jobs. */
  ids: StopKey[]
  /** Where trips between places end. Without them, that is where they start. */
  ends?: StopKey[]
  /** For jobs within a time. */
  minutes: number
  transit: ReachByTransit
}, Times> { kind: 'times' }
/** Omitted for the original 192-acre grid. The output keeps its geometry even while a different question is pending. */
interface ReportingAreas {
  cellAcres?: number
  areas?: Record<number, { name: string; parts: Parts; acres: number }>
  /** What the boundary leaves of the hexagons at its edge. */
  cuts?: Record<number, { parts: Parts; acres: number }>
}
/** Who is in several polygons or walksheds at once. Each of those has all of its own, and what they come to together has these once. */
export interface Overlap<Figures> { ids: number[]; figures: Figures }
export interface Times extends Compared<Times>, ReportingAreas {
  overlaps?: Overlap<{ residents: number }>[]
  pairs: TravelTime[]
  /** Where the arrows between places are drawn: the middle of the people or jobs of an area, and how far its edge is. */
  spots?: Record<StopKey, { at: LngLat; edge?: number[] }>
  /** Polygons without residents or jobs. */
  empty?: Id[]
  grid: LngLat
  /** `value` is minutes, or jobs. Null where it takes longer than anyone would. */
  hexagons: { id: number; value: number | null; residents: number }[]
  counts: Counts | null
  /** What the average resident reaches, and that of some groups, by their figures in the area profile. Of jobs only. */
  averages?: { id: string; value: number }[]
}
/** In minutes. Null when nobody gets there. */
export interface TravelTime { from: StopKey; to: StopKey; minutes: number | null; walk: number; wait: number; ride: number; transfers: number; /** With an area at one of the ends. The minutes are then those of the middle one, and nothing is known of its parts. */ spread?: TravelSpread }
/** Of the trips between two areas that take up to two hours, in minutes. `share` is how much of all trips those are, from 0 to 1, and `most` what nine in ten of them stay within. */
export interface TravelSpread { shortest: number; most: number; longest: number; share: number }

export interface FrequencyResult extends Answered<AtTime & RoutesChosen & ServiceMeasure & { areaId?: Id; /** Only what runs along these lines, in place of an area. None are chosen yet when it is empty. */ lines?: Id[]; /** Finds the names of streets as well, which takes longer. */ names?: boolean }, Frequencies> { kind: 'frequency' }
export interface Frequencies extends ServiceMeasure {
  /** Each street once, the most frequent first. */
  streets: Street[]
  /** What runs where no trip comes in the hours asked about. */
  idle?: StreetTrips
  oldIdle?: StreetTrips
  /** Each transit route by itself, on the day asked about. */
  routes?: RouteService[]
  oldRoutes?: RouteService[]
  /** Miles of street in each class of frequency, in each hour from midnight. */
  byHour?: number[][]
  /** What runs along each line that was asked about. */
  corridors?: Corridor[]
}
/** The answer has both directions and both kinds of jobs, so choosing among them asks nothing. Connections are another question. */
export interface FlowsResult extends Answered<{
  areaId?: Id
  /** Where workers live, or the transit trips between places. Otherwise, where residents work. */
  show?: 'home' | 'connections'
  /** Only jobs paying up to $1,250 a month. */
  pay?: Exclude<Pay, 'all'>
  /** Connections are between these polygons. */
  between?: Id[]
  /** Those of them that stand for every city in them, such as a county. */
  split?: Id[]
  /** The longest trip that connects home and work. Unset, it is the usual one, as the transit routes and hours are. */
  minutes?: number
  transit?: ReachByTransit
  /** What the width of an arrow between two places stands for. Unset, Connections has those without a trip, or what changes. */
  lines?: FlowLines
  /** How many arrows the map has at most. Unset, it is the usual number. */
  arrows?: number
  /** Of Connections: only what leads to and from this one of its places. */
  city?: string
}, CommuteFlows | Connections> { kind: 'flows' }
/** All commutes, those without a transit trip, and those with one. */
export type FlowLines = 'all' | 'without' | 'with'
/** Commutes by the transit trip they have. In each list of jobs are first those in the groups of `NO_RIDE`, then with one seat, one transfer and so on. */
export interface Connections {
  /** The longest trip that counts. */
  minutes: number
  /** `id` is of a place, or a polygon. `at` is where its residents and jobs are. */
  areas: FlowPlace[]
  /** Nothing is known of transit: each list has all jobs in its first place. */
  isPlain?: true
  /** From home to work, by their place in `areas`. Without those that have too few jobs to say anything about. */
  pairs: ConnectedPair[]
  /** Every commute once. */
  total: ConnectedJobs
  years: number[]
  isPartial?: true
  /** Polygons overlap, and a commute counts in each pair that it is in. */
  overlap?: true
  /** With the existing network, when two were compared. */
  before?: { total: Record<Pay, number[]> }
}
export interface FlowPlace {
  id: string
  name: string
  at: LngLat
  /** How far its border is in each direction, in miles, by `DIRECTIONS`. Without it, arrows end in the middle. */
  edge?: number[]
  /** All workers who live there, wherever they work. Unknown for a place in a state whose commutes were not read. */
  workers?: JobCount
  /** Every commute, also of pairs with too few workers to list. */
  sums?: Record<'out' | 'in' | 'within', JobCount>
}
export interface ConnectedJobs extends Record<Pay, number[]> {
  /** Of the proposed network, compared with the existing one. In the order of `CHANGES_OF_TRIP`. */
  changed?: Record<Pay, number[]>
}
export interface ConnectedPair extends ConnectedJobs { from: number; to: number; before?: Record<Pay, number[]> }
/** `work` is where the residents of the area work, and `home` where those who work there live. */
export interface CommuteFlows {
  work: CommuteSide
  home: CommuteSide
  /** With both ends in the area. */
  inside: JobCount
  /** Census tracts at the other end, as far as the map reaches. */
  areas: ({ geoid: string; parts: Parts; sqMi: number } & Record<'work' | 'home', JobCount>)[]
  /** Percent of the workers who live there. */
  fromHome: Figure
  /** Percent of those who live in a city that work in that city, by the American Community Survey. Unset in answers from before it was asked. */
  ownCity?: Figure
  /** One for each state of the area. */
  years: number[]
  /** Leaves out a state without figures. */
  isPartial?: true
  /** Where the area is, for lines. */
  at?: LngLat
  edge?: number[]
  /** Between the area, which is the first, and the places at the other end, with the transit trips. Only of the side that was asked about. */
  links?: Connections
}
export interface CommuteSide extends JobCount {
  /** Farther away than the map reaches. */
  beyond: JobCount
  /** The most first. */
  /** `line` is of the commutes with one end outside of the area, and in the middle of those ends. A place beyond the map has none. */
  /** `workers` are all who live there, wherever they work. Only of places where workers live, and in the states that were read. */
  places: ({ id: string; name: string; workers?: JobCount; line?: { at: LngLat; edge?: number[]; out: JobCount } } & JobCount)[]
}

/** Why there is no answer. `streets` or `failed`: something could not be downloaded. `feed` or `forecast`: the file of one is not in this browser. */
export type Unanswered = 'noTripPair' | 'streets' | 'failed' | 'tooLarge' | 'feed' | 'forecast'
/** Of all trips of a day: revenue hours with layover, and miles with riders. */
/** What runs along a line, on the day and in the hours asked about. Everything runs along at least half of it. */
export interface Corridor {
  id: Id
  miles: number
  /** The way it was drawn first, and then back. Those without any trip are left out. */
  ways: { name: string; now: CorridorWay | null; /** In the existing network, when two were compared. */ before?: CorridorWay | null }[]
  /** Miles of the line that each runs along, in either network. */
  routes: { id: RouteKey; miles: number }[]
}
export interface CorridorWay {
  /** Minutes between trips of all transit routes together. */
  every: number | null
  best: number | null
  worst: number | null
  /** When the first and the last trip come by. */
  first: Minutes | null
  last: Minutes | null
  trips: number
  /** The share of the line where the frequency meets the target. */
  meets?: number
}
export interface StreetTrips { hours: number; miles: number }
export interface RouteService {
  id: RouteKey
  /** Null where it has no trip in the hours asked about. */
  every: number | null
  /** When its first and last trips start. */
  first: Minutes
  last: Minutes
  /** When the last trip to end does. */
  end?: Minutes
  trips: number
  hours: number | null
  miles: number
}
export interface Street {
  routes: RouteKey[]
  /** The selected all-day measure, when shown instead of minutes between trips. */
  level?: number | null
  oldLevel?: number | null
  /** Minutes between trips of all of them together, one way. Null where only the existing network runs. */
  every: number | null
  /** The same in the existing network, when two were compared. Null where it does not run. */
  before?: number | null
  miles: number
  paths: LngLat[][]
  /** The streets it is on, the longest first. Without them, they were not looked up. */
  names?: string[]
  /** What runs along it that day. */
  trips?: StreetTrips
  oldTrips?: StreetTrips
}

export interface CostResult extends Answered<RoutesChosen, NetworkCost> { kind: 'cost' }
export interface ServiceFigures { trips: number; hours: number; cost: number }
/** What runs: by type of day, and in a year. `hours` are revenue hours. */
export interface RouteCostFigures {
  /** Null on days without trips. */
  days: Record<DayType, (ServiceFigures & { vehicles: number }) | null>
  year: ServiceFigures
  /** The most out at once, on the busiest type of day. */
  vehicles: number
}
export interface NetworkCost extends RouteCostFigures, Compared<NetworkCost> {
  /** `every` is at midday on weekdays. */
  routes: Record<RouteKey, RouteCostFigures & { every: number | null }>
}

/** Always about both networks, where there are two. */
export interface RidershipResult extends Answered<InYear & {
  routes: RouteChoice
  /** Those with a count that new transit routes are not compared with. */
  without?: RouteKey[]
}, Ridership> { kind: 'ridership' }
/** What riders on a weekday are estimated from. The counts are not in it, so that a new one shows at once. */
export interface Ridership extends Walked { counts: Counts; routes: Record<RouteKey, RiderFigures> }
export interface RiderFigures extends ServiceFigures {
  /** One trip on the main pattern, before layover. Absent on older results and where no time is known. */
  runMinutes?: number
  /** Minutes of a mile. Null where that is not known. */
  pace: number | null
  isLoop?: true
  isRail?: true
  /** Null where nothing depends on them. */
  nearby: NearbyRiders | null
  /** In the year of a forecast. */
  ahead?: NearbyRiders
  /** Of those near one that the existing network does not have, the share who already have transit nearby. */
  covered?: number
  /** Existing ones that are near half of them or more. */
  onto?: RouteKey[]
}
/** Likely riders near the stops of a transit route, as the Demand map counts them. */
export interface NearbyRiders { all: number; perAcre: number }

export interface StopsResult extends Answered<RoutesOfOne & {
  /** Only these, with the waits for transfers among them. Otherwise every stop of the transit routes. */
  stops?: StopKey[]
  day?: DayType
  /** Neighbors closer than this many feet are close enough to combine. */
  closeFt: number
  /** Farther apart than this is far, when it is not the usual. */
  farFt?: number
  /** Where riders change, in place of the stops one by one. Then it is about these transit routes and stops, with every other one. */
  show?: 'transfers'
  /** Stops this close together are one place, when that is not the usual. */
  placeFt?: number
}, StopsFound> {
  kind: 'stops'
  /** What the map is colored by. Trips without it. */
  shade?: 'spacing' | 'transfers'
}
export interface StopsFound {
  stops: StopFigures[]
  /** The middle distance from a stop to the next, in feet. */
  spacing: number | null
  /** Null without chosen stops. */
  waits: TransferWait[] | null
  /** In place of all of the above, which then has nothing. */
  transfers?: TransfersFound
}
/** Where riders change between transit routes. */
export interface TransfersFound {
  /** Those with the most trips first. */
  places: TransferPlace[]
  /** The transit routes and directions that `changes` point at. */
  ends: WaitEnd[]
  /** Those of each place in turn, the most often possible first. */
  changes: TransferChange[]
  /** Where two transit routes cross and riders cannot change nearby. */
  crossings: RouteCrossing[]
  /** For one transit route: its places in the order that it gets to them. */
  along?: number[]
}
export interface TransferPlace {
  /** Its stop with the most trips, which it is named after. */
  key: StopKey
  at: LngLat
  stops: StopKey[]
  routes: RouteKey[]
  /** Departures a day. */
  trips: number
  /** Minutes in the middle of all changes. Null where nothing leaves in time. */
  wait: number | null
  /** How many changes there are. */
  count: number
}
/** Minutes, and minutes from midnight. A list, since there can be tens of thousands. The last is 1 for an estimate. */
export type TransferChange = [place: number, from: number, to: number, changes: number, usual: number, shortest: number, longest: number, feet: number, first: number, last: number, lastArrival: number, isEstimate: 0 | 1]
export interface RouteCrossing {
  at: LngLat
  /** Two transit routes, and the feet from here to where riders can change between them. Null where they never can. */
  pairs: [RouteKey, RouteKey, number | null][]
  /** Departures a day of all of them. */
  trips: number
}
export interface StopFigures {
  key: StopKey
  at: LngLat
  routes: RouteKey[]
  trips: number
  /** Minutes between trips one way, in the best part of the day. */
  every: number | null
  /** Feet to the closest of the next stops. */
  next: number | null
  /** The neighbor it could be combined with. */
  into?: StopKey
  /** Other transit routes of the network within a short walk. */
  transfers?: number
}
/** From arriving on one transit route to leaving on another, in minutes. */
export interface TransferWait {
  from: WaitEnd
  to: WaitEnd
  /** How many arrivals have a trip to change to. */
  changes: number
  usual: number
  shortest: number
  longest: number
}
/** `way` is the direction in words. */
export interface WaitEnd { route: RouteKey; way: string }

export interface DayPart {
  name: string
  from: Minutes
}
export interface NearRule {
  along: 'straight' | 'streets'
  /** One of the two is set. */
  miles?: number
  minutes?: number
}

/** Settings every analysis shares. */
export interface Study {
  areaId: Id | null
  census: { level: 'blockGroup' | 'tract'; year: number; partial: 'residents' | 'land' | 'whole' }
  /** The year that residents and jobs are for. Null is today. */
  future: FutureYear | null
  /** How far counts as near a point, and near a stop that only buses serve or that others do. */
  near: { point: NearRule; bus: NearRule; rail: NearRule }
  day: DayType
  /** Each part runs until the next one starts. The last has no end. */
  dayParts: DayPart[]
  walking: { speedMph: number; majorCrossingSec: number; minorCrossingSec: number; closedStreets: number[] }
  cost: CostSettings
  /** What each class of transit routes should at least run. Only when someone set them. */
  standards?: Standard[]
  /** For each of these proposed transit routes, the existing one that it is a change of. Null for none. Others pair up by number and name. */
  pairs?: Record<RouteKey, RouteKey | null>
  lowIncome: 'poverty' | 'twicePoverty'
  /** What an agency says about its ADA paratransit. Only what someone typed. */
  paratransit?: AgencyParatransit
  /** What an agency's policy says about who bears a change. Without one, the usual limits. */
  equity?: EquityPolicy
  /** What a method takes as given, where someone chose another number than the usual one. */
  assumptions?: Partial<Record<AssumptionId, number>>
  /** Where the numbers of supported service come from, when they were read from a network: its name, what they were then, and how many routes each comes from. */
  tuned?: { name: string; limits: { every: number; density: number }[]; routes: number[] }
}
/** Trips are one-way, in a year. Vehicles are those in service at once, without spares. Miles are how far from a transit route it goes today. */
export interface AgencyParatransit { trips?: number; year?: number; perRevenueHour?: number; perHour?: number; vehicles?: number; miles?: number }
export interface EquityPolicy { limit: EquityLimit; major: MajorChange }
export interface CostSettings extends CostRates {
  /** A share of revenue hours. */
  layover: { percent: number }
  /** Vehicles beyond those that run, for repairs. A share of those that do. */
  sparePercent: number
}
