// The documents point at each other and at the code. A link that leads nowhere sends people and agents to the wrong place.
import assert from 'node:assert/strict'
import { existsSync, globSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { ANALYSES, HEADINGS } from '../src/analyses/index.ts'

const V3 = fileURLToPath(new URL('../', import.meta.url))
const documents = [...globSync('docs/**/*.md', { cwd: V3 }).map((path) => path.replaceAll('\\', '/')), 'README.md', 'CLAUDE.md', 'CHANGELOG.md'].sort()
/** Records of what was, which may name files that are gone. */
const isRecord = (name: string) => name.startsWith('docs/archive/') || name === 'CHANGELOG.md'
const read = (path: string) => readFileSync(path, 'utf8')
/** In version 3, or in the whole repository. */
const isThere = (path: string) => [V3, join(V3, '..')].some((cwd) => globSync(path, { cwd }).length > 0)
const withoutCode = (text: string) => text.replace(/^```[\s\S]*?^```/gm, '')

/** The address that GitHub gives each heading. */
function headingsOf(path: string): Set<string> {
  const seen = new Map<string, number>()
  return new Set([...withoutCode(read(path)).matchAll(/^#{1,6} +(.+?) *$/gm)].map(([, title]) => {
    const plain = title!.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').toLowerCase().replace(/[^\p{L}\p{N}\p{M}_\- ]/gu, '').replaceAll(' ', '-')
    const count = seen.get(plain) ?? 0
    seen.set(plain, count + 1)
    return count ? `${plain}-${count}` : plain
  }))
}

test('every link in the documents leads to a file, and to a heading that is there', () => {
  const broken = documents.flatMap((name) => {
    const from = join(V3, name)
    return [...withoutCode(read(from)).matchAll(/\]\(([^)\s]+)\)/g)].flatMap(([, link]) => {
      if (/^[a-z]+:/.test(link!)) return []
      const [path, heading] = link!.split('#')
      const to = path ? resolve(dirname(from), path) : from
      if (!existsSync(to)) return [`${name}: ${link}`]
      return heading && to.endsWith('.md') && !headingsOf(to).has(heading) ? [`${name}: ${link}, no such heading`] : []
    })
  })
  assert.deepEqual(broken, [])
})

test('every file that a current document names is there', () => {
  const missing = documents.filter((name) => !isRecord(name)).flatMap((name) => [...read(join(V3, name)).matchAll(/`((?:src|test|tools|docs)\/[\w./*-]+)`/g)]
    // The costing tool has its own.
    .filter(([, path]) => !path!.startsWith('src/application/') && !isThere(path!))
    .map(([, path]) => `${name}: ${path}`))
  assert.deepEqual(missing, [])
})

test('every document that a source file names is there', () => {
  const missing = globSync('{src,test}/**/*.{ts,tsx,css}', { cwd: V3 }).flatMap((name) => [...read(join(V3, name)).matchAll(/\bdocs\/[\w/-]+\.md\b/g)]
    .filter(([path]) => !isThere(path)).map(([path]) => `${name}: ${path}`))
  assert.deepEqual(missing, [])
})

test('every document is in the index of its folder', () => {
  const linked = (index: string) => new Set([...read(join(V3, index)).matchAll(/\]\(([^)#\s]+)/g)].map(([, link]) => relative(V3, resolve(V3, dirname(index), link!)).replaceAll('\\', '/')))
  const [current, finished, plans] = ['docs/README.md', 'docs/archive/README.md', 'docs/plans/README.md'].map(linked)
  const lost = documents.filter((name) => name.startsWith('docs/') && !name.endsWith('README.md') && !(isRecord(name) ? finished : name.startsWith('docs/plans/') ? plans : current)!.has(name))
  assert.deepEqual(lost, [])
})

test('every analysis has an entry in the guide that its result links to', () => {
  const guide = read(join(V3, 'docs/analysis-guide.html'))
  const entries = [...guide.matchAll(/<section id="(\w+)"><h2>([^<]+)<\/h2>/g)].map(([, id, name]) => [id, name])
  assert.deepEqual(entries.toSorted(), HEADINGS.flatMap(({ kinds }) => kinds.map((kind) => [kind, ANALYSES[kind].name])).toSorted())
})
