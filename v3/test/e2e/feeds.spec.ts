import type { Page } from '@playwright/test'
import type { CoverageResult, Project } from '../../src/project/types.ts'
import { denver } from '../fixtures/denver/servers.ts'
import { timetable, zipped } from '../fixtures/timetable.ts'
import { checkAccess, expect, openApp, openDenver, test, useTheme } from './helpers.ts'

const project = (page: Page): Promise<Project> => page.evaluate(() => window.session.store.get())
const details = (page: Page) => page.getByRole('complementary', { name: 'Details' })
const row = (page: Page, name: string | RegExp) => page.getByRole('treeitem', { name, exact: true })
const cell = (page: Page, name: string) => page.getByRole('region', { name: 'Table' }).getByRole('row', { name: new RegExp(name) })
const analyze = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'Analyze' }).click()
  await page.getByRole('menuitem', { name }).click()
}
const add = async (page: Page, name: string, data: Uint8Array | string) => {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('header').getByRole('button', { name: 'Add', exact: true }).click()])
  await chooser.setFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(data) })
}
const FEED = zipped(timetable())
const addCity = async (page: Page) => {
  await add(page, 'city.zip', FEED)
  await expect(row(page, 'City Transit')).toBeVisible(READ)
}
const READ = { timeout: 15000 }

test('a feed is a layer with its transit routes, dates and hours, there again after a reload', async ({ page }) => {
  await openApp(page)
  await addCity(page)
  const panel = details(page)
  await expect(panel.getByRole('button', { name: /Broadway|Colfax|Rail/ })).toHaveCount(6)
  await expect(panel).toContainText('Missing paths')
  await panel.getByRole('button', { name: '1 Broadway', exact: true }).click()
  await expect(panel.getByRole('row', { name: /^Trips/ })).toHaveText(/Trips682/)
  await expect(panel).toContainText('20 min')
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await expect(cell(page, '2 Colfax')).toContainText('96')
  await page.getByRole('radio', { name: 'Hours' }).click()
  await expect(page.getByRole('region', { name: 'Table' }).getByRole('button', { name: /Broadway/ })).toBeVisible()
  await page.getByRole('radio', { name: 'Stops' }).click()
  await expect(cell(page, 'Broadway & Colfax')).toContainText('68')
  await page.waitForFunction(() => window.session.autosave.status() === 'saved')
  await page.reload()
  await row(page, 'City Transit').click()
  await expect(details(page).getByRole('button', { name: '1 Broadway', exact: true })).toBeVisible(READ)
})

test('a copy can be edited, stands in for the original, and one undo takes it away', async ({ page }) => {
  await openApp(page)
  await addCity(page)
  await details(page).getByRole('button', { name: '1 Broadway', exact: true }).click()
  await details(page).getByRole('button', { name: 'Edit a copy' }).click()
  await expect(row(page, '1 Broadway')).toHaveAttribute('aria-selected', 'true')
  await expect(details(page).getByRole('combobox', { name: 'Replaces' })).toHaveValue(/\/BR$/)
  await analyze(page, 'Service and cost')
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Table' }).getByRole('row', { name: /Broadway/ })).toHaveCount(1, READ)
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  expect(Object.keys((await project(page)).transitRoutes)).toEqual([])
})

