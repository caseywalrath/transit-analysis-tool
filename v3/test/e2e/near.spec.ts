import type { Page } from '@playwright/test'
import type { Project } from '../../src/project/types.ts'
import { sampleProject } from '../fixtures/sample.ts'
import { checkAccess, expect, openApp, stub, test, useTheme } from './helpers.ts'

const CAPITOL: [number, number] = [-104.9805, 39.7385]
const details = (page: Page) => page.getByRole('complementary', { name: 'Details' })
const near = (page: Page) => details(page).getByRole('region', { name: 'Near' })
const value = (page: Page, label: string) => near(page).locator('.c-row').filter({ has: page.getByText(label, { exact: true }) }).locator('.num')
const project = (page: Page) => page.evaluate(() => (window as never as { session: { store: { get: () => unknown } } }).session.store.get()) as Promise<Project>
/** Opens the sample with its site at the capitol, chosen, and the map there. */
async function openSite(page: Page, change?: (project: Project) => void) {
  await openApp(page)
  const sample = sampleProject()
  sample.features.site = { type: 'point', id: 'site', name: 'Capitol', at: CAPITOL, role: 'site', near: { along: 'straight', miles: 0.25 } }
  change?.(sample)
  await page.evaluate((opened) => (window as never as { session: { openNew: (p: unknown) => unknown } }).session.openNew(opened), sample as never)
  await page.getByRole('treeitem', { name: 'Capitol' }).click()
  // What is on the map can be picked up once it is drawn.
  await page.evaluate((center) => new Promise((resolve) => {
    const { map } = window as never as { map: { jumpTo: (camera: unknown) => void; once: (event: string, then: (value: unknown) => void) => void } }
    map.once('idle', resolve)
    map.jumpTo({ center, zoom: 14 })
  }), CAPITOL)
}
const screenPlace = (page: Page, at: [number, number]) => page.evaluate((place) => {
  const { map } = window as never as { map: { project: (p: unknown) => { x: number; y: number }; getContainer: () => HTMLElement } }
  const { x, y } = map.project(place)
  const { left, top } = map.getContainer().getBoundingClientRect()
  return { x: x + left, y: y + top }
}, at)

test('a site shows who lives and works around it, as the current app does', async ({ page }) => {
  await openSite(page)
  await expect(value(page, 'Residents')).toHaveText('3,790')
  await expect(value(page, 'Jobs')).toHaveText('5,846')
  await expect(value(page, 'Area')).toHaveText('0.20 sq mi')
  await checkAccess(page)

  await near(page).getByLabel('Within measured').selectOption({ label: 'min walking' })
  await expect(near(page).getByLabel('Within distance')).toHaveValue('5')
  await expect(value(page, 'Area')).toHaveText('0.15 sq mi')
  // The current app counts 3,116 in an outline that differs by less than a percent.
  await expect.poll(async () => Math.abs(Number((await value(page, 'Residents').textContent())!.replace(',', '')) - 3116)).toBeLessThan(60)
  // Back to the project's own distance.
  await near(page).getByLabel('Within measured').selectOption({ label: 'mi straight' })
  await near(page).getByLabel('Within distance').fill('0.5')
  await expect.poll(async () => (await project(page)).features.site).not.toHaveProperty('near')
})

