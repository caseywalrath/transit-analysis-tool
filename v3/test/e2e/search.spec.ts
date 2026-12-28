// Search finds the app's own analyses, commands and settings, and offers what was used before.
import type { Page } from '@playwright/test'
import type * as Session from '../../src/session.ts'
import { figureEntries } from '../../src/ui/search/entries.ts'
import { settingsNow } from '../../src/ui/search/settings.ts'
import { sampleProject } from '../fixtures/sample.ts'
import { timetable, zipped } from '../fixtures/timetable.ts'
import { checkAccess, chooseToAdd, expect, openApp, openDenver, stub, test, useTheme } from './helpers.ts'

declare global {
  interface Window { session: typeof Session }
}
const SHOTS = '/tmp/claude-0/s/058436752119/scratchpad/shots'
const openSample = async (page: Page) => {
  await openApp(page)
  await page.evaluate((project) => window.session.openNew(project), sampleProject())
  await expect(page.getByRole('treeitem', { name: '15 Colfax', exact: true })).toBeVisible()
}
const field = (page: Page) => page.getByRole('textbox', { name: 'Search' })
const details = (page: Page) => page.getByRole('complementary', { name: 'Details' })
const group = (page: Page, name: string) => page.getByRole('region', { name, exact: true })
const HISTORY = 'mat3:search.used'
const DAY = 86_400_000

test('a planner’s word and Enter run an analysis', async ({ page }) => {
  await openSample(page)
  const before = Object.values(sampleProject().results).filter(({ kind }) => kind === 'cost').length
  await page.keyboard.press('Control+k')
  await expect(field(page)).toBeFocused()
  await field(page).fill('fleet')
  await expect(group(page, 'Analyses').locator('.found')).toHaveText(['Operating CostOperations'])
  await expect(group(page, 'Settings').locator('.found')).toHaveText(['Spare ratioCost15%'])
  await expect(page.locator('[data-first]')).toContainText('Operating Cost')
  await field(page).press('Enter')
  await expect(details(page)).toContainText('Operating Cost')
  // Asking again opens the one that there is. Held down, Enter chooses it only once.
  // Its figures come first once it has an answer.
  await expect(group(page, 'Figures').locator('.found')).toHaveText([/^Fleet with spares\d+Operating Cost$/, /^Vehicles\d+Operating Cost$/])
  await expect(page.locator('[data-first]')).toContainText('Fleet with spares')
  await field(page).fill('peak vehicles')
  await expect(page.locator('[data-first]')).toHaveText('Operating CostOperations')
  await page.keyboard.down('Enter')
  await page.keyboard.down('Enter')
  await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  expect(await page.evaluate(() => Object.values(window.session.store.get().results).filter(({ kind }) => kind === 'cost').length)).toBe(before + 1)
  expect(await page.evaluate(() => Object.values(window.session.store.get().results).map(({ kind }) => kind))).toContain('cost')
})

test('a setting shows its value and leads to its field', async ({ page }) => {
  await openSample(page)
  await page.keyboard.press('l')
  await field(page).fill('layover')
  await expect(group(page, 'Settings').locator('.found').first()).toHaveText('LayoverCost13%')
  await field(page).press('Enter')
  const layover = details(page).getByRole('textbox', { name: 'Layover' })
  await expect(layover).toBeFocused()
  await layover.fill('20')
  await expect(group(page, 'Settings').locator('.found').first()).toHaveText('LayoverCost20%')
  // Its field is not there now, so it leads to what decides that.
  await field(page).fill('garage')
  await field(page).press('Enter')
  await expect(details(page).getByRole('combobox', { name: 'Rate covers' })).toBeFocused()
  // Also a kind of place, which comes first.
  await field(page).fill('bus stops')
  await group(page, 'Settings').getByRole('button', { name: /^Bus stops/ }).click()
  await expect(details(page).getByRole('textbox', { name: 'Bus stops distance' })).toBeFocused()
  await field(page).fill('AM peak')
  await field(page).press('Enter')
  await expect(details(page).getByRole('textbox', { name: 'AM peak' })).toBeFocused()
})

