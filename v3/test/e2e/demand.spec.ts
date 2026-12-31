import { analyze } from './helpers.ts'
import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import type { Project, ShapesSource } from '../../src/project/types.ts'
import { denver } from '../fixtures/denver/servers.ts'
import { timetable, zipped } from '../fixtures/timetable.ts'
import { checkAccess, chooseToAdd, expect, openApp, openDenver, stub, test, useTheme } from './helpers.ts'

const project = (page: Page): Promise<Project> => page.evaluate(() => window.session.store.get())
const details = (page: Page) => page.getByRole('complementary', { name: 'Details' })
const legend = (page: Page) => page.getByRole('region', { name: 'Legend' })
const row = (page: Page, name: string) => page.getByRole('treeitem', { name, exact: true })
const table = (page: Page) => page.getByRole('region', { name: 'Table' })
const add = async (page: Page, what: string) => {
  await page.locator('header').getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('menuitem', { name: what }).click()
}
const ANSWERED = { timeout: 15000 }

test('the demand map shows one figure at a time, and can leave out what transit is near', async ({ page }) => {
  await openDenver(page)
  await analyze(page, 'Market Analysis')
  const figure = (name: string) => details(page).getByRole('radio', { name: new RegExp(`^${name}`) })
  await expect(figure('Supported service')).toBeChecked(ANSWERED)
  await expect(legend(page)).toContainText('Supported service')
  await expect(figure('Residents 675,547')).toBeVisible()
  await figure('Transit demand 33.1 per acre').click()
  await expect(legend(page)).toContainText('Transit demand per acre')
  await figure('Households without a vehicle').click()
  await expect(legend(page)).toContainText('without a vehicle')
  const choose = (name: string) => details(page).getByRole('radiogroup', { name: 'Service filter' }).getByRole('radio', { name }).click()
  await choose('Not near transit')
  await expect(figure('Residents 675,547')).toHaveCount(0, ANSWERED)
  await expect(figure('Residents [\\d,]+$')).toBeVisible()
  // What supports more than it has is shown by how much it supports.
  await choose('Underserved')
  await expect(figure('Supported service')).toBeChecked()
  await details(page).getByRole('button', { name: 'Analysis settings' }).click()
  await expect(details(page).getByRole('radio', { name: /^Midday/ })).toBeChecked()
  await expect(page.locator('.figures tbody tr').first()).toHaveText(/^High[1-9]/, ANSWERED)
  await expect(page.locator('.figures tbody tr').last()).toHaveText(/^Very low00$/, ANSWERED)
})

test('route reach is of the place, beside what runs there and what it supports', async ({ page }) => {
  await openDenver(page)
  await analyze(page, 'Market Analysis', 'Routes')
  await expect(page.locator('.strip-row')).toHaveCount(5, ANSWERED)
  await details(page).getByRole('switch', { name: 'Show segments' }).click()
  const rows = page.locator('.ranked tbody tr')
  await expect(rows).toHaveCount(5)
  await expect(rows.first()).toHaveText(/Broadway12 min[\d.]+$/)
  await rows.first().getByRole('button').click()
  const reached = details(page).locator('.c-row', { hasText: 'Jobs reached' })
  const before = await reached.innerText()
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await expect(table(page).getByRole('row', { name: /Broadway/ })).toBeVisible()
  for (const heading of ['Residents reached in 45 min', 'Jobs reached in 45 min', 'Supported service', 'Directness (%)', 'Both ways (%)']) await expect(table(page).getByRole('columnheader', { name: heading })).toBeVisible()
  // Another day has another timetable, and reaches as many.
  await details(page).getByRole('button', { name: 'Analysis settings' }).click()
  await details(page).getByRole('radio', { name: 'Sunday', exact: true }).click()
  await expect(rows.first()).not.toHaveText(/12 min/, ANSWERED)
  await rows.first().getByRole('button').click()
  expect(await reached.innerText()).toBe(before)
  await details(page).getByRole('button', { name: 'Lines' }).click()
  await page.getByRole('checkbox', { name: 'Speer–Leetsdale concept' }).click()
  await page.keyboard.press('Escape')
  await expect(rows.filter({ hasText: 'Speer' })).toHaveText(/\d/, ANSWERED)
})

