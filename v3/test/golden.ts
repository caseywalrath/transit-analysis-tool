// Checks a version 3 port against the values recorded for the current app. The cases and values
// stay in the repository's test/ folder, so both versions answer to the same numbers.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

interface Case { id: string; call: string; args?: unknown[] }
const root = new URL('../../test/', import.meta.url)
const RTOL = 1e-9
const ATOL = 1e-12

// The recorded files store what plain JSON cannot hold as tagged objects; test/run-golden.mjs
// writes them and this mirrors its canon().
function canon(value: unknown): unknown {
  if (typeof value === 'number') return Number.isFinite(value) ? value : { __num__: String(value) }
  if (value instanceof Map) {
    const entries = [...value]
    return entries.every(([key]) => typeof key === 'string')
      ? { __map__: Object.fromEntries(entries.map(([key, item]) => [key, canon(item)])) }
      : { __map__: entries.map(([key, item]) => [canon(key), canon(item)]) }
  }
  if (value instanceof Set) return { __set__: [...value].map(canon) }
  if (Array.isArray(value)) return value.map(canon)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, canon(item)]))
  return value
}

function same(actual: unknown, expected: unknown, path: string, rtol = RTOL): void {
  if (typeof actual === 'number' && typeof expected === 'number') {
    assert.ok(Math.abs(actual - expected) <= Math.max(ATOL, rtol * Math.abs(expected)), `${path}: expected ${expected}, got ${actual}`)
  } else if (actual && expected && typeof actual === 'object' && typeof expected === 'object') {
    assert.equal(Array.isArray(actual), Array.isArray(expected), `${path}: array and object differ`)
    const a = actual as Record<string, unknown>
    const b = expected as Record<string, unknown>
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) same(a[key], b[key], `${path}.${key}`, rtol)
  } else {
    assert.equal(actual, expected, path)
  }
}

interface Differences {
  /** Case ids or call names this version does not have, each with the reason. */
  skip?: Record<string, string>
  /** Cases where version 3 is meant to differ: its own value, and why. Also listed in CHANGELOG.md. */
  changed?: Record<string, { value: unknown; why: string }>
  /** For a small deliberate difference that runs through a whole module, such as a better constant. */
  tolerance?: { relative: number; why: string }
}

/** Runs every recorded case of one module, e.g. checkGolden('walk-cost', { 'WalkCost.roadTier': roadTier }). */
export async function checkGolden(name: string, functions: Record<string, (...args: never[]) => unknown>, { skip = {}, changed = {}, tolerance }: Differences = {}) {
  const { cases } = (await import(new URL(`cases/${name}.mjs`, root).href)).default as { cases: Case[] }
  const golden = JSON.parse(readFileSync(new URL(`golden/${name}.json`, root), 'utf8')) as Record<string, unknown>
  assert.ok(cases.length > 0, `no cases for ${name}`)
  for (const [key, why] of Object.entries(skip)) {
    assert.ok(why.trim(), `skip ${key} needs a reason`)
    assert.ok(cases.some(({ id, call }) => id === key || call === key), `skip ${key} matches no recorded case`)
  }
  for (const [id, { why }] of Object.entries(changed)) {
    assert.ok(why.trim(), `changed ${id} needs a reason`)
    assert.ok(cases.some((item) => item.id === id), `changed ${id} matches no recorded case`)
  }
  for (const { id, call, args } of cases) {
    const reason = skip[id] ?? skip[call]
    if (reason) continue
    test(`${name}: ${id}`, async () => {
      const run = functions[call]
      assert.ok(run, `${call} has no version 3 port`)
      assert.ok(id in golden, `no recorded value for ${id}`)
      const result = canon(await run(...((args ?? []) as never[])))
      const change = changed[id]
      if (!change) return same(result, golden[id], id, tolerance?.relative)
      same(result, canon(change.value), id)
      assert.throws(() => same(result, golden[id], id), `${id} no longer differs from the recorded value`)
    })
  }
}
