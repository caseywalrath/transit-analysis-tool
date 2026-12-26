import { denver } from '../fixtures/denver/servers.ts'
import type { ComminglingResult, PolygonFeature } from '../../src/project/types.ts'
import { checkAccess, expect, openDenver, test, useTheme } from './helpers.ts'

/** With a zone of 13 square miles, and without a study area. */
const withZone = () => {
  const project = denver()
  const area = Object.values(project.features).find((one): one is PolygonFeature => one.type === 'polygon')!
  const [west, south, east, north] = [-105, 39.68, -104.94, 39.74]
  project.features.zone = { ...area, id: 'zone', name: 'Baker', parts: [[[[west, south], [east, south], [east, north], [west, north], [west, south]]]] }
  project.order.unshift('zone')
  project.study.areaId = null
  return project
}

for (const theme of ['light', 'dark'] as const) {
  test(`Commingling asks for a zone and the agency's trips, and compares both ways, in ${theme}`, async ({ page }, info) => {
    await useTheme(page, theme)
    await openDenver(page, withZone())
    const panel = page.getByRole('complementary', { name: 'Details' })
    await page.getByRole('button', { name: 'Analyze', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Commingling', exact: true }).click()
    await expect(panel.getByRole('button', { name: 'Run', exact: true })).toBeDisabled()
    await panel.getByRole('combobox', { name: 'Zone' }).selectOption('Baker')
    await page.screenshot({ path: info.outputPath(`setup-${theme}.png`) })
    await panel.getByRole('button', { name: 'Run', exact: true }).click()
    await expect(panel).toContainText('Paratransit trips per year needed')
    await checkAccess(page)

    // The warning leads to the field that is missing.
    await panel.getByRole('button', { name: 'Settings', exact: true }).click()
    const perYear = page.getByRole('textbox', { name: 'Trips per year' })
    await perYear.fill('120,000')
    await perYear.press('Enter')
    await page.getByRole('button', { name: 'Close' }).first().click()
    const kept = () => page.evaluate(() => { const one = Object.values(window.session.store.get().results).find((result): result is ComminglingResult => result.kind === 'commingling')!; return { inputs: one.inputs, estimate: one.estimate, output: one.output } })
    await expect(panel.getByRole('row', { name: /^Total cost/ })).toBeVisible({ timeout: 30000 })
    await expect(panel.getByRole('columnheader')).toContainText(['Separate', 'Commingled', 'Change', 'Per year'])
    await expect(panel.getByRole('rowheader', { name: '%' })).toHaveText(['50%', '75%', '100%'])
    // Nothing is wider than the panel.
    expect(await panel.evaluate((one) => [one, ...one.querySelectorAll('*')].filter((own) => ['auto', 'scroll'].includes(getComputedStyle(own).overflowX) && own.scrollWidth > own.clientWidth).length)).toBe(0)
    await expect(panel).toContainText('Break-even')
    const trips = panel.getByRole('textbox', { name: 'Weekday ADA trips in zone' })
    await expect(trips).toHaveAttribute('placeholder', /, estimated$/)
    await page.screenshot({ path: info.outputPath(`answer-${theme}.png`) })
    await checkAccess(page)

    // A count of its own gives way to nothing else, and an empty field is the estimate again.
    const { output } = await kept()
    await trips.fill('60')
    await trips.press('Enter')
    await expect.poll(async () => (await kept()).output?.days.weekday?.adaTrips).toBe(60)
    expect((await kept()).output!.days.weekday!.shared.vehicles).toBeGreaterThan(output!.days.weekday!.apart.vehicles!)
    await panel.getByRole('button', { name: 'Analysis settings' }).click()
    await page.screenshot({ path: info.outputPath(`typed-${theme}.png`) })
    await checkAccess(page)
    await panel.getByRole('button', { name: 'Method and sources' }).click()
    await expect(page.getByRole('dialog')).toContainText('Paratransit hours saved')
    await page.screenshot({ path: info.outputPath(`method-${theme}.png`) })
    await checkAccess(page)
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).first().click()
    await trips.fill('')
    await trips.press('Enter')
    await expect.poll(async () => (await kept()).output?.days.weekday?.adaTrips).toBe(output!.days.weekday!.adaTrips)
  })
}
