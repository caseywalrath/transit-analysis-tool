import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { strToU8, unzipSync, zipSync } from 'fflate'
import { textsIn } from '../src/data/feeds.ts'
import { openFiles, type GivenFile } from '../src/data/openFile.ts'
import { writeFile, type ShapeFormat } from '../src/data/writeFile.ts'
import { deadheadText, layoverText } from '../src/format.ts'
import { ridingOf } from '../src/project/assumptions.ts'
import { brokenLinks } from '../src/project/check.ts'
import { newProject } from '../src/project/create.ts'
import { isZone } from '../src/project/microtransit.ts'
import { readProject } from '../src/project/open.ts'
import { shapesOut } from '../src/project/shapesOut.ts'
import { costOf, stopsOf } from '../src/project/transit.ts'
import { hasOwnAreas, travelOf } from '../src/project/travelshed.ts'
import { isFeed, routeKey } from '../src/project/routes.ts'
import type { CostResult, CoverageResult, DemandResult, EquityResult, FlowsResult, FrequencyResult, MicrotransitResult, ParatransitResult, PointFeature, PolygonFeature, Project, ReachResult, RouteReachResult, RidershipResult, ShapesSource, StopsResult, TimesResult } from '../src/project/types.ts'
import { adjustedFor } from '../src/ui/print/said.ts'
import { hasUsualName, nameWithYear } from '../src/resultNames.ts'
import { sampleProject } from './fixtures/sample.ts'

const fixture = (name: string) => readFileSync(new URL(`fixtures/${name}`, import.meta.url))
const file = (name: string, data: string | Uint8Array): GivenFile => ({ name, data: new Blob([data as BlobPart]) })
const open = (...files: GivenFile[]) => openFiles({ files })
const zip = (contents: Record<string, string | Uint8Array>) => zipSync(Object.fromEntries(Object.entries(contents).map(([name, data]) => [name, typeof data === 'string' ? strToU8(data) : data])))
const point = (name: string) => JSON.stringify({ type: 'Feature', properties: { name }, geometry: { type: 'Point', coordinates: [-105, 39.7] } })
const KML = '<kml><Placemark><name>K</name><Point><coordinates>-105,39.7</coordinates></Point></Placemark></kml>'

test('files are recognized by what is in them', async () => {
  const { sets, unread } = await open(file('a.txt', point('A')), file('b.dat', `\uFEFF${KML}`), file('c', 'name;lat;lng\nC;39.7;-105'), file('d.zip', zip({ 'doc.kml': KML, 'images/icon.png': new Uint8Array([137, 80, 78, 71, 0]) })))
  assert.deepEqual(unread, [])
  assert.deepEqual(sets.map(({ name, shapes }) => [name, shapes.map((shape) => shape.name)]).sort(), [['a', ['A']], ['b', ['K']], ['c', ['C']], ['d', ['K']]])
})

test('shapefiles are read from a ZIP or as loose parts, and converted from feet', async () => {
  const expected = (JSON.parse(fixture('files/expected.json').toString()) as Record<string, [number, number][][]>)['lines-feet']!
  const packed = fixture('files/lines-feet.zip')
  const parts = Object.entries(unzipSync(packed)).map(([name, bytes]) => file(name, bytes))
  const [zipped, loose] = [await open(file('lines-feet.zip', packed)), await open(...parts)]
  assert.equal(zipped.sets.length, 1)
  const keyless = ({ sets, unread }: Awaited<ReturnType<typeof open>>) => ({ sets: sets.map(({ key: _, ...set }) => set), unread })
  assert.deepEqual(keyless(loose), keyless(zipped))
  const paths = zipped.sets[0]!.shapes.map(({ geometry }) => (geometry.type === 'line' ? geometry.path : []))
  assert.deepEqual(paths.map((path) => path.map((at) => at.map((value) => Number(value.toFixed(5))))), expected)
  // Several in one ZIP stay apart.
  const both = zip({ ...unzipSync(fixture('files/stops.zip')), ...unzipSync(fixture('files/areas.zip')) })
  assert.equal((await open(file('gis.zip', both))).sets.length, 2)
})

