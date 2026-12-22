// The saved project. One plain, immutable object that every screen, analysis, export and undo reads.
// Change it only through edit() in store.ts.

import type { CostSettings as CostRates } from '../engines/cost.ts'
import type { LngLat } from '../engines/paths.ts'
import type { Band, DayType, Schedule } from '../engines/schedule.ts'

export type { Band, DayType, LngLat, Schedule }
/** Random and permanent. Never a position in a list, never reused. */
export type Id = string
/** Minutes after midnight. May pass 1440 for service that runs into the next day. */
export type Minutes = number

export interface Project {
  format: 'transit-analysis'
  version: 2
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
}

/** How something is drawn. A missing value means the default for its kind. */
export interface Look {
  color?: string
  opacity?: number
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
}
export interface LineFeature extends Drawn {
  type: 'line'
  path: LngLat[]
  /** A walking connection the street map is missing. */
  walkLink?: boolean
}
/** A line that follows streets for at least one leg. The app calls it a line too. */
export interface RouteFeature extends Drawn {
  type: 'route'
  path: LngLat[]
  /** The points that were clicked, as positions in `path`. Always holds the first and the last. The legs between them follow streets. */
  waypoints: number[]
  /** Legs that do not follow streets. Leg 0 joins the first two waypoints. */
  straight?: number[]
  /** Legs that are drawn straight until the streets between their ends are known. */
  pending?: number[]
}
export interface PolygonFeature extends Drawn {
  type: 'polygon'
  /** One or more areas. Each is its outer ring, then any holes. Rings end where they start. */
  parts: LngLat[][][]
}
export interface TextFeature extends Drawn {
  type: 'text'
  at: LngLat
  text: string
}
export type Feature = PointFeature | LineFeature | RouteFeature | PolygonFeature | TextFeature
export type FeatureType = Feature['type']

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

/** Reference shapes from a file, drawn below everything else. Too many, or too plain, to be features. */
export interface Layer extends Listed {
  source: {
    kind: 'shapes'
    /** GeoJSON, whatever the original was. */
    fileId: Id
    has: ('point' | 'line' | 'polygon')[]
    /** The column that names each shape. */
    nameColumn?: string
  }
  look?: Look
}

export interface FileRef {
  id: Id
  name: string
  kind: 'gtfs' | 'geopackage' | 'data'
  bytes: number
}

export type AnalysisKind =
  | 'areaProfile' | 'coverage' | 'reach'
  | 'demandMap' | 'corridorScores'
  | 'serviceCost' | 'stops'
  | 'serviceEquity' | 'ridership'

export interface Result extends Listed {
  kind: AnalysisKind
  inputs: unknown
  /** Identifies everything the output was computed from. A mismatch means it is out of date. */
  inputsHash: string
  output: unknown
  look?: Look
}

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
  future: { layerId: Id; year: number } | null
  /** How far counts as near a point, and near a stop that only buses serve or that others do. */
  near: { point: NearRule; bus: NearRule; rail: NearRule }
  day: DayType
  /** YYYYMMDD, for feeds. */
  feedDate: string | null
  /** Each part runs until the next one starts. The last has no end. */
  dayParts: DayPart[]
  walking: { speedMph: number; majorCrossingSec: number; minorCrossingSec: number; closedStreets: number[] }
  cost: CostSettings
  lowIncome: 'poverty' | 'twicePoverty'
}
export interface CostSettings extends CostRates {
  /** A share of each round trip's run time. */
  layover: { percent: number }
  sparePercent: number
}