test('a class of Standards is found by its own id, and Line draws a plain line', async ({ page }) => {
  await openSample(page)
  await page.evaluate(() => window.session.store.edit('Add standards', ({ study }) => {
    study.standards = [15, 30].map((every, i) => ({ id: `class${i}`, name: 'Class 5', every, from: 360, to: 1320, perHour: null }))
  }))
  await field(page).fill('class 5')
  await group(page, 'Settings').locator('.found').nth(1).click()
  await expect(details(page).locator('[data-field="class1"]').getByRole('textbox', { name: 'Class' })).toBeFocused()
  await field(page).fill('line')
  await group(page, 'Commands').getByRole('button', { name: /^Line/ }).click()
  await expect(page.getByRole('switch', { name: 'Transit route' }).or(page.getByRole('button', { name: 'Transit route' })).first()).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('mat3:draw:transit'))).toBe('no')
})

for (const hours of ['revenue', 'platform'] as const) test(`Search lists every field of Settings, ${hours} hours`, async ({ page }) => {
  await openSample(page)
  await page.evaluate((covers) => window.session.store.edit('Set cost hours', ({ study }) => { study.cost.hours = covers }), hours)
  await page.getByRole('button', { name: 'Settings' }).click()
  const heads = details(page).locator('.c-section-fold')
  const count = await heads.count()
  for (let i = 0; i < count; i++) if (await heads.nth(i).getAttribute('aria-expanded') === 'false') await heads.nth(i).click()
  const shown = await details(page).locator('section').evaluateAll((all) => all.map((section) => ({
    title: section.querySelector('.c-section-fold')!.textContent,
    // Where the densities come from is a link and no setting.
    fields: [...section.querySelectorAll('.c-row-label')].map((label) => label.textContent).filter((label) => label !== 'Source'),
  })))
  const known = settingsNow(await page.evaluate(() => window.session.store.get()))
  const listed = known.filter(({ field: own }) => own === null).map(({ section, name }) => ({ title: name, fields: known.filter((one) => one.section === section && one.field !== null && !one.leadsTo).map(({ name: own }) => own) }))
  expect(listed).toEqual(shown)
})

test('places are asked for once, and never while typing', async ({ page }) => {
  await openSample(page)
  const asked: string[] = []
  page.on('request', (request) => { if (request.url().includes('nominatim')) asked.push(request.url()) })
  await stub(page, 'nominatim.openstreetmap.org', { json: [{ name: 'Denver', lat: '39.7392', lon: '-104.9849', type: 'city', display_name: 'Denver, Colorado', address: { state: 'Colorado', country_code: 'us' } }] })
  await field(page).pressSequentially('Denver')
  await expect(page.locator('[data-first]')).toHaveText('Search places')
  expect(asked).toEqual([])
  await field(page).press('Enter')
  await expect(page.locator('.place')).toHaveCount(1)
  expect(asked).toHaveLength(1)
  // A name in the project comes first, and Ctrl + Enter still asks for places.
  await field(page).fill('union')
  await field(page).press('Enter')
  await expect(details(page).getByRole('textbox', { name: 'Name' })).toHaveValue('Union Station')
  expect(asked).toHaveLength(1)
  await field(page).press('Control+Enter')
  await expect(page.locator('.place')).toHaveCount(1)
  expect(asked).toHaveLength(2)
})

test('commands run from Search', async ({ page }) => {
  await openSample(page)
  await field(page).fill('map image')
  const file = page.waitForEvent('download')
  await field(page).press('Enter')
  expect((await file).suggestedFilename()).toMatch(/\.png$/)
  await field(page).fill('satellite')
  await field(page).press('Enter')
  await page.getByRole('button', { name: 'Base map', exact: true }).click()
  await expect(page.getByRole('menuitemradio', { name: 'Satellite' }).or(page.getByRole('menuitemcheckbox', { name: 'Satellite' }))).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('Escape')
  await field(page).fill('dark theme')
  await field(page).press('Enter')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await field(page).fill('polygon')
  await group(page, 'Commands').getByRole('button', { name: /^Polygon/ }).click()
  await expect(page.getByRole('toolbar', { name: 'Tools' }).getByRole('button', { name: 'Polygon' })).toHaveAttribute('aria-pressed', 'true')
})

