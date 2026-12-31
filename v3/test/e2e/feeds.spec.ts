import { analyze } from './helpers.ts'
import type { Page } from '@playwright/test'
import type { CoverageResult, Project } from '../../src/project/types.ts'
import { denver } from '../fixtures/denver/servers.ts'
import { timetable, zipped } from '../fixtures/timetable.ts'
import { checkAccess, chooseToAdd, expect, openApp, openDenver, test, useTheme } from './helpers.ts'

const project = (page: Page): Promise<Project> => page.evaluate(() => window.session.store.get())
const details = (page: Page) => page.getByRole('complementary', { name: 'Details' })
const row = (page: Page, name: string | RegExp) => page.getByRole('treeitem', { name, exact: true })
const cell = (page: Page, name: string) => page.getByRole('region', { name: 'Table' }).getByRole('row', { name: new RegExp(name) })
const add = (page: Page, name: string, data: Uint8Array | string) => chooseToAdd(page, { name, mimeType: 'application/octet-stream', buffer: Buffer.from(data) })
const FEED = zipped(timetable())
const addCity = async (page: Page) => {
  await add(page, 'city.zip', FEED)
  await expect(row(page, 'City Transit')).toBeVisible(READ)
}
const openFeed = async (page: Page) => {
  await row(page, 'City Transit').locator('[data-fold]').click(READ)
  await expect(row(page, 'City Transit')).toHaveAttribute('aria-expanded', 'true')
}
const READ = { timeout: 15000 }

const weekdayInView = async (page: Page) => {
  const grid = page.getByRole('region', { name: 'Table' }).getByRole('grid')
  const heading = grid.getByRole('columnheader', { name: /Weekday boardings/ })
  await expect(heading).toBeInViewport({ ratio: 0.95 })
  await expect.poll(() => grid.evaluate((node) => {
    const active = document.getElementById(node.getAttribute('aria-activedescendant') ?? '')
    return active?.getAttribute('aria-colindex')
  })).toBe(await heading.getAttribute('aria-colindex'))
}

for (const theme of ['light', 'dark'] as const) {
  test(`only ambiguous counts wait for Add in ${theme}`, async ({ page }, info) => {
    await useTheme(page, theme)
    await openApp(page)
    await addCity(page)
    const panel = details(page)
    const field = (name: string) => panel.getByRole('combobox', { name, exact: true })
    const apply = panel.getByRole('button', { name: 'Add', exact: true })
    await add(page, 'counts.csv', 'Route,Agency,Weekday\n1,City Transit,300\n1,County Transit,900\n')
    await expect(cell(page, '1 Broadway')).toContainText('300')
    await weekdayInView(page)
    const before = await project(page)
    const review = () => chooseToAdd(page, [
      { name: 'counts.csv', mimeType: 'text/csv', buffer: Buffer.from('Route,Agency,Service Season,Year,Weekday\n1,City Transit,Spring,2025,300\n1,City Transit,Fall,2025,320\n1,City Transit,Fall,2026,350\n1,County Transit,Winter,2026,900\n') },
      { name: 'other.csv', mimeType: 'text/csv', buffer: Buffer.from('Route,Riders\n2,555\n') },
    ])
    await review()
    await expect(apply).toBeDisabled()
    await expect(field('Agency')).toHaveCount(0)
    await expect(field('Service Season').locator('option')).toHaveText(['', 'Spring', 'Fall'])
    await field('Year').selectOption({ label: '2025' })
    await expect(apply).toBeDisabled()
    await field('Service Season').selectOption({ label: 'Fall' })
    await expect(apply).toBeEnabled()
    await panel.screenshot({ path: info.outputPath(`counts-${theme}.png`) })
    await checkAccess(page)
    await panel.getByRole('button', { name: 'Cancel' }).click()
    expect((await project(page)).layers).toEqual(before.layers)
    await review()
    await field('Year').selectOption({ label: '2025' })
    await field('Service Season').selectOption({ label: 'Fall' })
    await apply.click()
    await expect(cell(page, '1 Broadway')).toContainText('320')
    await expect(cell(page, '2 Colfax')).toContainText('555')
    await weekdayInView(page)
    await page.keyboard.press('Control+z')
    await expect.poll(async () => (await project(page)).layers).toEqual(before.layers)
    await add(page, 'stops.csv', 'Stop,Month,Riders\nb1,Jan,111\nb1,Feb,222\n')
    await field('Month').selectOption({ label: 'Feb' })
    await apply.click()
    await expect(cell(page, 'Broadway & 38th')).toContainText('222')
    await weekdayInView(page)
    await page.getByRole('region', { name: 'Table' }).screenshot({ path: info.outputPath(`stops-${theme}.png`) })
  })
}

