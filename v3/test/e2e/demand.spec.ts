import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import type { Project, ShapesSource } from '../../src/project/types.ts'
import { timetable, zipped } from '../fixtures/timetable.ts'
import { checkAccess, chooseToAdd, expect, openApp, openDenver, stub, test, useTheme } from './helpers.ts'

const project = (page: Page): Promise<Project> => page.evaluate(() => window.session.store.get())
const details = (page: Page) => page.getByRole('complementary', { name: 'Details' })
const legend = (page: Page) => page.getByRole('region', { name: 'Legend' })
const row = (page: Page, name: string) => page.getByRole('treeitem', { name, exact: true })
const table = (page: Page) => page.getByRole('region', { name: 'Table' })
const analyze = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'Analyze' }).click()
  await page.getByRole('menuitem', { name }).click()
}
const add = async (page: Page, what: string) => {
  await page.locator('header').getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('menuitem', { name: what }).click()
}
const ANSWERED = { timeout: 15000 }

test('the demand map shows one figure at a time, and can leave out what transit is near', async ({ page }) => {
  await openDenver(page)
  await analyze(page, 'Demand map')
  const figure = (name: string) => details(page).getByRole('radio', { name: new RegExp(`^${name}`) })
  await expect(figure('Demand 31.6 per acre')).toBeChecked(ANSWERED)
  await expect(figure('Residents 707,915')).toBeVisible()
  await expect(legend(page)).toContainText('Demand per acre')
  await figure('Supported frequency').click()
  await expect(legend(page)).toContainText('Supported frequency')
  await figure('Households without a vehicle').click()
  await expect(legend(page)).toContainText('without a vehicle')
  const show = details(page).getByRole('combobox', { name: 'Show' })
  await show.selectOption('Not near transit')
  await expect(figure('Residents 707,915')).toHaveCount(0, ANSWERED)
  await expect(figure('Residents [\\d,]+$')).toBeVisible()
  // What supports more than it has is shown by how much it supports.
  await show.selectOption('Underserved')
  await expect(figure('Supported frequency')).toBeChecked()
  await expect(details(page).getByRole('combobox', { name: 'Time' })).toHaveValue('Midday')
  await expect(page.locator('.figures tbody tr').first()).toHaveText(/^Every 15 min[1-9]/, ANSWERED)
  await expect(page.locator('.figures tbody tr').last()).toHaveText(/^Less often00$/, ANSWERED)
})

test('route scores are of the place, beside what runs there and what it supports', async ({ page }) => {
  await openDenver(page)
  await analyze(page, 'Route scores')
  const rows = page.locator('.figures tbody tr')
  await expect(rows).toHaveText([/Broadway78,40012 min15 min/, /Colfax36,90010 min15 min/, /Colorado Blvd21,70015 min15 min/, /Evans18,80030 min30 min/, /University12,30030 min30 min/], ANSWERED)
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await expect(table(page).getByRole('row', { name: /Broadway/ })).toBeVisible()
  for (const heading of ['Score', 'Supported every (min)', 'Directness (%)', 'Both ways (%)']) await expect(table(page).getByRole('columnheader', { name: heading })).toBeVisible()
  // Another day has another timetable, and the same score.
  await details(page).getByRole('combobox', { name: 'Day' }).selectOption('Sunday')
  await expect(rows.first()).not.toHaveText(/12 min/, ANSWERED)
  await expect(rows.first()).toHaveText(/Broadway78,400/)
  await details(page).getByRole('button', { name: 'Lines' }).click()
  await page.getByRole('checkbox', { name: 'Speer–Leetsdale concept' }).click()
  await page.keyboard.press('Escape')
  await expect(rows.filter({ hasText: 'Speer' })).toHaveText(/\d/, ANSWERED)
})

