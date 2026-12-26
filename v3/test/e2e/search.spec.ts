// Search finds the app's own analyses, commands and settings, and offers what was used before.
import type { Page } from '@playwright/test'
import type * as Session from '../../src/session.ts'
import { settingsNow } from '../../src/ui/search/settings.ts'
import { sampleProject } from '../fixtures/sample.ts'
import { checkAccess, expect, openApp, stub, test, useTheme } from './helpers.ts'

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
  // Held down, Enter chooses it only once.
  await field(page).focus()
  await page.keyboard.down('Enter')
  await page.keyboard.down('Enter')
  await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  expect(await page.evaluate(() => Object.values(window.session.store.get().results).filter(({ kind }) => kind === 'cost').length)).toBe(before + 2)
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
  await field(page).fill('bus stops')
  await field(page).press('Enter')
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
