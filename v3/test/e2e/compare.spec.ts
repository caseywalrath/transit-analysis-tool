import { analyze } from './helpers.ts'
import type { Page } from '@playwright/test'
import type { Project, RidershipResult } from '../../src/project/types.ts'
import { detour } from '../fixtures/denver/detour.ts'
import { denver } from '../fixtures/denver/servers.ts'
import { checkAccess, expect, openDenver, test, useTheme } from './helpers.ts'

const project = (page: Page): Promise<Project> => page.evaluate(() => window.session.store.get())
const details = (page: Page) => page.getByRole('complementary', { name: 'Details' })
const row = (page: Page, name: string) => page.getByRole('treeitem', { name, exact: true })
const section = (page: Page, title: string) => details(page).locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) })
const cells = (page: Page, name: string) => page.getByRole('region', { name: 'Table' }).getByRole('row', { name: new RegExp(name) }).getByRole('gridcell')
const ANSWERED = { timeout: 20000 }
/** Colfax is there now, University is proposed, and the rest are in both. */
const twoNetworks = (riders: Record<string, number> = {}) => {
  const made = denver()
  for (const route of Object.values(made.transitRoutes)) {
    if (route.number !== '24') route.network = route.number === '15' ? 'existing' : 'both'
    if (riders[route.number]) route.riders = { weekday: riders[route.number]! }
  }
  return made
}

test('a transit route is put in a network, and coverage of both says who gains and who loses', async ({ page }) => {
  await openDenver(page)
  await analyze(page, 'Service Levels')
  await expect(page.locator('.headline strong')).toHaveCount(2, ANSWERED)
  await expect(details(page).getByLabel('Network')).toHaveCount(0)
  await row(page, '15 Colfax').click()
  const box = (name: string) => details(page).getByRole('checkbox', { name })
  await box('Existing').click()
  await box('Proposed').click()
  await row(page, '24 University').click()
  await expect(box('Proposed')).toBeChecked()
  await expect(box('Existing')).not.toBeChecked()
  for (const name of ['0 Broadway', '40 Colorado Blvd', '21 Evans']) {
    await row(page, name).click()
    await box('Existing').click()
  }

  await row(page, 'Service Levels').click()
  await details(page).getByRole('radio', { name: 'Compare', exact: true }).click()
  await expect(row(page, 'Service Levels Change')).toBeVisible()
  await expect(details(page).locator('.figures').first().locator('tbody tr')).toHaveText([/^Newly near[\d,]{5,}/, /^More often/, /^Same[\d,]{5,}/, /^Less often/, /^No longer near[\d,]{5,}/], ANSWERED)
  await expect(section(page, 'Residents').getByRole('columnheader')).toHaveText(['Existing', 'Proposed', 'Change'])
  await expect(page.getByRole('region', { name: 'Legend' })).toContainText('No longer near')
  await checkAccess(page)

  // One is a change of the other once someone says so, and it is one step to undo.
  await page.getByRole('button', { name: 'Table' }).click()
  await page.getByRole('region', { name: 'Table' }).getByRole('radio', { name: 'Transit routes' }).or(page.getByRole('grid', { name: 'Transit routes' })).first().waitFor()
  await expect(cells(page, 'University').nth(2)).toHaveText('New')
  await expect(cells(page, 'Colfax').nth(2)).toHaveText('Discontinued')
  await cells(page, 'University').nth(3).dblclick()
  await page.getByRole('region', { name: 'Table' }).getByRole('combobox').selectOption('15 Colfax')
  await page.keyboard.press('Enter')
  await expect(cells(page, 'University').nth(2)).toHaveText('Changed')
  expect(Object.keys((await project(page)).study.pairs ?? {})).toHaveLength(1)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(cells(page, 'University').nth(2)).toHaveText('New')
})