test('the frequency map has miles of street in each class, and says what runs on one', async ({ page }) => {
  await openDenver(page)
  await analyze(page, 'Service Levels', 'Streets')
  const rows = page.locator('.answer .figures').first().locator('tbody tr')
  await expect(rows).toHaveText([/min or better11\.9\s*2352,455/, /15 min15\.4/, /30 min14\.9/, /60 min0\.0/, /often0\.0/, /./], ANSWERED)
  // Where the hours go, and how many streets have any trips through the day.
  await expect(details(page).getByRole('figure', { name: 'Miles of street' }).getByRole('img', { name: /^12:00 PM: 42 mi/ })).toBeVisible()
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await table(page).getByRole('row', { name: /^15 / }).click()
  await expect(details(page).getByRole('region', { name: 'Every 10 min' })).toContainText('Colfax')
  await details(page).getByRole('button', { name: 'Analysis settings' }).click()
  await details(page).getByRole('radio', { name: /^Night/ }).click()
  await expect(rows.first()).toHaveText(/min or better0\.0/, ANSWERED)
})

test('a line along a street has all of its transit routes together, and the names of streets', async ({ page }) => {
  const made = denver()
  made.features.corridor = { type: 'line', id: 'corridor', name: 'Colfax corridor', path: [[-105.02, 39.7402], [-104.96, 39.7402]] } as Project['features'][string]
  made.order.unshift('corridor')
  await openDenver(page, made)
  await page.getByRole('treeitem', { name: 'Colfax corridor' }).click()
  await analyze(page, 'Service Levels')
  await expect(row(page, 'Colfax corridor Service Levels')).toBeVisible()
  const corridor = details(page).getByRole('region', { name: 'Colfax corridor' })
  await expect(corridor.getByRole('columnheader')).toHaveText(['Eastbound', 'Westbound'], ANSWERED)
  await expect(corridor.getByRole('row', { name: /^Every/ })).toHaveText('Every (min)1010')
  await expect(corridor).toContainText('Colfax')
  await expect(details(page).getByRole('combobox', { name: 'Area' })).toHaveCount(0)
  await details(page).getByRole('combobox', { name: 'Measure' }).selectOption('standard')
  await expect(corridor.getByRole('row', { name: /^Meets target/ })).toContainText('%', ANSWERED)
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await expect(table(page).getByRole('row', { name: /Colfax corridor Eastbound/ })).toBeVisible()
  await table(page).getByRole('radio', { name: 'Streets' }).click()
  await expect(table(page).getByRole('columnheader', { name: 'Street', exact: true })).toBeVisible()
  await checkAccess(page)
})
test('standards mark the transit routes that fall short of their class', async ({ page }) => {
  await openDenver(page)
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await expect(table(page).getByRole('columnheader', { name: 'Class' })).toHaveCount(0)
  await page.locator('header').getByRole('button', { name: 'Settings' }).click()
  const settings = page.getByRole('region', { name: 'Standards' })
  await settings.getByRole('button', { name: 'Standards', exact: true }).click()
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
  await analyze(page, 'Travel Times', 'Jobs within reach')
  // Long ones wait until someone says so, with an old answer still about what it was asked.
  const [run, headline] = [details(page).getByRole('button', { name: 'Run' }), page.locator('.headline strong')]


  await expect(headline).toHaveText('46,140 jobs', ANSWERED)
  await expect(run).toHaveCount(0)
  await expect(legend(page)).toContainText('Jobs within 45 min')
  const show = (name: string) => details(page).getByRole('radio', { name, exact: true }).click()
  // A location starts with the area within a time, from it.
  await show('Location')
  await expect(details(page).getByRole('radio', { name: 'From here' })).toBeChecked()
  await show('Minutes')
  await show('To here')
  await details(page).getByRole('button', { name: 'Location', exact: true }).click()
  await page.getByRole('checkbox', { name: 'Evans Station' }).click()
  await page.keyboard.press('Escape')
  await expect(page.locator('.headline strong')).toHaveText(/\d+ min/, ANSWERED)
  await show('Between')
  await expect(details(page).getByRole('button', { name: 'To', exact: true })).toContainText('Evans Station')
  await details(page).getByRole('button', { name: 'From', exact: true }).click()
  await page.getByRole('checkbox', { name: 'Colfax & Colorado hub' }).click()
  await page.keyboard.press('Escape')
  await expect(details(page).locator('table')).toContainText(/\d+/, ANSWERED)
  // Each trip is an arrow, and a row chooses its own.
  await details(page).getByRole('button', { name: 'Evans Station to Colfax & Colorado hub' }).click()
  await expect(details(page).getByRole('button', { name: 'Evans Station to Colfax & Colorado hub', exact: true }).last()).toBeVisible()
  await expect(details(page)).toContainText('Transfers')
  await expect(legend(page)).toContainText('Up to 15')
  // Of the same places it has the area within a time, and going back asks what it asked before.
  await show('Location')
  await show('Area within')
  await show('From here')
  await expect(details(page).getByRole('button', { name: 'Location', exact: true })).toContainText('Evans Station')
  await expect(page.locator('.figures tbody tr').first()).toHaveText(/^30 min/, ANSWERED)
  await expect(details(page).getByLabel('Name')).toHaveValue('Travel Times From 2 Features')
  await show('Jobs within reach')
  await expect(headline).toHaveText('46,140 jobs', ANSWERED)
  await expect(details(page).getByLabel('Name')).toHaveValue('Job Access')
})