test('an export that fails says so on the Export button', async ({ page }) => {
  await openSample(page)
  await page.evaluate(() => { URL.createObjectURL = () => { throw new Error('no') } })
  await field(page).fill('geojson')
  await field(page).press('Enter')
  await expect(page.locator('header').getByRole('status')).toBeVisible()
})

test('long groups are cut, and all of it works by keyboard', async ({ page }) => {
  await openSample(page)
  await field(page).fill('paratransit')
  const settings = group(page, 'Settings')
  const all = settings.getByRole('button', { name: 'Show all, Settings' })
  await expect(all).toBeVisible()
  await expect(settings.locator('.found')).toHaveCount(6)
  await all.focus()
  await page.keyboard.press('Enter')
  await expect(all).toHaveCount(0)
  await expect(settings.locator('.found').nth(5)).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(settings.locator('.found').nth(4)).toBeFocused()
  await page.locator('.found').first().focus()
  await page.keyboard.press('ArrowUp')
  await expect(field(page)).toBeFocused()
})

test('an analysis without what it needs cannot be chosen', async ({ page }) => {
  await openApp(page)
  await field(page).fill('operating cost')
  const row = page.getByRole('button', { name: /^Operating Cost/ })
  await expect(row).toHaveAttribute('aria-disabled', 'true')
  await expect(row).toHaveAttribute('title', 'Needs a transit route')
  await expect(page.locator('[data-first]')).toHaveText('Search places')
  await row.click({ force: true })
  await expect(details(page)).toHaveCount(0)
})

test('what was used is offered before typing, and the list comes back', async ({ page }) => {
  await page.addInitScript(([name, value]) => { if (!localStorage.getItem(name!)) localStorage.setItem(name!, value!) }, [HISTORY, JSON.stringify({
    'analysis.reach': [Date.now() - 60 * DAY, 3], 'setting.cost.Layover': [Date.now() - DAY, 1], 'item.not-here': [Date.now(), 9], 'gone.thing': [Date.now(), 1],
  })])
  await openSample(page)
  await page.keyboard.press('/')
  await expect(group(page, 'Recent').locator('.found')).toHaveText(['LayoverCost13%'])
  await expect(group(page, 'Used before').locator('.found')).toHaveText(['TravelshedAccess'])
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(group(page, 'Used before').locator('.found')).toBeFocused()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tree').first()).toBeVisible()
  await field(page).click()
  await group(page, 'Recent').getByRole('button', { name: /^Layover/ }).click()
  await expect(details(page).getByRole('textbox', { name: 'Layover' })).toBeFocused()
  await expect(page.getByRole('tree').first()).toBeVisible()
  // Something in the project is offered again under its id.
  await field(page).fill('union')
  await field(page).press('Enter')
  await field(page).press('Escape')
  await expect(page.getByRole('tree').first()).toBeVisible()
  await field(page).blur()
  await field(page).focus()
  await expect(group(page, 'Recent').locator('.found').first()).toContainText('Union Station')
  expect(await page.evaluate((name) => localStorage.getItem(name), HISTORY)).not.toContain('Union Station')
})

const ANSWERED = { timeout: 20000 }
const run = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'Analyze', exact: true }).click()
  await page.getByRole('menuitem', { name, exact: true }).click()
  await expect(page.locator('.answer:not([data-stale])')).toBeVisible(ANSWERED)
}
/** Without what only separates the parts of a row. */
const bare = (text: string) => text.replace(/\s+/g, ' ').trim()