test('a CSV without clear place columns waits to be told them', async () => {
  const given = file('trees.csv', 'kind,northing,easting\nElm,39.7,-105\nOak,39.8,-105.1\n')
  const [set] = (await open(given)).sets
  assert.deepEqual([set!.shapes, set!.table], [[], { columns: ['kind', 'northing', 'easting'], places: null }])
  const [placed] = (await openFiles({ files: [given], places: { [set!.key]: { lat: 'northing', lng: 'easting' } } })).sets
  assert.deepEqual(placed!.shapes.map(({ geometry }) => geometry), [{ type: 'point', at: [-105, 39.7] }, { type: 'point', at: [-105.1, 39.8] }])
})

test('counts of riders can still have places that are chosen by hand', async () => {
  const given = file('riders.csv', 'Stop,Boardings,Coord1,Coord2\nMain,50,39.7,-105\n')
  const [set] = (await open(given)).sets
  assert.deepEqual([set!.counts?.length, set!.table], [1, { columns: ['Stop', 'Boardings', 'Coord1', 'Coord2'], places: null }])
  const [placed] = (await openFiles({ files: [given], places: { [set!.key]: { lat: 'Coord1', lng: 'Coord2' } } })).sets
  assert.deepEqual([placed!.shapes.length, placed!.counts?.length], [1, 1])
})

test('files of the same name are kept apart', async () => {
  const [one, two] = [file('trees.csv', 'kind,a,b\nElm,39.7,-105\n'), file('trees.csv', 'kind,a,b\nOak,-105,39.7\n')]
  const { sets } = await open(one, two, file('trees.json', point('Ash')))
  assert.equal(new Set(sets.map(({ key }) => key)).size, 3)
  const again = await openFiles({ files: [one, two], places: { [sets[0]!.key]: { lat: 'a', lng: 'b' }, [sets[1]!.key]: { lat: 'b', lng: 'a' } } })
  assert.deepEqual(again.sets.map(({ shapes }) => shapes[0]!.geometry), Array(2).fill({ type: 'point', at: [-105, 39.7] }))
})

test('a session that makes no sense leaves the other files alone', async () => {
  const { sets, unread } = await open(file('session.json', JSON.stringify({ version: 4, polygons: [{ properties: {}, geometry: { type: 'Polygon', coordinates: 5 } }] })), file('good.json', point('G')))
  assert.deepEqual([sets.length, unread], [1, [{ name: 'session.json', problem: 'damaged' }]])
})

test('place columns that hold no places can be chosen again', async () => {
  const given = file('trees.csv', 'kind,code,lat,lng\nElm,1700000,,\nOak,1700001,,\n')
  const columns = ['kind', 'code', 'lat', 'lng']
  const read = async (places?: { lat: string; lng: string }) => {
    const { sets: [set], unread } = await openFiles({ files: [given], ...(places && { places: { 0: places } }) })
    assert.deepEqual([unread, set!.shapes], [[], []])
    return [set!.skipped, set!.table]
  }
  assert.deepEqual(await read(), [2, { columns, places: null }])
  // Words, and numbers that are no degrees.
  for (const places of [{ lat: 'kind', lng: 'kind' }, { lat: 'code', lng: 'code' }]) assert.deepEqual(await read(places), [2, { columns, places }])
})

test('Excel text in other encodings', async () => {
  const utf16 = new Uint8Array(new Uint16Array([0xfeff, ...'name\tlat\tlng\nCafé\t39.7\t-105'].map((char) => (typeof char === 'number' ? char : char.charCodeAt(0)))).buffer)
  const latin = Uint8Array.from('name,lat,lng\nCaf\xe9,39.7,-105', (char) => char.charCodeAt(0))
  for (const bytes of [utf16, latin]) assert.equal((await open(file('a.csv', bytes))).sets[0]!.shapes[0]!.name, 'Café')
})

