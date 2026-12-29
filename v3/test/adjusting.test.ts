// What a planner can change about the methods: that each number does something, that the usual ones are the ones of before, and that
// every section of Settings can be put back. docs/adjusting.md is held to the same list.
import './fixtures/fakeDb.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mock, test } from 'node:test'
import { answerTo, denver, JOBS } from './fixtures/denver/servers.ts'
import { USES } from '../src/analyses/usedBy.ts'
import { ANALYSES, ON_THE_PAGE, questionOf } from '../src/analyses/index.ts'
import type { Answer } from '../src/data/answering.ts'
import { demand } from '../src/data/demand.ts'
import { routeReach } from '../src/data/routeReach.ts'
import { times } from '../src/data/times.ts'
import { USUAL_RIDING, walksBetween } from '../src/engines/byTransit.ts'
import { withSpares } from '../src/engines/cost.ts'
import { SUPPORTED } from '../src/engines/demand.ts'
import { DETOUR, distMi, type LngLat } from '../src/engines/paths.ts'
import { USUAL_ZONE_DEMAND } from '../src/engines/microtransit.ts'
import { USUAL_DEMAND } from '../src/engines/paratransit.ts'
import { changed, USUAL_ELASTICITIES } from '../src/engines/ridership.ts'
import { assume, assumed, ASSUMPTIONS, elasticitiesOf, GROUPS, limitsNow, limitsOf, paratransitDemandOf, ridingOf, rowsIn, type AssumptionGroupId, type AssumptionId, zoneDemandOf } from '../src/project/assumptions.ts'
import { defaultStudy } from '../src/project/create.ts'
import { policyOf, setPolicy, USUAL_POLICY } from '../src/project/equity.ts'
import { isAdjusted, resetSettings, SETTINGS, type SettingsId } from '../src/project/settings.ts'
import type { AnalysisKind, Id, Project, ResultOf, Study } from '../src/project/types.ts'
import { adjustedFor } from '../src/ui/print/said.ts'

Object.assign(globalThis, { location: { href: 'https://app.test/v3/dist/worker.js' } })
mock.method(globalThis, 'fetch', async (address: string | URL) => (String(address).endsWith('08.csv.gz') ? new Response(new Uint8Array(JOBS)) : new Response(JSON.stringify(answerTo(new URL(String(address)))))))
const JOB = { demand, routeReach, times }
const tools = { pause: async () => {}, progress: () => {} }

const project = denver()
const place = Object.values(project.features).find((feature) => feature.type === 'point' && feature.role !== 'stop')!.id
const area = Object.values(project.features).find((feature) => feature.type === 'polygon')!.id
const ids = Object.keys(ASSUMPTIONS) as AssumptionId[]
const groups = Object.keys(GROUPS) as AssumptionGroupId[]
const settings = Object.keys(SETTINGS) as SettingsId[]
const made = <K extends AnalysisKind>(kind: K, inputs: object = {}, selected: Id[] = []): ResultOf<K> => {
  const start = ANALYSES[kind].start(project, selected)!
  return { ...start, id: kind, name: '', kind, inputsHash: '', output: null, inputs: { ...start.inputs, ...inputs } } as unknown as ResultOf<K>
}
/** Results that go by as much as they can. */
const RESULTS = (Object.keys(ANALYSES) as AnalysisKind[]).map((kind) => (kind === 'reach' ? made(kind, { transit: { routes: 'all' } }, [place]) : made(kind, kind === 'commingling' ? { adaTrips: 10 } : kind === 'flows' ? { show: 'connections', lines: 'without', between: [area] } : {})))
const withNumber = (id: AssumptionId, value: number): Project => { const own = structuredClone(project); assume(own, id, value); return own }
/** Another number, one that its place in the group allows. */
const another = (id: AssumptionId): number => {
  const { usual, min, max } = ASSUMPTIONS[id]
  const row = groups.flatMap((group) => GROUPS[group].rows.map((one, at) => ({ group, at, column: one.ids.indexOf(id) }))).find(({ column }) => column >= 0)!
  const now = limitsNow({}, GROUPS[row.group], row.at, row.column)
  assert.ok(now.min >= min && now.max <= max && now.min <= usual && now.max >= usual && now.min < now.max, id)
  return usual === now.max ? (usual + now.min) / 2 : (usual + now.max) / 2
}

