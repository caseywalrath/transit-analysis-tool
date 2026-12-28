import { analyze } from './helpers.ts'
import type { Page } from '@playwright/test'
import { checkAccess, expect, openApp, openDenver, test, useTheme } from './helpers.ts'

const row = (page: Page, name: string | RegExp) => page.getByRole('treeitem', { name })
const exportAs = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'Export' }).click()
  await page.getByRole('menuitem', { name }).click()
}
const ANSWERED = { timeout: 15000 }
/** Counts instead of opening the browser's print window. */
const countPrints = (page: Page) => page.addInitScript(() => {
  const own = window as Window & { prints?: number }
  own.prints = 0
  window.print = () => { own.prints!++ }
})
const prints = (page: Page) => page.evaluate(() => (window as Window & { prints?: number }).prints)
/** How many sheets of paper it takes. */
const pagesOf = async (page: Page) => [...(await page.pdf({ preferCSSPageSize: true })).toString('latin1').matchAll(/\/Type\s*\/Page\b/g)].length
const closePrint = (page: Page) => page.evaluate(() => dispatchEvent(new Event('afterprint')))

test('presenting leaves the map with its title and legend, and gives everything back', async ({ page }) => {
  await openDenver(page)
  await analyze(page, 'Service Levels')
  const legend = page.getByRole('region', { name: 'Legend' })
  await expect(legend).toBeVisible(ANSWERED)
  const selected = await page.evaluate(() => window.session.store.get().order.find((id) => window.session.store.get().results[id]))
  await page.getByRole('button', { name: 'Present' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(await page.evaluate(() => window.session.store.get().name))
  for (const gone of ['.header', '.side', '.toolbars', '.details', '.table-area', '.map-controls']) await expect(page.locator(gone)).toBeHidden()
  await expect(legend).toBeVisible()
  await expect(page.getByRole('img', { name: 'North' })).toBeVisible()
  await expect(page.locator('.present-sources')).toContainText('American Community Survey')
  await expect.poll(() => page.evaluate(() => window.map.getContainer().clientWidth)).toBe(1280)
  await checkAccess(page)
  // The result is still selected, but no key may delete what cannot be seen.
  await page.keyboard.press('Delete')
  await page.keyboard.press('Control+z')
  expect(await page.evaluate((id) => !!window.session.store.get().results[id!], selected)).toBe(true)
  await page.keyboard.press('Escape')
  await expect(page.locator('.details')).toBeVisible()
  await expect(page.locator('.header')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Present' })).toBeFocused()
  // Without a keyboard there is a button.
  await page.getByRole('button', { name: 'Present' }).click()
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.locator('.header')).toBeVisible()
})

for (const theme of ['light', 'dark'] as const) test(`a result prints on one page with how it came about, ${theme}`, async ({ page }) => {
  await countPrints(page)
  await useTheme(page, theme)
  await openDenver(page)
  await page.evaluate(() => window.session.store.edit('x', ({ study }) => { study.near.bus = { along: 'straight', miles: 0.5 } }))
  await analyze(page, 'Operating Cost')
  await expect(page.locator('.answer .figures').first()).toBeVisible(ANSWERED)
  await page.keyboard.press('Control+p')
  await expect.poll(() => prints(page), ANSWERED).toBe(1)
  const sheet = page.locator('.print')
  await expect(sheet.getByText('Method', { exact: true })).toHaveCount(1)
  await expect(sheet.locator('footer')).toContainText('Rate $200 per revenue hour')
  // Cost has nothing to do with how far is near a stop.
  await expect(sheet.locator('footer')).not.toContainText('Adjusted')
  await expect(sheet.locator('h1')).toHaveText('Operating Cost')
  // Paper is light in either theme.
  expect(await sheet.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe('rgb(255, 255, 255)')
  expect(await page.title()).toMatch(/, Operating Cost$/)
  expect(await pagesOf(page)).toBe(1)
  await closePrint(page)
  await expect(sheet).toHaveCount(0)
  await analyze(page, 'Service Levels')
  await expect(page.locator('.answer .headline').first()).toBeVisible(ANSWERED)
  await exportAs(page, 'Print or PDF')
  await expect.poll(() => prints(page), ANSWERED).toBe(2)
  // Colors beside figures are those of the printed map, over its light base map.
  expect(await sheet.locator('.answer .swatch').first().evaluate((element) => getComputedStyle(element).backgroundColor)).toBe('rgb(104, 145, 139)')
  await expect(sheet.locator('footer')).toContainText('Adjusted')
  await expect(sheet.locator('footer')).toContainText('Near bus stops 0.5 mi straight')
  await expect(sheet.locator('footer')).toContainText('American Community Survey')
  await closePrint(page)
  await analyze(page, 'Service Levels', 'Streets')
  await expect(page.locator('.answer').getByRole('figure', { name: 'Miles of street' })).toBeVisible(ANSWERED)
  await page.keyboard.press('Control+p')
  await expect.poll(() => prints(page), ANSWERED).toBe(3)
  await expect(sheet.locator('footer')).toContainText('Day Weekday')
  await closePrint(page)
  // What does not fit beside the map follows on a second page.
  await analyze(page, 'Area Profile')
  await expect(page.locator('.answer:not([data-stale])')).toContainText('Residents', ANSWERED)
  await page.keyboard.press('Control+p')
  await expect.poll(() => prints(page), ANSWERED).toBe(4)
  await expect(sheet.locator('h1')).toContainText('Area Profile')
  expect(await pagesOf(page)).toBe(2)
  await closePrint(page)
})

test('without results the page is the map and its title', async ({ page }) => {
  await countPrints(page)
  await openApp(page)
  await exportAs(page, 'Print or PDF')
  await expect.poll(() => prints(page), ANSWERED).toBe(1)
  await expect(page.locator('.print h1')).toHaveText('Untitled')
  expect(await pagesOf(page)).toBe(1)
})

test('a page that cannot be made says so, and can be asked for again', async ({ page }) => {
  await countPrints(page)
  await openDenver(page)
  await page.evaluate(() => { const own = HTMLCanvasElement.prototype as { toBlob: unknown; was?: unknown }; own.was = own.toBlob; own.toBlob = (give: (picture: null) => void) => give(null) })
  for (const name of ['Print or PDF', 'Route sheets']) {
    await exportAs(page, name)
    await expect(page.getByRole('status').filter({ hasText: 'Export failed' })).toBeVisible(ANSWERED)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.locator('.print')).toHaveCount(0)
  }
  await page.evaluate(() => { const own = HTMLCanvasElement.prototype as { toBlob: unknown; was?: unknown }; own.toBlob = own.was })
  await exportAs(page, 'Print or PDF')
  await expect.poll(() => prints(page), ANSWERED).toBe(1)
  await expect(page.getByRole('status').filter({ hasText: 'Export failed' })).toHaveCount(0)
  // Also when the browser never said that its window closed.
  await page.keyboard.press('Control+p')
  await expect.poll(() => prints(page), ANSWERED).toBe(2)
  await expect(page.locator('.print')).toHaveCount(1)
})

test('each transit route has a sheet of its own', async ({ page }) => {
  await countPrints(page)
  await openDenver(page)
  await row(page, /Broadway/).first().click()
  const camera = () => page.evaluate(() => JSON.stringify([window.map.getCenter(), window.map.getZoom()]))
  const before = await camera()
  await page.evaluate(() => window.session.store.edit('x', (draft) => { const route = Object.values(draft.transitRoutes).find(({ name }) => /Broadway/.test(name))!; route.notes = 'Shorter on game days'; route.riders = { weekday: 4200 } }))
  await exportAs(page, 'Route sheets')
  await expect.poll(() => prints(page), ANSWERED).toBe(1)
  const sheet = page.locator('.print-sheet')
  await expect(sheet).toHaveCount(1)
  await expect(sheet.locator('h1')).toContainText('Broadway')
  for (const said of ['Riders', '4,200', 'Revenue hours', 'Vehicles', 'Transfers', 'Shorter on game days', 'Rate $200 per revenue hour']) await expect(sheet).toContainText(said)
  expect(await pagesOf(page)).toBe(1)
  expect(await camera()).toBe(before)
  await closePrint(page)
  // Nothing selected: every one that shows.
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await exportAs(page, 'Route sheets')
  await expect.poll(() => prints(page), { timeout: 30000 }).toBe(2)
  const routes = await page.evaluate(() => Object.keys(window.session.store.get().transitRoutes).length)
  expect(routes).toBeGreaterThan(1)
  await expect(sheet).toHaveCount(routes)
  expect(await pagesOf(page)).toBe(routes)
})

test('at tablet width the credits stay above the table, and on a phone the details have the whole width', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 })
  await openDenver(page)
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  const [area, credits] = await Promise.all(['.table-area', '.maplibregl-ctrl-attrib'].map((which) => page.locator(which).boundingBox()))
  expect(credits!.y + credits!.height).toBeLessThanOrEqual(area!.y)
  await page.setViewportSize({ width: 390, height: 780 })
  await page.getByRole('button', { name: 'Show list' }).click()
  await row(page, /Broadway/).first().click()
  await page.getByRole('button', { name: 'Hide list' }).click()
  const details = await page.locator('.details').boundingBox()
  expect([details!.x, details!.width]).toEqual([0, 390])
  await checkAccess(page)
  await page.locator('.details').getByRole('button', { name: 'Close' }).click()
  await expect(page.locator('.details')).toHaveCount(0)
})