test('two feeds are open at once, and what is drawn goes out and back with the same trips', async ({ page }) => {
  await openDenver(page)
  await addCity(page)
  await row(page, /15.*Colfax/).first().click()
  await page.getByRole('button', { name: 'Export' }).click()
  await page.getByRole('menuitem', { name: 'GTFS' }).click()
  const dialog = page.getByRole('dialog', { name: 'GTFS' })
  await expect(dialog.getByLabel('Agency')).toHaveValue('City Transit')
  await dialog.getByLabel('Website').fill('')
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled()
  await dialog.getByLabel('Agency').fill('Study')
  await dialog.getByLabel('Website').fill('example.org')
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Save' }).click()])
  const chunks: Buffer[] = []
  for await (const chunk of await download.createReadStream()) chunks.push(chunk as Buffer)
  await add(page, 'back.zip', Buffer.concat(chunks))
  await expect(row(page, 'Study')).toBeVisible(READ)
  expect(Object.values((await project(page)).layers).map(({ name, source }) => [name, source.kind])).toEqual([['City Transit', 'feed'], ['Study', 'feed']])
  await analyze(page, 'Service and cost')
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  const found = async () => {
    const { results } = await project(page)
    const [cost] = Object.values(results)
    return cost?.kind === 'cost' && cost.output ? Object.entries(cost.output.routes) : []
  }
  await expect.poll(async () => (await found()).length, READ).toBe(1)
  const { transitRoutes, layers } = await project(page)
  const drawn = Object.values(transitRoutes).find(({ number }) => number === '15')!.id
  const copy = Object.values(layers).find(({ name }) => name === 'Study')!.id
  await page.evaluate(([one, other]) => window.session.store.edit('Set transit routes', ({ results }) => { const [cost] = Object.values(results); if (cost?.kind === 'cost') cost.inputs.routes = [one!, other!] }), [drawn, `${copy}/15`])
  await expect.poll(async () => (await found()).length, READ).toBe(2)
  const [mine, theirs] = (await found()).map(([, { days }]) => Object.values(days).map((day) => day?.trips))
  expect(theirs).toEqual(mine)
})

test('a count of riders finds its transit routes, and shows in the table and per hour', async ({ page }) => {
  await openApp(page)
  await addCity(page)
  await add(page, 'riders.csv', 'Route,Weekday,Saturday\n1,9000,4000\n2,20000,12000\nTotal,29000,16000\n')
  await expect(page.getByText('No match for Total')).toBeVisible()
  await expect(cell(page, '1 Broadway')).toContainText('9,000')
  await details(page).getByRole('button', { name: 'Close' }).click()
  await analyze(page, 'Service and cost')
  await expect(details(page)).toContainText('Riders per revenue hour', READ)
  await expect(details(page)).toContainText('Cost per rider')
})

test('stops have their spacing and trips, and transfers show for the chosen ones', async ({ page }) => {
  await openApp(page)
  await addCity(page)
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await page.getByRole('radio', { name: 'Stops' }).click()
  await cell(page, 'Broadway & Colfax').click()
  await cell(page, 'Colfax & Broadway').click({ modifiers: ['ControlOrMeta'] })
  await analyze(page, 'Stops')
  await expect(details(page)).toContainText('Median spacing', READ)
  const transfers = details(page).getByRole('table').filter({ hasText: 'Median' })
  await expect(transfers.getByRole('row', { name: /1 SB 2 EB/ })).toBeVisible()
  await expect(page.getByRole('radio', { name: 'Transfers' })).toBeVisible()
  await page.getByRole('radio', { name: 'Transfers' }).click()
  await expect(cell(page, '1 Broadway, Southbound 2 Colfax, Eastbound')).toBeVisible()
})

test('reach by transit goes farther than on foot', async ({ page }) => {
  const made = denver()
  made.features.capitol = { type: 'point', id: 'capitol', name: 'Capitol', at: [-104.9805, 39.7385], role: null }
  made.order.unshift('capitol')
  await openDenver(page, made)
  await addCity(page)
  await row(page, 'Capitol').click()
  await analyze(page, 'Reach')
  const area = () => project(page).then(({ results }) => { const [reach] = Object.values(results); return reach?.kind === 'reach' ? reach.output?.times.at(-1) : undefined })
  await expect.poll(area, READ).toBeTruthy()
  const foot = (await area())!
  await details(page).getByRole('combobox', { name: 'Travel' }).selectOption('transit')
  await expect.poll(async () => { const now = await area(); return !!now && (now.minutes > foot.minutes || now.sqMi > foot.sqMi * 1.5) }, READ).toBe(true)
  await expect(details(page).getByLabel('Leaving from')).toHaveValue('7:00 AM')
})

test('a date can be typed, and is one step to undo', async ({ page }) => {
  await openApp(page)
  await addCity(page)
  const date = details(page).getByLabel('Weekday')
  const before = await date.inputValue()
  // The year is out of range until its last digit.
  await date.click({ position: { x: 12, y: 12 } })
  await page.keyboard.type('12152026', { delay: 40 })
  await expect.poll(async () => Object.values((await project(page)).layers).map(({ source }) => source.kind === 'feed' && source.dates.weekday)).toEqual(['20261215'])
  await expect(date).toHaveValue('2026-12-15')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(date).toHaveValue(before)
})