/** Something else in each section. */
const CHANGES: Record<SettingsId, ((study: Study) => void) | null> = {
  near: (study) => { study.near.rail = { along: 'streets', minutes: 15 } },
  walking: (study) => { study.walking.speedMph = 2.8 },
  dayParts: (study) => { study.dayParts[2]!.from = 600 },
  census: (study) => { study.census.partial = 'whole' },
  cost: (study) => { study.cost.sparePercent = 20 },
  equity: (study) => { study.lowIncome = 'twicePoverty' },
  major: (study) => { setPolicy({ study }, ({ major }) => { major.span = 25 }) },
  riding: (study) => { assume({ study }, 'transferTime', 5) },
  supported: (study) => { assume({ study }, 'densityLow', 5) },
  elasticity: (study) => { assume({ study }, 'tripsHigh', 0.8) },
  paratransit: (study) => { study.paratransit = { trips: 120_000 } },
  paratransitDemand: (study) => { assume({ study }, 'responseHigh', 1.5) },
  zoneDemand: (study) => { assume({ study }, 'hubShare', 30) },
  zoneVehicles: (study) => { assume({ study }, 'vehicleSpeed', 15) },
  commingling: (study) => { assume({ study }, 'adaWindow', 20) },
  // Each class goes by itself.
  standards: null,
}

test('every number is in one section, inside its limits', () => {
  assert.deepEqual(groups.flatMap((group) => GROUPS[group].rows.flatMap((row) => row.ids)).sort(), [...ids].sort())
  for (const group of groups) {
    const { title, rows, columns, in: kinds } = GROUPS[group]
    assert.ok(kinds.length, group)
    assert.equal(SETTINGS[group].title, title)
    for (const row of rows) assert.ok(row.ids.length === 1 || row.ids.length === columns?.length, row.label)
    for (const text of [title, ...rows.map(({ label }) => label), ...(columns ?? [])]) assert.ok(text.split(' ').length <= 6 && !text.endsWith('.'), text)
  }
  for (const id of ids) { const { usual, min, max } = ASSUMPTIONS[id]; assert.ok(usual >= min && usual <= max, id) }
})

test('a project that changed nothing goes by the usual numbers', () => {
  assert.deepEqual(ridingOf({}), USUAL_RIDING)
  assert.deepEqual(limitsOf({}), SUPPORTED)
  assert.deepEqual(elasticitiesOf({}), USUAL_ELASTICITIES)
  assert.deepEqual(paratransitDemandOf({}), USUAL_DEMAND)
  assert.deepEqual(zoneDemandOf({}), USUAL_ZONE_DEMAND)
  assert.equal(defaultStudy().assumptions, undefined)
})

test('each number changes the results that say they go by it, and no others', () => {
  const asked = (own: Project) => RESULTS.map((result) => JSON.stringify(questionOf(own, result)))
  const usual = asked(project)
  for (const group of groups) {
    for (const id of GROUPS[group].rows.flatMap((row) => row.ids)) {
      const own = withNumber(id, another(id))
      // Riders and paratransit trips are worked out from the answer, so that the question stays as it is.
      const isOnPage = group === 'elasticity' || group === 'paratransitDemand' || id === 'vehicleAllowance' || id.startsWith('saved')
      if (group === 'elasticity') assert.notDeepEqual(elasticitiesOf(own.study), USUAL_ELASTICITIES, id)
      if (group === 'paratransitDemand') assert.notDeepEqual(paratransitDemandOf(own.study), USUAL_DEMAND, id)
      const differ = asked(own).flatMap((question, i) => (question === usual[i] ? [] : RESULTS[i]!.kind))
      assert.deepEqual(differ.sort(), isOnPage ? [] : (Object.keys(ANALYSES) as AnalysisKind[]).filter((kind) => rowsIn(group, kind).some((row) => row.ids.includes(id))).sort(), id)
    }
  }
})

test('a printed page has words for whatever is not as usual', () => {
  const usual = { ...project, study: defaultStudy() }
  assert.deepEqual(adjustedFor(usual), [])
  for (const id of settings) {
    const change = CHANGES[id]
    if (!change) continue
    const own = structuredClone(usual)
    change(own.study)
    assert.equal(adjustedFor(own).length, 1, id)
  }
  // Each number of each section, not only the one above.
  for (const id of ids) assert.equal(adjustedFor({ ...usual, study: withNumber(id, another(id)).study }).length - adjustedFor(project).length, 1, id)
  const { cost, walking, census, dayParts } = usual.study
  const leaves: [string, (study: Study) => void][] = [
    ...Object.keys(walking).filter((key) => key !== 'closedStreets').map((key): [string, (study: Study) => void] => [key, (study) => { (study.walking as unknown as Record<string, number>)[key]! += 1 }]),
    ...Object.keys(census).map((key): [string, (study: Study) => void] => [key, (study) => { Object.assign(study.census, { [key]: { level: 'tract', year: 2021, partial: 'whole' }[key] }) }]),
    ...dayParts.map(({ name }, i): [string, (study: Study) => void] => [name, (study) => { study.dayParts[i]!.from += 15 }]),
    ...Object.keys(cost.days).map((key): [string, (study: Study) => void] => [key, (study) => { (study.cost.days as Record<string, number>)[key]! += 1 }]),
    ['closedStreets', (study) => { study.walking.closedStreets = [{}] as never }], ['perHour', (study) => { study.cost.perHour += 10 }], ['hours', (study) => { study.cost.hours = 'platform' }],
    ['layover', (study) => { study.cost.layover.percent += 5 }], ['deadhead', (study) => { study.cost.hours = 'platform'; study.cost.deadheadPercent += 5 }],
  ]
  for (const [name, change] of leaves) {
    const own = structuredClone(usual)
    change(own.study)
    assert.equal(adjustedFor(own).length, name === 'deadhead' ? 2 : 1, name)
  }
  // A new part of the cost needs words as well.
  assert.deepEqual(Object.keys(cost).sort(), ['days', 'deadheadPercent', 'hours', 'layover', 'perHour', 'sparePercent'])
})