test('what cannot be read is named, with the reason', async () => {
  const feed = zip({ 'stops.txt': 'stop_id,stop_lat,stop_lon\n1,39.7,-105', 'stop_times.txt': 'trip_id\n1' })
  const { sets, feeds, unread } = await open(
    file('photo.png', new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0])), file('feed.zip', feed), file('notes.txt', 'Call Casey'),
    file('empty.geojson', '{"type":"FeatureCollection","features":[]}'), file('feet.csv', 'lat,lng\n1700000,3140000'), file('bad.json', '{"a":'),
    file('cut.zip', zip({ a: 'b' }).slice(0, 40)), file('stray.dbf', new Uint8Array(40)), file('session.json', '{"version":9,"points":[]}'), file('good.json', point('G')),
  )
  assert.deepEqual([sets, feeds].map((all) => all.map(({ name }) => name)), [['good'], ['feed']])
  assert.deepEqual(Object.fromEntries(unread.map(({ name, problem }) => [name, problem])), {
    'photo.png': 'unreadable', 'notes.txt': 'unreadable', 'empty.geojson': 'empty', 'feet.csv': 'projection', 'bad.json': 'unreadable',
    'cut.zip': 'unreadable', 'stray.dbf': 'unreadable', 'session.json': 'newer',
  })
})

test('a session of the current app opens as a project', async () => {
  const { project } = await open(file('My plan.json', fixture('sessions/drawn.json')))
  assert.equal(project!.project.name, 'My plan')
  assert.equal(Object.keys(project!.project.transitRoutes).length, 7)
})

test('a project file holds the project and its files', async () => {
  const project = sampleProject()
  project.files.f = { id: 'f', name: 'parks', kind: 'data', bytes: 3 }
  project.layers.parks = { id: 'parks', name: 'Parks', source: { kind: 'shapes', fileId: 'f', has: ['polygon'] } }
  project.order.push('parks')
  const packed = new Uint8Array(await (await writeFile({ format: 'project', project, files: [{ id: 'f', data: new Blob(['abc']) }] })).arrayBuffer())
  const back = (await open(file('x.transitproject', packed))).project!
  assert.deepEqual(back.project, project)
  assert.deepEqual(brokenLinks(back.project), [])
  assert.deepEqual(back.files.map(({ id, bytes }) => [id, new TextDecoder().decode(bytes)]), [['f', 'abc']])
  // A file that is missing keeps nobody from the rest.
  const { 'project.json': json } = unzipSync(packed)
  assert.deepEqual((await open(file('x', zipSync({ 'project.json': json! })))).project, { project, files: [] })
  assert.equal((await open(file('x', zipSync({ 'project.json': json!.slice(0, -9) })))).unread[0]!.problem, 'damaged')
})

