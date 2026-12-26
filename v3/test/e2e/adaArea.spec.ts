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
  test(`ADA Service Area says who is inside, and what a transit route adds, in ${theme}`, async ({ page }, info) => {
    await useTheme(page, theme)
    await openDenver(page, changed())
    await analyze(page, 'ADA Service Area')
    const panel = page.getByRole('complementary', { name: 'Details' })
    const figure = async (label: string) => Number((await panel.getByRole('row', { name: new RegExp(`^${label} `) }).first().getByRole('cell').last().innerText()).replace(/[^\d.]/g, ''))
    const broadway = panel.getByRole('checkbox', { name: /Broadway/ })
    await expect(broadway).toBeChecked({ timeout: 20000 })
    await expect(page.getByRole('region', { name: 'Legend' })).toContainText('Peak extent')
    const [size, people] = [await figure('Square miles'), await figure('Residents')]
    expect(size).toBeGreaterThan(20)
    expect(await figure('With a disability')).toBeLessThan(people)
    const alone = Number((await panel.getByRole('row', { name: /Broadway/ }).getByRole('cell').first().innerText()))
    await page.screenshot({ path: info.outputPath(`now-${theme}.png`) })
    await checkAccess(page)

    // An exempt transit route takes its own part away, and one step brings it back.
    await broadway.click()
    await expect(broadway).not.toBeChecked()
    await expect.poll(() => figure('Square miles')).toBeCloseTo(size - alone, 0)
    await page.keyboard.press('ControlOrMeta+z')
    await expect(broadway).toBeChecked()
    await expect.poll(() => figure('Square miles')).toBe(size)

    await panel.getByRole('combobox', { name: 'Network' }).selectOption('compare')
    await expect(panel.getByRole('heading', { name: 'Change in area' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Legend' })).toContainText('Gained')
    const [, existing, proposed, change] = (await panel.getByRole('row', { name: /^Square miles/ }).innerText()).split(/\s*\t\s*/).map((text) => Number(text.replace('−', '-').replace('+', '')))
    expect(proposed).toBe(size)
    expect(proposed! - existing!).toBeCloseTo(change!, 0)
    await expect(panel.getByRole('heading', { name: 'Existing transit routes' })).toBeVisible()
    await panel.getByRole('button', { name: 'Analysis settings' }).click()
    await page.screenshot({ path: info.outputPath(`compare-${theme}.png`) })
    await checkAccess(page)
  })
}
