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

export const openApp = async (page: Page) => {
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