test('an agency selection targets the matching feed when both have Route 1', async ({ page }) => {
  await openApp(page)
  await addCity(page)
  await add(page, 'county.zip', zipped(timetable({ agency: 'County Transit' })))
  await expect(row(page, 'County Transit')).toBeVisible(READ)
  await add(page, 'counts.csv', 'Route,Agency Name,Weekday\n1,City Transit,300\n1,County Transit,900\n')
  const panel = details(page)
  await panel.getByRole('combobox', { name: 'Agency Name' }).selectOption({ label: 'City Transit' })
  await panel.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(cell(page, '1 Broadway')).toContainText('300')
  await weekdayInView(page)
  for (const { name, source } of Object.values((await project(page)).layers)) {
    if (source.kind === 'feed') expect(source.riders?.routes.BR?.weekday).toBe(name === 'City Transit' ? 300 : undefined)
  }
})

test('an agency under another name is asked about, and its counts stay out of the other feed', async ({ page }) => {
  await openApp(page)
  await addCity(page)
  await add(page, 'county.zip', zipped(timetable({ agency: 'County Transit' })))
  await expect(row(page, 'County Transit')).toBeVisible(READ)
  await add(page, 'counts.csv', 'Route,Agency,Weekday\n1,CT,300\n2,County Transit,900\n')
  const panel = details(page)
  await panel.getByRole('combobox', { name: 'Agency' }).selectOption({ label: 'CT' })
  await panel.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(cell(page, '1 Broadway')).toContainText('300')
  for (const { name, source } of Object.values((await project(page)).layers)) {
    if (source.kind === 'feed') expect(source.riders?.routes.BR?.weekday).toBe(name === 'City Transit' ? 300 : undefined)
  }
})

test('a second agency inside a single feed prevents a false automatic match', async ({ page }) => {
  await openApp(page)
  const feed = timetable()
  feed['agency.txt'] += '\nB,County Transit,https://example.org,America/Denver'
  await add(page, 'two.zip', zipped(feed))
  await expect(row(page, 'City Transit')).toBeVisible(READ)
  await add(page, 'counts.csv', 'Route,Agency,Weekday\n1,City Transit,300\n1,County Transit,900\n')
  const panel = details(page)
  await expect(panel.getByRole('combobox', { name: 'Agency' })).toBeVisible()
  await panel.getByRole('button', { name: 'Cancel' }).click()
  for (const { source } of Object.values((await project(page)).layers)) {
    if (source.kind === 'feed') expect(source.riders).toBeUndefined()
  }
})

test('a table with coordinates still offers Riders and refuses unresolved repeats by name', async ({ page }) => {
  await openApp(page)
  await addCity(page)
  await add(page, 'placed.csv', 'Route,Lat,Lng,Season,Riders\n1,39.7,-105,Spring,300\n1,39.7,-105,Fall,320\n')
  const panel = details(page)
  await panel.getByRole('radio', { name: 'Riders' }).click()
  await panel.getByRole('combobox', { name: 'Season' }).selectOption({ label: 'Fall' })
  await panel.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(cell(page, '1 Broadway')).toContainText('320')
  await add(page, 'repeats.csv', 'Route,Riders\n1,45\n1,50\n2,100\n')
  await expect(panel.getByRole('alert')).toContainText('Duplicate rows: 1.')
  await expect(cell(page, '1 Broadway')).toContainText('320')
  await expect(cell(page, '2 Colfax')).not.toContainText('100')
})


test('a feed is a layer with its transit routes, dates and hours, there again after a reload', async ({ page }) => {
  await openApp(page)
  await addCity(page)
  const panel = details(page)
  await expect(panel).toContainText('Missing paths')
  await openFeed(page)
  await expect(page.getByRole('treeitem')).toHaveText(['City Transit', '1 Broadway', '2 Colfax', 'R Rail'])
  await row(page, '1 Broadway').click()
  await expect(row(page, '1 Broadway')).toHaveAttribute('aria-selected', 'true')
  await expect(row(page, 'City Transit')).toHaveAttribute('aria-selected', 'false')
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
  await row(page, '1 Broadway').click(READ)
  await expect(details(page).getByRole('row', { name: /^Trips/ })).toHaveText(/Trips682/, READ)
})

