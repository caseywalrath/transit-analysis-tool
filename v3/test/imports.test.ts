import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { posix } from 'node:path'
import { test } from 'node:test'
import ts from 'typescript'

const SRC = new URL('../src/', import.meta.url)

// What a folder may import from. A target is allowed when it sits in the same folder or matches `allow`, and never when it
// matches `anythingBut`. Entries ending in "/" match a folder; other entries match one file or one package exactly.
interface Rule {
  allow?: string[]
  anythingBut?: string[]
  packages?: string[]
}

const RULES: Record<string, Rule> = {
  // geojson is only types.
  engines: { allow: [], packages: ['@turf/', 'geojson', 'polyclip-ts', 'polygon-clipping'] },
  project: { allow: ['engines/', 'storage.ts'], packages: ['immer', 'fflate'] },
  data: { allow: ['engines/', 'project/', 'storage.ts', 'config.ts'] },
  worker: { allow: ['engines/', 'project/', 'data/'] },
  analyses: { allow: ['engines/', 'project/', 'data/', 'worker/', 'ui/controls/', 'ui/warnings.ts', 'view.ts', 'format.ts'] },
  map: { anythingBut: ['ui/'] },
  ui: { anythingBut: ['map/'] },
}

// Packages that may be imported only from the places listed. Matched against the folder, or the file name for files in src/.
const PACKAGE_HOMES: Record<string, string[]> = {
  react: ['ui', 'analyses', 'main.tsx'],
  'react-dom': ['ui', 'analyses', 'main.tsx'],
  'lucide-react': ['ui', 'analyses', 'main.tsx'],
  'maplibre-gl': ['map', 'main.tsx'],
  pmtiles: ['data'],
  pbf: ['data'],
  '@mapbox/vector-tile': ['data'],
}

const UNREADABLE = '(not a plain string)'

export interface ImportProblem {
  file: string
  spec: string
  problem: string
}

const matches = (entry: string, path: string) => (entry.endsWith('/') ? path.startsWith(entry) : path === entry)

const packageName = (spec: string) => {
  const parts = spec.split('/')
  return spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0] ?? spec
}

// Every module a source names: static and type-only imports, re-exports, require-style imports, and dynamic or type imports.
function specifiersOf(file: ts.SourceFile): string[] {
  const found: string[] = []
  const literal = (node: ts.Expression | ts.TypeNode | undefined) => (node && ts.isStringLiteral(node) ? node.text : UNREADABLE)
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) found.push(literal(node.moduleSpecifier))
    else if (ts.isExportDeclaration(node) && node.moduleSpecifier) found.push(literal(node.moduleSpecifier))
    else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) found.push(literal(node.moduleReference.expression))
    else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) found.push(literal(node.arguments[0]))
    else if (ts.isImportTypeNode(node)) found.push(ts.isLiteralTypeNode(node.argument) ? literal(node.argument.literal) : UNREADABLE)
    ts.forEachChild(node, visit)
  }
  visit(file)
  return found
}

/** Checks every import in a set of src/ sources, keyed by path relative to src/, and returns each violation. */
export function findImportProblems(files: Record<string, string>): ImportProblem[] {
  const problems: ImportProblem[] = []
  for (const [file, source] of Object.entries(files)) {
    const folder = file.includes('/') ? file.split('/')[0] ?? '' : ''
    const place = folder || file
    const rule = folder ? RULES[folder] : undefined
    const report = (spec: string, problem: string) => problems.push({ file, spec, problem })
    if (folder && !rule) report('', 'folder has no import rules')
    const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    for (const spec of specifiersOf(sf)) {
      if (spec === UNREADABLE) {
        report(spec, 'dynamic import must be a plain string')
      } else if (spec.startsWith('.')) {
        const target = posix.normalize(posix.join(posix.dirname(file), spec))
        if (!/\.(ts|tsx|css)$/.test(spec)) report(spec, 'relative import needs a .ts, .tsx or .css extension')
        else if (target === '..' || target.startsWith('../')) report(spec, 'import leaves src/')
        else if (folder && rule) {
          const top = target.includes('/') ? target.split('/')[0] : ''
          const sameFolder = top === folder
          const allowed = rule.anythingBut ? !rule.anythingBut.some((entry) => matches(entry, target)) : (rule.allow ?? []).some((entry) => matches(entry, target))
          if (!sameFolder && !allowed) report(spec, `${folder} may not import ${target}`)
        }
      } else {
        const name = packageName(spec)
        const home = PACKAGE_HOMES[name]
        if (home && !home.includes(place)) report(spec, `${name} is allowed only in ${home.join(', ')}`)
        if (rule?.packages && !rule.packages.some((entry) => matches(entry, name))) report(spec, `${name} is not allowed in ${folder}`)
      }
    }
  }
  return problems
}