test('the Method of every analysis leads to what it goes by', async ({ page }) => {
  test.slow()
  await openDenver(page)
  const SHOWN: [name: string, values: string[], view?: string][] = [
    ['Area Profile', ['2020–2024']],
    ['Service Levels', ['9:00 AM to 3:00 PM']],
    ['Service Levels', ['9:00 AM to 3:00 PM'], 'Streets'],
    ['Market Analysis', ['26 per acre, every 15 min']],
    ['Market Analysis', ['0.25 mi straight', '3.1 mph'], 'Routes'],
    ['Operating Cost', ['$200 per revenue hour', 'Weekdays 255, Saturdays 52, Sundays 58']],
    ['Ridership Forecast', ['0.65 (0.3 to 1)', '−0.4 (−0.2 to −0.6)']],
    ['Service Equity', ['In poverty']],
  ]
  for (const [name, values, view] of SHOWN) {
    await analyze(page, name, view)
    await expect(details(page).getByRole('button', { name: 'Method and sources' })).toBeVisible(ANSWERED)
    await details(page).getByRole('button', { name: 'Method and sources' }).click()
    const dialog = page.getByRole('dialog', { name: 'Method and sources' })
    for (const value of values) await expect(dialog.getByRole('button', { name: value }).first()).toBeVisible(ANSWERED)
    if (name === 'Ridership Forecast') await checkAccess(page)
    await page.keyboard.press('Escape')
  }
})

