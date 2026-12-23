import type { Id, Project, Study } from './types.ts'

/** A new permanent id. The letter in front keeps ids out of number order when used as object keys. */
export function newId(): Id {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return 'x' + Array.from(bytes, (byte) => byte.toString(36).padStart(2, '0')).join('')
}

export const defaultStudy = (): Study => ({
  areaId: null,
  census: { level: 'blockGroup', year: 2024, partial: 'residents' },
  future: null,
  near: { point: { along: 'straight', miles: 0.5 }, bus: { along: 'straight', miles: 0.25 }, rail: { along: 'straight', miles: 0.5 } },
  day: 'weekday',
  feedDate: null,
  dayParts: [
    { name: 'Early', from: 0 },
    { name: 'AM peak', from: 6 * 60 },
    { name: 'Midday', from: 9 * 60 },
    { name: 'PM peak', from: 15 * 60 },
    { name: 'Evening', from: 18 * 60 },
    { name: 'Night', from: 21 * 60 },
  ],
  walking: { speedMph: 3.1, majorCrossingSec: 0, minorCrossingSec: 0, closedStreets: [] },
  cost: { perHour: 200, hours: 'revenue', layover: { percent: 15 }, deadheadPercent: 15, sparePercent: 15, days: { weekday: 255, saturday: 52, sunday: 58 } },
  lowIncome: 'poverty',
})

export const newProject = (name = 'Untitled'): Project => ({
  format: 'transit-analysis',
  version: 3,
  id: newId(),
  name,
  study: defaultStudy(),
  features: {},
  transitRoutes: {},
  groups: {},
  networks: {},
  layers: {},
  results: {},
  order: [],
  files: {},
})
