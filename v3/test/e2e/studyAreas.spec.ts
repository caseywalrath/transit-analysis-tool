import type { Page } from '@playwright/test'
import { denver } from '../fixtures/denver/servers.ts'
import { checkAccess, expect, openDenver, test, useTheme } from './helpers.ts'

const row = (page: Page, name: string) => page.getByRole('treeitem', { name, exact: true })
const item = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const current = (page: Page) => page.evaluate(() => window.session.store.get())
const city = 'East Denver study area'
const withDistrict = () => {
  const project = denver()
  const area = project.features[project.study.areaId!]!
  project.features.district = { ...area, id: 'district', name: 'District' }
  project.order.push('district')
  return project
}

test('Study areas promote a polygon, duplicate a result, protect it and confirm removal', async ({ page }) => {
  const project = withDistrict()
  const cityId = project.study.areaId!
  await openDenver(page, project)
  await button(page, 'Add').click()
  await item(page, 'Study area').click()
  const dialog = page.getByRole('dialog', { name: 'Add study area' })
  await dialog.getByLabel('Source').selectOption({ label: 'Existing polygon' })
  await dialog.getByRole('checkbox', { name: 'District' }).click()
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(row(page, 'District')).toHaveCount(1)
  await row(page, city).click()
  await button(page, 'More').click()
  await item(page, 'Area Profile').click()
  await expect(row(page, city + ' Area Profile')).toBeVisible()
  await button(page, 'More').click()
  await item(page, 'Duplicate to study area').press('Enter')
  await item(page, 'District').press('Enter')
  await expect(row(page, 'District Area Profile')).toBeVisible()
  const results = Object.values((await current(page)).results)
  expect(results.filter(r => r.kind === 'areaProfile').map(r => r.inputs.ids[0]).sort()).toEqual(['district', cityId].sort())
  await row(page, 'District').click()
  await button(page, 'More').click()
  await page.getByRole('menuitemcheckbox', { name: 'Locked' }).click()
  await row(page, 'District').press('Delete')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page, 'More').click()
  await page.getByRole('menuitemcheckbox', { name: 'Locked' }).click()
  await page.getByRole('switch', { name: 'Study area' }).click()
  await expect(page.getByRole('dialog', { name: 'Convert to polygon?' })).toBeVisible()
  await button(page, 'Cancel').click()
  await row(page, 'District').press('Delete')
  const remove = page.getByRole('dialog', { name: 'Delete study area?' })
  await remove.getByLabel('Results').selectOption({ label: 'Delete with area' })
  await button(page, 'Delete area and results').click()
  await expect(row(page, 'District')).toHaveCount(0)
  expect(Object.keys((await current(page)).results)).toHaveLength(1)
  await page.getByRole('button', { name: /^Undo/ }).click()
  await expect(row(page, 'District Area Profile')).toBeVisible()
  await row(page, 'District').click()
  await row(page, 'District').press('Delete')
  await button(page, 'Move results and delete area').click()
  expect(Object.values((await current(page)).results).every(r => r.kind === 'areaProfile' && r.inputs.ids[0] !== 'district')).toBe(true)
  await expect(row(page, city + ' Area Profile 2')).toBeVisible()
})

for (const theme of ['light', 'dark'] as const) {
  test('Network membership and keyboard filters stay independent in ' + theme, async ({ page }) => {
    await useTheme(page, theme)
    await page.setViewportSize({ width: 1000, height: 800 })
    await openDenver(page)
    await button(page, 'Show list').click()
    const a = row(page, '15 Colfax')
    const b = row(page, '24 University')
    await a.click()
    await b.click({ modifiers: ['ControlOrMeta'] })
    await button(page, 'More').click()
    await item(page, 'Set network').press('Enter')
    await page.getByRole('menuitemcheckbox', { name: 'Existing', exact: true }).press('Enter')
    const routes = (await current(page)).transitRoutes
    expect(Object.values(routes).filter(r => ['15', '24'].includes(r.number)).map(r => r.network)).toEqual(['existing', 'existing'])
    let from = 'All routes'
    for (const label of ['Existing', 'Proposed', 'Changes', 'All routes']) {
      await button(page, from).press('Enter')
      await page.getByRole('menuitemcheckbox', { name: label, exact: true }).press('Enter')
      await expect(button(page, label)).toBeVisible()
      if (label === 'Changes') await expect(page.locator('.network-key')).toContainText('Both')
      from = label
    }
    expect((await current(page)).transitRoutes).toEqual(routes)
    await checkAccess(page)
  })
}