/** Results that only the files of the last versions have. */
const ADDED = ['levels', 'along', 'near', 'fromHere', 'toHere', 'cities', 'districts', 'adaAll', 'walks', 'walksheds', 'toClinic', 'fromClinic', 'people']
// Never made again: each file was written by the version it is named for, and has to open forever.
test('project files of every version open with all they held', async () => {
  for (const name of readdirSync(new URL('fixtures/projects/', import.meta.url))) {
    const { project: found, unread } = await open(file(name, fixture(`projects/${name}`)))
    assert.deepEqual(unread, [], name)
    const { project, files } = found!
    assert.deepEqual([project.version, brokenLinks(project), project.name], [newProject().version, [], 'Colfax study'], name)
    const { loop, waiting, link, clinic } = project.features
    assert.ok(loop?.type === 'route' && waiting?.type === 'route' && link?.type === 'line' && clinic?.type === 'point', name)
    assert.deepEqual([clinic.role, project.study.near.point], [null, { along: 'straight', miles: 0.5 }], name)
    assert.deepEqual([loop.path.length, loop.waypoints, loop.straight, loop.look, loop.notes], [5, [0, 2, 3, 4], [1], { width: 5, dash: 'dotted' }, 'Around downtown'], name)
    assert.deepEqual([waiting.pending, waiting.hidden, link.walkLink, clinic.look?.icon], [[0], true, true, 'rail'], name)
    const { r15 } = project.transitRoutes
    assert.deepEqual([r15!.number, r15!.mode, r15!.costPerHour, r15!.directions[1]!.name], ['15', 'brt', 250, 'Inbound'], name)
    const [whole, short] = r15!.directions[0]!.patterns
    assert.deepEqual([stopsOf(project, whole!), stopsOf(project, short!)], [['s-federal', 's-broadway', 's-york'], ['s-broadway', 's-york']], name)
    assert.deepEqual([whole!.runMinutes, short!.schedule!.weekday], [31, [{ from: 420, to: 540, everyMin: 10 }]], name)
    assert.equal(project.study.areaId, 'downtown', name)
    if (name > 'version-2') assert.deepEqual([project.study.near.bus, (project.features['s-york'] as PointFeature).near], [{ along: 'streets', minutes: 5 }, { along: 'straight', miles: 0.3 }], name)
    if (name > 'version-3') {
      const { downtown, label } = project.features
      const cover = project.results.cover as CoverageResult
      assert.deepEqual([downtown!.look, label?.type === 'text' && label.width], [{ fill: 0.4, opacity: 0.8 }, 90], name)
      // Coverage had one frequency until version 6, and its answers another shape.
      if (name < 'version-6') assert.deepEqual([cover.output, 'frequentMin' in cover.inputs, cover.inputs.time, cover.look], [null, false, undefined, { ramp: 'blues', opacity: 0.4 }], name)
    }
    if (name > 'version-4') {
      const feed = Object.values(project.layers).find(isFeed)!
      const key = (id: string) => routeKey(feed.id, id)
      const [cost, stops] = (['cost', 'stops'] as const).map((kind) => Object.values(project.results).find((result) => result.kind === kind)!) as [CostResult, StopsResult]
      assert.deepEqual([feed.name, feed.source.dates, feed.source.hiddenRouteIds, feed.source.riders], ['City Transit', { weekday: '20260101', saturday: '20260103', sunday: null }, ['BR'], { routes: { BR: { weekday: 9000 } }, stops: { b3: { saturday: 400 } } }], name)
      const copy = Object.values(project.transitRoutes).find(({ replaces }) => replaces?.includes(key('BR')))!
      assert.deepEqual([copy.number, r15!.riders, project.feedDetails!.name], ['1', { weekday: 12000 }, 'Colfax study'], name)
      if (name > 'version-6') assert.equal(cost.output!.routes[copy.id]!.days.weekday!.trips, 68, name)
      assert.ok(stops.output!.stops.length > 5, name)
      assert.ok(textsIn(files.find(({ id }) => id === feed.source.fileId)!.bytes)!['stop_times.txt'], name)
    }
    if (name > 'version-5') {
      const { zonesLayer, 'parks-layer': parks } = project.layers
      const [demand, scores, times] = ['demand', 'scores', 'times'].map((id) => project.results[id]) as [DemandResult, RouteReachResult, TimesResult]
      assert.deepEqual([project.study.future, demand.inputs.future, (zonesLayer!.source as ShapesSource).forecast!.years.length], [{ layerId: 'zonesLayer', year: 2050 }, project.study.future, 2], name)
      assert.deepEqual([zonesLayer!.look?.by?.column, zonesLayer!.filter!.conditions[0]!.op, (parks!.source as ShapesSource).from!.places], ['pop_2050', 'gt', 'parks'], name)
      assert.deepEqual([demand.shade, demand.output!.hexagons[0]!.riders, scores.inputs.lines, 'same' in scores.inputs, times.output!.pairs[0]!.minutes], ['demand', 950.5, ['link'], false, 21.5], name)
    }
    if (name > 'version-6') {
      const [frequent, local] = project.study.standards!
      const feed = Object.values(project.layers).find(isFeed)!
      assert.deepEqual([frequent!.name, frequent!.every, project.transitRoutes.r0!.standard, feed.source.standards], ['Frequent', 15, local!.id, { BR: frequent!.id }], name)
      const [cover, often, scores, demand] = ['cover', 'often', 'scores', 'demand'].map((id) => project.results[id]) as [CoverageResult, FrequencyResult, RouteReachResult, DemandResult]
      assert.deepEqual([cover.output!.near.length, cover.output!.groups[0]!.id, cover.inputs.time, often.output!.streets[0]!.every, demand.inputs.without!.under], [5, 'poverty', 'Midday', 5, true], name)
      // Route scores until version 8, with a score in place of what is within some minutes.
      assert.deepEqual([scores.kind, scores.inputs.minutes, scores.inputs.lines, scores.output, scores.inputsHash], ['routeReach', 45, ['link'], null, ''], name)
    }
    if (name > 'version-7') {
      const { scores, riders, closer, fair } = project.results
      assert.deepEqual([scores!.name, (riders as RidershipResult).output!.routes.r15!.nearby, (closer as TimesResult).output!.hexagons.length, (fair as EquityResult).inputs.network], ['Route Reach 2', { all: 1500, perAcre: 12.5 }, 1, 'compare'], name)
      // Its classes were made to hold as many values each, and still end where they did.
      assert.deepEqual(Object.values(project.layers).map(({ look }) => look?.by).find((by) => by?.edges), { column: 'width', numbers: true, edges: [0, 10, 20, 30, 40, 50], method: 'quantile' }, name)
      assert.deepEqual([project.study.pairs, project.transitRoutes.r0!.network, ridingOf(project.study).transferMin], [{ r15: 'r0' }, 'existing', 4], name)
    }
    if (name.startsWith('version-11')) {
      const { uptown } = project.features
      assert.deepEqual([uptown?.type === 'polygon' && uptown.studyArea, Object.values(project.results).filter(({ output }) => output).length], [true, 8], name)
    }
    if (name.startsWith('version-14')) {
      const micro = project.results.micro as MicrotransitResult
      assert.deepEqual([micro.estimate!.total[1]!.cost, micro.inputs.waitMin, micro.output!.zones[0]!.waits.length], [642_600, 20, 1], name)
    }
    if (name.startsWith('version-15')) assert.deepEqual([project.results.share!.kind, project.results.share!.inputs], ['commingling', { zones: (project.results.micro as MicrotransitResult).inputs.zones.slice(0, 1), hours: (project.results.micro as MicrotransitResult).inputs.hours, adaTrips: 25, longDetours: true }], name)
    // Every legend showed until version 16.
    assert.deepEqual([...Object.values(project.results), ...Object.values(project.layers)].filter(({ keepsLegend, id }) => !keepsLegend && !ADDED.includes(id)).map(({ id }) => id), name.startsWith('version-16') ? ['cover'] : ['version-17', 'version-18', 'version-19', 'version-20', 'version-21', 'version-22', 'version-23', 'version-24', 'version-25'].some((one) => name.startsWith(one)) ? ['cover', 'away'] : [], name)
    // Until version 18 a Travelshed by transit always had what is as near on foot, and no area of each place.
    if (name.startsWith('version-17')) assert.deepEqual([travelOf((project.results.away as ReachResult).inputs), hasOwnAreas(project.results.away)], ['both', false], name)
    // Until version 19 a polygon had no service of its own as a microtransit zone.
    if (name.startsWith('version-18')) assert.deepEqual([travelOf((project.results.away as ReachResult).inputs), Object.keys(project.features).some((id) => isZone(project, id)), (project.results.micro as MicrotransitResult).inputs.waitMin], ['transit', false, 20], name)
    // Until version 20 a zone had one hub.
    if (name.startsWith('version-19')) assert.deepEqual([(project.features.uptown as PolygonFeature).zone, (project.results.micro as MicrotransitResult).inputs.points, 'hub' in project.results.share!.inputs], [{ hours: { weekday: { from: 420, to: 1140 }, saturday: null, sunday: null }, waitMin: 10, points: ['site'], longDetours: true }, ['s-broadway'], false], name)
    // Until version 21 Connections were between the cities of an area, and a map of commutes had arrows only where someone asked.
    if (name.startsWith('version-20')) {
      const inputs = (id: string) => (project.results[id] as FlowsResult).inputs
      assert.deepEqual([inputs('fromHere'), inputs('toHere'), inputs('cities')], [{ areaId: 'downtown', lines: 'all', arrows: 0 }, { areaId: 'downtown', show: 'home', pay: 'low', lines: 'all' }, { show: 'connections', lines: 'all', between: ['downtown'] }], name)
      assert.deepEqual(inputs('districts'), { show: 'connections', between: ['downtown', 'uptown'], minutes: 45, transit: { routes: 'all', from: 420, to: 480 } }, name)
      // Areas around some points were a way to divide a map. They are now places that each have an area of their own.
      const around = (id: string) => (project.results[id] as DemandResult).inputs
      assert.deepEqual(around('walksheds'), { around: ['clinic', 's-york'], within: { along: 'streets', minutes: 10 }, separate: true }, name)
    }
    // Until version 22 the streets of Service Levels could have who is near them as well, and Market Analysis had no transit routes.
    if (name.startsWith('version-21')) {
      const [levels, along] = [project.results.levels, project.results.along] as FrequencyResult[]
      assert.deepEqual([levels!.name, levels!.inputs, Object.keys(levels!.output!), along!.inputs], ['Downtown Service Levels, 2050', { routes: 'all', areaId: 'downtown', names: true, time: 'Midday' }, ['streets'], { routes: 'all', lines: ['link'], time: 'Midday' }], name)
      // Without people it has no year to name.
      assert.equal(nameWithYear(project, levels!), 'Downtown Service Levels')
      assert.ok(hasUsualName(project, along!) && hasUsualName(project, project.results.near!), name)
    }
    // Version 23 has both directions of a location, trips between areas, stretches of a route and feeds in neither network. Nothing from before changes.
    if (name.startsWith('version-22')) {
      const { toClinic, fromClinic } = project.results
      assert.deepEqual([(toClinic as TimesResult).inputs.measure, (toClinic as TimesResult).output!.hexagons[0]!.value, (fromClinic as ReachResult).inputs.to], ['to', 22, undefined], name)
      assert.deepEqual(Object.values(project.layers).find(isFeed)!.source.networks, { BR: 'existing', CX: 'both' }, name)
    }
    // Until version 24 homes or jobs alone supported a frequency, and there could be one of every 10 minutes before the others.
    if (name.startsWith('version-25')) {
      const zone = (project.features.uptown as PolygonFeature).zone!
      assert.equal(zone.longDetours, true)
      assert.equal((project.results.micro as MicrotransitResult).inputs.longDetours, true)
      const solo = readProject({ ...project, version: 25, features: { ...project.features, uptown: { ...project.features.uptown, zone: { hours: zone.hours, alone: true } } } })
      assert.equal((solo.features.uptown as PolygonFeature).zone!.alone, true)
    }
    if (name.startsWith('version-24')) {
      assert.equal(project.study.assumptions?.saturdayShare, 35)
      assert.equal(project.study.assumptions?.sundayShare, 25)
      const custom = readProject({ ...project, version: 24, study: { ...project.study, assumptions: { saturdayShare: 0 } } })
      assert.equal(readProject(custom).study.assumptions?.saturdayShare, 0)
    }
    if (name.startsWith('version-23')) {
      assert.deepEqual([project.study.assumptions, 'tenMinute' in project.study], [{ saturdayShare: 35, sundayShare: 25, transferTime: 4, densityHigh: 44, densityMedium: 13 }, false], name)
      const [places, parts] = [project.results.demand as DemandResult, project.results.parts as RouteReachResult]
      assert.deepEqual([places.output!.hexagons.map(({ supports }) => supports), 'tenMinute' in places.output!], [places.output!.hexagons.map((_, i) => i % 5), false], name)
      const [route] = parts.output!.routes
      assert.deepEqual([route!.supports, route!.segments!.all.map(({ supports }) => supports), 'tenMinute' in parts.output!, parts.locked], [1, [0, null], false, true], name)
    }
    if (name.startsWith('version-16')) assert.equal(project.features.label!.look!.atZoom, 12.5, name)
    if (name.startsWith('version-13') || name.startsWith('version-14')) {
      const para = project.results.para as ParatransitResult
      assert.deepEqual([project.study.paratransit!.trips, para.estimate!.base.trips, para.output!.base.sqMi], [120_000, 120_000, 2], name)
    }
    const { source } = project.layers['parks-layer']!
    const data = JSON.parse(new TextDecoder().decode(files.find(({ id }) => id === source.fileId)!.bytes)) as GeoJSON.FeatureCollection
    assert.equal(data.features[0]!.properties![(source as ShapesSource).nameColumn!], 'Civic Center Park', name)
  }
})

