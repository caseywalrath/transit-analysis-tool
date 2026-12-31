import { denver } from '../fixtures/denver/servers.ts'
import type { ComminglingResult, PolygonFeature } from '../../src/project/types.ts'
import { checkAccess, expect, openDenver, test, useTheme } from './helpers.ts'

/** With a zone of 13 square miles, and without a study area. */
const withZone = () => {
  const project = denver()
  const area = Object.values(project.features).find((one): one is PolygonFeature => one.type === 'polygon')!
  const [west, south, east, north] = [-105, 39.68, -104.94, 39.74]
  project.features.zone = { ...area, id: 'zone', name: 'Baker', zone: { hours: { weekday: { from: 360, to: 1200 }, saturday: null, sunday: null } }, parts: [[[[west, south], [east, south], [east, north], [west, north], [west, south]]]] }
  project.order.unshift('zone')
  project.study.areaId = null
  return project
}

for (const theme of ['light', 'dark'] as const) {
  test(`Paratransit shows commingling once there is a zone, asks for the agency's trips, and compares both ways, in ${theme}`, async ({ page }, info) => {
    await useTheme(page, theme)
    await openDenver(page, withZone())
    const panel = page.getByRole('complementary', { name: 'Details' })
    await page.getByRole('button', { name: 'Analyze', exact: true }).click()
    await expect(page.getByRole('menuitem', { name: 'Commingling', exact: true })).toHaveCount(0)
    await page.getByRole('menuitem', { name: 'Paratransit', exact: true }).click()
    const view = panel.getByRole('radiogroup', { name: 'Show', exact: true })
    const choose = view.getByRole('radio', { name: 'Commingling' })
    // Without a zone there is nothing to share vehicles with.
    const mark = (isZone: boolean) => page.evaluate((own) => window.session.store.edit('Zone', ({ features }) => { const zone = features.zone as PolygonFeature; if (own) zone.zone = { hours: { weekday: { from: 360, to: 1200 }, saturday: null, sunday: null } }; else delete zone.zone }), isZone)
    await mark(false)
    await expect(choose).toHaveAttribute('aria-disabled', 'true')
    await expect(choose).toHaveAttribute('title', 'Needs a microtransit zone')
    await choose.click({ force: true })
    await expect(view.getByRole('radio', { name: 'Area' })).toBeChecked()
    await mark(true)
    await panel.getByRole('textbox', { name: 'Distance in miles' }).fill('1')
    await page.keyboard.press('Enter')
    await choose.click()
    await expect(panel.getByRole('combobox', { name: 'Zone' })).toHaveValue('zone')
    // Going back and forth keeps what each was about.
    await view.getByRole('radio', { name: 'Area' }).click()
    await expect(panel.getByRole('textbox', { name: 'Distance in miles' })).toHaveValue('1.00')
    await choose.click()
    await expect(panel).toContainText('Paratransit trips per year needed')
    await checkAccess(page)

    // The warning leads to the field that is missing.
    await panel.getByRole('button', { name: 'Settings', exact: true }).click()
    const perYear = page.getByRole('textbox', { name: 'Trips per year' })
    await perYear.fill('120,000')
    await perYear.press('Enter')
    await page.getByRole('button', { name: 'Back' }).first().click()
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
    await expect(page.getByRole('dialog')).toContainText('simulated days, every trip dispatched')
    await page.screenshot({ path: info.outputPath(`method-${theme}.png`) })
    await checkAccess(page)
    await page.getByRole('dialog').getByRole('button', { name: 'Back' }).first().click()
    await trips.fill('')
    await trips.press('Enter')
    await expect.poll(async () => (await kept()).output?.days.weekday?.adaTrips).toBe(output!.days.weekday!.adaTrips)
  })
}
