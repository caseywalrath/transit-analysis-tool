import { readFileSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import AxeBuilder from '@axe-core/playwright'
import { expect, test as base, type Page } from '@playwright/test'

/** Playwright's test, failing on any request that leaves this machine unstubbed and on any page or console error. */
export const test = base.extend<{ guard: void }>({
  guard: [
    async ({ context, baseURL }, use) => {
      const local = new URL(baseURL!).origin
      const outside: string[] = []
      const errors: string[] = []
      // On the context, not the page, so requests from workers are caught too. blob: and data: addresses are not requests out.
      await context.route(
        (url) => /^https?:$/.test(url.protocol) && url.origin !== local,
        (route) => {
          outside.push(route.request().url())
          return route.abort()
        },
      )
      context.on('weberror', (webError) => errors.push(`page: ${webError.error().message}`))
      context.on('console', (message) => {
        if (message.type() === 'error') errors.push(`console: ${message.text()} ${message.location().url}`)
      })
      await use()
      expect.soft(outside, 'requests to outside addresses with no stub').toEqual([])
      expect.soft(errors, 'page and console errors').toEqual([])
    },
    { auto: true },
  ],
})

export { expect }

type StubResponse = { contentType?: string; status?: number } & ({ json: unknown; body?: never } | { body: string | Buffer; json?: never })

/** Answers every request whose address contains `urlPart`. Playwright tries the newest route first, so this wins over the guard. */
export const stub = (page: Page, urlPart: string, response: StubResponse) =>
  page.context().route(
    (url) => url.href.includes(urlPart),
    (route) => route.fulfill({ ...response, headers: { 'Access-Control-Allow-Origin': '*' } }),
  )

/** Call before the app loads: the Line tool starts out plain, neither along streets nor as a transit route. Later choices stay. */
export const plainLines = (page: Page) => page.addInitScript(() => {
  for (const name of ['mat3:draw:streets', 'mat3:draw:transit']) if (!localStorage.getItem(name)) localStorage.setItem(name, 'no')
})

/** A plain gray map tile. */
const TILE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGN48eoVAAV6Ar3kCGKKAAAAAElFTkSuQmCC', 'base64')

const sample = (name: string) => JSON.parse(gunzipSync(readFileSync(new URL(`../fixtures/near/${name}.json.gz`, import.meta.url))).toString()) as Record<string, unknown>
const census = sample('census') as { blockGroups: unknown; tracts: unknown; blocks: unknown; residents: Record<string, string>; jobs: Record<string, number> }
export const STREETS = sample('streets')
/** Residents, jobs and streets of a mile of central Denver, as recorded in fixtures/near. Selecting a site asks for them. */
const stubNear = async (page: Page) => {
  for (const [layer, json] of [['11', census.blockGroups], ['10', census.tracts], ['2', census.blocks]]) await stub(page, `Tracts_Blocks/MapServer/${layer as string}/query`, { json })
  for (const [level, digits] of [['tract', 11], ['block%20group', 12]] as const) {
    const rows = Object.entries(census.residents).filter(([id]) => id.length === digits).map(([id, residents]) => [residents, id.slice(0, 2), id.slice(2, 5), id.slice(5, 11), ...(digits > 11 ? [id.slice(11)] : [])])
    await stub(page, `B01003_001E&for=${level}`, { json: [['B01003_001E', 'state', 'county', 'tract', 'block group'], ...rows] })
  }
  await stub(page, '/data/jobs/years.json', { json: { '08': 2024 } })
  await stub(page, '/data/jobs/08.csv.gz', { body: gzipSync(['w_geocode,C000,CE01,CE02,CE03', ...Object.entries(census.jobs).map(([block, jobs]) => `${block},${jobs},0,0,${jobs}`)].join('\n')) })
  for (const server of ['overpass-api.de', 'overpass.private.coffee']) await stub(page, server, { json: STREETS })
}

export const openApp = async (page: Page) => {
  await stubNear(page)
  for (const host of ['basemaps.cartocdn.com', 'server.arcgisonline.com', 'tile.openstreetmap.org']) await stub(page, host, { contentType: 'image/png', body: TILE })
  await page.addInitScript(() => { window.mapPixelRatio = 0.25 })
  await page.goto('/v3/')
  await expect(page.locator('header')).toBeVisible()
}

/** Fails on any WCAG A or AA violation axe can find on the page as it is now. */
export const checkAccess = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  const found = violations.flatMap(({ id, nodes }) => nodes.map(({ target, failureSummary }) => `${id} ${target.join(' ')}: ${failureSummary}`))
  if (found.length) console.log(found.join('\n'))
  expect(found, 'accessibility violations').toEqual([])
}

/** Call before the app loads: it starts with this theme saved. */
export const useTheme = (page: Page, theme: 'light' | 'dark') => page.addInitScript((value) => localStorage.setItem('mat3:theme', value), theme)
