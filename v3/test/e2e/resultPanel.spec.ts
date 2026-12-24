import { shapesOut } from '../../src/project/shapesOut.ts'
import { denver } from '../fixtures/denver/servers.ts'
import { expect, openDenver, test, useTheme } from './helpers.ts'

for (const theme of ['light', 'dark'] as const) {
  test('Transit Demand keeps its answer above folded controls in ' + theme, async ({ page }, info) => {
    await useTheme(page, theme)
    await openDenver(page)
    await page.getByRole('button', { name: 'Analyze', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Transit Demand' }).click()
    const panel = page.getByRole('complementary', { name: 'Details' })
    await panel.getByRole('button', { name: 'Run' }).click()
    const settings = panel.getByRole('button', { name: 'Analysis Settings' })
    const appearance = panel.getByRole('button', { name: 'Appearance' })
    await expect(appearance).toHaveAttribute('aria-expanded', 'false', { timeout: 20000 })
    await expect(settings).toHaveAttribute('aria-expanded', 'false')
    await expect(panel.getByRole('combobox', { name: 'Map measure' })).toBeVisible()
    const cellSize = panel.getByRole('combobox', { name: 'Cell size' })
    await expect(cellSize).toBeHidden()
    const order = await panel.locator('.subject, .answer, .c-section-fold, button.link').evaluateAll(nodes =>
      nodes.map(node => node.matches('.subject, .answer') ? node.className : node.textContent))
    expect(order).toEqual(['c-section subject', 'answer', 'Analysis Settings', 'Appearance', 'Method and Sources'])
    await settings.click()
    await expect(cellSize).toBeVisible()
    await expect(appearance).toHaveAttribute('aria-expanded', 'false')
    await appearance.click()
    await expect(cellSize).toBeVisible()
    await panel.getByText('Invert', { exact: true }).click()
    await expect(panel.getByRole('button', { name: 'Reset' })).toBeVisible()
    await appearance.click()
    await expect(panel.getByRole('button', { name: 'Reset' })).toBeHidden()
    await settings.click()
    await panel.evaluate(node => node.querySelector('.details-body')?.scrollTo(0, 0))
    await panel.screenshot({ path: info.outputPath(theme + '.png') })
  })
}

test('Area Profile maps numbers and percentages for the same population', async ({ page }) => {
  await openDenver(page)
  await page.getByRole('button', { name: 'Analyze', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Area Profile' }).click()
  const panel = page.getByRole('complementary', { name: 'Details' })
  await panel.getByRole('button', { name: 'Run' }).click()
  const poverty = panel.getByRole('radio', { name: /^In poverty / })
  await poverty.click({ timeout: 20000 })
  await panel.getByRole('radio', { name: 'Number', exact: true }).click()
  const legend = page.getByRole('region', { name: 'Legend' })
  await expect(legend).toContainText('In poverty (number)')
  await expect(poverty).toBeChecked()
  const project = await page.evaluate(() => window.session.store.get())
  const profile = Object.values(project.results).find(result => result.kind === 'areaProfile')!
  const shapes = shapesOut(project, [profile.id])
  expect(shapes.some(({ fields }) => typeof fields.poverty_count === 'number' && typeof fields.poverty === 'number')).toBe(true)
  await panel.getByRole('radio', { name: 'Percent', exact: true }).click()
  await expect(legend).not.toContainText('(number)')
  await expect(legend).toContainText('%')
})

test('Service Equity compares nearby service under the project policy', async ({ page }) => {
  const project = denver()
  for (const route of Object.values(project.transitRoutes)) {
    if (route.number !== '24') route.network = route.number === '15' ? 'existing' : 'both'
  }
  await openDenver(page, project)
  await page.getByRole('button', { name: 'Analyze', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Service Equity' }).click()
  const panel = page.getByRole('complementary', { name: 'Details' })
  await panel.getByRole('button', { name: 'Entire network' }).click()
  await panel.getByRole('button', { name: 'Run' }).click()
  await panel.getByRole('combobox', { name: 'Network' }).selectOption({ label: 'Compare' })
  const summary = panel.getByRole('region', { name: 'Service change screening' })
  await expect(summary).toContainText('5 points', { timeout: 20000 })
  await expect(summary.getByRole('row')).toHaveCount(3)
  await expect(summary).toContainText('%')
})

test('Service Levels changes the legend and keeps only applicable settings', async ({ page }) => {
  await openDenver(page)
  await page.getByRole('button', { name: 'Analyze', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Service Levels' }).click()
  const panel = page.getByRole('complementary', { name: 'Details' })
  await panel.getByRole('button', { name: 'Entire network' }).click()
  await panel.getByRole('button', { name: 'Run' }).click()
  const measure = panel.getByRole('combobox', { name: 'Measure' })
  const legend = page.getByRole('region', { name: 'Legend' })
  await measure.selectOption({ label: 'Days of service' })
  await expect(legend).toContainText('All three days', { timeout: 15000 })
  await expect(panel.getByRole('button', { name: 'Analysis Settings' })).toHaveCount(0)
  await measure.selectOption({ label: 'Service span' })
  await expect(legend).toContainText('20 h or more')
  await panel.getByRole('button', { name: 'Analysis Settings' }).click()
  await expect(panel.getByRole('combobox', { name: 'Day', exact: true })).toBeVisible()
  await expect(panel.getByRole('combobox', { name: 'Time', exact: true })).toBeHidden()
  await measure.selectOption({ label: 'Frequency target' })
  await panel.getByRole('combobox', { name: 'Target' }).selectOption({ label: 'Every 10 min or better' })
  await expect(legend).toContainText('Every 10 min or better')
})

test('Transit Demand displays the local 10-minute tier in its table and legend', async ({ page }) => {
  const project = denver()
  project.study.tenMinute = { homes: 18, jobs: 20 }
  await openDenver(page, project)
  await page.getByRole('button', { name: 'Analyze', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Transit Demand' }).click()
  const panel = page.getByRole('complementary', { name: 'Details' })
  await panel.getByRole('button', { name: 'Run' }).click()
  await expect(panel.locator('.figures tbody tr').first()).toContainText('Every 10 min or better', { timeout: 20000 })
  await expect(page.getByRole('region', { name: 'Legend' })).toContainText('Every 10 min or better')
})