const readSrc = () => {
  const names = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((name) => /\.tsx?$/.test(name))
  return Object.fromEntries(names.map((name) => [name.replaceAll('\\', '/'), readFileSync(new URL(name, SRC), 'utf8')]))
}

const describe = (problems: ImportProblem[]) => problems.map(({ file, spec, problem }) => `${file} "${spec}" ${problem}`)

test('imports in src/ follow the folder rules', () => {
  assert.deepEqual(describe(findImportProblems(readSrc())), [])
})

test('planted: engines import nothing outside themselves except @turf', () => {
  assert.deepEqual(describe(findImportProblems({ 'engines/a.ts': "import { x } from '../project/b.ts'" })), ['engines/a.ts "../project/b.ts" engines may not import project/b.ts'])
  assert.deepEqual(describe(findImportProblems({ 'engines/a.ts': "import '@turf/helpers'\nimport './b.ts'" })), [])
})

test('planted: a package is allowed only where its folder lists it', () => {
  assert.deepEqual(describe(findImportProblems({ 'project/a.ts': "import { z } from 'zod'" })), ['project/a.ts "zod" zod is not allowed in project'])
  assert.deepEqual(describe(findImportProblems({ 'engines/a.ts': "import { produce } from 'immer'" })), ['engines/a.ts "immer" immer is not allowed in engines'])
})

test('planted: data may not import analyses', () => {
  assert.deepEqual(describe(findImportProblems({ 'data/a.ts': "import '../analyses/b.ts'" })), ['data/a.ts "../analyses/b.ts" data may not import analyses/b.ts'])
})

test('planted: worker may not import ui', () => {
  assert.deepEqual(describe(findImportProblems({ 'worker/a.ts': "import '../ui/App.tsx'" })), ['worker/a.ts "../ui/App.tsx" worker may not import ui/App.tsx'])
})

test('planted: analyses may not import storage.ts', () => {
  assert.deepEqual(describe(findImportProblems({ 'analyses/a.ts': "import '../storage.ts'" })), ['analyses/a.ts "../storage.ts" analyses may not import storage.ts'])
})

test('planted: map may not import ui', () => {
  assert.deepEqual(describe(findImportProblems({ 'map/a.ts': "import '../ui/App.tsx'" })), ['map/a.ts "../ui/App.tsx" map may not import ui/App.tsx'])
})

test('planted: ui may not import map', () => {
  assert.deepEqual(describe(findImportProblems({ 'ui/App.tsx': "import '../map/canvas.ts'" })), ['ui/App.tsx "../map/canvas.ts" ui may not import map/canvas.ts'])
})

test('planted: files directly in src/ may import anything relative', () => {
  assert.deepEqual(describe(findImportProblems({ 'view.ts': "import './ui/App.tsx'\nimport './map/canvas.ts'" })), [])
})

test('planted: a relative import needs an extension', () => {
  assert.deepEqual(describe(findImportProblems({ 'ui/App.tsx': "import './Thing'" })), ['ui/App.tsx "./Thing" relative import needs a .ts, .tsx or .css extension'])
})

test('planted: an import may not leave src/', () => {
  assert.deepEqual(describe(findImportProblems({ 'ui/App.tsx': "import '../../outside.ts'" })), ['ui/App.tsx "../../outside.ts" import leaves src/'])
})

