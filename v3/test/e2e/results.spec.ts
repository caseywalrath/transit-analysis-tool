import { analyze } from './helpers.ts'
import type { Page } from '@playwright/test'
import type { CoverageResult, Project } from '../../src/project/types.ts'
import { denver } from '../fixtures/denver/servers.ts'
import { checkAccess, expect, openApp, openDenver, plainLines, test, useTheme } from './helpers.ts'

const project = (page: Page): Promise<Project> => page.evaluate(() => window.session.store.get())
const details = (page: Page) => page.getByRole('complementary', { name: 'Details' })
const row = (page: Page, name: string) => page.getByRole('treeitem', { name, exact: true })
/** The reference project with a point where the test streets are. */
const withCapitol = () => {
  const made = denver()
  made.features.capitol = { type: 'point', id: 'capitol', name: 'Capitol', at: [-104.9805, 39.7385], role: null }
  made.order.unshift('capitol')
  return made
}
const ANSWERED = { timeout: 15000 }

test('coverage of the reference project gives the current app\'s figures, and follows its inputs', async ({ page }) => {
  await openDenver(page)
  await analyze(page, 'Service Levels')
  await expect(page.locator('.headline strong')).toHaveText([/20\.6%$/, /43\.3%$/], ANSWERED)
  await expect(page.locator('.figures tbody tr')).toHaveText([/50,607.*48,379$/, /53,740.*145,136$/, /34,728.*30,358$/, /^Every 60 min/, /^Less often/, /^Not near/])
  await expect(page.getByRole('region', { name: 'Legend' })).toContainText('Every 10 min or better')

  await details(page).getByRole('button', { name: 'Analysis settings' }).click()
  await details(page).getByLabel('Bus stops distance').fill('0.5')
  await expect(page.locator('.headline strong')).toHaveText([/44\.0%$/, /70\.3%$/], ANSWERED)
  await page.keyboard.press('Enter')
  await details(page).getByLabel('Area').selectOption({ label: 'East Denver study area' })
  await details(page).getByRole('button', { name: 'Reset' }).click()
  await expect(page.locator('.headline strong')).toHaveText([/20\.6%$/, /43\.3%$/], ANSWERED)
  await page.keyboard.press('Control+z')
  await expect(page.locator('.headline strong')).toHaveText([/44\.0%$/, /70\.3%$/])
})

test('its table lists the transit routes, and its Method names the sources', async ({ page }) => {
  await openDenver(page)
  await analyze(page, 'Service Levels')
  await expect(page.locator('.headline strong')).toHaveCount(2, ANSWERED)
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await expect(page.getByRole('tab', { selected: true })).toHaveText('Service Levels')
  await expect(page.getByRole('row', { name: /Colfax/ })).toContainText('50,607')
  await expect(page.getByRole('row', { name: /^All/ })).toContainText('139,074')
  await details(page).getByRole('button', { name: 'Method and sources' }).click()
  await expect(page.getByRole('dialog', { name: 'Method and sources' })).toContainText('LODES')
  await page.keyboard.press('Escape')
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export' }).click().then(() => page.getByRole('menuitem', { name: 'Table' }).click())])
  expect(download.suggestedFilename()).toBe('East Denver study area Service Levels, Transit routes.csv')
})