test('no connection gives a warning and no number', async ({ page }) => {
  await openSite(page, ({ features }) => { (features.site as { near?: unknown }).near = { along: 'streets', minutes: 5 } })
  await expect(value(page, 'Area')).toHaveText('0.15 sq mi')
  // Somewhere new, with every server refusing.
  const refuse = (part: string) => stub(page, part, { status: 403, body: '' })
  for (const server of ['overpass-api.de', 'overpass.private.coffee', 'tigerweb', 'api.census.gov']) await refuse(server)
  const move = (at: [number, number]) => page.evaluate((to) => {
    const { store } = (window as never as { session: { store: { edit: (label: string, change: (draft: Project) => void) => void } } }).session
    store.edit('Move', (draft) => { (draft.features.site as { at: [number, number] }).at = to })
  }, at)
  await move([-104.90, 39.70])
  await expect(near(page)).toContainText('Streets could not be loaded')
  await expect(near(page).locator('.num')).toHaveCount(0)
  await near(page).getByLabel('Within measured').selectOption({ label: 'mi straight' })
  await expect(near(page)).toContainText('Residents and jobs could not be loaded')
  await expect(value(page, 'Residents')).toHaveCount(0)
  await expect(value(page, 'Area')).toBeVisible()
  await checkAccess(page)
  // The connection is back.
  await page.context().unroute(() => true)
  await stub(page, 'tigerweb', { json: { features: [] } })
  await near(page).getByRole('button', { name: 'Retry' }).click()
  await expect(near(page)).toContainText('No census data here')
  await expect(near(page).getByRole('button', { name: 'Retry' })).toHaveCount(0)
  await move(CAPITOL)
})

test('streets and residents seen before stay without a connection', async ({ page }) => {
  await openSite(page, ({ features }) => { (features.site as { near?: unknown }).near = { along: 'streets', minutes: 5 } })
  await expect(value(page, 'Residents')).not.toHaveText('')
  const before = await value(page, 'Residents').textContent()
  for (const server of ['overpass-api.de', 'overpass.private.coffee', 'tigerweb', 'api.census.gov']) await stub(page, server, { status: 403, body: '' })
  await page.reload()
  await page.getByRole('treeitem', { name: 'Capitol' }).click()
  await expect(value(page, 'Residents')).toHaveText(before!)
  await expect(value(page, 'Area')).toHaveText('0.15 sq mi')
  await expect(near(page).getByRole('alert')).toHaveCount(0)
})

test('settings of the project change the figures, in one undo step each', async ({ page }) => {
  await openSite(page, ({ features, study }) => {
    delete (features.site as { near?: unknown }).near
    study.near.site = { along: 'straight', miles: 0.25 }
  })
  await expect(value(page, 'Residents')).toHaveText('3,790')
  const openProject = () => page.locator('header').getByRole('button', { name: 'Colfax study' }).click()
  await openProject()
  await expect(details(page).getByRole('heading', { name: 'Walking' })).toHaveCount(0)
  await details(page).getByLabel('Partly inside').selectOption({ label: 'Counted whole' })
  await details(page).getByLabel('Areas').selectOption({ label: 'Tracts' })
  await checkAccess(page)
  await page.getByRole('treeitem', { name: 'Capitol' }).click()
  await expect(value(page, 'Residents')).toHaveText('14,795')
  await page.keyboard.press('Control+z')
  await expect(value(page, 'Residents')).toHaveText('11,341')
  await page.keyboard.press('Control+z')
  await expect(value(page, 'Residents')).toHaveText('3,790')
  await openProject()
  await details(page).getByLabel('Sites measured').selectOption({ label: 'min walking' })
  await expect(details(page).getByRole('heading', { name: 'Walking' })).toBeVisible()
  await expect(details(page).getByLabel('Sites distance')).toHaveValue('5')
})

test('figures follow a site as it is dragged', async ({ page }) => {
  await openSite(page)
  await expect(value(page, 'Residents')).toHaveText('3,790')
  const { x, y } = await screenPlace(page, CAPITOL)
  await page.mouse.move(x, y)
  await page.mouse.down()
  const seen = new Set<string>()
  for (let i = 1; i <= 20; i++) {
    await page.mouse.move(x + i * 4, y - i * 2)
    await page.waitForTimeout(40)
    seen.add((await value(page, 'Residents').textContent()) ?? '')
  }
  expect([...seen].filter((text) => text && text !== '3,790').length).toBeGreaterThan(2)
  await page.mouse.up()
  await page.keyboard.press('Control+z')
  await expect(value(page, 'Residents')).toHaveText('3,790')
})