test('the frequency map has miles of street in each class, and says what runs on one', async ({ page }) => {
  await openDenver(page)
  await analyze(page, 'Frequency')
  const rows = page.locator('.answer .figures tbody tr')
  await expect(rows).toHaveText([/min or better11\.9/, /15 min15\.4/, /30 min14\.9/, /60 min0\.0/, /often0\.0/], ANSWERED)
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await table(page).getByRole('row', { name: /^15 / }).click()
  await expect(details(page).getByRole('region', { name: 'Every 10 min' })).toContainText('Colfax')
  await details(page).getByRole('combobox', { name: 'Time' }).selectOption('Night')
  await expect(rows.first()).toHaveText(/min or better0\.0/, ANSWERED)
})

test('standards mark the transit routes that fall short of their class', async ({ page }) => {
  await openDenver(page)
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await expect(table(page).getByRole('columnheader', { name: 'Class' })).toHaveCount(0)
  await page.locator('header').getByRole('button', { name: 'Settings' }).click()
  const settings = page.getByRole('region', { name: 'Standards' })
  await settings.getByRole('button', { name: 'Add standards' }).click()
  const colfax = table(page).getByRole('row', { name: /Colfax/ })
  await expect(colfax).toContainText('Frequent')
  await expect(colfax).not.toContainText('Hours')
  await settings.getByRole('group', { name: 'Frequent' }).getByLabel('From').fill('4:00 AM')
  await page.keyboard.press('Enter')
  await expect(colfax).toContainText('Hours')
  await settings.getByRole('button', { name: 'Remove Frequent' }).click()
  await expect(colfax).toContainText('Local')
  await checkAccess(page)
})

test('travel times are jobs within reach, times to one place or between places', async ({ page }) => {
  await openDenver(page)
  await analyze(page, 'Travel times')
  await expect(page.locator('.headline strong')).toHaveText('45,356 jobs', ANSWERED)
  const kind = details(page).getByRole('combobox', { name: 'Times' })
  await kind.selectOption('To a place')
  await details(page).getByRole('button', { name: 'To', exact: true }).click()
  await page.getByRole('checkbox', { name: 'Evans Station' }).click()
  await page.keyboard.press('Escape')
  await expect(page.locator('.headline strong')).toHaveText(/\d+ min/, ANSWERED)
  await kind.selectOption('Between places')
  await details(page).getByRole('button', { name: 'Places', exact: true }).click()
  await page.getByRole('checkbox', { name: 'Colfax & Colorado hub' }).click()
  await page.keyboard.press('Escape')
  await expect(details(page).locator('table')).toContainText(/\d+/, ANSWERED)
})

const square = (x: number, properties: object) => ({ type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [[[x, 39.7], [x + 0.02, 39.7], [x + 0.02, 39.72], [x, 39.72], [x, 39.7]]] } })
test('a file with residents by year becomes a forecast that the demand map can use', async ({ page }) => {
  await openDenver(page)
  const zones = [-105.0, -104.98, -104.96, -104.94].map((x, i) => square(x, { ZONE: i + 1, pop_2020: 1000, pop_2050: 3000 }))
  await chooseToAdd(page, { name: 'zones.geojson', mimeType: 'application/geo+json', buffer: Buffer.from(JSON.stringify({ type: 'FeatureCollection', features: zones })) })
  await details(page).getByRole('button', { name: 'Add', exact: true }).click()
  await expect(details(page).getByRole('heading', { name: 'Forecast' })).toBeVisible()
  await analyze(page, 'Demand map')
  await expect(details(page).getByRole('radio', { name: 'Residents 707,915' })).toBeVisible(ANSWERED)
  await details(page).getByRole('combobox', { name: 'Forecast', exact: true }).selectOption('2050')
  await expect(details(page).getByLabel('Name')).toHaveValue(/2050$/)
  await expect(details(page).getByRole('radio', { name: 'Residents 707,915' })).toHaveCount(0, ANSWERED)
})

