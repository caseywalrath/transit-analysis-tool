// What a printed page says besides its figures.
import './fixtures/fakeDb.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { denver } from './fixtures/denver/servers.ts'
import { ANALYSES } from '../src/analyses/index.ts'
import { changeFt, routesClose } from '../src/engines/transfers.ts'
import { FT_PER_MI, type LngLat } from '../src/engines/paths.ts'
import { assume } from '../src/project/assumptions.ts'
import { setPolicy } from '../src/project/equity.ts'
import type { AnalysisKind, Id, Project, ResultOf } from '../src/project/types.ts'
import { adjustedFor, askedOf } from '../src/ui/print/said.ts'

const project = denver()
const kinds = Object.keys(ANALYSES) as AnalysisKind[]
const place = Object.values(project.features).find((feature) => feature.type === 'point' && feature.role !== 'stop')!
const made = <K extends AnalysisKind>(of: Project, kind: K, inputs: object = {}, selected: Id[] = [place.id]): ResultOf<K> => {
  const start = ANALYSES[kind].start(of, selected)!
  return { ...start, id: kind, name: '', kind, inputsHash: '', output: null, inputs: { ...start.inputs, ...inputs } } as unknown as ResultOf<K>
}
const withChange = (change: (draft: Project) => void): Project => { const own = structuredClone(project); change(own); return own }
const about = (of: Project, kind: AnalysisKind, inputs: object = {}, selected?: Id[]) => Object.fromEntries(askedOf(of, made(of, kind, inputs, selected)))
const adjusted = (of: Project, kind: AnalysisKind) => Object.fromEntries(adjustedFor(of, made(of, kind)))

test('every kind of result says what it is about, and nothing is adjusted in a new project', () => {
  const usual = withChange(({ study }) => { study.near.point = structuredClone(study.near.point) })
  for (const kind of kinds) {
    const said = askedOf(usual, made(usual, kind))
    assert.ok(said.length > 0, kind)
    for (const [label, value] of said) assert.ok(label && value && !/undefined|NaN|null/.test(value), `${kind}: ${label} ${value}`)
    assert.equal(new Set(said.map(([label]) => label)).size, said.length, kind)
  }
  assert.deepEqual(about(project, 'reach', { ids: [place.id] }).From, place.name)
  const all = about(withChange(({ study }) => { delete (study as { areaId?: Id | null }).areaId }), 'demand', {}, [])
  assert.deepEqual([all.Area, all.Around, all.Distance], [undefined, 'Entire project', '1 mi straight'])
  const frequency = about(project, 'frequency', { routes: 'all', time: 'Midday' })
  assert.deepEqual([frequency['Transit routes'], frequency.Day, frequency.Time], ['All', 'Weekday', 'Midday, 9 AM–3 PM'])
})
test('a setting that is not as usual is named with the results that go by it, and with no other', () => {
  const own = withChange((draft) => {
    draft.study.walking.speedMph = 2.8
    draft.study.near.bus = { along: 'straight', miles: 0.5 }
    draft.study.cost.layover = { ...draft.study.cost.layover, percent: 20 }
    draft.study.cost.sparePercent = 25
    draft.study.lowIncome = 'twicePoverty'
    setPolicy(draft, ({ limit }) => { Object.assign(limit, { value: 80 }) })
    assume(draft, 'transferTime', 5)
    assume(draft, 'tripsMiddle', 0.6)
  })
  const before = Object.fromEntries(kinds.map((kind) => [kind, adjusted(project, kind)]))
  const now = Object.fromEntries(kinds.map((kind) => [kind, adjusted(own, kind)])) as Record<AnalysisKind, Record<string, string>>
  /** What someone who did not set it up like this has to know. */
  const news = (kind: AnalysisKind) => Object.keys(now[kind]).filter((label) => now[kind][label] !== before[kind]![label]).sort()
  assert.deepEqual(news('cost'), ['Layover', 'Spare ratio'])
  assert.equal(now.cost.Layover, '20% of revenue hours')
  assert.deepEqual(news('frequency'), ['Layover', 'Near bus stops'])
  assert.ok(news('coverage').includes('Near bus stops') && !news('coverage').includes('Layover'))
  assert.equal(now.coverage['Near bus stops'], '0.5 mi straight')
  assert.ok(news('equity').includes('Low-income'))
  assert.equal(now.times['Transfer time'], '5 min or the walk')
  assert.equal(now.times.Walking, '2.8 mph')
  assert.ok(Object.keys(now.ridership).some((label) => /^Ridership elasticity/.test(label)) && !Object.keys(now.cost).some((label) => /elasticity/.test(label)))
  // With several results on one map, every setting that matters to any of them.
  assert.ok(adjustedFor(own).length >= Math.max(...kinds.map((kind) => Object.keys(now[kind]).length)))
})
test('a transfer is to a transit route that stops close by', () => {
  const at: LngLat = [-105, 39.7]
  const north = (feet: number): LngLat => [at[0], at[1] + feet / FT_PER_MI / 69.09]
  const WALKED = changeFt(0.25)
  const stops = [{ at, routes: ['1', '2'] }, { at: north(WALKED - 30), routes: ['3'] }, { at: north(WALKED + 30), routes: ['4'] }]
  assert.deepEqual([...routesClose([at], stops, WALKED)].sort(), ['1', '2', '3'])
  assert.deepEqual([...routesClose([], stops, WALKED)], [])
})
