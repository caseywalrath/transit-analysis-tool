// The saved project. One plain, immutable object that every screen, analysis, export and undo reads.
// Change it only through edit() in store.ts.

import type { PlaceKind } from './places.ts'
import type { CostSettings as CostRates } from '../engines/cost.ts'
import type { Filter } from '../engines/gpkgFilter.ts'
import type { Forecast } from '../engines/forecast.ts'
import type { Counts, Figure } from '../engines/people.ts'
import type { LngLat } from '../engines/paths.ts'
import type { Profile } from '../engines/profile.ts'
import type { Band, DayType, Schedule } from '../engines/schedule.ts'
import type { Standard } from '../engines/standards.ts'

export type { Band, DayType, LngLat, Schedule }
/** Random and permanent. Never a position in a list, never reused. */
export type Id = string
/** Minutes after midnight. May pass 1440 for service that runs into the next day. */
export type Minutes = number

export interface Project {
  format: 'transit-analysis'
  version: 6
  id: Id
  name: string
  study: Study
  features: Record<Id, Feature>
  transitRoutes: Record<Id, TransitRoute>
  groups: Record<Id, Group>
  networks: Record<Id, Network>
  layers: Record<Id, Layer>
  results: Record<Id, Result>
  /** Every listed thing (all of the above except networks), first in the list and on top of the map first. */
  order: Id[]
  /** Feeds and other large files. Their contents are stored apart. */
  files: Record<Id, FileRef>
  /** Of the last GTFS export. */
  feedDetails?: FeedDetails
}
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
}