test('the timetable of a transit route has a row for each trip, by day and direction', async ({ page }) => {
  await openApp(page)
  await addCity(page)
  await openFeed(page)
  await row(page, '1 Broadway').click()
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await page.getByRole('radio', { name: 'Timetable' }).click()
  const area = page.getByRole('region', { name: 'Table' })
  await expect(area.getByRole('columnheader')).toHaveText(['Broadway & 38th', 'Broadway & 17th', 'Broadway & Colfax', 'Broadway & 6th', 'Broadway & Alameda', 'Trip ID'], READ)
  await expect(area.getByRole('row', { name: /6:00 AM.*6:06 AM.*6:08 AM.*6:14 AM.*6:20 AM/ })).toBeVisible()
  await area.getByRole('combobox', { name: 'Direction' }).selectOption('To Broadway & 38th')
  await expect(area.getByRole('columnheader').first()).toHaveText('Broadway & Alameda')
  // The table and the map are about the same transit route.
  await row(page, '2 Colfax').click()
  await expect(area.getByRole('combobox', { name: 'Transit route' })).toHaveValue('CX')
  await area.getByRole('combobox', { name: 'Transit route' }).selectOption('1 Broadway')
  await expect(row(page, '1 Broadway')).toHaveAttribute('aria-selected', 'true')
  await area.getByRole('combobox', { name: 'Day' }).selectOption('Sunday')
  await expect(area).toContainText('No trips that day', READ)
  await checkAccess(page)
})

test('transit routes of a feed are chosen, hidden and found in the list', async ({ page }) => {
  await openApp(page)
  await addCity(page)
  await openFeed(page)
  await row(page, '1 Broadway').click()
  await row(page, 'R Rail').click({ modifiers: ['ControlOrMeta'] })
  await expect(details(page)).toContainText('2 selected')
  await row(page, 'R Rail').click({ modifiers: ['ControlOrMeta'] })
  await expect(details(page)).toContainText('20 min')
  await row(page, '1 Broadway').click({ modifiers: ['Shift'] })
  await expect(details(page)).toContainText('3 selected')
  await row(page, '2 Colfax').hover()
  await page.getByRole('button', { name: 'Hide 2 Colfax' }).first().click()
  const hidden = () => project(page).then(({ layers }) => { const [{ source } = {} as never] = Object.values(layers); return source!.kind === 'feed' && source!.hiddenRouteIds })
  expect(await hidden()).toEqual(['CX'])
  // It is a part of its feed: it has no place or name of its own here.
  await row(page, '2 Colfax').press('F2')
  await row(page, '2 Colfax').press('Alt+ArrowDown')
  await expect(page.getByRole('tree').getByRole('textbox')).toHaveCount(0)
  await row(page, 'R Rail').press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('treeitem')).toHaveCount(1)
  await page.getByLabel('Search').fill('colf')
  // Its transit route comes before its stops.
  await expect(page.locator('.found', { hasText: 'Colfax' }).nth(1)).toContainText('Colfax & Federal')
  await page.locator('.found', { hasText: 'Colfax' }).first().click()
  await expect(details(page).getByRole('heading', { name: 'Colfax' })).toBeVisible()
})

test('the table is in sight, and its rows can be filtered by any column', async ({ page }) => {
  await openApp(page)
  await addCity(page)
  await page.getByRole('tab', { name: 'City Transit' }).click()
  await page.getByRole('radio', { name: 'Stops' }).click()
  const grid = page.getByRole('grid')
  const rows = grid.locator('.c-table-body [role="row"]')
  const all = await rows.count()
  await page.getByRole('button', { name: 'Filter' }).click()
  await page.keyboard.type('colfax &')
  await expect(rows).not.toHaveCount(all)
  for (const text of await rows.allTextContents()) expect(text).toContain('Colfax &')
  await page.keyboard.press('Escape')
  await expect(rows).toHaveCount(all)
  await page.getByLabel('Filter Transit routes').fill('1')
  for (const text of await rows.getByRole('gridcell').and(page.locator('[aria-colindex="3"]')).allTextContents()) expect(text.split(', ')).toContain('1')
  await page.getByRole('button', { name: 'Filter' }).click()
  await expect(rows).toHaveCount(all)
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await expect(grid).toHaveCount(0)
  await expect(page.getByRole('tab', { name: 'City Transit' })).toBeVisible()
})