test('planted: react is allowed only in ui, analyses and main.tsx', () => {
  assert.deepEqual(describe(findImportProblems({ 'map/a.ts': "import 'react'" })), ['map/a.ts "react" react is allowed only in ui, analyses, main.tsx'])
  assert.deepEqual(describe(findImportProblems({ 'view.ts': "import 'react-dom/client'" })), ['view.ts "react-dom/client" react-dom is allowed only in ui, analyses, main.tsx'])
  assert.deepEqual(describe(findImportProblems({ 'ui/App.tsx': "import 'react'", 'main.tsx': "import 'react-dom'" })), [])
})

test('planted: maplibre-gl is allowed only in map and main.tsx', () => {
  assert.deepEqual(describe(findImportProblems({ 'ui/App.tsx': "import 'maplibre-gl'" })), ['ui/App.tsx "maplibre-gl" maplibre-gl is allowed only in map, main.tsx'])
  assert.deepEqual(describe(findImportProblems({ 'map/a.ts': "import 'maplibre-gl'", 'main.tsx': "import 'maplibre-gl'" })), [])
})

test('planted: a type-only import is checked', () => {
  assert.deepEqual(describe(findImportProblems({ 'engines/a.ts': "import type { X } from '../project/b.ts'" })), ['engines/a.ts "../project/b.ts" engines may not import project/b.ts'])
})

test('planted: a dynamic import is checked', () => {
  assert.deepEqual(describe(findImportProblems({ 'engines/a.ts': "const m = await import('../ui/App.tsx')" })), ['engines/a.ts "../ui/App.tsx" engines may not import ui/App.tsx'])
})

test('planted: a dynamic import must name its file', () => {
  assert.deepEqual(describe(findImportProblems({ 'map/a.ts': 'const m = await import(`./${name}.ts`)' })), ['map/a.ts "(not a plain string)" dynamic import must be a plain string'])
})

test('planted: a re-export is checked', () => {
  assert.deepEqual(describe(findImportProblems({ 'engines/a.ts': "export * from '../project/b.ts'" })), ['engines/a.ts "../project/b.ts" engines may not import project/b.ts'])
})

test('planted: a folder with no rules is reported', () => {
  assert.deepEqual(describe(findImportProblems({ 'extra/a.ts': "import './b.ts'" })), ['extra/a.ts "" folder has no import rules'])
})

test('planted: a file that follows every rule passes', () => {
  const good = {
    'main.tsx': "import 'react-dom'\nimport 'maplibre-gl'\nimport './ui/App.tsx'",
    'view.ts': "import './storage.ts'",
    'storage.ts': '',
    'engines/e.ts': "import '@turf/helpers'\nimport './other.ts'",
    'project/p.ts': "import 'immer'\nimport '../engines/e.ts'\nimport '../storage.ts'",
    'data/d.ts': "import '../config.ts'\nimport '../project/p.ts'",
    'worker/w.ts': "import '../data/d.ts'",
    'analyses/a.ts': "import '../ui/warnings.ts'\nimport '../ui/controls/controls.css'\nimport '../view.ts'\nimport '../worker/w.ts'\nimport 'react'",
    'map/m.ts': "import 'maplibre-gl'\nimport '../project/p.ts'",
    'ui/App.tsx': "import 'react'\nimport './controls/controls.css'\nimport '../ui/warnings.ts'",
  }
  assert.deepEqual(describe(findImportProblems(good)), [])
})

test('packages for files and walking areas load with the worker, not with the page', () => {
  const src = readSrc()
  // Follows what is really loaded. Only `import type` is dropped from the bundle: with `import { type A }` the file still loads.
  const reached = new Set<string>()
  const visit = (file: string) => {
    if (reached.has(file)) return
    reached.add(file)
    for (const [, spec] of (src[file] ?? '').matchAll(/^import\s+(?!type\b)(?:[^'"]*?\s+from\s+)?'([^']+)'/gm)) {
      visit(spec!.startsWith('.') ? posix.normalize(posix.join(posix.dirname(file), spec!)) : spec!)
    }
  }
  visit('main.tsx')
  assert.ok(reached.has('ui/add/adding.ts'))
  for (const name of ['fflate', 'proj4', 'pmtiles', '@turf/buffer', '@turf/polygon-smooth']) assert.ok(!reached.has(name), `${name} is reached from main.tsx`)
})