test('only what is not usual is saved', () => {
  const own = structuredClone(project)
  assume(own, 'transfers', 1)
  assume(own, 'densityHigh', 30)
  assert.deepEqual(own.study.assumptions, { transfers: 1, densityHigh: 30 })
  assume(own, 'transfers', 2)
  assert.deepEqual([own.study.assumptions, assumed(own.study, 'transfers')], [{ densityHigh: 30 }, 2])
  assume(own, 'densityHigh', 26)
  assert.ok(!('assumptions' in own.study))
})

test('a number stays between its neighbors', () => {
  assert.deepEqual(limitsNow({}, GROUPS.elasticity, 0, 1), { min: 0.3, max: 1 })
  assert.deepEqual(limitsNow({}, GROUPS.elasticity, 2, 0), { min: -0.4, max: 0 })
  assert.deepEqual(limitsNow({ assumptions: { densityMedium: 20, everyLow: 45 } }, GROUPS.supported, 0, 0), { min: 20, max: 1000 })
  assert.deepEqual(limitsNow({ assumptions: { everyLow: 45 } }, GROUPS.supported, 1, 1), { min: 15, max: 45 })
  assert.deepEqual(limitsNow({}, GROUPS.riding, 0, 0), { min: 0.05, max: 2 })
})

test('every section can be put back, and only what it holds', () => {
  const kept = { areaId: 'a', future: { layerId: 'l', from: null, to: 2050 } } as unknown as Partial<Study>
  const usual = { ...defaultStudy(), ...kept }
  usual.walking.closedStreets = [7]
  const all = structuredClone(usual)
  for (const id of settings) {
    assert.equal(isAdjusted({ study: usual }, id), false, id)
    const change = CHANGES[id]
    if (!change) { assert.equal(SETTINGS[id].reset, undefined); continue }
    const study = structuredClone(usual)
    change(study)
    change(all)
    assert.deepEqual(settings.filter((one) => isAdjusted({ study }, one)), [id])
    resetSettings({ study }, id)
    assert.deepEqual(study, usual, id)
  }
  assert.deepEqual(settings.filter((one) => isAdjusted({ study: all }, one)), settings.filter((id) => CHANGES[id]))
  for (const id of settings) resetSettings({ study: all }, id)
  assert.deepEqual(all, usual)
})

test('a policy that is the usual one again is not a policy of its own', () => {
  const study = defaultStudy()
  setPolicy({ study }, (policy) => { policy.limit = { kind: 'ratio', value: 0.8 } })
  assert.equal(policyOf(study).limit.kind, 'ratio')
  setPolicy({ study }, (policy) => { policy.limit = { ...USUAL_POLICY.limit } })
  assert.equal(study.equity, undefined)
})

test('walks between stops are found however long they may be', () => {
  // Four in a row, a quarter mile apart, across the edges of the search.
  const stops = Array.from({ length: 12 }, (_, i) => ({ at: [-104.99 + (i % 4) * 0.0047, 39.7 + Math.floor(i / 4) * 0.009] as LngLat }))
  for (const most of [0.25, 0.5, 1]) {
    const wanted = stops.map((from, i) => stops.flatMap(({ at }, to) => (to !== i && distMi(from.at, at) * DETOUR <= most ? [to] : [])))
    assert.deepEqual(Array.from(walksBetween(stops, 3, most), (walks) => (walks ?? []).map(({ to }) => to).sort((a, b) => a - b)), wanted, String(most))
  }
})

async function answer<K extends keyof typeof JOB>(own: Project, kind: K, inputs: object = {}): Promise<NonNullable<ResultOf<K>['output']>> {
  const found = await (JOB[kind] as (question: unknown, use: typeof tools) => Promise<Answer<never>>)(questionOf(own, made(kind, inputs)), tools)
  assert.ok('output' in found, JSON.stringify(found))
  return found.output
}

