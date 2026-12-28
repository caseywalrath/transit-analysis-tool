import { SETTINGS } from '../../src/project/settings.ts'
import { expect, openApp, openDenver, test, useTheme } from './helpers.ts'

test('Each settings category links to its own locally bundled guide entry', async ({ page }, info) => {
  await useTheme(page, 'dark')
  await openApp(page)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  for (const [id, { title }] of Object.entries(SETTINGS)) {
    const button = page.getByRole('button', { name: title, exact: true })
    if (await button.getAttribute('aria-expanded') !== 'true') await button.click()
    const guide = page.getByRole('link', { name: title + ' Guide', exact: true })
    await expect(guide).toHaveAttribute('href', 'dist/settings.html#' + id)
  }
  // Every setting says on hover what it does and which analyses use it.
  const labels = page.locator('.details-body .c-row-label')
  for (const label of await labels.all()) await expect(label).toHaveAttribute('data-tip', '')
  await page.getByRole('complementary', { name: 'Details' }).getByText('Transfer time', { exact: true }).hover()
  await expect(page.getByRole('tooltip', { includeHidden: true })).toContainText('Used by Travel Times, Commute Flows and Stop Analysis.')
  const opened = page.waitForEvent('popup')
  await page.getByRole('link', { name: /Supported frequency Guide/ }).click()
  const tab = await opened
  await expect(tab.locator('section:target h2')).toHaveText('Supported frequency')
  for (const [id, { title }] of Object.entries(SETTINGS)) await expect(tab.locator('#' + id + ' h2')).toHaveText(title)
  await tab.locator('#supported').screenshot({ path: info.outputPath('guide.png') })
  await tab.close()
  await page.getByRole('link', { name: /Supported frequency Guide/ }).scrollIntoViewIfNeeded()
  await page.locator('.details-body').screenshot({ path: info.outputPath('settings.png') })
})

test('Travel Times shows resident thresholds and mapped area for Denver', async ({ page }, info) => {
  await openDenver(page)
  await page.getByRole('button', { name: 'Analyze', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Travel Times' }).click()
  const panel = page.getByRole('complementary', { name: 'Details' })
  await panel.getByRole('radio', { name: 'Jobs' }).click()
  await panel.getByRole('button', { name: 'Run' }).click()
  await expect(panel.getByRole('link', { name: 'Travel Times Guide' })).toHaveAttribute('href', 'dist/analysis-guide.html#reach')
  const summary = panel.getByRole('region', { name: 'All hexagons' })
  await expect(summary).toContainText('Mapped area', { timeout: 30000 })
  await expect(panel.locator('.headline')).toHaveText('Median resident46,140 jobs')
  await expect(summary.getByRole('row', { name: /^At least 50%/ })).toHaveCount(0)
  await expect(summary.getByRole('row', { name: /^At least 90%/ })).toBeVisible()
  await summary.screenshot({ path: info.outputPath('summary.png') })
})
