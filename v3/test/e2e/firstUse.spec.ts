import { analyze } from './helpers.ts'
import type { Page } from '@playwright/test'
import type { Project } from '../../src/project/types.ts'
import { expect, openDenver, test } from './helpers.ts'

const project = (page: Page): Promise<Project> => page.evaluate(() => window.session.store.get())
const details = (page: Page) => page.getByRole('complementary', { name: 'Details' })
const legend = (page: Page) => page.getByRole('region', { name: 'Legend' })
const ANSWERED = { timeout: 15000 }

test('what is chosen on the map is what every analysis is about', async ({ page }) => {
  await openDenver(page)
  await page.getByRole('treeitem', { name: /Colfax$/ }).first().click()
  await analyze(page, 'Market Analysis')
  const panel = details(page)
  const around = panel.getByRole('button', { name: 'Around' })
  await expect(around).toContainText('Colfax')
  const distance = panel.getByRole('textbox', { name: 'Distance in miles' })
  await expect(distance).toHaveValue('1.00')
  // Everything, and back to what was chosen.
  const all = panel.getByRole('switch', { name: 'Entire project' })
  await all.click()
  await expect(around).toHaveCount(0)
  await expect(distance).toHaveValue('1.00')
  await all.click()
  await expect(around).toContainText('Colfax')
  // A walk is in minutes.
  await panel.getByRole('radio', { name: 'Walk along streets' }).click()
  await expect(panel.getByRole('textbox', { name: 'Distance in minutes' })).toHaveValue('15')
})

test('places can each be an area with totals of its own', async ({ page }) => {
  await openDenver(page)
  await page.getByRole('treeitem', { name: 'Evans Station' }).click()
  await page.getByRole('treeitem', { name: 'Cherry Creek hub' }).click({ modifiers: ['ControlOrMeta'] })
  await analyze(page, 'Market Analysis')
  const panel = details(page)
  await expect(panel.getByRole('radiogroup', { name: 'Show as' })).toBeVisible()
  await panel.getByRole('switch', { name: 'Separate areas' }).click()
  await expect(panel.getByRole('radiogroup', { name: 'Show as' })).toHaveCount(0)
  const names = async () => {
    const made = Object.values((await project(page)).results).find(({ kind }) => kind === 'demand')
    return made?.kind === 'demand' ? Object.values(made.output?.areas ?? {}).map(({ name }) => name).toSorted() : []
  }
  await expect.poll(names, ANSWERED).toEqual(['Cherry Creek hub', 'Evans Station'])
  // The table has a row for each.
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await page.getByRole('tab', { name: '2 Features Market Analysis' }).click()
  await expect(page.getByRole('row', { name: /Evans Station/ })).toBeVisible()
})

test('classes end at round numbers, and how many and where can be set', async ({ page }) => {
  await openDenver(page)
  await analyze(page, 'Stop Analysis')
  await expect(legend(page)).toContainText('Up to', ANSWERED)
  await details(page).getByRole('button', { name: 'Appearance' }).click()
  const classes = details(page).getByRole('radiogroup', { name: 'Classes' })
  await classes.getByRole('radio', { name: '3' }).click()
  const breaks = details(page).getByRole('textbox', { name: /^Break \d/ })
  await expect(breaks).toHaveCount(2)
  await breaks.last().fill('123456')
  await breaks.last().press('Enter')
  await expect(legend(page)).toContainText('Over 123,456')
  const method = details(page).getByRole('combobox', { name: 'Method' })
  await expect(method.locator('option:checked')).toHaveText('Manual')
  // The one before it cannot end after it.
  const least = await breaks.first().inputValue()
  await breaks.first().fill('999999')
  await breaks.first().press('Enter')
  await expect(breaks.first()).toHaveValue(least)
  await method.selectOption('Quantile')
  await expect(legend(page)).not.toContainText('123,456')
  await expect(breaks).toHaveCount(2)
  await details(page).getByRole('button', { name: 'Reset' }).click()
  await expect(breaks).toHaveCount(4)
  expect(Object.values((await project(page)).results)[0]!.look).toBeUndefined()
})

test('a long list of places can be searched', async ({ page }) => {
  await openDenver(page)
  await page.getByRole('button', { name: 'Analyze' }).click()
  await page.getByRole('menuitem', { name: 'Travel Times', exact: true }).click()
  await expect(details(page).getByRole('button', { name: 'Run' })).toBeEnabled()
  await details(page).getByRole('button', { name: 'Location', exact: true }).click()
  const search = page.getByRole('textbox', { name: 'Search' }).or(page.getByRole('searchbox', { name: 'Search' })).last()
  await expect(search).toBeFocused()
  await page.keyboard.type('evans')
  await expect(page.getByRole('checkbox')).toHaveCount(await page.getByRole('checkbox', { name: /evans/i }).count())
  await page.getByRole('checkbox', { name: 'Evans Station' }).click()
  await page.keyboard.press('Escape')
  await expect(details(page).getByRole('button', { name: 'Location', exact: true })).toBeFocused()
  await expect(details(page).getByRole('button', { name: 'Location', exact: true })).not.toContainText('Evans Station')
  await details(page).getByRole('button', { name: 'Run' }).click()
})