test('a street can be closed, and a line can be walked along', async ({ page }) => {
  await openSite(page, ({ features, order }) => {
    ;(features.site as { near?: unknown }).near = { along: 'streets', minutes: 5 }
    features.cut = { type: 'line', id: 'cut', name: 'Cut', path: [[-104.9750, 39.7352], [-104.9742, 39.7339]] }
    order.push('cut')
  })
  await expect(value(page, 'Area')).toHaveText('0.15 sq mi')
  // The streets on the map come from tiles that are made in the background.
  const street = await page.evaluate(async () => {
    const { map } = window as never as { map: { queryRenderedFeatures: (options: unknown) => { properties: { name: string; street: number }; geometry: { coordinates: [number, number][] | [number, number][][] } }[]; project: (p: unknown) => { x: number; y: number }; getContainer: () => HTMLElement } }
    for (;;) {
      const found = map.queryRenderedFeatures({ layers: ['near-street'] }).find(({ properties }) => properties.name === 'East 14th Avenue')
      if (found) {
        const line = (found.geometry.coordinates.flat(2) as number[])
        const { x, y } = map.project([(line[0]! + line[2]!) / 2, (line[1]! + line[3]!) / 2])
        const { left, top } = map.getContainer().getBoundingClientRect()
        return { x: x + left, y: y + top }
      }
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  })
  await page.mouse.click(street.x, street.y, { button: 'right' })
  await page.getByRole('menuitem', { name: 'Close stretch of East 14th Avenue' }).click()
  await expect.poll(async () => (await project(page)).study.walking.closedStreets.length).toBe(1)
  await expect(value(page, 'Area')).not.toHaveText('')
  await page.keyboard.press('Control+z')
  await expect.poll(async () => (await project(page)).study.walking.closedStreets.length).toBe(0)

  await page.getByRole('treeitem', { name: 'Cut' }).click()
  await details(page).getByRole('switch', { name: 'Walk link' }).click()
  await expect.poll(async () => (await project(page)).features.cut).toMatchObject({ walkLink: true })
})

test('the outline of a city can be added from search', async ({ page }) => {
  await openApp(page)
  await stub(page, 'nominatim', { json: [{ name: 'Glendale', display_name: 'Glendale, Colorado', lat: '39.7', lon: '-104.93', addresstype: 'city', address: { city: 'Glendale', state: 'Colorado', country_code: 'us' } }, { name: 'Glendale Road', lat: '39.7', lon: '-104.93', addresstype: 'road', address: { country_code: 'us' } }] })
  await stub(page, 'Places_CouSub', { json: { error: { code: 500 } } })
  await page.getByRole('textbox', { name: 'Search' }).fill('Glendale')
  await page.keyboard.press('Enter')
  const add = page.getByRole('button', { name: 'Add boundary of Glendale' })
  await expect(add).toHaveCount(1)
  await add.click()
  await expect(page.getByRole('alert')).toContainText('Boundary not found')
  const ring = [[-104.94, 39.70], [-104.92, 39.70], [-104.92, 39.71], [-104.94, 39.71], [-104.94, 39.70]]
  await stub(page, 'Places_CouSub_ConCity_SubMCD/MapServer/', { json: { features: [] } })
  await stub(page, 'SubMCD/MapServer/4/', { json: { features: [{ type: 'Feature', properties: { BASENAME: 'Glendale', NAME: 'Glendale city' }, geometry: { type: 'Polygon', coordinates: [ring] } }] } })
  await checkAccess(page)
  await add.click()
  await expect(details(page).getByLabel('Name', { exact: true })).toHaveValue('Glendale')
  await expect(details(page).getByRole('switch', { name: 'Study area' })).toBeVisible()
})

test('a site in the dark theme can be read', async ({ page }) => {
  await useTheme(page, 'dark')
  await openSite(page, ({ features }) => { (features.site as { near?: unknown }).near = { along: 'streets', miles: 0.25 } })
  await expect(value(page, 'Residents')).not.toHaveText('')
  await expect(value(page, 'Area')).toHaveText(/sq mi/)
  await checkAccess(page)
})
