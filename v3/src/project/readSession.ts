// Reads what the current app saves: its state files, exports and older sessions. Drawings and schedules come over; settings,
// analyses and outside data do not.
import { distFt, lengthMi, type LngLat } from '../engines/paths.ts'
import { normalize } from '../engines/pointIcons.ts'
import { DAY_END, DAY_START, type Band, type DayType, type Schedule } from '../engines/schedule.ts'
import { inkOn } from './colors.ts'
import { newId, newProject } from './create.ts'
import { OpenError } from './open.ts'
import { directionName, isClosed, numberAndName, SPEEDS, turnOf } from './transit.ts'
import type { Direction, Feature, Id, LineFeature, Look, Mode, Pattern, Project, RouteFeature } from './types.ts'

interface OldBand { from?: string; to?: string; frequency?: number | string | null }
interface OldSchedule { weekday?: OldBand[]; saturday?: OldBand[]; sunday?: OldBand[]; sundayMirrorsSaturday?: boolean }
interface OldAttributes {
  group?: string; labelGroup?: string; notes?: string; textColor?: string; bgColor?: string
  direction?: string; mode?: string; serviceId?: string; avgSpeed?: number | string; runTime?: number | string; service?: OldSchedule; networkRole?: string
  stopId?: string | number; associatedRoutes?: { featureType?: string; featureId?: number }[]
}
interface OldFeature {
  geometry: { type: string; coordinates: unknown }
  properties: {
    name?: string; text?: string; color?: string; colorSeq?: number; hidden?: boolean; textColor?: string; bgColor?: string; fontSize?: string
    waypoints?: unknown; _lineStyle?: string; _pointIcon?: string; lineIdx?: number; routeIdx?: number; attributes?: OldAttributes
  }
}
const LISTS = ['points', 'lines', 'routes', 'polygons', 'labels', 'textBoxes'] as const
type Session = { version: number; pointIcon?: string; sectionColors?: Record<string, string | null> | null; stations?: OldFeature[] } & Partial<Record<(typeof LISTS)[number], OldFeature[]>>

/** Whether this is the current app's work and not a project or a map file. */
export function isSession(data: unknown): data is Session {
  const session = data as Partial<Session> | null
  return typeof session === 'object' && session !== null && !('format' in session) && typeof session.version === 'number' && [...LISTS, 'stations' as const].some((list) => Array.isArray(session[list]))
}

/** The colors the current app gives lines and routes in turn. */
const COLORS = [
  '#e53e3e', '#319795', '#d69e2e', '#805ad5', '#3182ce', '#38a169', '#dd6b20', '#d53f8c', '#00b5d8',
  '#b7791f', '#276749', '#c53030', '#553c9a', '#2c7a7b', '#744210', '#22543d', '#2b6cb0', '#97266d',
]
const MODES: Record<string, Mode> = { Bus: 'bus', BRT: 'brt', 'Light Rail': 'lightRail', Streetcar: 'streetcar' }
const TEXT_SIZES: Record<string, number> = { Small: 12, Medium: 16, Large: 22, XL: 30 }

const isHex = (color: unknown): color is string => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)
const isPlace = (place: unknown): place is LngLat => Array.isArray(place) && place.length >= 2 && Number.isFinite(place[0]) && Number.isFinite(place[1])
function placeOf(place: unknown): LngLat {
  if (!isPlace(place)) throw new OpenError('damaged', 'a place is missing')
  return [place[0], place[1]]
}
function placesOf(places: unknown, least: number): LngLat[] {
  if (!Array.isArray(places) || places.length < least) throw new OpenError('damaged', 'a drawing has too few points')
  return places.map(placeOf)
}
const closed = (ring: LngLat[]): LngLat[] => (String(ring[0]) === String(ring.at(-1)) ? ring : [...ring, ring[0]!])
const positive = (value: unknown): number | undefined => (Number.parseFloat(String(value)) > 0 ? Number.parseFloat(String(value)) : undefined)
const text = (value: unknown): string => (value === null || value === undefined ? '' : String(value).trim())