test('a site of version 1 is a point that keeps its look and distance', () => {
  const { study: { near: { point, ...near }, ...study }, ...project } = sampleProject()
  const old = (feature: object) => readProject(structuredClone({ ...project, version: 1, study: { ...study, near: { ...near, site: { along: 'straight', miles: 0.7 } } }, features: { ...project.features, site: { type: 'point', id: 'site', name: 'Union Station', at: [-105, 39.75], role: 'site', ...feature } } }))
  const { study: { near: distances }, features, version } = old({ near: { along: 'streets', minutes: 5 } })
  assert.deepEqual([version, distances.point.miles, distances.bus], [newProject().version, 0.7, near.bus])
  assert.deepEqual(features.site, { type: 'point', id: 'site', name: 'Union Station', at: [-105, 39.75], role: null, near: { along: 'streets', minutes: 5 }, look: { color: '#b83280', size: 14, icon: 'ring' } })
  assert.deepEqual(features['s-york'], project.features['s-york'])
  assert.deepEqual((old({ look: { icon: 'star', opacity: 0.5 } }).features.site!.look), { color: '#b83280', size: 14, icon: 'star', opacity: 0.5 })
  assert.ok(point)
})

test('up to version 2, the inside of a polygon was as strong as its outline allowed', () => {
  const project = sampleProject()
  const layer = { id: 'parks', name: 'Parks', source: { kind: 'shapes', fileId: 'f', has: ['polygon'] }, look: { opacity: 0.5 } }
  const old = structuredClone({ ...project, version: 2, files: { f: { id: 'f', name: 'f', kind: 'data', bytes: 1 } }, layers: { parks: layer }, order: [...project.order, 'parks'] }) as unknown as Project
  old.features.downtown!.look = { opacity: 0.6, color: '#111111' }
  old.features.trail!.look = { opacity: 0.6 }
  old.features.edge = { ...old.features.downtown!, id: 'edge' } as Project['features'][string]
  old.order.push('edge')
  old.study.areaId = 'edge'
  const { features, layers, version } = readProject(old)
  assert.deepEqual([version, features.downtown!.look, features.trail!.look, layers.parks!.look, features.edge!.look], [newProject().version, { opacity: 0.6, color: '#111111', fill: 0.15 }, { opacity: 0.6 }, { opacity: 0.5, fill: 0.1 }, { opacity: 0.6, color: '#111111' }])
})

