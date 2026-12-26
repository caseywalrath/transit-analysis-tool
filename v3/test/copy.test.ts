import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { findCopyProblems } from './copyRules.ts'

const SRC = new URL('../src/', import.meta.url)
// about.ts and tips.ts have the sentences shown on hover: what an analysis is for, and what a setting or a term means.
const EXCLUDED = new Set(['ui/warnings.ts', 'ui/about.ts', 'ui/tips.ts', 'ui/controls/gallery.tsx'])
const read = (file: string) => readFileSync(new URL(file, SRC), 'utf8')

const interfaceFiles = () =>
  ['ui/', 'analyses/']
    .filter((folder) => existsSync(new URL(folder, SRC)))
    .flatMap((folder) => readdirSync(new URL(folder, SRC), { recursive: true, encoding: 'utf8' }).filter((name) => /\.tsx?$/.test(name)).map((name) => folder + name))
    .filter((file) => !EXCLUDED.has(file))

const problemsOf = (source: string) => findCopyProblems('planted.tsx', source).map((found) => found.problem)

test('interface text follows the copy rules', () => {
  const problems = interfaceFiles().flatMap((file) => findCopyProblems(file, read(file)).map((found) => `${file}:${found.line} "${found.text}" ${found.problem}`))
  assert.deepEqual(problems, [])
})

test('no dialog freezes the rest of the app', () => {
  const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((name) => /\.tsx?$/.test(name))
  assert.deepEqual(files.filter((file) => /\.showModal\(|::backdrop|\balert\(|\bconfirm\(/.test(read(file))), [])
})

test('longer texts use no banned terms', () => {
  const problems = ['ui/warnings.ts', 'ui/about.ts', 'ui/tips.ts'].flatMap((file) => findCopyProblems(file, read(file))
    .filter((found) => found.problem === 'banned term')
    .map((found) => `${file}:${found.line} "${found.text}" ${found.problem}`))
  assert.deepEqual(problems, [])
})

test('planted: more than six words is too long', () => {
  assert.deepEqual(problemsOf('export const A = () => <p>one two three four five six seven</p>'), ['too long'])
  assert.deepEqual(problemsOf('export const A = () => <p>one two three four five six 7</p>'), ['too long'])
  assert.deepEqual(problemsOf('export const A = () => <p>12 34 56 78 90 11 22</p>'), [])
})

test('planted: banned terms are found', () => {
  assert.deepEqual(problemsOf('export const A = () => <p>Income from ACS</p>'), ['banned term'])
  assert.deepEqual(problemsOf('export const A = () => <p>Service</p>'), ['banned term'])
  assert.deepEqual(problemsOf('export const A = () => <p>Services</p>'), ['banned term'])
  assert.deepEqual(problemsOf('export const A = () => <p>Nearby service areas</p>'), ['banned term'])
})

test('planted: an instruction is found', () => {
  assert.deepEqual(problemsOf('export const A = () => <p>Click the map</p>'), ['instruction'])
  assert.deepEqual(problemsOf('export const A = () => <p>Saved successfully</p>'), ['instruction'])
})

test('planted: a sentence is found', () => {
  assert.deepEqual(problemsOf('export const A = () => <p>Saved here.</p>'), ['sentence'])
  assert.deepEqual(problemsOf('export const A = () => <p>Saved here!</p>'), ['sentence'])
})

test('planted: clean text, values and ignored strings pass', () => {
  const good = `
    type Props = { label: string }
    export const Good = ({ count, name, open, mode }: Props & { count: number; name: string; open: boolean; mode: string }) => {
      const same = mode === 'Services'
      return (
        <section className="a b c d e f g h i j k l m n o p q r s t u v w x y z" aria-label={\`Hide \${name}\`} data-same={String(same)}>
          <p>{count} residents</p>
          <p>{open ? 'Hide panel' : 'Show panel'}</p>
          <p>{open && 'Open now'}</p>
          <Row label="Hourly rate" />
          <h2>Service and cost</h2>
          <h2>Service equity</h2>
          <img src="mark.svg" alt="" />
        </section>
      )
    }
  `
  assert.deepEqual(problemsOf(good), [])
})
