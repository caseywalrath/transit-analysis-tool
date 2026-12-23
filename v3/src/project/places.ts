// The kinds of places that can be added from OpenStreetMap, each as a layer of its own.

type Group = 'Transit' | 'Health' | 'Education' | 'Shopping' | 'Community' | 'Recreation'
interface PlaceKindOf<Id extends string> {
  id: Id
  group: Group
  name: string
  /** Its tags, any of which will do: the key, then its values. */
  tag: readonly [key: string, ...values: string[]]
  color: string
  /** Only those with a name. The rest are mostly scraps of land. */
  named?: true
  /** Lines instead of points. */
  lines?: true
}
const kind = <Id extends string>(group: Group, id: Id, name: string, color: string, tag: PlaceKindOf<Id>['tag'], more: Pick<PlaceKindOf<Id>, 'named' | 'lines'> = {}): PlaceKindOf<Id> => ({ id, group, name, color, tag, ...more })

const [BLUE, RED, PURPLE, BROWN, TEAL, GREEN] = ['#2b6cb0', '#c62828', '#8e24aa', '#a0522d', '#0097a7', '#008766']
export const PLACES = [
  kind('Transit', 'busStops', 'Bus stops', BLUE, ['highway', 'bus_stop']),
  kind('Transit', 'stations', 'Stations', BLUE, ['railway', 'station', 'halt', 'tram_stop']),
  kind('Transit', 'busStations', 'Bus stations', BLUE, ['amenity', 'bus_station']),
  kind('Transit', 'transitRoutes', 'Transit routes', BLUE, ['route', 'bus', 'trolleybus', 'tram', 'light_rail', 'subway', 'train', 'monorail', 'ferry'], { lines: true }),
  kind('Health', 'hospitals', 'Hospitals', RED, ['amenity', 'hospital']),
  kind('Health', 'clinics', 'Clinics', RED, ['amenity', 'clinic', 'doctors']),
  kind('Health', 'pharmacies', 'Pharmacies', RED, ['amenity', 'pharmacy']),
  kind('Education', 'schools', 'Schools', PURPLE, ['amenity', 'school']),
  kind('Education', 'colleges', 'Colleges and universities', PURPLE, ['amenity', 'college', 'university']),
  kind('Education', 'libraries', 'Libraries', PURPLE, ['amenity', 'library']),
  kind('Shopping', 'supermarkets', 'Supermarkets', BROWN, ['shop', 'supermarket']),
  kind('Community', 'socialServices', 'Social services', TEAL, ['amenity', 'social_facility']),
  kind('Community', 'communityCenters', 'Community centers', TEAL, ['amenity', 'community_centre']),
  kind('Community', 'worship', 'Places of worship', TEAL, ['amenity', 'place_of_worship']),
  kind('Community', 'townHalls', 'Town halls', TEAL, ['amenity', 'townhall']),
  kind('Community', 'courthouses', 'Courthouses', TEAL, ['amenity', 'courthouse']),
  kind('Community', 'postOffices', 'Post offices', TEAL, ['amenity', 'post_office']),
  kind('Recreation', 'parks', 'Parks', GREEN, ['leisure', 'park'], { named: true }),
  kind('Recreation', 'stadiums', 'Stadiums', GREEN, ['leisure', 'stadium']),
] as const
export type PlaceKind = (typeof PLACES)[number]['id']
export const placeKind = (id: PlaceKind): PlaceKindOf<PlaceKind> => PLACES.find((one) => one.id === id)!
