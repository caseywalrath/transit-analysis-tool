// Bundles the app into dist/. The page itself (index.html) is copied as is.
// --gallery makes the build the browser tests use: it adds the script for controls.html and exposes the
// open project to tests. It is never published.
import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'

const { version } = JSON.parse(await readFile('package.json', 'utf8'))
// The same for the same source, so that the page and the worker can tell whether they belong together.
const sources = (await readdir('src', { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile()).map(({ parentPath, name }) => join(parentPath, name)).sort()
const hash = createHash('sha256')
for (const file of ['pnpm-lock.yaml', ...sources]) hash.update(file).update(await readFile(file))
const id = hash.digest('hex').slice(0, 12)
const testing = process.argv.includes('--gallery')
await rm('dist', { recursive: true, force: true })
await mkdir('dist')
await build({
  entryPoints: { app: 'src/main.tsx', styles: 'src/styles.css', worker: 'src/worker/worker.ts', ...(testing && { gallery: 'src/ui/controls/gallery.tsx' }) },
  outdir: 'dist',
  bundle: true,
  format: 'iife',
  target: 'es2022',
  minify: true,
  sourcemap: true,
  legalComments: 'linked',
  loader: { '.woff2': 'file' },
  // A name that does not change, for index.html to ask for the font early.
  assetNames: '[name]',
  define: { APP_VERSION: JSON.stringify(version), BUILD: JSON.stringify(id), TESTING: String(testing), 'process.env.NODE_ENV': '"production"' },
})
await copyFile('docs/settings.html', 'dist/settings.html')
await copyFile('docs/analysis-guide.html', 'dist/analysis-guide.html')
await copyFile('node_modules/@fontsource-variable/inter/LICENSE', 'dist/Inter-LICENSE.txt')
// The map library loads this itself, as a module.
await copyFile('node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs', 'dist/map-worker.js')