for (const theme of ['light', 'dark'] as const) {
  test(`new bus frequency table (${theme})`, async ({ page }, info) => {
    await useTheme(page, theme)
    await openDenver(page, twoNetworks({ 15: 20000, 0: 9000, 40: 3000, 21: 2500 }))
    await row(page, '24 University').click()
    await analyze(page, 'Ridership Forecast')
    const table = section(page, 'Frequency').getByRole('table')
    await expect(table.getByRole('row')).toHaveCount(5, ANSWERED)
    const current = table.locator('tbody tr').nth(1)
    await expect(current).toHaveAttribute('aria-current', 'true')
    const typical = details(page).getByRole('row', { name: /^Typical / }).getByRole('cell')
    await expect(current.getByRole('cell').first()).toHaveText(await typical.first().innerText())
    await expect(current.getByRole('cell').last()).toHaveText(await typical.last().innerText())
    await details(page).screenshot({ path: info.outputPath(`frequency-${theme}.png`) })
    await checkAccess(page)
  })

  test(`ridership compares run times and shows the cost of added riders (${theme})`, async ({ page }, info) => {
    await useTheme(page, theme)
    await page.setViewportSize({ width: 1920, height: 900 })
    await openDenver(page, detour().own)
    await analyze(page, 'Ridership Forecast')
    await expect(details(page).getByRole('row', { name: /One-way run time/ })).toHaveText('One-way run time25 min30 min+5 min', ANSWERED)
    await details(page).screenshot({ path: info.outputPath(`run-${theme}.png`) })
    await page.getByRole('button', { name: 'Table', exact: true }).click()
    const table = page.getByRole('region', { name: 'Table' })
    const change = table.getByRole('columnheader', { name: /One-way run time .*change/ })
    await change.scrollIntoViewIfNeeded()
    await expect(change).toBeInViewport()
    await expect(table.getByRole('columnheader', { name: /One-way run time .*existing/ })).toBeInViewport()
    await table.screenshot({ path: info.outputPath(`times-${theme}.png`) })
    const added = table.getByRole('columnheader', { name: /Cost per added rider/ })
    await added.scrollIntoViewIfNeeded()
    await expect(table.getByRole('gridcell', { name: '9.95', exact: true })).toBeInViewport()
    await table.screenshot({ path: info.outputPath(`added-${theme}.png`) })
  })

  test(`ridership names the bus with very high boardings (${theme})`, async ({ page }, info) => {
    await useTheme(page, theme)
    await openDenver(page, twoNetworks({ 15: 250000, 0: 900, 40: 300, 21: 250 }))
    await analyze(page, 'Ridership Forecast')
    await expect(details(page).getByText('Very high riders per revenue hour: 15', { exact: true })).toBeVisible(ANSWERED)
    await expect(details(page).locator('.scenarios')).toContainText('251,450')
    await details(page).screenshot({ path: info.outputPath(`high-bus-${theme}.png`) })
  })

  test(`service equity holds a change to the limit of the agency (${theme})`, async ({ page }) => {
    await useTheme(page, theme)
    await openDenver(page, twoNetworks())
    await analyze(page, 'Service Equity')
    const verdict = (group: string) => section(page, group).locator('.verdict')
    await expect(verdict('Minority residents')).toHaveText(/limit$/, ANSWERED)
    const [minority] = await section(page, 'Minority residents').locator('tr', { hasText: 'Trips lost' }).locator('td').allTextContents().then((all) => all.slice(-1))
    const over = Number(minority!.replace('−', '-').replace('+', ''))
    await expect(section(page, 'Major changes').getByRole('row')).toHaveText([/Colfax.*Discontinued/, /University.*New/])
    await checkAccess(page)

    // The map can leave only where a group lives. What the panel says does not change.
    const hexagons = () => page.evaluate(() => window.map.querySourceFeatures('results').length)
    const [all, said] = [await hexagons(), await verdict('Minority residents').innerText()]
    await details(page).getByRole('radio', { name: 'Minority above average', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Legend' })).toContainText(/at least [\d.]+% minority/)
    await expect.poll(hexagons).toBeLessThan(all)
    await expect(verdict('Minority residents')).toHaveText(said)

    // The limit is the agency's own, and what is said follows it at once.
    await details(page).getByRole('button', { name: 'Analysis settings' }).click()
    await details(page).getByRole('button', { name: '5 points' }).click()
    const limit = page.getByRole('textbox', { name: 'Limit', exact: true }).or(page.getByRole('spinbutton', { name: 'Limit', exact: true }))
    await limit.fill('0')
    await limit.press('Enter')
    await expect.poll(async () => (await project(page)).study.equity?.limit.value).toBe(0)
    await row(page, 'Service Equity').click()
    await expect(verdict('Minority residents')).toHaveText(over > 0 ? 'Over limit' : /limit$/)
    await details(page).getByRole('button', { name: 'Analysis settings' }).click()
    await expect(details(page).getByRole('button', { name: '0 points' })).toBeVisible()
  })
}

test('riders need a count, are three scenarios, and follow the counts and what they are compared with', async ({ page }) => {
  await openDenver(page, twoNetworks())
  await analyze(page, 'Ridership Forecast')
  const none = details(page).getByText('Weekday riders needed')
  await expect(none).toBeVisible(ANSWERED)
  await expect(details(page).locator('.scenarios')).toHaveCount(0)
  // Where counts are typed is one click away.
  await details(page).getByRole('button', { name: 'Table', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Table' }).getByRole('columnheader', { name: 'Weekday boardings/day' })).toBeInViewport()
  await page.evaluate(() => window.session.store.edit('Set riders', (draft) => {
    const riders: Record<string, number> = { 15: 20000, 0: 9000, 40: 3000, 21: 2500 }
    for (const route of Object.values(draft.transitRoutes)) if (riders[route.number]) route.riders = { weekday: riders[route.number]! }
  }))
  await row(page, 'Ridership Forecast').click()
  const scenarios = details(page).getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'Weekday riders', exact: true }) })
  await expect(scenarios.getByRole('row')).toHaveText([/Weekday riders/, /^Existing34,500/, /^Conservative[\d,]+−\d+%\$/, /^Typical/, /^Optimistic/], ANSWERED)
  await expect(none).toHaveCount(0)
  await expect(section(page, 'Changes').getByRole('row')).toHaveText([/Existing/, /Colfax20,000$/, /University[\d,]+–[\d,]+$/])
  await checkAccess(page)

  // One new transit route by itself shows what it is compared with, and any of those can be left out.
  await details(page).getByRole('button', { name: 'Transit routes' }).click()
  await page.getByRole('checkbox', { name: 'All' }).click()
  await page.getByRole('checkbox', { name: 'University' }).click()
  await page.keyboard.press('Escape')
  await expect(section(page, 'Similar transit routes').locator('tbody tr')).toHaveCount(4, ANSWERED)
  await expect(scenarios.getByRole('row')).toHaveText([/Weekday riders/, /^Conservative/, /^Typical/, /^Optimistic/])
  const before = await scenarios.textContent()
  await section(page, 'Similar transit routes').getByRole('row', { name: 'Colfax' }).getByRole('button', { name: 'Leave out' }).click()
  await expect(section(page, 'Similar transit routes').locator('tbody tr')).toHaveCount(3)
  await expect(scenarios).not.toHaveText(before!)
  expect((Object.values((await project(page)).results)[0] as RidershipResult).inputs.without).toHaveLength(1)
  await checkAccess(page)
  await details(page).getByRole('button', { name: 'Analysis settings' }).click()
  await details(page).getByRole('button', { name: 'Reset' }).click()
  await expect(scenarios).toHaveText(before!)
})