export function readSession(session: Session, name: string): Project {
  if (session.version > 4) throw new OpenError('newer')
  const project = newProject(name)
  const listed: { id: Id; name: string }[][] = []
  const groups = new Map<string, Id>()
  const groupOf = (title: string | undefined): { groupId?: Id } => {
    const wanted = text(title)
    if (!wanted) return {}
    if (!groups.has(wanted)) {
      const id = newId()
      project.groups[id] = { id, name: wanted }
      groups.set(wanted, id)
    }
    return { groupId: groups.get(wanted)! }
  }
  /** Adds one kind of drawing, listed by name as the current app does. */
  const add = (olds: OldFeature[] | undefined, make: (old: OldFeature, attributes: OldAttributes, index: number) => Omit<Feature, 'id'> | null): Map<OldFeature, Id> => {
    const made = new Map<OldFeature, Id>()
    ;(olds ?? []).forEach((old, i) => {
      if (!old?.geometry || !old.properties) throw new OpenError('damaged', 'a drawing is not complete')
      const feature = make(old, old.properties.attributes ?? {}, i)
      if (!feature) return
      const id = newId()
      const { look, notes } = feature
      project.features[id] = {
        ...feature, id, ...(old.properties.hidden && { hidden: true }),
        ...(look && Object.values(look).some((value) => value !== undefined) ? { look: JSON.parse(JSON.stringify(look)) as Look } : { look: undefined }), notes: notes || undefined,
      } as Feature
      made.set(old, id)
    })
    listed.push([...made.values()].map((id) => project.features[id]!).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })))
    return made
  }
  const chosenColor = (kind: string, { properties: { color } }: OldFeature) => [color, session.sectionColors?.[kind]].find(isHex)
  const pathColor = (kind: string, old: OldFeature, position: number) => {
    const turn = old.properties.colorSeq ?? position
    return chosenColor(kind, old) ?? COLORS[((turn % COLORS.length) + COLORS.length) % COLORS.length]
  }
  const dashOf = ({ properties: { _lineStyle: style } }: OldFeature) => (style === 'dashed' || style === 'dotted' ? style : undefined)

  const writing = (content: (old: OldFeature) => string) => (old: OldFeature, { textColor, bgColor, labelGroup }: OldAttributes) => {
    const words = content(old).trim()
    const { fontSize, textColor: ink = textColor, bgColor: box = bgColor } = old.properties
    // Text had a box behind it. Without one, light text would vanish, so it takes the color of its box.
    const color = [ink, box].find((one) => isHex(one) && inkOn(one) === '#ffffff')
    return words ? {
      type: 'text' as const, name: words.split('\n')[0]!.slice(0, 40), at: placeOf(old.geometry.coordinates), text: words, ...groupOf(labelGroup),
      look: { color, size: TEXT_SIZES[fontSize ?? ''] },
    } : null
  }
  add(session.labels, writing(({ properties }) => text(properties.name)))
  add(session.textBoxes, writing(({ properties }) => text(properties.text)))
  const points = add(session.points ?? session.stations, (old, { group, notes, stopId }, i) => {
    const icon = normalize(old.properties._pointIcon ?? session.pointIcon)
    return {
      type: 'point', name: old.properties.name || `Point ${i + 1}`, at: placeOf(old.geometry.coordinates), role: text(stopId) ? 'stop' : null, ...(text(stopId) && { stopCode: text(stopId) }),
      ...groupOf(group), notes, look: { color: chosenColor('point', old), icon: icon === 'dot' ? undefined : icon },
    }
  })
  const lines = add(session.lines, (old, { group, notes, networkRole }, i) => ({
    type: 'line', name: old.properties.name || `Line ${i + 1}`, path: placesOf(old.geometry.coordinates, 2), ...(networkRole === 'connector' && { walkLink: true }),
    ...groupOf(group), notes, look: { color: pathColor('line', old, i), dash: dashOf(old) },
  }))
  const routes = add(session.routes, (old, { group, notes }, i) => {
    const path = placesOf(old.geometry.coordinates, 2)
    const clicked = Array.isArray(old.properties.waypoints) ? old.properties.waypoints.filter(isPlace) : []
    return {
      type: 'route', name: old.properties.name || `Route ${i + 1}`, path, waypoints: positionsOf(path, clicked),
      ...groupOf(group), notes, look: { color: pathColor('route', old, (session.lines?.length ?? 0) + i), dash: dashOf(old) },
    }
  })
  add(session.polygons, (old, { group, notes }, i) => ({
    type: 'polygon', name: old.properties.name || `Polygon ${i + 1}`, parts: [(old.geometry.coordinates as unknown[] ?? []).map((ring) => closed(placesOf(ring, 3)))],
    ...groupOf(group), notes, look: { color: chosenColor('polygon', old) },
  }))

  // ---- Transit routes ----
  const linkOf = (type: string, number: number | undefined) => `${type} ${number}`
  const stopsOn = new Map<string, Id[]>()
  for (const [old, id] of points) {
    for (const { featureType, featureId } of old.properties.attributes?.associatedRoutes ?? []) {
      const link = linkOf(String(featureType), featureId)
      stopsOn.set(link, [...(stopsOn.get(link) ?? []), id])
    }
  }
  const pieces: (Piece & { service: string })[] = [
    ...[...routes].map(([old, id]) => ({ old, id, link: linkOf('route', old.properties.routeIdx) })),
    ...[...lines].map(([old, id]) => ({ old, id, link: linkOf('line', old.properties.lineIdx) })),
  ].flatMap(({ old, id, link }) => {
    const drawing = project.features[id] as LineFeature | RouteFeature
    const { serviceId, direction, mode, avgSpeed, runTime, service } = old.properties.attributes ?? {}
    const schedule = scheduleFrom(service)
    const stopIds = stopsOn.get(link) ?? []
    const hasTrips = schedule.weekday.length > 0 || schedule.saturday !== 'none' || Array.isArray(schedule.sunday)
    if ((drawing.type === 'line' && drawing.walkLink) || !(text(serviceId) || stopIds.length || hasTrips)) return []
    return [{ service: text(serviceId), drawing, label: direction || 'Both', mode: MODES[mode ?? ''] ?? 'bus', speedMph: positive(avgSpeed), runMinutes: positive(runTime), schedule, stopIds }]
  })
  const together = new Map<string, Piece[]>()
  for (const piece of pieces) {
    const key = piece.service || piece.drawing.id
    together.set(key, [...(together.get(key) ?? []), piece])
    for (const id of piece.stopIds) Object.assign(project.features[id]!, { role: 'stop' })
  }
  const made: { id: Id; name: string }[] = []
  for (const [key, members] of together) {
    const id = newId()
    const directions = directionsFrom(members)
    const [main] = members.filter(({ drawing }) => drawing.id === directions[0]!.patterns[0]!.path.featureId) as [Piece]
    const speedMph = main.speedMph ?? SPEEDS[main.mode]
    for (const pattern of directions.flatMap(({ patterns }) => patterns)) {
      const { drawing, schedule, speedMph: own = SPEEDS[main.mode], runMinutes = own === speedMph ? undefined : lengthMi(drawing.path) / own * 60 } = members.find((one) => one.drawing.id === pattern.path.featureId)!
      if (runMinutes) pattern.runMinutes = runMinutes
      if (JSON.stringify(schedule) !== JSON.stringify(main.schedule)) pattern.schedule = schedule
    }
    const title = key === main.drawing.id ? main.drawing.name : key
    // Many were labeled with nothing but their number.
    const { name: drawn } = numberAndName(main.drawing.name)
    const names = /^\d+[A-Za-z]{0,2}$/.test(title) ? { number: title, name: drawn === title ? '' : drawn } : numberAndName(title)
    const { color, ...look } = main.drawing.look ?? {}
    const groupId = members.map(({ drawing }) => drawing.groupId).find(Boolean)
    const notes = [...new Set(members.map(({ drawing }) => drawing.notes).filter(Boolean))].join('\n')
    project.transitRoutes[id] = {
      id, ...names, mode: main.mode, color: color!, schedule: main.schedule, speedMph, directions,
      ...(look.dash && { look: { dash: look.dash } }), ...(groupId && { groupId }), ...(notes && { notes }), ...(members.every(({ drawing }) => drawing.hidden) && { hidden: true }),
    }
    // These belong to the transit route now.
    for (const { drawing } of members) for (const field of ['look', 'groupId', 'notes', 'hidden'] as const) delete drawing[field]
    for (const direction of directions) {
      const wanted = NAMES[labelOf(members, direction)]
      if (wanted && directionName(project, direction) !== wanted) direction.name = wanted
    }
    made.push({ id, name: title })
  }
  listed.splice(2, 0, made.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })))

  // A group stands where its first member does.
  const order = new Set<Id>()
  for (const { id } of listed.flat()) {
    const groupId = (project.features[id] ?? project.transitRoutes[id])!.groupId
    if (groupId) order.add(groupId)
    order.add(id)
  }
  project.order = [...order]
  for (const id of Object.keys(project.groups)) if (!order.has(id)) delete project.groups[id]
  return JSON.parse(JSON.stringify(project)) as Project
}