test('a figure in Search says what its panel says', async ({ page }) => {
  test.setTimeout(120_000)
  await openDenver(page)
  for (const name of ['Operating Cost', 'Area Profile', 'Transit Coverage', 'ADA Service Area', 'Service Levels', 'Stop Analysis', 'Market Analysis', 'Service Equity']) await run(page, name)
  const known = figureEntries(await page.evaluate(() => window.session.store.get()))
  const ids = [...new Set(known.map(({ from }) => from.id))]
  expect(ids).toHaveLength(8)
  for (const id of ids) {
    const own = known.filter(({ from }) => from.id === id)
    await field(page).fill(own[0]!.name)
    await page.getByRole('region', { name: 'Figures' }).getByRole('button', { name: /^Show all/ }).click({ timeout: 300 }).catch(() => {})
    await page.locator('.figure-found').filter({ has: page.locator('.figure-from').getByText(own[0]!.from.name, { exact: true }) }).filter({ hasText: own[0]!.sides[0]!.text }).first().click()
    // Under a study area its name is shown without that of the area.
    await expect.poll(async () => own[0]!.from.name.endsWith(await details(page).getByRole('textbox', { name: 'Name' }).inputValue())).toBe(true)
    const panel = bare(await page.locator('.answer').innerText())
    for (const { name, sides } of own) for (const { text } of sides) expect(panel, `${name} of ${own[0]!.from.name}`).toContain(text)
    // As it is on screen, label and value beside each other where the panel has them so.
    for (const { name, part, sides, from } of own.slice(0, 3)) {
      await field(page).fill(name)
      await page.getByRole('region', { name: 'Figures' }).getByRole('button', { name: /^Show all/ }).click({ timeout: 300 }).catch(() => {})
      await expect(page.locator('.figure-found').filter({ hasText: `${name}${part ?? ''}${sides[0]!.text}${from.name}` })).toHaveCount(1)
    }
  }
})

test('a figure is marked while it is out of date, and goes with its result', async ({ page }) => {
  await openSample(page)
  await run(page, 'Operating Cost')
  await field(page).fill('fleet')
  const rows = group(page, 'Figures').locator('.found')
  await expect(rows).toHaveCount(2)
  await expect(rows.locator('.row-dot')).toHaveCount(0)
  // One that is not selected and does not show on the map waits.
  await page.evaluate(() => {
    const { store } = window.session
    const cost = Object.values(store.get().results).find(({ kind }) => kind === 'cost')!
    store.edit('Lock', (draft) => { draft.results[cost.id]!.locked = true })
    store.edit('Set layover', ({ study }) => { study.cost.layover = { percent: 40 } })
  })
  await expect(rows.locator('.row-dot')).toHaveCount(2)
  await expect(rows.first()).toHaveAccessibleName(/out of date/i)
  await page.evaluate(() => {
    const { store } = window.session
    store.edit('Unlock', (draft) => { for (const one of Object.values(draft.results)) delete one.locked })
  })
  await expect(rows.locator('.row-dot')).toHaveCount(0, ANSWERED)
  await rows.first().click()
  await field(page).fill('fleet')
  await page.locator('.details .c-icon-button').first().waitFor()
  await page.evaluate(() => { const { store } = window.session; store.edit('Delete', (draft) => { for (const id of Object.keys(draft.results)) { delete draft.results[id]; draft.order = draft.order.filter((one) => one !== id) } }) })
  await expect(group(page, 'Figures')).toHaveCount(0)
})

