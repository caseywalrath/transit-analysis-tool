import type { Page } from '@playwright/test'
import type { Project } from '../../src/project/types.ts'
import { sampleProject } from '../fixtures/sample.ts'
import { checkAccess, expect, openApp, OVERTURE, stub, STREET_SERVERS, test, useTheme } from './helpers.ts'

const CAPITOL: [number, number] = [-104.9805, 39.7385]
const details = (page: Page) => page.getByRole('complementary', { name: 'Details' })
const near = (page: Page) => details(page).getByRole('region', { name: 'Buffer' })
const value = (page: Page, label: string) => near(page).locator('.c-row').filter({ has: page.getByText(label, { exact: true }) }).locator('.num')
const project = (page: Page) => page.evaluate(() => (window as never as { session: { store: { get: () => unknown } } }).session.store.get()) as Promise<Project>
const residents = async (page: Page) => (await value(page, 'Residents').textContent())!.split(' ')[0]!
/** Opens the sample with a point at the capitol, chosen, and the map there. */
async function openPoint(page: Page, change?: (project: Project) => void) {
  await openApp(page)
  const sample = sampleProject()
  sample.features.site = { type: 'point', id: 'site', name: 'Capitol', at: CAPITOL, role: null, near: { along: 'straight', miles: 0.25 } }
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

test('a point shows who lives and works around it, as the current app does', async ({ page }) => {
  await openPoint(page)
  await expect(value(page, 'Residents')).toHaveText('3,790')
  await expect(value(page, 'Jobs')).toHaveText('5,846')
  await expect(value(page, 'Area')).toHaveText('0.20 sq mi')
  await checkAccess(page)
  const credits = page.locator('.maplibregl-ctrl-attrib-inner')
  await expect(credits).toContainText('U.S. Census Bureau')
  await expect(credits).not.toContainText('Overture')

  await near(page).getByRole('radiogroup', { name: 'Within measured' }).getByRole('radio', { name: 'Walking minutes' }).click()
  await expect(near(page).getByLabel('Within distance')).toHaveValue('15')
  await near(page).getByLabel('Within distance').fill('5')
  await expect(value(page, 'Area')).toHaveText('0.15 sq mi')
  await expect(credits).toContainText('Overture Maps')
  // The current app counts 3,116 in an outline that differs by less than a percent.
  await expect.poll(async () => Math.abs(Number((await residents(page)).replace(',', '')) - 3116)).toBeLessThan(60)
  // Back to the project's own distance.
  await near(page).getByRole('radiogroup', { name: 'Within measured' }).getByRole('radio', { name: 'Straight-line miles' }).click()
  await near(page).getByLabel('Within distance').fill('0.5')
  await expect.poll(async () => (await project(page)).features.site).not.toHaveProperty('near')
})

test('no connection gives a warning and no number', async ({ page }) => {
  await openPoint(page)
  await expect(value(page, 'Residents')).not.toHaveText('')
  // Somewhere new, with every server refusing.
  const refuse = (part: string) => stub(page, part, { status: 403, body: '' })
  for (const server of [...STREET_SERVERS, 'tigerweb', 'api.census.gov']) await refuse(server)
  const move = (at: [number, number]) => page.evaluate((to) => {
    const { store } = (window as never as { session: { store: { edit: (label: string, change: (draft: Project) => void) => void } } }).session
    store.edit('Move', (draft) => { (draft.features.site as { at: [number, number] }).at = to })
  }, at)
  await move([-104.90, 39.70])
  await near(page).getByRole('radiogroup', { name: 'Within measured' }).getByRole('radio', { name: 'Walking minutes' }).click()
  await expect(near(page)).toContainText('Streets could not be loaded')
  await expect(near(page).locator('.num')).toHaveCount(0)
  await near(page).getByRole('radiogroup', { name: 'Within measured' }).getByRole('radio', { name: 'Straight-line miles' }).click()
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
  await openPoint(page, ({ features }) => { (features.site as { near?: unknown }).near = { along: 'streets', minutes: 5 } })
  await expect(value(page, 'Residents')).not.toHaveText('')
  const before = await value(page, 'Residents').textContent()
  for (const server of [...STREET_SERVERS, 'tigerweb', 'api.census.gov']) await stub(page, server, { status: 403, body: '' })
  await page.reload()
  await page.getByRole('treeitem', { name: 'Capitol' }).click()
  await expect(value(page, 'Residents')).toHaveText(before!)
  await expect(value(page, 'Area')).toHaveText('0.15 sq mi')
  await expect(near(page).getByRole('alert')).toHaveCount(0)
})

test('settings of the project change the figures, in one undo step each', async ({ page }) => {
  await openPoint(page, ({ features, study }) => {
    delete (features.site as { near?: unknown }).near
    study.near.point = { along: 'straight', miles: 0.25 }
  })
  await expect(value(page, 'Residents')).toHaveText('3,790')
  const openSettings = () => page.getByRole('button', { name: 'Settings' }).click()
  await openSettings()
  await details(page).getByRole('button', { name: 'Census data' }).click()
  await details(page).getByLabel('Apportion by').selectOption({ label: 'Entire area' })
  await details(page).getByLabel('Areas').selectOption({ label: 'Tracts' })
  await checkAccess(page)
  // The point is still selected under them.
  await page.keyboard.press('Escape')
  await expect(value(page, 'Residents')).toHaveText('14,795')
  await page.keyboard.press('Control+z')
  await expect(value(page, 'Residents')).toHaveText('11,341')
  await page.keyboard.press('Control+z')
  await expect(value(page, 'Residents')).toHaveText('3,790')
  await openSettings()
  await details(page).getByRole('button', { name: 'Buffers' }).click()
  await details(page).getByRole('radiogroup', { name: 'Points measured' }).getByRole('radio', { name: 'Walking minutes' }).click()
  await expect(details(page).getByLabel('Points distance')).toHaveValue('15')
})

test('figures follow a point as it is dragged', async ({ page }) => {
  await openPoint(page)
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
  expect([...seen].filter((text) => text && !text.startsWith('3,790 ')).length).toBeGreaterThan(2)
  await page.mouse.up()
  await page.keyboard.press('Control+z')
  await expect(value(page, 'Residents')).toHaveText('3,790')
})

test('a street can be closed, and a line can be walked along', async ({ page }) => {
  await openPoint(page, ({ features, order }) => {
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
  await page.getByRole('button', { name: 'Search places' }).click()
  const add = page.getByRole('button', { name: 'Add boundary' })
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
  // All of it is beside the details, not under them.
  const { x: edge } = (await details(page).boundingBox())!
  await expect.poll(async () => {
    const [west, east] = [await screenPlace(page, [-104.94, 39.70]), await screenPlace(page, [-104.92, 39.70])]
    return east.x - west.x > 100 && east.x < edge
  }).toBe(true)
})

test('a point in the dark theme can be read', async ({ page }) => {
  await useTheme(page, 'dark')
  await openPoint(page, ({ features }) => { (features.site as { near?: unknown }).near = { along: 'streets', miles: 0.25 } })
  await expect(value(page, 'Residents')).not.toHaveText('')
  await expect(value(page, 'Area')).toHaveText(/sq mi/)
  await checkAccess(page)
})

test('streets come from OpenStreetMap itself when Overture cannot be reached', async ({ page }) => {
  await openPoint(page)
  await stub(page, OVERTURE, { status: 403, body: '' })
  await near(page).getByRole('radiogroup', { name: 'Within measured' }).getByRole('radio', { name: 'Walking minutes' }).click()
  await near(page).getByLabel('Within distance').fill('5')
  await expect(value(page, 'Area')).toHaveText('0.15 sq mi')
  await expect(page.locator('.maplibregl-ctrl-attrib-inner')).not.toContainText('Overture')
})

test('several points are counted together, and a click between them keeps them', async ({ page }) => {
  const EAST: [number, number] = [-104.9765, 39.7385]
  await openPoint(page, ({ features, order }) => {
    features.second = { type: 'point', id: 'second', name: 'Second', at: EAST, role: 'stop', near: { along: 'straight', miles: 0.25 } }
    order.push('second')
  })
  await page.getByRole('treeitem', { name: 'Second' }).click({ modifiers: ['ControlOrMeta'] })
  await expect(details(page).getByRole('heading', { name: '2 selected' })).toBeVisible()
  // Two circles of 0.20 that overlap.
  await expect.poll(async () => parseFloat((await value(page, 'Area').textContent())!)).toBeCloseTo(0.34, 1)
  await expect.poll(async () => Number((await residents(page)).replace(',', ''))).toBeGreaterThan(3790)
  const { x, y } = await screenPlace(page, [(CAPITOL[0] + EAST[0]) / 2, CAPITOL[1] + 0.0006])
  await expect.poll(() => page.evaluate(() => (window as never as { map: { queryRenderedFeatures: (options: unknown) => unknown[] } }).map.queryRenderedFeatures({ layers: ['near-area'] }).length)).toBeGreaterThan(0)
  await page.mouse.click(x, y)
  await expect(details(page).getByRole('heading', { name: '2 selected' })).toBeVisible()
  await page.mouse.click(x, y - 260)
  await expect(details(page)).toHaveCount(0)
})

test('where figures come from is at the end of the panel, and margins of error show on hover', async ({ page }) => {
  await openPoint(page, ({ features }) => { (features.site as { near?: unknown }).near = { along: 'streets', minutes: 5 } })
  await expect(value(page, 'Jobs')).not.toHaveText('')
  await expect(value(page, 'Residents')).not.toContainText('±')
  await value(page, 'Residents').hover()
  await expect(page.getByRole('tooltip', { includeHidden: true })).toHaveText(/^± [\d,]+, (high|medium|low) reliability$/)
  await details(page).getByRole('button', { name: 'Sources' }).click()
  const sources = page.getByRole('dialog', { name: 'Sources' })
  for (const text of ['American Community Survey', '2020–2024', 'LODES', 'Overture Maps', 'Self-employed']) await expect(sources).toContainText(text)
  await checkAccess(page)
  await sources.getByRole('button', { name: 'Residents' }).click()
  await expect(sources).toHaveCount(0)
  await expect(details(page).getByLabel('Apportion by')).toBeVisible()
})

test('the map moves in when the area around a chosen point is too small to see', async ({ page }) => {
  await openPoint(page)
  const zoomed = (zoom?: number) => page.evaluate((to) => {
    const { map } = window as never as { map: { getZoom: () => number; jumpTo: (camera: unknown) => void } }
    if (to) map.jumpTo({ zoom: to })
    return map.getZoom()
  }, zoom)
  await page.keyboard.press('Escape')
  await zoomed(9)
  // One clicked where it is on the map leaves the map alone.
  const { x, y } = await screenPlace(page, CAPITOL)
  await expect.poll(async () => { await page.mouse.click(x, y); return details(page).count() }).toBe(1)
  await expect(value(page, 'Residents')).not.toHaveText('')
  expect(await zoomed()).toBe(9)
  await page.keyboard.press('Escape')
  await page.getByRole('treeitem', { name: 'Capitol' }).click()
  await expect.poll(() => zoomed()).toBeGreaterThan(12)
  // Nor does choosing one there in other ways move it.
  const calm = async (choose: () => Promise<void>) => {
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(details(page)).toHaveCount(0)
    await zoomed(9)
    const { x: left, y: top } = await screenPlace(page, CAPITOL)
    await page.mouse.move(left, top)
    await choose()
    await expect(value(page, 'Area')).not.toHaveText('')
    await page.waitForTimeout(150)
    expect(await zoomed()).toBe(9)
  }
  await calm(async () => {
    await page.keyboard.down('Control')
    await page.mouse.down()
    await page.mouse.up()
    await page.keyboard.up('Control')
  })
  await calm(() => page.mouse.down({ button: 'right' }).then(() => page.mouse.up({ button: 'right' })))
  await page.keyboard.press('Escape')
  // Nor is it moved between one placed point and the next.
  await zoomed(9)
  await page.keyboard.press('s')
  await page.keyboard.down('Shift')
  await page.mouse.click(x + 120, y + 60)
  await page.keyboard.up('Shift')
  await expect(value(page, 'Area')).not.toHaveText('')
  expect(await zoomed()).toBe(9)
  await page.keyboard.press('v')
  await expect.poll(() => zoomed()).toBeGreaterThan(12)
})
