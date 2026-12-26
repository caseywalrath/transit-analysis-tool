// The columns and rows of the timetable of one transit route.
import type { Timetable, TimetableTrip } from '../../engines/gtfs/timetable.ts'
import type { Column } from './tableModel.ts'

export type StopsShown = 'timepoints' | 'all'
/** Those of the table for one direction, or for one of its patterns. */
export function timetableColumns({ ways, hasTimepoints }: Timetable, wayId: string, pattern: number | null, stops: StopsShown): { columns: Column<TimetableTrip>[]; rows: TimetableTrip[] } {
  const way = ways.find(({ id }) => id === wayId) ?? ways[0]
  if (!way) return { columns: [], rows: [] }
  const rows = way.trips.filter((trip) => pattern === null || trip.pattern === pattern)
  const used = new Set(way.patterns.flatMap((one, i) => (pattern === null || i === pattern ? one.stops : [])))
  const all = way.stops.map((stop, at) => ({ ...stop, at })).filter(({ at }) => used.has(at))
  // The first and last stop always show, marked or not.
  const shown = hasTimepoints && stops === 'timepoints' ? all.filter(({ isTimepoint }, i) => isTimepoint || i === 0 || i === all.length - 1) : all
  const text = (id: string, label: string, value: (trip: TimetableTrip) => string, width: number): Column<TimetableTrip> => ({ id, label, width, value })
  const headsigns = new Set(rows.map(({ headsign }) => headsign))
  return {
    rows,
    columns: [
      ...(rows.some(({ block }) => block) ? [text('block', 'Block', ({ block }) => block, 90)] : []),
      ...(headsigns.size > 1 ? [text('headsign', 'Headsign', ({ headsign }) => headsign, 180)] : []),
      ...shown.map(({ name, at }): Column<TimetableTrip> => ({ id: `stop${at}`, label: name, width: Math.min(190, Math.max(100, name.length * 7 + 24)), isTime: true, value: ({ times }) => times[at] ?? null })),
      text('trip', 'Trip ID', ({ id }) => id, 120),
    ],
  }
}