/** One line or route that trips follow. */
interface Piece {
  drawing: LineFeature | RouteFeature
  /** Which way it goes: "NB", "Inbound", "Both", … */
  label: string
  mode: Mode
  speedMph?: number
  runMinutes?: number
  schedule: Schedule
  stopIds: Id[]
}
const BACK = new Set(['SB', 'WB', 'Inbound', 'CCW'])
const NAMES: Record<string, string> = {
  NB: 'Northbound', SB: 'Southbound', EB: 'Eastbound', WB: 'Westbound', Inbound: 'Inbound', Outbound: 'Outbound', CW: 'Clockwise', CCW: 'Counterclockwise',
}
const labelOf = (members: readonly Piece[], { patterns }: Direction) => members.find(({ drawing }) => drawing.id === patterns[0]!.path.featureId)!.label

/** Pairs opposite directions. Several paths going the same way become patterns, the longest first. */
function directionsFrom(members: readonly Piece[]): Direction[] {
  const byLength = members.map((piece) => ({ piece, miles: lengthMi(piece.drawing.path) })).sort((a, b) => b.miles - a.miles).map(({ piece }) => piece)
  const ways = [byLength.filter(({ label }) => !BACK.has(label)), byLength.filter(({ label }) => BACK.has(label) || label === 'Both')].filter((pieces) => pieces.length)
  const main = ways[0]![0]!
  const mainIsReversed = runsAgainst(main) ?? false
  const start = main.drawing.path.at(mainIsReversed ? -1 : 0)!
  const end = main.drawing.path.at(mainIsReversed ? 0 : -1)!
  return ways.map((pieces, i) => ({
    id: i as 0 | 1,
    patterns: pieces.map((piece): Pattern => {
      const { drawing: { id, name, path }, stopIds } = piece
      const [first, last] = [path[0]!, path.at(-1)!]
      const isAlongMain = distFt(first, start) + distFt(last, end) <= distFt(first, end) + distFt(last, start)
      const reversed = piece === main && i === 0 ? mainIsReversed : piece.label === 'Both' && piece === main ? !mainIsReversed : runsAgainst(piece) ?? (isAlongMain === (i === 1))
      return { id: newId(), ...(pieces.length > 1 && { name }), path: { featureId: id, reversed }, stopIds: [...stopIds] }
    }),
  }))
}
/** Whether a path was drawn against the direction its label gives, or null when the label does not tell. */
function runsAgainst({ label, drawing: { path } }: Piece): boolean | null {
  if (label === 'CW' || label === 'CCW') return isClosed(path) ? turnOf(path) > 0 === (label === 'CW') : null
  const [[x, y], [endX, endY]] = [path[0]!, path.at(-1)!]
  const ahead = { NB: endY - y, SB: y - endY, EB: endX - x, WB: x - endX }[label]
  return ahead ? ahead < 0 : null
}