for (const theme of ['light', 'dark'] as const) test(`screenshots of figures with 20 results, ${theme}`, async ({ page }) => {
  test.setTimeout(120_000)
  await useTheme(page, theme)
  await openDenver(page)
  for (const name of ['Operating Cost', 'Area Profile', 'Transit Coverage', 'ADA Service Area', 'Market Analysis']) await run(page, name)
  await page.evaluate(() => window.session.store.edit('Copy results', (draft) => {
    for (const one of Object.values(draft.results)) for (const n of [2, 3, 4]) {
      const id = `${one.id}-${n}`
      draft.results[id] = { ...JSON.parse(JSON.stringify(one)) as typeof one, id, name: `${one.name} for the long name of area ${n}` }
      draft.order.push(id)
    }
  }))
  const shot = (name: string) => page.screenshot({ path: `${SHOTS}/figures-${theme}-${name}.png` })
  await field(page).fill('residents')
  await expect(group(page, 'Figures').locator('.found')).toHaveCount(6)
  await shot('1-many')
  await checkAccess(page)
  await field(page).fill('vehicle')
  await shot('2-vehicles')
  await field(page).fill('disability')
  await shot('3-tracts')
  await page.evaluate(() => window.session.store.edit('Two networks', (draft) => {
    // The rest are of the proposed network alone.
    Object.values(draft.transitRoutes).forEach((route, i) => { if (i !== 1) route.network = i ? 'both' : 'existing' })
  }))
  await run(page, 'Operating Cost')
  await page.evaluate(() => window.session.store.edit('Compare', (draft) => { for (const one of Object.values(draft.results)) if (one.kind === 'cost') one.inputs.network = 'compare' }))
  await field(page).fill('cost per year')
  await expect(group(page, 'Figures').locator('.found').first()).toHaveText(/Existing.*Proposed/, ANSWERED)
  await shot('4-compared')
})

const FEED = zipped(timetable())
const given = (name: string, data: Uint8Array | string) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(data) })
const TREES = ['kind,owner,height,lat,lng', ...Array.from({ length: 120 }, (_, i) => `${i % 2 ? 'Elm' : 'Oak'},Lot ${i},${i},${39.7 + i / 5000},${-105 + i / 5000}`)].join('\n')

test('stops of a feed and values of a layer are found, and choosing one selects it', async ({ page }) => {
  await openApp(page)
  await chooseToAdd(page, given('city.zip', FEED))
  await expect(details(page)).toBeVisible(ANSWERED)
  await field(page).fill('york')
  await expect(group(page, 'In this project').locator('.found')).toHaveText(['Colfax & York204, City Transit'])
  await field(page).press('Enter')
  await expect(details(page)).toContainText('Colfax & York')
  await field(page).fill('204')
  await expect(page.locator('[data-first]')).toContainText('Colfax & York')

  await chooseToAdd(page, given('trees.csv', TREES))
  await details(page).getByRole('button', { name: 'Add', exact: true }).click()
  await expect(details(page).getByRole('textbox', { name: 'Name' })).toHaveValue(/trees/i)
  const values = group(page, 'Layer values')
  await field(page).fill('elm')
  await expect(values.locator('.found')).toHaveText([/^Elmkind, trees60$/i])
  // Enter does not go by what is still being read.
  await expect(page.locator('[data-first]')).toHaveText('Search places')
  // Also once the row for places is gone.
  await stub(page, 'nominatim.openstreetmap.org', { json: [] })
  await field(page).press('Enter')
  await expect(page.getByText('No places found')).toBeVisible()
  await expect(page.locator('[data-first]')).toHaveCount(0)
  await values.locator('.found').click()
  await field(page).fill('lot 11')
  await expect(values.locator('.found').first()).toContainText('Lot 11')
  await checkAccess(page)
  await values.locator('.found').first().click()
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await expect(page.locator('[role=row][aria-selected=true]')).toHaveCount(1)
  await expect(page.locator('[role=row][aria-selected=true]')).toContainText('Lot 11')
  await page.screenshot({ path: `${SHOTS}/contents-1-values.png` })
  await field(page).fill('lot')
  await values.getByRole('button', { name: /^Show all/ }).click()
  await expect(values.locator('.found')).toHaveCount(100)
  await expect(values.locator('.shown-of')).toHaveText('100 of 120')
})