const SAMPLE = readFileSync(new URL('../../../test/fixtures/sample.gpkg', import.meta.url))
test('a GeoPackage has several layers, and one can be colored and filtered by its columns', async ({ page }) => {
  await openApp(page)
  await chooseToAdd(page, { name: 'sample.gpkg', mimeType: 'application/geopackage+sqlite3', buffer: SAMPLE })
  const choices = details(page).getByRole('switch')
  await expect(choices.first()).toBeVisible()
  const some = await choices.count()
  expect(some).toBeGreaterThan(1)
  await choices.last().click()
  await details(page).getByRole('radio', { name: 'Layer' }).click()
  await details(page).getByRole('button', { name: 'Add', exact: true }).click()
  await expect.poll(async () => Object.keys((await project(page)).layers).length).toBe(some - 1)

  const areas = Array.from({ length: 30 }, (_, i) => square(-105 + i * 0.01, { zone: `Z${i}`, use: i % 3 ? 'Homes' : 'Shops', density: i * 10 }))
  await chooseToAdd(page, { name: 'land.geojson', mimeType: 'application/geo+json', buffer: Buffer.from(JSON.stringify({ type: 'FeatureCollection', features: areas })) })
  await details(page).getByRole('radio', { name: 'Layer' }).click()
  await details(page).getByRole('button', { name: 'Add', exact: true }).click()
  await details(page).getByRole('combobox', { name: 'Color by' }).selectOption('density')
  await expect(legend(page)).toContainText('density')
  await details(page).getByRole('combobox', { name: 'Color by' }).selectOption('use')
  await expect(legend(page)).toContainText('Homes')
  await details(page).getByRole('button', { name: 'Add filter' }).click()
  await details(page).getByRole('combobox', { name: 'Column' }).selectOption('use')
  await details(page).getByRole('combobox', { name: 'Value' }).fill('Shops')
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  // The heading, and ten of the thirty.
  await expect(table(page).getByRole('row')).toHaveCount(11)
  await page.keyboard.press('Control+z')
  await expect(table(page).getByRole('row')).not.toHaveCount(11)
})

const HOSPITAL = { type: 'way', id: 1, center: { lat: 39.74, lon: -104.98 }, tags: { amenity: 'hospital', name: 'General', 'addr:street': 'Bannock St' } }
const CLINIC = { type: 'node', id: 2, lat: 39.73, lon: -104.97, tags: { amenity: 'clinic', name: 'Westside' } }
const OVERPASS = ['overpass-api.de', 'overpass.private.coffee']
test('places come from what the map shows, a layer for each kind, and can be brought up to date', async ({ page }) => {
  await openDenver(page)
  for (const server of OVERPASS) await stub(page, server, { json: { elements: [HOSPITAL, CLINIC] } })
  await add(page, 'Places')
  const button = details(page).getByRole('button', { name: 'Add', exact: true })
  await expect(button).toBeDisabled()
  for (const name of ['Hospitals', 'Clinics', 'Courthouses']) await details(page).getByRole('checkbox', { name }).click()
  await button.click()
  await expect(details(page)).toContainText('None here: Courthouses')
  await expect(row(page, 'Hospitals')).toBeVisible()
  await expect(legend(page)).toContainText('Clinics')
  await row(page, 'Hospitals').click()

  const fileId = async () => { const { layers } = await project(page); return Object.values(layers).filter(({ name }) => name === 'Hospitals').map(({ source }) => (source as ShapesSource).fileId)[0] }
  const before = await fileId()
  for (const server of OVERPASS) await stub(page, server, { status: 400, body: '' })
  const refresh = async () => { await details(page).getByRole('button', { name: 'More' }).click(); await page.getByRole('menuitem', { name: 'Refresh' }).click() }
  await refresh()
  await expect(details(page)).toContainText('Refresh failed')
  for (const server of OVERPASS) await stub(page, server, { json: { elements: [HOSPITAL, { ...HOSPITAL, id: 3, center: { lat: 39.75, lon: -104.95 }, tags: { amenity: 'hospital', name: 'New' } }] } })
  await details(page).getByRole('button', { name: 'Retry' }).click()
  await expect.poll(fileId).not.toBe(before)
  await expect(details(page)).not.toContainText('Refresh failed')
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await expect(table(page).getByRole('row', { name: /New/ })).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(table(page).getByRole('row', { name: /New/ })).toHaveCount(0)
})