test('up to version 8, layover and deadhead were shares of running time, and the same hours stay', () => {
  for (const [layover, deadhead, says] of [[15, 15, ['13% of revenue hours', '11.5% of platform hours']], [20, 0, ['16.7% of revenue hours', '0% of platform hours']], [0, 200, ['0% of revenue hours', '66.7% of platform hours']]] as const) {
    const project = sampleProject()
    const old = structuredClone({ ...project, version: 8, study: { ...project.study, cost: { ...project.study.cost, hours: 'platform', layover: { percent: layover }, deadheadPercent: deadhead } } }) as unknown as Project
    const now = readProject(old)
    const { runningHours, layoverHours, deadheadHours } = costOf(now, now.transitRoutes.r15!).perDay.weekday
    assert.ok(Math.abs(layoverHours - runningHours * layover / 100) < 1e-9 && Math.abs(deadheadHours - runningHours * deadhead / 100) < 1e-9)
    assert.deepEqual([layoverText(now.study.cost), deadheadText(now.study.cost)], says)
    assert.deepEqual(readProject(structuredClone(now)), now)
    // What was usual then is not something that was adjusted.
    assert.equal(adjustedFor(now).some(([label]) => label === 'Layover'), layover !== 15)
  }
})

test('an export holds transit routes by direction, and what is drawn', () => {
  const project = sampleProject()
  const all = shapesOut(project, project.order.filter((id) => !['colfax-path', 'broadway-path'].includes(id)))
  const routes = all.filter(({ fields }) => fields.type === 'Transit route')
  assert.deepEqual(routes.map(({ name, fields }) => [fields.number, name, fields.direction, fields.trips]), [['15', 'Colfax', 'Eastbound', 64], ['15', 'Colfax', 'Westbound', 64], ['0', 'Broadway', 'Southbound', 64], ['0', 'Broadway', 'Northbound', 64]])
  assert.ok(routes[0]!.geometry.type === 'line' && routes[1]!.geometry.type === 'line')
  assert.deepEqual(routes[1]!.geometry.path, routes[0]!.geometry.path.toReversed())
  assert.deepEqual(all.find(({ name }) => name === 'Colfax & Broadway')!.fields, { type: 'Stop', routes: '15, 0' })
  assert.equal(all.length, 4 + project.order.length - 1 - 2 - 2)
  // One transit route by itself brings its stops and not its drawing.
  assert.deepEqual(shapesOut(project, ['r15']).map(({ name }) => name), ['Colfax', 'Colfax', 'Colfax & Federal', 'Colfax & Broadway', 'Colfax & York'])
  assert.deepEqual(shapesOut(project, ['colfax-path']).map(({ fields }) => fields.type), ['Line'])
})

test('every export can be opened again', async () => {
  const project = sampleProject()
  const shapes = shapesOut(project, project.order.filter((id) => !['colfax-path', 'broadway-path'].includes(id)))
  const count = (of: readonly { geometry: { type: string } }[]) => ['point', 'line', 'polygon'].map((type) => of.filter(({ geometry }) => geometry.type === type).length)
  for (const format of ['geojson', 'csv', 'kml', 'shapefile'] satisfies ShapeFormat[]) {
    const { sets, unread } = await openFiles({ files: [{ name: `out.${format}`, data: await writeFile({ format, shapes, title: 'Colfax study' }) }] })
    assert.deepEqual(unread, [], format)
    const back = sets.flatMap((set) => set.shapes)
    assert.deepEqual(count(back), count(shapes), format)
    const line = back.find(({ geometry }) => geometry.type === 'line')!
    assert.deepEqual([line.name, line.color, line.fields.mode, line.fields.trips], ['Colfax', '#1f6fb2', 'Bus', 64], format)
  }
})