test('a CSV that came with a feed can be placed by hand, and the table goes back to the feed without it', async ({ page }) => {
  await openApp(page)
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('header').getByRole('button', { name: 'Add', exact: true }).click()])
  await chooser.setFiles([{ name: 'city.zip', mimeType: 'application/zip', buffer: Buffer.from(FEED) }, { name: 'trees.csv', mimeType: 'text/csv', buffer: Buffer.from('kind,northing,easting\nElm,39.74,-104.98\nOak,39.75,-104.97\n') }])
  const panel = details(page)
  await panel.getByRole('combobox', { name: 'Latitude' }).selectOption('northing', READ)
  await panel.getByRole('combobox', { name: 'Longitude' }).selectOption('easting')
  await panel.getByRole('radio', { name: 'Layer' }).click()
  await panel.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(row(page, 'trees')).toHaveAttribute('aria-selected', 'true')
  await expect(row(page, 'City Transit')).toHaveCount(1)
  await page.reload()
  await row(page, 'trees').click()
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await expect(cell(page, 'Elm')).toBeVisible()
  await row(page, 'trees').press('Delete')
  await expect(cell(page, '2 Colfax')).toContainText('96', READ)
})

test('a feed is exported as shapes, and a result without a place is not', async ({ page }) => {
  await openApp(page)
  await addCity(page)
  const menu = page.getByRole('button', { name: 'Export' })
  await menu.click()
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'GeoJSON' }).click()])
  const chunks: Buffer[] = []
  for await (const chunk of await download.createReadStream()) chunks.push(chunk as Buffer)
  const { features } = JSON.parse(Buffer.concat(chunks).toString()) as GeoJSON.FeatureCollection
  expect(new Set(features.map(({ geometry }) => geometry.type))).toEqual(new Set(['LineString', 'Point']))
  await analyze(page, 'Service and cost')
  await menu.click()
  await expect(page.getByRole('menuitem', { name: 'GeoJSON' })).toBeDisabled()
})

test('coverage counts what a feed runs, and another date answers again', async ({ page }) => {
  await openDenver(page)
  await addCity(page)
  await analyze(page, 'Coverage')
  const found = () => project(page).then(({ results }) => (Object.values(results)[0] as CoverageResult | undefined)?.output)
  await expect.poll(async () => Object.keys((await found())?.routes ?? {}).length, READ).toBe(3)
  await details(page).getByRole('combobox', { name: 'Day' }).selectOption('sunday')
  await expect.poll(async () => Object.values((await found())?.routes ?? {}).map(({ every }) => every), READ).toEqual([20])
})

for (const theme of ['light', 'dark'] as const) {
  test(`the new panels and tables are accessible in the ${theme} theme`, async ({ page }) => {
    test.setTimeout(60000)
    await useTheme(page, theme)
    await openDenver(page)
    await addCity(page)
    await checkAccess(page)
    await details(page).getByRole('button', { name: '2 Colfax', exact: true }).click()
    await page.getByRole('button', { name: 'Table', exact: true }).click()
    await page.getByRole('radio', { name: 'Hours' }).click()
    await checkAccess(page)
    await page.getByRole('radio', { name: 'Stops' }).click()
    await cell(page, 'Broadway & Colfax').click()
    await cell(page, 'Colfax & Broadway').click({ modifiers: ['ControlOrMeta'] })
    await analyze(page, 'Stops')
    await expect(details(page)).toContainText('Median spacing', READ)
    await checkAccess(page)
    await analyze(page, 'Service and cost')
    await expect(details(page).getByRole('table').first()).toBeVisible(READ)
    await checkAccess(page)
    await row(page, /15.*Colfax/).first().click()
    await page.getByRole('button', { name: 'Export' }).click()
    await page.getByRole('menuitem', { name: 'GTFS' }).click()
    await checkAccess(page)
  })
}