test('dragging a stop refreshes a result on the way', async ({ page }) => {
  await openDenver(page)
  await analyze(page, 'Service Levels')
  await expect(page.locator('.headline strong')).toHaveCount(2, ANSWERED)
  const total = () => project(page).then(({ results }) => (Object.values(results)[0] as CoverageResult).output!.near.at(-1)!.residents.value)
  const before = await total()
  const stop = await page.evaluate(() => {
    const { features } = window.session.store.get()
    const one = Object.values(features).find((feature) => feature.type === 'point' && feature.role === 'stop')! as { id: string; at: [number, number] }
    window.map.jumpTo({ center: one.at, zoom: 13 })
    window.session.store.beginGesture('Move')
    return one
  })
  for (let step = 1; step <= 4; step++) {
    await page.evaluate(({ id, at, step }) => window.session.store.edit('Move', (draft) => { (draft.features[id] as { at: number[] }).at = [at[0], at[1] - step * 0.004] }), { ...stop, step })
    await page.waitForTimeout(500)
  }
  expect(await total(), 'before the drag ended').not.toBe(before)
  await page.evaluate(() => window.session.store.endGesture())
  await expect.poll(() => project(page).then(({ results }) => Object.values(results)[0]!.inputsHash !== '')).toBe(true)
  await page.keyboard.press('Control+z')
  await expect.poll(total).toBe(before)
})

test('an area profile colors the map by the figure that is chosen', async ({ page }) => {
  await openDenver(page)
  await row(page, 'Speer–Leetsdale concept').click()
  await analyze(page, 'Area Profile')
  const figure = (name: string) => details(page).getByRole('radio', { name: new RegExp(`^${name}`) })
  await expect(figure('Residents 73,473')).toBeChecked(ANSWERED)
  const legend = page.getByRole('region', { name: 'Legend' })
  await expect(legend).toContainText('Residents per sq mi')
  await figure('No vehicle').click()
  await expect(legend).toContainText('No vehicle')
  await page.keyboard.press('ArrowDown')
  await expect(figure('One vehicle')).toBeChecked()
  await expect(legend).toContainText('One vehicle')
  // A margin of error is there for whoever looks for it.
  await figure('In poverty').hover()
  await expect(page.getByRole('tooltip', { includeHidden: true })).toHaveText(/^± [\d.]+%, high reliability$/)

  await details(page).getByRole('button', { name: 'Appearance' }).click()
  await details(page).getByRole('button', { name: 'Palette' }).click()
  await page.getByRole('radio', { name: 'Purples' }).click()
  await page.keyboard.press('Escape')
  await details(page).getByRole('button', { name: 'Reset' }).click()
  expect(Object.values((await project(page)).results)[0]!.look).toBeUndefined()
})

test('reach from a point has three times, and one can be added or taken out', async ({ page }) => {
  await openDenver(page, withCapitol())
  await row(page, 'Capitol').click()
  await details(page).getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Analyze' }).click()
  await page.getByRole('menuitem', { name: 'Travel Times', exact: true }).click()
  const rows = page.locator('.figures tbody tr')
  await expect(rows).toHaveText([/^5 min/, /^10 min/, /^15 min/], ANSWERED)
  await details(page).getByRole('button', { name: 'Analysis settings' }).click()
  await details(page).getByLabel('Second time').fill('')
  await page.keyboard.press('Tab')
  await expect(rows).toHaveText([/^5 min/, /^15 min/], ANSWERED)
  await details(page).getByLabel('First time').fill('8')
  await expect(rows.first()).toHaveText(/^8 min/, ANSWERED)
  await details(page).getByLabel('Second time').fill('')
  await page.keyboard.press('Tab')
  await expect(rows).toHaveText([/^8 min/], ANSWERED)
  // Typed digit by digit, and in the last of the empty ones.
  await details(page).getByLabel('Third time').pressSequentially('12')
  await page.keyboard.press('Enter')
  await expect(rows).toHaveText([/^8 min/, /^12 min/], ANSWERED)
})

