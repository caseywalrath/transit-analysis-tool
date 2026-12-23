// What riders call a feed's stops and transit routes.
import { field } from './csv.ts'
import type { Feed } from './feed.ts'

export interface StopLabel { name: string; code: string }
const known = new WeakMap<Feed, Map<string, StopLabel>>()
export function stopLabels(feed: Feed): Map<string, StopLabel> {
  const found = known.get(feed)
  if (found) return found
  const labels = new Map<string, StopLabel>()
  for (const row of feed.tables['stops.txt']?.rows ?? []) {
    const id = field(row, 'stop_id')
    if (id !== '' && !labels.has(id)) labels.set(id, { name: field(row, 'stop_name'), code: field(row, 'stop_code') })
  }
  known.set(feed, labels)
  return labels
}

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
/** Numbers inside text count as numbers and capitals do not matter: "2" before "10", "A2" before "A10". */
export const naturalCompare = (a: string, b: string): number => Math.sign(collator.compare(a, b))

export interface RouteLabel {
  id: string
  number: string
  name: string
  /** route_type of the feed. */
  type: string
  /** "#rrggbb", or null when the feed has none or white, which cannot be seen on a map. */
  color: string | null
}
const colorOf = (text: string) => {
  const hex = text.replace(/^#/, '').toLowerCase()
  return /^[0-9a-f]{6}$/.test(hex) && hex !== 'ffffff' ? `#${hex}` : null
}
/** In the order riders list them. */
export function routeLabels(feed: Feed): RouteLabel[] {
  return [...feed.routes].map(([id, row]): RouteLabel => ({
    id, number: field(row, 'route_short_name'), name: field(row, 'route_long_name'), type: field(row, 'route_type'), color: colorOf(field(row, 'route_color')),
  })).sort((a, b) => naturalCompare(a.number || a.name || a.id, b.number || b.name || b.id) || naturalCompare(a.id, b.id))
}
