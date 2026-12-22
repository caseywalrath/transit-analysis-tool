// Bundles the app into dist/. The page itself (index.html) is copied as is.
import { build } from 'esbuild'
import { copyFile, mkdir, readFile, rm } from 'node:fs/promises'

const { version } = JSON.parse(await readFile('package.json', 'utf8'))
await rm('dist', { recursive: true, force: true })
await mkdir('dist')
await build({
  entryPoints: { app: 'src/main.tsx', styles: 'src/styles.css' },
  outdir: 'dist',
  bundle: true,
  format: 'iife',
  target: 'es2022',
  minify: true,
  sourcemap: true,
  legalComments: 'linked',
  loader: { '.woff2': 'file' },
  define: { APP_VERSION: JSON.stringify(version), 'process.env.NODE_ENV': '"production"' },
})
await copyFile('node_modules/@fontsource-variable/dm-sans/LICENSE', 'dist/DM-Sans-LICENSE.txt')