test('the area of one of several places is chosen on the map or in the table, with figures of its own', async ({ page }) => {
  const made = withCapitol()
  made.features.park = { type: 'point', id: 'park', name: 'Park', at: [-104.972, 39.7395], role: null }
  made.order.unshift('park')
  await openDenver(page, made)
  await row(page, 'Capitol').click()
  await row(page, 'Park').click({ modifiers: ['ControlOrMeta'] })
  await analyze(page, 'Travel Times')
  const rows = page.locator('.figures tbody tr')
  await expect(rows).toHaveText([/^5 min/, /^10 min/, /^15 min/], ANSWERED)
  const outlined = () => page.evaluate(() => new Set(window.map.querySourceFeatures('results').map(({ properties: { key } }) => String(key)).filter((key) => key.includes('|own '))).size)
  const click = async (at: [number, number]) => {
    await page.waitForFunction(() => window.map.loaded() && !window.map.isMoving())
    const { x, y } = await page.evaluate((place) => { const { left, top } = window.map.getContainer().getBoundingClientRect(); const { x, y } = window.map.project(place); return { x: left + x, y: top + y } }, at)
    await page.mouse.click(x, y)
  }
  await page.evaluate(() => window.map.jumpTo({ center: [-104.975, 39.739], zoom: 14 }))
  await click([-104.9712, 39.7391])
  await expect(details(page).getByRole('button', { name: 'Park', exact: true })).toBeVisible()
  await expect(rows).toHaveCount(6)
  await expect.poll(outlined).toBe(3)
  // The same spot again is the other one that reaches it, and then all of them.
  await click([-104.9712, 39.7391])
  await expect(details(page).getByRole('button', { name: 'Capitol', exact: true })).toBeVisible()
  await click([-104.9712, 39.7391])
  await expect(rows).toHaveCount(3)
  await expect.poll(outlined).toBe(0)
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await page.getByRole('gridcell', { name: 'Capitol', exact: true }).click()
  await expect(details(page).getByRole('button', { name: 'Capitol', exact: true })).toBeVisible()
  const { results } = await project(page)
  const [reach] = Object.values(results)
  const own = reach?.kind === 'reach' ? reach.output!.each.capitol![2]!.residents.value! : 0
  await expect(rows.last()).toContainText(Math.round(own).toLocaleString('en-US'))
})

