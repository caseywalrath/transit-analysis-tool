import { EDGES, classOf } from '../engines/frequency.ts'
import { CHANGED, classOfStreet } from './changes.ts'
import type { CoverageResult, FrequencyResult, ServiceMeasure, ServiceMetric, Street, Study } from './types.ts'
export const HOW_OFTEN = [...EDGES.map((edge, i) => `Every ${edge} min${i ? '' : ' or better'}`), 'Less often']

export const METRICS: Record<ServiceMetric, string> = {
  frequency: 'Frequency', first: 'First trip', last: 'Last trip', span: 'Service span', active: 'Hours with trips', trips: 'Trips per day, both directions', days: 'Days of service', standard: 'Frequency target',
}
export const TARGET = 15
/** What a new target starts at: what the project asks of its most frequent transit routes, or 15 minutes. */
export const targetFor = ({ standards }: Pick<Study, 'standards'>): number => (standards?.length ? Math.min(...standards.map(({ every }) => every)) : TARGET)
const days = ['', 'Weekday', 'Saturday', 'Weekday + Sat', 'Sunday', 'Weekday + Sun', 'Sat + Sun', 'All three days']
const clock = (value: number) => `${Math.floor(value / 60) % 24}:${String(value % 60).padStart(2, '0')}${value >= 1440 ? ' +' + Math.floor(value / 1440) : ''}`
const bins = (edges: number[], labels: string[]) => ({ labels, at: (value: number) => edges.filter((edge) => value >= edge).length })
function scale(metric: ServiceMetric, target: number) {
  switch (metric) {
    case 'frequency': return { labels: HOW_OFTEN, at: classOf }
    case 'standard': return { labels: [`Every ${target} min or better`, 'Less often'], at: (n: number) => Number(n > target) }
    case 'days': return { labels: days.slice(1), at: (n: number) => n - 1 }
    case 'first': return bins([360, 420, 540, 720], ['Before 6 AM', '6 AM hour', '7–9 AM', '9 AM–noon', 'Noon or later'])
    case 'last': return bins([1080, 1200, 1320, 1440], ['Before 6 PM', '6–8 PM', '8–10 PM', '10 PM–midnight', 'Next day'])
    case 'trips': return bins([10, 25, 50, 100], ['Under 10', '10–24', '25–49', '50–99', '100 or more'])
    case 'active':
    case 'span': return bins([6, 12, 16, 20].map((n) => metric === 'span' ? n * 60 : n), ['Under 6 h', '6–12 h', '12–16 h', '16–20 h', '20 h or more'])
  }
}
/** Whether the classes start with the best service, which stands out the most on a map. */
export const bestIsFirst = (measure: ServiceMeasure | null): boolean => ['frequency', 'standard', 'first'].includes(measure?.metric ?? 'frequency')
function upToOf(metric: ServiceMetric, target: number): string[] {
  switch (metric) {
    case 'frequency': return EDGES.map((edge) => `Every ${edge} min or better`)
    case 'standard': return [`Every ${target} min or better`]
    case 'first': return ['Before 6 AM', 'Before 7 AM', 'Before 9 AM', 'Before noon']
    case 'last': return ['Next day', '10 PM or later', '8 PM or later', '6 PM or later']
    case 'trips': return [100, 50, 25, 10].map((trips) => `${trips} or more`)
    case 'active': case 'span': return [20, 16, 12, 6].map((hours) => `${hours} h or more`)
    case 'days': return []
  }
}
/** Of a result, with the time that a frequency is judged at. */
export const levelsOf = ({ output, inputs }: Pick<CoverageResult | FrequencyResult, 'output' | 'inputs'>) => serviceLevels({ ...(output ?? inputs), ...(inputs.time && { time: inputs.time }) })
export function serviceLevels({ metric = 'frequency', target = TARGET, time }: ServiceMeasure & { time?: string } = {}) {
  const { labels, at } = scale(metric, target)
  const isEvery = metric === 'frequency' || metric === 'standard'
  const value = (street: Street, before = false) => isEvery ? (before ? street.before : street.every) : (before ? street.oldLevel : street.level)
  const text = (street: Street, before = false) => {
    const n = value(street, before)
    if (n == null) return null
    if (metric === 'days') return days[n]!
    if (metric === 'first' || metric === 'last') return clock(n)
    if (metric === 'standard') return labels[at(n)]!
    return n
  }
  const changes = metric === 'frequency' ? CHANGED.frequency : metric === 'days' ? ['New', 'Days added', 'Same', 'Days lost', 'Gone', 'Days shifted']
    : ['New', metric === 'first' ? 'Earlier' : metric === 'last' ? 'Later' : metric === 'standard' ? 'Now meets' : 'More', 'Same', metric === 'first' ? 'Later' : metric === 'last' ? 'Earlier' : metric === 'standard' ? 'No longer meets' : 'Less', 'Gone']
  const change = (street: Street) => {
    if (metric === 'frequency') return classOfStreet(street)
    const was = value(street, true), now = value(street)
    if (was == null) return 0
    if (now == null) return 4
    if (metric === 'days' && (was & now) !== was && (was & now) !== now) return 5
    const difference = metric === 'standard' ? at(was) - at(now) : metric === 'first' ? was - now : now - was
    return 2 - Math.sign(difference)
  }
  const heading = metric === 'frequency' ? 'Every (min)' : METRICS[metric] + (metric === 'span' ? ' (min)' : metric === 'standard' ? `, ${time ?? 'best of day'}` : '')
  /** The classes from the best service to the least. */
  const best = metric === 'days' ? [6, 2, 4, 5, 0, 1, 3] : !bestIsFirst({ metric }) ? labels.map((_, i) => labels.length - 1 - i) : labels.map((_, i) => i)
  /** What is of each class or a better one, from the best. The last is everywhere near transit. */
  const upTo = best.map((one, i) => i === best.length - 1 ? 'Any' : upToOf(metric, target)[i] ?? `${labels[one]} or better`)
  // By class, so what stays in one is the same.
  const nearChanges = metric === 'frequency' ? CHANGED.coverage : ['Newly near', metric === 'days' ? 'Better' : changes[1]!, 'Same', metric === 'days' ? 'Worse' : changes[3]!, 'No longer near']
  return { measure: METRICS[metric], labels, best, upTo, changes, nearChanges, change, text, heading, at: (street: Street) => at(value(street) ?? Infinity) }
}