/** Where on the path the clicked points are: the nearest corner to each, in order, the first and the last at its ends. */
function positionsOf(path: readonly LngLat[], clicked: readonly LngLat[]): number[] {
  const last = path.length - 1
  const inner = clicked.slice(1, -1)
  if (!inner.length || inner.length > last - 1) return [0, last]
  // Each row holds the least total distance with the points so far at or before each corner.
  const steps: Int32Array[] = []
  let sums = new Float64Array(path.length)
  inner.forEach((place, i) => {
    const next = new Float64Array(path.length).fill(Infinity)
    const step = new Int32Array(path.length)
    for (let at = i + 1; at < last; at++) {
      const here = (i ? sums[at - 1]! : 0) + distFt(place, path[at]!)
      const isBetter = here < next[at - 1]!
      next[at] = isBetter ? here : next[at - 1]!
      step[at] = isBetter ? at : step[at - 1]!
    }
    sums = next
    steps.push(step)
  })
  const found = [last]
  for (let i = inner.length - 1, limit = last - 1; i >= 0; i--) {
    const at = steps[i]![limit]!
    found.unshift(at)
    limit = at - 1
  }
  return [0, ...found]
}

/** Trips the current app counts on each day, as periods from 3 a.m. to 3 a.m. */
function scheduleFrom(old: OldSchedule | undefined): Schedule {
  const day = (type: DayType) => bandsFrom(old?.[type])
  const some = (bands: Band[]) => (bands.length ? bands : 'none' as const)
  const saturday = some(day('saturday'))
  return { weekday: day('weekday'), saturday, sunday: old?.sundayMirrorsSaturday ? (saturday === 'none' ? 'none' : 'saturday') : some(day('sunday')) }
}
function bandsFrom(olds: OldBand[] | undefined): Band[] {
  const bands = (Array.isArray(olds) ? olds : []).flatMap((old): Band[] => {
    const [from, end, every] = [minutesOf(old?.from), minutesOf(old?.to), positive(old?.frequency)]
    if (from === null || end === null || !every) return []
    const everyMin = Math.max(1, every)
    const to = end <= from ? end + 1440 : end
    // Before 3 a.m. belongs to the night before, and so does what runs past it.
    const cuts = [from, ...[DAY_START, DAY_END, DAY_END + 1440].filter((cut) => cut > from && cut < to), to]
    return cuts.slice(1).map((until, i) => {
      const shift = cuts[i]! < DAY_START ? 1440 : cuts[i]! >= DAY_END ? -1440 : 0
      return { from: cuts[i]! + shift, to: until + shift, everyMin }
    })
  }).sort((a, b) => a.from - b.from)
  if (bands.every((band, i) => !i || band.from >= bands[i - 1]!.to)) return bands
  // Periods that overlap run together: twice as often where two of them meet.
  const edges = [...new Set(bands.flatMap(({ from, to }) => [from, to]))].sort((a, b) => a - b)
  return edges.slice(1).flatMap((to, i) => {
    const from = edges[i]!
    const perMinute = bands.reduce((sum, band) => sum + (band.from <= from && band.to >= to ? 1 / band.everyMin : 0), 0)
    return perMinute ? [{ from, to, everyMin: 1 / perMinute }] : []
  })
}
function minutesOf(time: string | undefined): number | null {
  const [, hours, minutes] = /^(\d{1,2}):(\d{2})$/.exec(text(time)) ?? []
  return hours && Number(hours) <= 24 && Number(minutes) < 60 ? Number(hours) * 60 + Number(minutes) : null
}