test('Travel Times offers to add the point and the transit routes that it lacks', async ({ page }) => {
  await plainLines(page)
  await openApp(page)
  await page.getByRole('button', { name: 'Analyze', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Travel Times', exact: true }).click()
  const run = details(page).getByRole('button', { name: 'Run', exact: true })
  await expect(details(page).getByRole('button', { name: 'Location', exact: true })).toHaveText('None')
  await expect(run).toBeDisabled()
  await details(page).getByRole('button', { name: 'Add point' }).click()
  await expect(details(page)).toHaveCount(0)
  const map = (await page.locator('.map').boundingBox())!
  const at = (x: number, y: number) => [map.x + map.width * x, map.y + map.height * y] as const
  await page.mouse.click(...at(0.4, 0.5))
  // Back, with the new point in it.
  await expect(details(page).getByRole('button', { name: 'Location', exact: true })).toHaveText('Point 1')
  await expect(run).toBeEnabled()
  await details(page).getByRole('button', { name: 'Transit', exact: true }).click()
  await expect(details(page).getByLabel('First time')).toHaveValue('30')
  await expect(details(page)).toContainText('No transit routes to ride')
  await expect(run).toBeDisabled()
  // Leaving the panel for feeds without adding one keeps what was chosen.
  await details(page).getByRole('button', { name: 'Add GTFS feed' }).click()
  await expect(details(page).getByRole('heading', { name: 'Travel Times' })).toHaveCount(0)
  await details(page).getByRole('button', { name: /^(Close|Back|Cancel)$/ }).first().click()
  await expect(details(page).getByLabel('First time')).toHaveValue('30')
  await details(page).getByRole('button', { name: 'Draw transit route' }).click()
  await page.mouse.click(...at(0.3, 0.4))
  await page.mouse.click(...at(0.6, 0.4))
  await page.keyboard.press('Enter')
  await expect(details(page).getByRole('button', { name: 'Location', exact: true })).toHaveText('Point 1')
  await expect(run).toBeEnabled()
})

test('a profile of a stop that transit routes use says so', async ({ page }) => {
  await openDenver(page)
  const { id, name } = await page.evaluate(() => {
    const { features, transitRoutes } = window.session.store.get()
    const { path, stopIds } = Object.values(transitRoutes)[0]!.directions[0]!.patterns[0]!
    return features[stopIds[0]!] ?? features[path.featureId]!
  })
  await page.evaluate((one) => window.session.store.edit('Add', (draft) => {
    draft.results.prof = { id: 'prof', name: 'Area Profile', kind: 'areaProfile', shade: 'residents', inputs: { ids: [one] }, inputsHash: '', output: null }
    draft.order.unshift('prof')
  }), id)
  await row(page, 'Area Profile').click()
  const around = details(page).getByRole('button', { name: 'Around' })
  await expect(around).toHaveText(name)
  await around.click()
  await expect(page.getByRole('checkbox', { name, exact: true })).toBeChecked()
})

test('each analysis works with the keyboard only', async ({ page }) => {
  await openDenver(page, withCapitol())
  await page.getByRole('button', { name: 'Analyze' }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: 'Service Levels', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.headline strong')).toHaveCount(2, ANSWERED)
  await details(page).getByRole('button', { name: 'Transit routes' }).focus()
  await page.keyboard.press('Enter')
  // Everything, then the group of three, then its first.
  await expect(page.getByRole('checkbox', { name: 'All' })).toBeFocused()
  for (const key of ['ArrowDown', 'ArrowDown', 'Space']) await page.keyboard.press(key)
  await expect(page.getByRole('checkbox', { name: 'Frequent network' })).toHaveAttribute('aria-checked', 'mixed')
  await expect(page.getByRole('checkbox', { name: 'All' })).toHaveAttribute('aria-checked', 'mixed')
  await page.keyboard.press('Escape')
  await expect(details(page).getByRole('button', { name: 'Transit routes' })).toBeFocused()
  await expect.poll(async () => (Object.values((await project(page)).results)[0] as CoverageResult).inputs.routes.length).toBe(4)

  for (const name of ['Area Profile', 'Travel Times']) {
    await row(page, 'Capitol').focus()
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'Analyze' }).focus()
    await page.keyboard.press('Enter')
    await page.getByRole('menuitem', { name, exact: true }).focus()
    await page.keyboard.press('Enter')
    // Travel Times is set up first.
    if (name === 'Travel Times') {
      await details(page).getByRole('button', { name: 'Run', exact: true }).focus()
      await page.keyboard.press('Enter')
    }
    await expect(details(page).getByRole('button', { name: 'Cancel analysis' })).toHaveCount(0)
    await expect(details(page).getByLabel('Name')).toHaveValue(name === 'Travel Times' ? `${name} From Capitol` : `Capitol ${name}`)
    await expect(details(page).getByRole('button', { name: 'Method and sources' })).toBeVisible(ANSWERED)
    await row(page, 'Capitol').focus()
    await page.keyboard.press('Enter')
  }
})

test('what fails is said once, with a way to try again', async ({ page }) => {
  await openDenver(page)
  let isDown = true
  await page.context().route((url) => url.href.includes('Tracts_Blocks'), (route) => (isDown ? route.fulfill({ status: 403 }) : route.fallback()))
  await analyze(page, 'Service Levels')
  await expect(details(page).getByText('Census data could not be loaded')).toBeVisible(ANSWERED)
  isDown = false
  await details(page).getByRole('button', { name: 'Retry' }).click()
  await expect(page.locator('.headline strong')).toHaveCount(2, ANSWERED)
  await expect(details(page).getByText('Census data could not be loaded')).toBeHidden()
})

for (const theme of ['light', 'dark'] as const) {
  test(`no accessibility violations in results, ${theme}`, async ({ page }) => {
    await useTheme(page, theme)
    await openDenver(page, withCapitol())
    await analyze(page, 'Service Levels')
    await expect(page.locator('.headline strong')).toHaveCount(2, ANSWERED)
    await details(page).getByRole('button', { name: 'Transit routes' }).click()
    await checkAccess(page)
    await page.keyboard.press('Escape')
    await row(page, 'Capitol').click()
    await analyze(page, 'Area Profile')
    await expect(details(page).getByRole('radio').first()).toBeVisible(ANSWERED)
    await details(page).getByRole('button', { name: 'Appearance' }).click()
    await details(page).getByRole('button', { name: 'Palette' }).click()
    await checkAccess(page)
    await page.keyboard.press('Escape')
    await details(page).getByRole('button', { name: 'Method and sources' }).click()
    await checkAccess(page)
  })
}

test('a distance can be dragged, a transit route taken whole, and the name follows what it is about', async ({ page }) => {
  await openDenver(page)
  await row(page, '15 Colfax').click()
  await analyze(page, 'Area Profile')
  await expect(details(page).getByLabel('Name')).toHaveValue('Route 15 Area Profile')
  const people = async () => { const [one] = Object.values((await project(page)).results); return one?.kind === 'areaProfile' ? one.output?.counts.residents.value ?? 0 : 0 }
  await expect.poll(people, ANSWERED).toBeGreaterThan(0)
  const near = await people()
  await details(page).getByRole('button', { name: 'Analysis settings' }).click()
  await details(page).getByRole('radio', { name: 'Whole line', exact: true }).click()
  await expect.poll(people, ANSWERED).toBeGreaterThan(near)
  const whole = await people()
  const slider = details(page).getByRole('slider', { name: 'Within' })
  await slider.focus()
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight')
  await expect(details(page).getByLabel('Within distance')).toHaveValue('0.50')
  await expect.poll(people, ANSWERED).toBeGreaterThan(whole)
  // A value beyond the slider can be typed.
  await details(page).getByLabel('Within distance').fill('3')
  await expect(slider).toHaveValue('2')
  await details(page).getByRole('button', { name: 'Around' }).click()
  await page.getByRole('checkbox', { name: /0 Broadway$/ }).first().click()
  await page.keyboard.press('Escape')
  await expect(details(page).getByLabel('Name')).toHaveValue(/^Routes (0, 15|15, 0) Area Profile$/)
  await details(page).getByLabel('Name').fill('My corridor')
  await details(page).getByRole('button', { name: 'Around' }).click()
  await page.getByRole('checkbox', { name: /0 Broadway$/ }).first().click()
  await expect(details(page).getByLabel('Name')).toHaveValue('My corridor')
})

test('the page never uses the worker of another build, and loads the new one', async ({ page }) => {
  // As when a browser kept one of the two files from before an update.
  await page.context().route('**/dist/worker.js*', async (route) => {
    const answer = await route.fetch()
    await route.fulfill({ response: answer, body: `self.name = 'another'\n${await answer.text()}` })
  })
  await openDenver(page)
  await analyze(page, 'Operating Cost')
  await expect(details(page).getByText('App was updated')).toBeVisible()
  await expect(page.locator('.headline')).toHaveCount(0)
  await expect(page.locator('header').getByText('App was updated')).toBeVisible()
  await checkAccess(page)
  await page.context().unroute('**/dist/worker.js*')
  const asked: string[] = []
  page.on('request', (request) => { if (/dist\/(app|worker)\.js/.test(request.url())) asked.push(new URL(request.url()).pathname) })
  await details(page).getByRole('button', { name: 'Reload' }).click()
  await page.waitForEvent('load')
  await expect(page.getByRole('treeitem', { name: 'Operating Cost' })).toBeVisible()
  await page.getByRole('treeitem', { name: 'Operating Cost' }).click()
  await expect(page.locator('.headline').first()).toContainText('$34,400,000', { timeout: 20_000 })
  await expect(page.getByText('App was updated')).toHaveCount(0)
  // Once for the browser to keep, and once by the page.
  expect(asked.filter((path) => path.endsWith('app.js')).length).toBe(2)
  expect(asked.some((path) => path.endsWith('worker.js'))).toBe(true)
})