test('a copy can be edited, stands in for the original, and one undo takes it away', async ({ page }) => {
  await openApp(page)
  await addCity(page)
  await openFeed(page)
  await row(page, '1 Broadway').click()
  await details(page).getByRole('button', { name: 'Edit a copy' }).click()
  await expect(row(page, '1 Broadway').first()).toHaveAttribute('aria-selected', 'true')
  await expect(details(page).getByRole('button', { name: 'Replaces' })).toContainText('Broadway')
  await analyze(page, 'Operating Cost')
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
  await analyze(page, 'Operating Cost')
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

for (const theme of ['light', 'dark'] as const) {
  test(`route and stop counts apply once and crossing subtotals preserve them in ${theme}`, async ({ page }, info) => {
    await useTheme(page, theme)
    await openApp(page)
    await addCity(page)
    const csv = 'Route,Stop,Direction,Weekday\n1,,Both,9000\n1,b1,North,5000\n1,b2,South,4000\n2,,North,220\n2,,South,180\n2,,Total,400\n'
    await add(page, 'counts.csv', csv)
    await expect(cell(page, '1 Broadway')).toContainText('9,000')
    await expect(cell(page, '2 Colfax')).toContainText('400')
    await add(page, 'overlap.csv', 'Route,Direction,Time of Day,Weekday\n1,N,All,50\n1,Both,AM,40\n2,N,AM,30\n')
    const warning = details(page).getByRole('alert')
    await expect(warning).toContainText('Overlapping totals for Route 1.')
    await expect(cell(page, '1 Broadway')).toContainText('9,000')
    await expect(cell(page, '2 Colfax')).toContainText('400')
    await details(page).screenshot({ path: info.outputPath(`overlap-${theme}.png`) })
    await checkAccess(page)
  })
}

test('a count of riders finds its transit routes, and shows in the table and per hour', async ({ page }) => {
  await openApp(page)
  await addCity(page)
  await add(page, 'riders.csv', 'Route,Weekday,Saturday\n1,9000,4000\n2,20000,12000\nTotal,29000,16000\n')
  await expect(cell(page, '1 Broadway')).toContainText('9,000')
  await expect(page.getByText('No match for Total')).toHaveCount(0)
  await expect(details(page).getByRole('heading', { name: 'Add', exact: true })).toHaveCount(0)
  await add(page, 'unmatched.csv', 'Route,Weekday\n1,9000\n99,10\nTotal,9010\n')
  await expect(page.getByText('No match for 99', { exact: true })).toBeVisible()
  await details(page).getByRole('button', { name: 'Back' }).click()
  await analyze(page, 'Operating Cost')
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
  await analyze(page, 'Stop Analysis')
  await expect(details(page)).toContainText('Median spacing', READ)
  // One stop has its own figures, and what is around it.
  await page.getByRole('region', { name: 'Table' }).getByRole('radio', { name: 'Stops', exact: true }).click()
  await cell(page, 'Broadway & Colfax').click()
  const one = details(page).getByRole('region', { name: 'Broadway & Colfax' })
  await expect(one).toBeVisible()
  await expect(details(page).getByRole('region', { name: 'Distance along each route' }).getByRole('row').nth(1)).toHaveText(/ft/, READ)
  await expect(details(page).getByRole('region', { name: 'Transfer routes' })).toContainText('Within transfer distance')
  // Transfers have a view of their own, with each place and its connections.
  await details(page).getByRole('radio', { name: 'Transfers' }).click()
  await expect(details(page).getByRole('heading', { name: 'Busiest transfer places' })).toBeVisible(READ)
  await details(page).getByRole('region', { name: 'Busiest transfer places' }).getByRole('button').nth(1).click()
  await expect(details(page).getByRole('row', { name: /1 SB 2 EB/ })).toBeVisible()
  await page.getByRole('radio', { name: 'Connections' }).click()
  await expect(cell(page, '1 Broadway, Southbound').first()).toBeVisible()
})

test('reach by transit goes farther than on foot', async ({ page }) => {
  const made = denver()
  made.features.capitol = { type: 'point', id: 'capitol', name: 'Capitol', at: [-104.9805, 39.7385], role: null }
  made.order.unshift('capitol')
  await openDenver(page, made)
  await addCity(page)
  await row(page, 'Capitol').click()
  await analyze(page, 'Travel Times')
  const area = () => project(page).then(({ results }) => { const [reach] = Object.values(results); return reach?.kind === 'reach' ? reach.output?.times.at(-1) : undefined })
  await expect.poll(area, READ).toBeTruthy()
  const foot = (await area())!
  await details(page).getByRole('button', { name: 'Transit', exact: true }).click()
  await expect.poll(async () => { const now = await area(); return !!now && (now.minutes > foot.minutes || now.sqMi > foot.sqMi * 1.5) }, READ).toBe(true)
  // A click in it says how to get there, and one elsewhere on the map ends that.
  const trip = details(page).getByRole('region', { name: 'Trip to a place' })
  await expect(trip).toContainText('Not chosen')
  await page.evaluate(() => window.map.jumpTo({ center: [-104.97, 39.739], zoom: 13 }))
  const click = async (at: [number, number]) => {
    await page.waitForFunction(() => window.map.loaded() && !window.map.isMoving())
    const { x, y } = await page.evaluate((place) => { const { left, top } = window.map.getContainer().getBoundingClientRect(); const { x, y } = window.map.project(place); return { x: left + x, y: top + y } }, at)
    await page.mouse.click(x, y)
  }
  await click([-104.9585, 39.7388])
  await expect(trip.getByRole('listitem')).toHaveText([/^Walk/, /^Wait/, /To .*min$/, /^Walk/], READ)
  await expect(trip).toContainText('Capitol')
  const drawn = () => page.evaluate(() => window.map.querySourceFeatures('trip').map(({ properties: { kind } }) => String(kind)))
  await expect.poll(async () => [...new Set(await drawn())].sort()).toEqual(['ride', 'spot', 'walk'])
  await row(page, 'Capitol').click()
  await expect.poll(drawn).toEqual([])
  await row(page, /Travel Times/).click()
  await details(page).getByRole('button', { name: 'Analysis settings' }).click()
  await expect(details(page).getByLabel('Leaving from')).toHaveValue('7:00 AM')
  // Two hours at most. More than that is not cut short to its first digits.
  const longest = details(page).getByRole('textbox', { name: 'Third time' })
  for (const [typed, shown] of [['120', '120'], ['45', '45'], ['150', '120']] as const) {
    await longest.click()
    await longest.press('ControlOrMeta+a')
    await longest.pressSequentially(typed)
    await longest.press('Tab')
    await expect(longest).toHaveValue(shown)
  }
  await expect.poll(async () => (await area())?.minutes, READ).toBe(120)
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
  await chooseToAdd(page, [{ name: 'city.zip', mimeType: 'application/zip', buffer: Buffer.from(FEED) }, { name: 'trees.csv', mimeType: 'text/csv', buffer: Buffer.from('kind,northing,easting\nElm,39.74,-104.98\nOak,39.75,-104.97\n') }])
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
  await analyze(page, 'Operating Cost')
  await menu.click()
  await expect(page.getByRole('menuitem', { name: 'GeoJSON' })).toBeDisabled()
})

test('coverage counts what a feed runs, and another date answers again', async ({ page }) => {
  await openDenver(page)
  await addCity(page)
  await analyze(page, 'Service Levels')
  const found = () => project(page).then(({ results }) => (Object.values(results)[0] as CoverageResult | undefined)?.output)
  await expect.poll(async () => Object.keys((await found())?.routes ?? {}).length, READ).toBe(3)
  await details(page).getByRole('button', { name: 'Analysis settings' }).click()
  await details(page).getByRole('radio', { name: 'Sunday', exact: true }).click()
  await expect.poll(async () => Object.values((await found())?.routes ?? {}).map(({ every }) => every), READ).toEqual([20])
})

for (const theme of ['light', 'dark'] as const) {
  test(`the new panels and tables are accessible in the ${theme} theme`, async ({ page }) => {
    test.setTimeout(60000)
    await useTheme(page, theme)
    await openDenver(page)
    await addCity(page)
    await checkAccess(page)
    await openFeed(page)
    await row(page, '2 Colfax').click()
    await page.getByRole('button', { name: 'Table', exact: true }).click()
    await page.getByRole('radio', { name: 'Hours' }).click()
    await checkAccess(page)
    await page.getByRole('radio', { name: 'Stops' }).click()
    await page.getByRole('button', { name: 'Filter' }).click()
    await checkAccess(page)
    await cell(page, 'Broadway & Colfax').click()
    await cell(page, 'Colfax & Broadway').click({ modifiers: ['ControlOrMeta'] })
    await analyze(page, 'Stop Analysis')
    await expect(details(page)).toContainText('Median spacing', READ)
    await checkAccess(page)
    await analyze(page, 'Operating Cost')
    await expect(details(page).getByRole('table').first()).toBeVisible(READ)
    await checkAccess(page)
    await row(page, /15.*Colfax/).first().click()
    await page.getByRole('button', { name: 'Export' }).click()
    await page.getByRole('menuitem', { name: 'GTFS' }).click()
    await checkAccess(page)
  })
}