interface Listed {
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
}
export interface PolygonFeature extends Drawn {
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
  /** The feed's transit route that this one stands in for. */
  replaces?: RouteKey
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

/** Transit routes to analyze or compare: drawn ones, a feed's, or a feed with some replaced by drawn ones. */
export interface Network {
  id: Id
  name: string
  feed?: { fileId: Id; removedRouteIds: string[] }
  transitRouteIds: Id[] | 'all'
}

/** Something from a file, drawn below everything else: reference shapes, too many or too plain to be features, or a transit feed. */
export interface Layer extends Listed {
  source: ShapesSource | FeedSource
  look?: LayerLook
  /** The shapes of which all of these are true are the ones that show. */
  filter?: Filter
}
export interface LayerLook extends Look { by?: ColorBy }
/** One color for each class of the values in a column. */
export interface ColorBy {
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
  /** By their ids in the feed. */
  riders?: { routes: Record<string, Riders>; stops: Record<string, Riders> }
  /** The classes that someone chose, by transit route. */
  standards?: Record<string, Id>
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
export type Result = AreaProfileResult | CoverageResult | ReachResult | DemandResult | RouteScoresResult | TimesResult | FrequencyResult | CostResult | StopsResult
export type AnalysisKind = Result['kind']
export type ResultOf<K extends AnalysisKind> = Extract<Result, { kind: K }>

interface Answered<Inputs, Output> extends Listed {
  /** Only what was chosen here. Everything else comes from the study. */
  inputs: Inputs
  /** Identifies everything the output was worked out from. A mismatch means that it is out of date. */
  inputsHash: string
  /** Null until it has been worked out once. */
  output: Output | null
  look?: ResultLook
}
export interface ResultLook {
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
}, AreaProfile> {
  kind: 'areaProfile'
  /** The figure that colors the map. */
  shade: string
}
export interface AreaProfile extends Walked {
  /** Everywhere around any of them, each spot once. */
  total: Profile
  each: Record<Id, Profile>
  /** Of the total: which years they are from, and what is missing. */
  counts: Counts
  /** The census areas at least partly inside: the part inside, and the figures of the whole census area. */
  areas: { geoid: string; parts: Parts; values: Record<string, number | null> }[]
}

/** All of the project's transit routes and those of its feeds, but for those of a feed that a drawn one replaces. */
export type RouteChoice = RouteKey[] | 'all'

export interface CoverageResult extends Answered<InYear & AtTime & {
  routes: RouteChoice
  /** Otherwise the study area. */
  areaId?: Id
  near?: Partial<Record<'bus' | 'rail', NearRule>>
}, Coverage> { kind: 'coverage' }
export interface Coverage extends Walked {
  /** What is drawn: near transit of each class of frequency, without what is near a more frequent one. See engines/frequency.ts. */
  parts: Parts[]
  /** Near transit of each class or a more frequent one, so the last is near any. */
  near: Counts[]
  /** Of the whole area. Null without one. */
  whole: Counts | null
  /** Residents and households of some kinds, by their figures in the area profile, counted like the others. Empty when the survey has none. */
  groups: { id: string; near: number[]; whole: number | null }[]
  /** `alone` are the residents near no other of them. `every` is null when it does not run that day. */
  routes: Record<RouteKey, { every: number | null; residents: Figure; jobs: Figure; alone: number | null }>
}

export interface ReachResult extends Answered<InYear & {
  /** Points and stops. */
  ids: StopKey[]
  /** Up to three. */
  minutes: number[]
  /** Otherwise on foot only. */
  transit?: ReachByTransit
}, Reach> { kind: 'reach' }
export interface ReachByTransit {
  routes: RouteChoice
  day?: DayType
  /** When people leave: any time in this period. */
  from: Minutes
  to: Minutes
}
export interface Reach extends Walked {
  /** From the shortest. Of each, what is drawn leaves out what is reached sooner; the figures do not. */
  times: ({ minutes: number; parts: Parts } & Reached)[]
  /** The same figures from each place, in the order of `times`. */
  each: Record<Id, Reached[]>
}
export interface Reached extends Counts { sqMi: number }

export interface DemandResult extends Answered<InYear & {
  /** Otherwise the study area, or without one everything within a mile of what is drawn. */
  areaId?: Id
  /** Only what these do not reach. */
  without?: AtTime & {
    routes: RouteChoice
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
export interface HexagonFigures { residents: number; riders: number; homes: number; jobs: number; noVehicle: number; poverty: number; over64: number; young: number }
export interface Demand extends Walked {
  counts: Counts
  /** Where the grid is anchored; see hexagons.ts. */
  grid: LngLat
  /** Those with anybody or any job, the most demand first. `supports` is the frequency of all of one, where only a part is left. */
  hexagons: ({ id: number; supports?: number } & HexagonFigures)[]
  /** How much people ride with no vehicle at home, one, and more, compared with everyone in the region. One set for each region. */
  ratios: [none: number, one: number, more: number][]
}

export interface RouteScoresResult extends Answered<InYear & {
  routes: RouteChoice
  /** Lines that are no transit routes. */
  lines?: Id[]
  /** Of what runs. The score does not depend on it. */
  day?: DayType
}, RouteScores> { kind: 'routeScores' }
export interface RouteScores extends Walked {
  counts: Counts
  /** The highest score first, and those without one last. */
  routes: RouteScore[]
}
export interface RouteScore {
  key: RouteKey
  /** The demand that the average likely rider near it could get to if every transit route ran as often and as fast. Null without two stops. */
  score: number | null
  /** Per acre near it. */
  demand: number
  /** The frequency that the homes and jobs near it support, as a place in the list in engines/demand.ts. */
  supports: number
  residents: number
  jobs: number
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
}

export type TimesMeasure = 'between' | 'to' | 'jobs'
export interface TimesResult extends Answered<InYear & {
  measure: TimesMeasure
  /** Points and stops. Unused for jobs. */
  ids: StopKey[]
  /** Of the map. Otherwise the study area, or without one everything within a mile of what is drawn. */
  areaId?: Id
  /** For jobs within a time. */
  minutes: number
  transit: ReachByTransit
}, Times> { kind: 'times' }
export interface Times {
  pairs: TravelTime[]
  grid: LngLat
  /** `value` is minutes, or jobs. Null where it takes longer than anyone would. */
  hexagons: { id: number; value: number | null; residents: number }[]
  counts: Counts | null
}
/** In minutes. Null when nobody gets there. */
export interface TravelTime { from: StopKey; to: StopKey; minutes: number | null; walk: number; wait: number; ride: number; transfers: number }

export interface FrequencyResult extends Answered<AtTime & { routes: RouteChoice }, Frequencies> { kind: 'frequency' }
export interface Frequencies {
  /** Each street once, the most frequent first. */
  streets: { routes: RouteKey[]; /** Minutes between trips of all of them together, one way. */ every: number; miles: number; paths: LngLat[][] }[]
}

export interface CostResult extends Answered<{ routes: RouteChoice }, NetworkCost> { kind: 'cost' }
export interface ServiceFigures { trips: number; hours: number; cost: number }
/** What runs: by type of day, and in a year. `hours` are revenue hours. */
export interface RouteCostFigures {
  /** Null on days without trips. */
  days: Record<DayType, (ServiceFigures & { vehicles: number }) | null>
  year: ServiceFigures
  /** The most out at once, on the busiest type of day. */
  vehicles: number
}
export interface NetworkCost extends RouteCostFigures {
  /** `every` is at midday on weekdays. */
  routes: Record<RouteKey, RouteCostFigures & { every: number | null }>
}

export interface StopsResult extends Answered<{
  routes: RouteChoice
  /** Only these, with the waits for transfers among them. Otherwise every stop of the transit routes. */
  stops?: StopKey[]
  day?: DayType
  /** Neighbors closer than this many feet are close enough to combine. */
  closeFt: number
}, StopsFound> { kind: 'stops' }
export interface StopsFound {
  stops: StopFigures[]
  /** The middle distance from a stop to the next, in feet. */
  spacing: number | null
  /** Null without chosen stops. */
  waits: TransferWait[] | null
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
  lowIncome: 'poverty' | 'twicePoverty'
}
export interface CostSettings extends CostRates {
  /** A share of each round trip's run time. */
  layover: { percent: number }
  sparePercent: number
}