const CATALOG = `id,data_type,provider,name,urls.latest,urls.license,location.bounding_box.minimum_latitude,location.bounding_box.maximum_latitude,location.bounding_box.minimum_longitude,location.bounding_box.maximum_longitude,status
mdb-1,gtfs,City Transit,,https://files.mobilitydatabase.org/mdb-1/latest.zip,https://city.test/terms,39.6,39.9,-105.2,-104.7,active
mdb-2,gtfs,Far Away Transit,,https://files.mobilitydatabase.org/mdb-2/latest.zip,,10,11,10,11,active
`
const stubCatalog = async (page: Page) => {
  await stub(page, 'feeds_v2.csv', { contentType: 'text/csv', body: CATALOG })
  const feed = Buffer.from(zipped(timetable()))
  await page.context().route((url) => url.href.includes('mdb-1/latest.zip'), (route) => {
    const [, from, to] = /^bytes=(\d*)-(\d+)$/.exec(route.request().headers().range ?? '') ?? []
    const body = to === undefined ? feed : from === '' ? feed.subarray(-Number(to)) : feed.subarray(Number(from), Number(to) + 1)
    return route.fulfill({ status: to === undefined ? 200 : 206, body, headers: { 'Access-Control-Allow-Origin': '*' } })
  })
}
test('a timetable from the catalog is added with one click, and knows where it is from', async ({ page }) => {
  await openDenver(page)
  await stubCatalog(page)
  await add(page, 'Timetables')
  const city = details(page).getByRole('button', { name: /^City Transit/ })
  await expect(city).toContainText(/End(s|ed) \w+ \d+, \d{4}/)
  await expect(details(page).getByRole('button', { name: /Far Away/ })).toHaveCount(0)
  await city.click()
  await expect(row(page, 'City Transit')).toHaveAttribute('aria-selected', 'true', ANSWERED)
  await expect(details(page).getByRole('link', { name: 'License' })).toHaveAttribute('href', 'https://city.test/terms')
  await add(page, 'Timetables')
  await expect(details(page).getByRole('button', { name: /^City Transit/ })).toBeDisabled()
})

test('a list or a timetable that cannot be downloaded says so, and can be tried again', async ({ page }) => {
  await openDenver(page)
  await stub(page, 'feeds_v2.csv', { status: 400, body: '' })
  await add(page, 'Timetables')
  await expect(details(page).getByRole('button', { name: 'Retry' })).toBeVisible()
  await stubCatalog(page)
  await stub(page, 'latest.zip', { status: 400, body: '' })
  await details(page).getByRole('button', { name: 'Retry' }).click()
  const city = details(page).getByRole('button', { name: /^City Transit/ })
  await city.click()
  await expect(details(page)).toContainText('Download failed')
  await expect(city).toBeEnabled()
  // What is chosen on the map has details of its own.
  await row(page, 'East Denver study area').click()
  await expect(city).toHaveCount(0)
})

for (const theme of ['light', 'dark'] as const) {
  test(`no accessibility violations in what is new, ${theme}`, async ({ page }) => {
    await useTheme(page, theme)
    await openDenver(page)
    await stubCatalog(page)
    await analyze(page, 'Demand map')
    await expect(details(page).getByRole('radio').first()).toBeVisible(ANSWERED)
    await checkAccess(page)
    await analyze(page, 'Route scores')
    await expect(page.locator('.figures tbody tr')).toHaveCount(5, ANSWERED)
    await checkAccess(page)
    await analyze(page, 'Travel times')
    await expect(page.locator('.headline strong')).toHaveText('45,356 jobs', ANSWERED)
    await checkAccess(page)
    await add(page, 'Timetables')
    await expect(details(page).getByRole('button', { name: /^City Transit/ })).toContainText('End')
    await checkAccess(page)
    await add(page, 'Places')
    await details(page).getByRole('checkbox', { name: 'Hospitals' }).click()
    await checkAccess(page)
  })
}
