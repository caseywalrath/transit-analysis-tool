import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { databaseName, PREFIX, readValue, writeValue } from '../src/storage.ts'

const filesIn = (folder: string, pattern: RegExp) => {
  const base = new URL(folder, import.meta.url)
  return readdirSync(base, { recursive: true, encoding: 'utf8' }).filter((name) => pattern.test(name)).map((name) => ({ name, text: readFileSync(new URL(name, base), 'utf8') }))
}

test('no storage name in the current app starts with the version 3 prefix', () => {
  const files = filesIn('../../js/', /\.js$/)
  assert.ok(files.length > 50)
  for (const { name, text } of files) assert.ok(!text.includes(PREFIX), name)
})

test('version 3 opens browser storage only through storage.ts', () => {
  for (const { name, text } of filesIn('../src/', /\.tsx?$/)) {
    if (name === 'storage.ts') continue
    assert.doesNotMatch(text, /localStorage|sessionStorage/, name)
    if (/indexedDB\.open/.test(text)) assert.match(text, /indexedDB\.open\(databaseName\(/, name)
  }
})

test('values are saved under the version 3 prefix', () => {
  const saved = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => saved.set(key, value) } })
  assert.equal(writeValue('panel', 'open'), true)
  assert.deepEqual([...saved], [['mat3:panel', 'open']])
  assert.equal(readValue('panel'), 'open')
  assert.equal(databaseName('projects'), 'mat3:projects')
})
