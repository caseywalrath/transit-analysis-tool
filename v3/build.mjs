// Bundles the app into dist/. The page itself (index.html) is copied as is.
// --gallery makes the build the browser tests use: it adds the script for controls.html and exposes the
// open project to tests. It is never published.
import { build } from 'esbuild'
import { copyFile, mkdir, readFile, rm } from 'node:fs/promises'

const { version } = JSON.parse(await readFile('package.json', 'utf8'))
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
  define: { APP_VERSION: JSON.stringify(version), TESTING: String(testing), 'process.env.NODE_ENV': '"production"' },
})
await copyFile('node_modules/@fontsource-variable/inter/LICENSE', 'dist/Inter-LICENSE.txt')
// The map library loads this itself, as a module.
await copyFile('node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs', 'dist/map-worker.js')
