import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

// Each run is a separate process, because checkGolden registers its own tests.
function run(functions: string, differences: string) {
  const code = `
    import { nodeTier, penaltyKm, roadTier } from './src/engines/walkCost.ts'
    import { checkGolden } from './test/golden.ts'
    await checkGolden('walk-cost', { ${functions} }, ${differences})`
  const env = { ...process.env }
  delete env.NODE_TEST_CONTEXT
  const result = spawnSync(process.execPath, ['--experimental-strip-types', '--input-type=module', '-e', code], { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8', env })
  return { ok: result.status === 0, text: result.stdout + result.stderr }
}
const TIERS = `'WalkCost.roadTier': roadTier, 'WalkCost.nodeTier': nodeTier`
const ALL = `${TIERS}, 'WalkCost.penaltyKm': penaltyKm`

test('a missing port fails unless it is skipped with a reason', () => {
  assert.match(run(TIERS, '{}').text, /WalkCost\.penaltyKm has no version 3 port/)
  assert.equal(run(TIERS, `{ skip: { 'WalkCost.penaltyKm': 'not needed' } }`).ok, true)
  assert.match(run(TIERS, `{ skip: { 'WalkCost.penaltyKm': ' ' } }`).text, /needs a reason/)
  assert.match(run(ALL, `{ skip: { 'WalkCost.gone': 'typo' } }`).text, /matches no recorded case/)
})

test('a changed value is checked, and must really differ', () => {
  const id = 'road-tier-primary-major'
  const flipped = ALL.replace('roadTier,', `(c) => c === 'primary' ? 'minor' : roadTier(c),`)
  assert.equal(run(flipped, `{ changed: { '${id}': { value: 'minor', why: 'test' } } }`).ok, true)
  assert.equal(run(flipped, '{}').ok, false)
  assert.match(run(ALL, `{ changed: { '${id}': { value: 'major', why: 'test' } } }`).text, /no longer differs/)
})