test('travel times go by the same walks and transfers', async () => {
  const jobs = async (own: Project) => (await answer(own, 'times')).hexagons!.reduce((sum, { value }) => sum + (value ?? 0), 0)
  const usual = await jobs(project)
  assert.ok(await jobs(withNumber('walkFromStop', 0.5)) > usual)
  assert.ok(await jobs(withNumber('transfers', 0)) < usual)
})

test('fewer places are High when High takes more residents and jobs', async () => {
  const own = withNumber('densityHigh', 90)
  const often = async (one: Project) => (await answer(one, 'demand')).hexagons.filter(({ supports }) => supports === 0).length
  assert.ok(await often(own) < await often(project))
  const [before, after] = [await answer(project, 'routeReach'), await answer(own, 'routeReach')]
  const all = structuredClone(own)
  for (const id of ['densityMedium', 'densityLow'] as const) assume(all, id, 60)
  assert.deepEqual(after.routes.map(({ reached }) => reached), before.routes.map(({ reached }) => reached))
  assert.ok((await answer(all, 'routeReach')).routes.some(({ key, supports }) => supports > before.routes.find((one) => one.key === key)!.supports))
})

test('riders follow a change as much as is taken as given', () => {
  const day = { trips: 30, hours: 30, near: 4000, perAcre: 10, pace: 5, group: 'bus' }
  const twice = (own: Project) => changed(1000, day as never, { ...day, trips: 60 } as never, elasticitiesOf(own.study))!
  assert.ok(twice(withNumber('tripsHigh', 0.7)).high < twice(project).high)
  assert.equal(twice(withNumber('nearbyHigh', 0.7)).high, twice(project).high)
})

test('spare vehicles are a share of those that run, rounded up as in the current app', () => {
  for (const [vehicles, percent, all] of [[35, 15, 41], [20, 15, 23], [20, 0, 20], [0, 15, 0], [1, 20, 2]] as const) assert.equal(withSpares(vehicles, percent), all, `${vehicles}, ${percent}%`)
})

const guide = readFileSync(new URL('../docs/adjusting.md', import.meta.url), 'utf8')
test('the guide names every section and every number', () => {
  for (const name of [...settings.map((id) => SETTINGS[id].title), ...groups.flatMap((group) => GROUPS[group].rows.map(({ label }) => label))]) assert.ok(guide.includes(name), name)
})

test('the guide says which sections each analysis goes by', () => {
  const own = structuredClone(project)
  // By time on foot, so that walking counts too.
  for (const kind of ['point', 'bus', 'rail'] as const) own.study.near[kind] = { along: 'streets', minutes: 10 }
  const time = 'AM peak'
  const fullest: Partial<Record<AnalysisKind, ReturnType<typeof made>>> = {
    areaProfile: made('areaProfile', {}, [place]), coverage: made('coverage', { time }), demand: made('demand', { without: { routes: 'all', time } }),
    reach: made('reach', { transit: { routes: 'all' } }, [place]), frequency: made('frequency', { time }),
  }
  const [said, found]: [Partial<Record<AnalysisKind, string>>, Partial<Record<AnalysisKind, string>>] = [{}, {}]
  const named: Partial<Record<AnalysisKind, readonly SettingsId[]>> = {}
  for (const { kind } of RESULTS) {
    // Connections go by other sections than where people live and work.
    const results = [fullest[kind] ?? made(kind, kind === 'commingling' ? { adaTrips: 10 } : {}), ...(kind === 'flows' ? [made(kind, { show: 'connections', lines: 'without', between: [area] })] : [])]
    const asked = (project: Project) => JSON.stringify(results.map((result) => questionOf(project, result)))
    const usual = asked(own)
    const used = settings.filter((id) => {
      const other = structuredClone(own)
      CHANGES[id]?.(other.study)
      if (id === 'near') for (const one of ['point', 'bus'] as const) other.study.near[one] = { along: 'streets', minutes: 12 }
      if (id === 'cost') other.study.cost.layover = { percent: 25 }
      if (id === 'census') other.study.census.year -= 1
      return ON_THE_PAGE[kind]?.includes(id) || asked(other) !== usual
    })
    // Its views go by other sections.
    const view = kind === 'demand' ? ', Places' : kind === 'routeReach' ? ', Routes' : kind === 'coverage' ? ', People' : kind === 'frequency' ? ', Streets and Corridors' : kind === 'commingling' ? ', Commingling' : ''
    const row = guide.split('\n').find((line) => line.startsWith(`| ${ANALYSES[kind].name}${view} |`))
    said[kind] = row?.split('|')[3]?.trim()
    found[kind] = used.map((id) => SETTINGS[id].title).join(', ')
    named[kind] = used
  }
  // What the tooltips say.
  assert.deepEqual(USES, named)
  assert.deepEqual(said, found)
})
