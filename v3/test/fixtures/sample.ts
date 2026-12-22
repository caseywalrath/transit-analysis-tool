// A small Denver project with one of everything, for unit and browser tests.
import { newProject } from '../../src/project/create.ts'
import type { Feature, LngLat, Project, Schedule, TransitRoute } from '../../src/project/types.ts'

const schedule: Schedule = { weekday: [{ from: 360, to: 1320, everyMin: 15 }], saturday: 'none', sunday: 'none' }
const line = (from: LngLat, to: LngLat, steps = 8): LngLat[] =>
  Array.from({ length: steps + 1 }, (_, i) => [from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps])
const stop = (id: string, name: string, at: LngLat): Feature => ({ type: 'point', id, name, at, role: 'stop' })
const route = (id: string, number: string, name: string, color: string, featureId: string, stopIds: string[]): TransitRoute => ({
  id, number, name, color, mode: 'bus', loop: false, schedule, speedMph: 12,
  directions: [
    { id: 0, name: 'Eastbound', patterns: [{ id: `${id}-0`, path: { featureId, reversed: false }, stopIds }] },
    { id: 1, name: 'Westbound', patterns: [{ id: `${id}-1`, path: { featureId, reversed: true }, stopIds }] },
  ],
})

export function sampleProject(): Project {
  const colfax = line([-105.0251, 39.7402], [-104.9403, 39.7402], 16)
  const broadway = line([-104.9875, 39.7600], [-104.9875, 39.7000], 12)
  const features: Feature[] = [
    { type: 'route', id: 'colfax-path', name: 'Colfax', path: colfax, waypoints: [colfax[0]!, colfax.at(-1)!] },
    { type: 'route', id: 'broadway-path', name: 'Broadway', path: broadway, waypoints: [broadway[0]!, broadway.at(-1)!] },
    stop('s-federal', 'Colfax & Federal', [-105.0251, 39.7402]),
    stop('s-broadway', 'Colfax & Broadway', [-104.9875, 39.7402]),
    stop('s-york', 'Colfax & York', [-104.9598, 39.7402]),
    stop('s-alameda', 'Broadway & Alameda', [-104.9875, 39.7111]),
    { type: 'point', id: 'site', name: 'Union Station', at: [-105.0002, 39.7527], role: 'site' },
    { type: 'point', id: 'note-point', name: 'Vacant lot', at: [-104.9700, 39.7250], role: null, groupId: 'ideas' },
    { type: 'line', id: 'trail', name: 'Cherry Creek Trail', path: line([-105.0010, 39.7480], [-104.9450, 39.7110]), groupId: 'ideas', look: { color: '#2f855a', dash: 'dashed' } },
    { type: 'polygon', id: 'downtown', name: 'Downtown', rings: [[[-105.0080, 39.7560], [-104.9830, 39.7560], [-104.9830, 39.7390], [-105.0080, 39.7390], [-105.0080, 39.7560]]] },
    { type: 'text', id: 'label', name: 'Civic Center', at: [-104.9890, 39.7365], text: 'Civic Center' },
  ]
  const routes = [
    route('r15', '15', 'Colfax', '#1f6fb2', 'colfax-path', ['s-federal', 's-broadway', 's-york']),
    route('r0', '0', 'Broadway', '#c0562f', 'broadway-path', ['s-broadway', 's-alameda']),
  ]
  return {
    ...newProject('Colfax study'),
    features: Object.fromEntries(features.map((feature) => [feature.id, feature])),
    transitRoutes: Object.fromEntries(routes.map((item) => [item.id, item])),
    groups: { ideas: { id: 'ideas', name: 'Ideas' } },
    order: ['label', 'r15', 'r0', 's-federal', 's-broadway', 's-york', 's-alameda', 'site', 'ideas', 'note-point', 'trail', 'colfax-path', 'broadway-path', 'downtown'],
  }
}
