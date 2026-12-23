import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Element } from '../src/data/overpass.ts'
import { queryFor, shapesIn } from '../src/data/places.ts'
import { PLACES } from '../src/project/places.ts'

test('one question asks for every kind, inside the box, with the lines of transit routes', () => {
  const query = queryFor(['clinics', 'parks', 'transitRoutes'], [-105, 39.6, -104.8, 39.8])
  assert.equal(query, '(nwr[amenity~"^(clinic|doctors)$"](39.6,-105,39.8,-104.8);nwr[leisure=park][name](39.6,-105,39.8,-104.8););out tags center;'
    + '(relation[type=route][route~"^(bus|trolleybus|tram|light_rail|subway|train|monorail|ferry)$"](39.6,-105,39.8,-104.8););out geom(39.6,-105,39.8,-104.8);')
  assert.doesNotMatch(queryFor(['hospitals'], [0, 0, 1, 1]), /relation/)
})
test('the ids of the kinds are all different', () => {
  assert.equal(new Set(PLACES.map(({ id }) => id)).size, PLACES.length)
})

const place = (id: number, more: Partial<Element>): Element => ({ type: 'node', id, lat: 39.7, lon: -104.9, tags: { amenity: 'school' }, ...more })
test('places keep a name, an address and what sort they are', () => {
  const [clinic] = shapesIn('socialServices', [place(1, { tags: { amenity: 'social_facility', social_facility: 'food_bank', name: 'Pantry', 'addr:housenumber': '12', 'addr:street': 'Elm St', 'addr:city': 'Denver', opening_hours: 'Mo-Fr' } })])
  assert.deepEqual(clinic, { geometry: { type: 'point', at: [-104.9, 39.7] }, name: 'Pantry', fields: { name: 'Pantry', type: 'food bank', address: '12 Elm St, Denver' } })
})
test('a kind takes only its own, and grounds are at their middle', () => {
  const found = [place(1, { type: 'way', lat: undefined, lon: undefined, center: { lat: 39.71, lon: -104.91 } }), place(2, { tags: { amenity: 'hospital' } }), place(3, { lat: undefined })]
  assert.deepEqual(shapesIn('schools', found).map(({ geometry }) => geometry), [{ type: 'point', at: [-104.91, 39.71] }])
})
test('a point inside grounds of the same name is the same place, and two stops across a street are not', () => {
  const tags = { amenity: 'school', name: 'East High' }
  const grounds = place(1, { type: 'way', lat: undefined, lon: undefined, center: { lat: 39.7, lon: -104.9 }, tags })
  assert.equal(shapesIn('schools', [grounds, place(2, { tags, lat: 39.701 }), place(3, { tags, lat: 39.75 })]).length, 2)
  const stop = { highway: 'bus_stop', name: 'Colfax & York' }
  assert.equal(shapesIn('busStops', [place(1, { tags: stop }), place(2, { tags: stop, lat: 39.7002 })]).length, 2)
})

const way = (...at: [number, number][]) => ({ type: 'way', role: '', geometry: at.map(([lon, lat]) => ({ lon, lat })) })
const route = (...members: Element['members'] & object): Element => ({ type: 'relation', id: 9, tags: { type: 'route', route: 'light_rail', ref: 'D', name: 'D Line', colour: '#008348', network: 'RTD' }, members })
test('the ways of a transit route join into one line, whichever way each was drawn', () => {
  const [line, ...others] = shapesIn('transitRoutes', [route(way([1, 0], [0, 0]), way([1, 0], [2, 0]), way([3, 0], [2, 0]), { type: 'node', role: 'stop' }, { ...way([9, 9], [9, 8]), role: 'platform' })])
  assert.equal(others.length, 0)
  assert.deepEqual(line, { geometry: { type: 'line', path: [[0, 0], [1, 0], [2, 0], [3, 0]] }, name: 'D Line', color: '#008348', fields: { name: 'D Line', ref: 'D', type: 'light rail', operator: 'RTD' } })
})
test('where a transit route leaves the box it breaks', () => {
  const gone = { type: 'way', role: '', geometry: [null, null] }
  assert.equal(shapesIn('transitRoutes', [route(way([0, 0], [1, 0]), gone, way([4, 0], [5, 0]))]).length, 2)
})
