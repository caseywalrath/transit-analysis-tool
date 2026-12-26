import { denver } from '../fixtures/denver/servers.ts'
import { setMembership } from '../../src/project/routes.ts'
import { analyze, checkAccess, expect, openDenver, test, useTheme } from './helpers.ts'

/** Without route 15, and with route 24, which is new. */
const changed = () => {
  const project = denver()
  for (const { id, number } of Object.values(project.transitRoutes)) setMembership(project, id, number === '15' ? 'existing' : number === '24' ? 'proposed' : 'both')
  return project
}

for (const theme of ['light', 'dark'] as const) {
  test(`Paratransit asks for the trips of the agency and estimates a change from them, in ${theme}`, async ({ page }, info) => {
    await useTheme(page, theme)
    await openDenver(page, changed())
    await analyze(page, 'Paratransit')
    const panel = page.getByRole('complementary', { name: 'Details' })
    const legend = page.getByRole('region', { name: 'Legend' })
    await expect(panel).toContainText('Paratransit trips per year needed', { timeout: 20000 })
    await expect(legend).toContainText('Difficulty walking per sq mi')
    const size = panel.getByRole('row', { name: /^Square miles/ })
    await expect(size).toBeVisible()
    await page.screenshot({ path: info.outputPath(`empty-${theme}.png`) })
    await checkAccess(page)

    // The warning leads to the field that is missing.
    await panel.getByRole('button', { name: 'Settings', exact: true }).click()
    const trips = page.getByRole('textbox', { name: 'Trips per year' })
    await trips.fill('120,000')
    await trips.press('Enter')
    await page.screenshot({ path: info.outputPath(`settings-${theme}.png`) })
    await checkAccess(page)
    await page.getByRole('button', { name: 'Close' }).first().click()
    await expect(panel.getByRole('row', { name: /^Trips 120,000/ })).toBeVisible()
    await expect(panel.getByRole('columnheader')).toContainText(['Existing', 'Low', 'Typical', 'High', 'Existing', 'Scenario', 'Change'])
    await expect(legend).toContainText('Paratransit trips per year per sq mi')
    await expect(panel).toContainText('$115, U.S. median')
    await page.screenshot({ path: info.outputPath(`now-${theme}.png`) })
    await checkAccess(page)

    // Keeping today's riders brings back what the change would lose.
    const low = async () => Number((await panel.getByRole('row', { name: /^Trips 120,000/ }).getByRole('cell').nth(1).innerText()).replace(',', ''))
    const without = await low()
    await panel.getByRole('button', { name: 'Analysis settings' }).click()
    await panel.getByRole('switch', { name: 'Keep current riders' }).click()
    await expect.poll(low).toBeGreaterThan(without)
    await page.screenshot({ path: info.outputPath(`kept-${theme}.png`) })
    await checkAccess(page)

    // The network of today needs no cases.
    await panel.getByRole('combobox', { name: 'Network' }).selectOption('existing')
    await expect(panel.getByRole('columnheader', { name: 'Typical' })).toHaveCount(0)
    await expect(panel.getByRole('row', { name: /^Trips 120,000/ })).toBeVisible()
    await panel.getByRole('button', { name: 'Method and sources' }).click()
    await expect(page.getByRole('dialog')).toContainText('Response to new area')
    await page.screenshot({ path: info.outputPath(`method-${theme}.png`) })

    // One that is locked keeps its estimate and says when Settings have moved on.
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).first().click()
    await page.getByRole('button', { name: 'More', exact: true }).click()
    await page.getByRole('menuitemcheckbox', { name: 'Locked' }).click()
    await page.evaluate(() => window.session.store.edit('Set trips', (draft) => { draft.study.paratransit = { trips: 200_000 } }))
    await expect(panel).toContainText('Locked. These figures are out of date.')
    await expect(panel.getByRole('row', { name: /^Trips 120,000/ })).toBeVisible()
  })
}