test('a kind of place opens its panel with that kind chosen, and adds nothing yet', async ({ page }) => {
  await openSample(page)
  const before = await page.evaluate(() => Object.keys(window.session.store.get().layers).length)
  await field(page).fill('grocery')
  await expect(page.locator('[data-first]')).toHaveText('SupermarketsOpenStreetMap')
  await field(page).press('Enter')
  await expect(page.getByRole('checkbox', { name: 'Supermarkets' })).toBeChecked()
  await expect(page.locator('.picks').getByRole('checkbox', { checked: true })).toHaveCount(1)
  // A search that failed for one kind says nothing about the next.
  for (const server of ['overpass-api.de', 'overpass.private.coffee']) await stub(page, server, { status: 404, body: '' })
  await details(page).getByRole('button', { name: 'Add', exact: true }).click()
  await expect(details(page).getByRole('button', { name: 'Retry' })).toBeVisible(ANSWERED)
  await field(page).fill('library')
  await field(page).press('Enter')
  await expect(page.getByRole('checkbox', { name: 'Libraries' })).toBeChecked()
  await expect(details(page).getByRole('button', { name: 'Add', exact: true })).toBeEnabled()
  expect(await page.evaluate(() => Object.keys(window.session.store.get().layers).length)).toBe(before)
})

test('Search places finds agencies in the list of feeds, without sending the text to it', async ({ page }) => {
  await openSample(page)
  const HEAD = 'id,data_type,provider,name,urls.latest,urls.license,location.bounding_box.minimum_latitude,location.bounding_box.maximum_latitude,location.bounding_box.minimum_longitude,location.bounding_box.maximum_longitude,status'
  await stub(page, 'nominatim.openstreetmap.org', { json: [] })
  let isDown = true
  const asked: string[] = []
  await page.context().route((url) => url.href.includes('feeds_v2.csv'), (route) => {
    asked.push(route.request().url())
    return isDown ? route.fulfill({ status: 404, body: '' }) : route.fulfill({ body: `${HEAD}\nu,gtfs,Utah Transit Authority,,https://x.test/u.zip,,40.2,41.3,-112.3,-111.5,active\nc,gtfs,City Transit,,https://x.test/c.zip,,39.5,39.9,-105.2,-104.7,active`, headers: { 'Access-Control-Allow-Origin': '*' } })
  })
  await stub(page, 'x.test', { status: 404, body: '' })
  await field(page).fill('utah transit')
  await field(page).press('Control+Enter')
  const feeds = group(page, 'GTFS feeds')
  await expect(feeds.getByText('GTFS feeds could not be loaded')).toBeVisible()
  isDown = false
  await feeds.getByRole('button', { name: 'Retry' }).click()
  await expect(feeds.locator('.found')).toHaveText(['Utah Transit Authority'])
  await page.screenshot({ path: `${SHOTS}/contents-2-agencies.png` })
  await feeds.locator('.found').click()
  await expect(page.locator('.timetable').first()).toContainText('Utah Transit Authority', ANSWERED)
  await expect(page.locator('.timetable')).toHaveCount(1)
  expect(asked.every((url) => !/utah/i.test(url))).toBe(true)
})

for (const theme of ['light', 'dark'] as const) test(`screenshots of Search, ${theme}`, async ({ page }) => {
  await useTheme(page, theme)
  await openSample(page)
  const shot = (name: string) => page.screenshot({ path: `${SHOTS}/search-${theme}-${name}.png` })
  await field(page).fill('demand')
  await checkAccess(page)
  await shot('1-demand')
  await field(page).fill('every')
  await shot('2-values')
  await field(page).fill('paratransit')
  await shot('3-many')
  await field(page).fill('union')
  await field(page).press('Enter')
  await field(page).fill('fleet')
  await field(page).press('Enter')
  await field(page).press('Escape')
  await field(page).blur()
  await field(page).focus()
  await shot('4-recent')
  await page.setViewportSize({ width: 800, height: 800 })
  await field(page).fill('gtfs')
  await shot('5-narrow')
})