test('what a method takes as given can be changed from there, and put back', async ({ page }) => {
  await openDenver(page)
  await analyze(page, 'Travel Times', 'Jobs within reach')

  const jobs = page.locator('.headline strong')
  await expect(jobs).toHaveText('46,140 jobs', ANSWERED)
  await details(page).getByRole('button', { name: 'Method and sources' }).click()
  const given = page.getByRole('dialog', { name: 'Method and sources' }).getByRole('region', { name: 'Transit trip assumptions' })
  await expect(given.getByRole('button')).toHaveText(['0.5 mi at most', '10 min at most', '0.25 mi at most', '0.25 mi at most', '2 min or the walk', '2 at most'])
  await given.getByRole('button', { name: '2 min or the walk' }).click()
  // Straight to its section, with the others folded and nothing to put back.
  const section = page.getByRole('region', { name: 'Transit trip assumptions' })
  await expect(section.getByRole('button', { name: 'Transit trip assumptions' })).toBeFocused()
  await expect(details(page).locator('[aria-expanded="true"]')).toHaveCount(1)
  await expect(section.getByRole('button', { name: 'Reset' })).toHaveCount(0)
  await section.getByRole('textbox', { name: 'Transfer time' }).fill('0')
  await page.keyboard.press('Enter')
  await expect(section.getByRole('button', { name: 'Reset' })).toBeVisible()
  await details(page).getByRole('button', { name: 'Back' }).click()
  await expect(jobs).toHaveText('47,090 jobs', ANSWERED)
  await page.locator('header').getByRole('button', { name: 'Settings' }).click()
  await section.getByRole('button', { name: 'Reset' }).click()
  await expect(section.getByRole('textbox', { name: 'Transfer time' })).toHaveValue('2')
  await expect(section.getByRole('button', { name: 'Reset' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(jobs).toHaveText('46,140 jobs', ANSWERED)
  // An empty field is no limit for the first wait.
  await page.locator('header').getByRole('button', { name: 'Settings' }).click()
  const wait = section.getByRole('textbox', { name: 'Longest first wait' })
  await expect(wait).toHaveValue('10')
  await wait.fill('')
  await page.keyboard.press('Enter')
  await expect(wait).toHaveAttribute('placeholder', 'No limit')
  await expect(section.getByRole('button', { name: 'Reset' })).toBeVisible()
  await section.getByRole('button', { name: 'Reset' }).click()
  await expect(wait).toHaveValue('10')
})

const square = (x: number, properties: object) => ({ type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [[[x, 39.7], [x + 0.02, 39.7], [x + 0.02, 39.72], [x, 39.72], [x, 39.7]]] } })
for (const theme of ['light', 'dark'] as const) {
  test(`forecast changes follow the selected columns and units in ${theme}`, async ({ page }, info) => {
    await useTheme(page, theme)
    await openApp(page)
    const zone = square(-105, { ZONE: 1, pop_2020: 10000, pop_2050: 12000, jobs_2020: 500, jobs_2050: 400 })
    await chooseToAdd(page, { name: 'zones.geojson', mimeType: 'application/geo+json', buffer: Buffer.from(JSON.stringify({ type: 'FeatureCollection', features: [zone] })) })
    const panel = details(page)
    await panel.getByRole('button', { name: 'Add', exact: true }).click()
    const summary = panel.getByRole('table', { name: 'Forecast change' })
    const figures = summary.getByRole('cell')
    await expect(figures).toHaveText(['+2,000', '−100'])
    await summary.scrollIntoViewIfNeeded()
    await panel.screenshot({ path: info.outputPath(`forecast-${theme}.png`) })
    await checkAccess(page)
    await panel.getByRole('combobox', { name: 'Jobs 2020' }).selectOption('')
    await expect(figures).toHaveText(['+2,000', ''])
    await panel.getByRole('combobox', { name: 'Residents 2020' }).selectOption('')
    await expect(summary).toHaveCount(0)
    await panel.getByRole('radio', { name: 'Changes', exact: true }).click()
    await expect(figures).toHaveText(['+12,000', '+400'])
    await panel.getByRole('combobox', { name: 'Jobs 2050' }).selectOption('')
    await expect(figures).toHaveText(['+12,000', ''])
    await panel.getByRole('radio', { name: 'Totals', exact: true }).click()
    await expect(summary).toHaveCount(0)
  })
}

test('a file with residents by year becomes a forecast that the demand map can use', async ({ page }) => {
  await openDenver(page)
  const zones = [-105.0, -104.98, -104.96, -104.94].map((x, i) => square(x, { ZONE: i + 1, pop_2020: 1000, pop_2050: 3000 }))
  await chooseToAdd(page, { name: 'zones.geojson', mimeType: 'application/geo+json', buffer: Buffer.from(JSON.stringify({ type: 'FeatureCollection', features: zones })) })
  await details(page).getByRole('button', { name: 'Add', exact: true }).click()
  await expect(details(page).getByRole('heading', { name: 'Forecast' })).toBeVisible()
  await analyze(page, 'Market Analysis')
  await expect(details(page).getByRole('radio', { name: 'Residents 675,547' })).toBeVisible(ANSWERED)
  await details(page).getByRole('button', { name: 'Analysis settings' }).click()
  await details(page).getByRole('combobox', { name: 'Forecast', exact: true }).selectOption('2050')
  await expect(details(page).getByLabel('Name')).toHaveValue(/2050$/)
  await expect(details(page).getByRole('radio', { name: 'Residents 675,547' })).toHaveCount(0, ANSWERED)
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
  await add(page, 'OpenStreetMap data')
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
  await add(page, 'GTFS feed')
  const city = details(page).getByRole('button', { name: /^City Transit/ })
  await expect(city).toContainText(/End(s|ed) \w+ \d+, \d{4}/)
  await expect(details(page).getByRole('button', { name: /Far Away/ })).toHaveCount(0)
  await city.click()
  await expect(row(page, 'City Transit')).toHaveAttribute('aria-selected', 'true', ANSWERED)
  await expect(details(page).getByRole('link', { name: 'License' })).toHaveAttribute('href', 'https://city.test/terms')
  await add(page, 'GTFS feed')
  await expect(details(page).getByRole('button', { name: /^City Transit/ })).toBeDisabled()
})

test('a list or a timetable that cannot be downloaded says so, and can be tried again', async ({ page }) => {
  await openDenver(page)
  await stub(page, 'feeds_v2.csv', { status: 400, body: '' })
  await add(page, 'GTFS feed')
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
    await analyze(page, 'Market Analysis')
    await expect(details(page).getByRole('radio').first()).toBeVisible(ANSWERED)
    await checkAccess(page)
    await analyze(page, 'Market Analysis', 'Routes')
    await expect(page.locator('.strip-row')).toHaveCount(5, ANSWERED)
    await checkAccess(page)
    await page.locator('.strip-row button').first().click()
    await expect(page.locator('.rating-bar')).toBeVisible()
    await checkAccess(page)
    await analyze(page, 'Travel Times', 'Jobs within reach')
    await checkAccess(page)

    await expect(page.locator('.headline strong')).toHaveText('46,140 jobs', ANSWERED)
    await checkAccess(page)
    await add(page, 'GTFS feed')
    await expect(details(page).getByRole('button', { name: /^City Transit/ })).toContainText('End')
    await checkAccess(page)
    await add(page, 'OpenStreetMap data')
    await details(page).getByRole('checkbox', { name: 'Hospitals' }).click()
    await checkAccess(page)
  })
}

test('a map around a large network says how large it is and waits for Run, also when it was just added', async ({ page }) => {
  await openApp(page)
  await page.evaluate(() => window.session.store.edit('Add points', (draft) => {
    for (let i = 0; i < 400; i++) {
      draft.features[`far${i}`] = { id: `far${i}`, type: 'point', name: '', at: [-105.5 + (i % 20) * 0.04, 39.5 + Math.floor(i / 20) * 0.03] } as never
      draft.order.push(`far${i}`)
    }
  }))
  await analyze(page, 'Market Analysis')
  // Anything it would download on its own would fail the test.
  await expect(details(page)).toContainText(/About 1,\d{3} square miles/)
  await expect(details(page).getByRole('button', { name: 'Run' })).toBeEnabled()
})

test('densities can be tuned to a network, and Reset takes them back', async ({ page }) => {
  await openDenver(page)
  await page.locator('header').getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Supported service', exact: true }).click()
  const from = page.getByRole('combobox', { name: 'Values from' })
  await expect(from).toContainText('Rhode Island standards')
  await page.getByRole('button', { name: /^Tune to (existing )?network$/ }).click()
  await expect(from.locator('option:checked')).toHaveText(/^Tuned to /, ANSWERED)
  // Too few drawn routes run every hour for a density of their own.
  await expect(page.locator('.c-notice').filter({ hasText: /^Low: \d transit routes?, published value$/ })).toBeVisible()
  await checkAccess(page)
  await page.getByRole('textbox', { name: 'High, density per acre' }).fill('50')
  await page.keyboard.press('Enter')
  await expect(from.locator('option:checked')).toHaveText('Your own')
  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect(from.locator('option:checked')).toHaveText('Rhode Island standards')
  expect((await project(page)).study.tuned).toBeUndefined()
})
