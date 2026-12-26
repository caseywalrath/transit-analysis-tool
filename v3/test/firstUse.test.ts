// What someone meets first: analyses about what they chose, with only a transit feed or with nothing set up.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ANALYSES } from '../src/analyses/index.ts'
import { shownResult } from '../src/analyses/looks.ts'
import { removeItems, replaceInResults } from '../src/project/arrange.ts'
import { asAnswered, saidOf } from '../src/project/asAnswered.ts'
import { brokenLinks } from '../src/project/check.ts'
import type { AnalysisKind, Project, Result, ResultOf } from '../src/project/types.ts'
import { newName } from '../src/resultNames.ts'
import { sampleProject } from './fixtures/sample.ts'

const begun = <K extends AnalysisKind>(kind: K, project: Project, selected: string[]): ResultOf<K> => ({ id: 'one', name: 'One', kind, inputsHash: '', output: null, ...(ANALYSES[kind].start as (project: Project, selected: string[]) => object)(project, selected) }) as unknown as ResultOf<K>
const holding = (result: Result, change: (draft: Project) => void = () => {}): Project => {
  const project = structuredClone({ ...sampleProject(), results: { [result.id]: result } })
  project.order.unshift(result.id)
  change(project)
  return project
}

test('maps of hexagons are around what was chosen, or in a polygon chosen by itself', () => {
  const project = sampleProject()
  for (const kind of ['demand', 'times'] as const) {
    assert.deepEqual((begun(kind, project, ['r15']).inputs as { around?: string[] }).around, ['r15'])
    const inArea = begun(kind, project, ['downtown']).inputs as { areaId?: string; around?: string[] }
    assert.deepEqual([inArea.areaId, inArea.around], ['downtown', undefined])
    const everywhere = begun(kind, project, []).inputs as { areaId?: string; around?: string[] }
    assert.deepEqual([everywhere.areaId, everywhere.around], [undefined, undefined])
  }
  const asked = (selected: string[]) => { const result = begun('demand', project, selected); return JSON.stringify(ANALYSES.demand.ask(project, result as never)) }
  assert.notEqual(asked(['r15']), asked(['r0']))
  assert.notEqual(asked(['r15']), asked([]))
})
test('what they are around goes along when it is merged, and stops counting when it is deleted', () => {
  const around = (project: Project) => (project.results.one as ResultOf<'demand'> | undefined)?.inputs.around
  const result = begun('demand', sampleProject(), ['r15', 'r0'])
  assert.deepEqual(brokenLinks(holding(result)), [])
  assert.deepEqual(around(holding(result, (draft) => removeItems(draft, ['r15']))), ['r0'])
  const alone = holding(begun('demand', sampleProject(), ['trail']), (draft) => removeItems(draft, ['trail']))
  assert.deepEqual([alone.results.one!.inputs, brokenLinks(alone)], [{}, []])
  const merged = holding(begun('demand', sampleProject(), ['trail']), (draft) => { draft.features.other = { ...draft.features.trail!, id: 'other' } as Project['features'][string]; draft.order.push('other'); replaceInResults(draft, ['trail'], ['other']); removeItems(draft, ['trail']) })
  assert.deepEqual([around(merged), brokenLinks(merged)], [['other'], []])
  assert.equal(brokenLinks(holding({ ...result, inputs: { around: ['gone'] } })).length, 1)
  assert.match(newName(sampleProject(), result, 'one'), /^Routes 15, 0 Market Analysis/)
})
test('an answer goes on saying what it was asked while its inputs change', () => {
  const grid = { lat: 39.7, size: 0.5, west: -105, south: 39.7 }
  const own = begun('times', sampleProject(), [])
  const answered = { ...own, said: saidOf(own), output: { grid, hexagons: [], median: null, residents: 0 } } as unknown as ResultOf<'times'>
  assert.equal(asAnswered(answered), answered)
  const changed = { ...answered, inputs: { ...answered.inputs, minutes: 30 } }
  assert.equal(shownResult(changed).unit, 'Jobs within 45 min')
  assert.equal(asAnswered(changed), asAnswered(changed))
  assert.equal(asAnswered({ ...answered, inputs: { ...answered.inputs, measure: 'between' } }).inputs.measure, 'jobs')
  // Before anything has been worked out it is about its inputs.
  assert.equal(asAnswered({ ...changed, output: null }).inputs.minutes, 30)
  const map = { ...begun('demand', sampleProject(), []), said: { under: true }, output: {} } as unknown as ResultOf<'demand'>
  assert.equal(asAnswered({ ...map, inputs: { without: { routes: 'all', time: 'Midday' } } } as unknown as ResultOf<'demand'>).inputs.without!.under, true)
})
