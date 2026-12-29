import type { Page } from '@playwright/test'
import { denver } from '../fixtures/denver/servers.ts'
import { analyze, checkAccess, expect, openApp, openDenver, test, useTheme } from './helpers.ts'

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
  await item(page, 'Analyze').click()
  await item(page, 'Area Profile').click()
  await expect(row(page, 'Area Profile')).toBeVisible()
  await button(page, 'More').click()
  await item(page, 'Duplicate to study area').press('Enter')
  await item(page, 'District').press('Enter')
  await expect(row(page, 'Area Profile')).toHaveCount(2)
  const results = Object.values((await current(page)).results)
  expect(results.filter(r => r.kind === 'areaProfile').map(r => r.inputs.ids[0]).sort()).toEqual(['district', cityId].sort())
  await row(page, 'District').click()
  await page.getByRole('switch', { name: 'Locked' }).click()
  await row(page, 'District').press('Delete')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('switch', { name: 'Locked' }).click()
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
  await expect(row(page, 'Area Profile')).toHaveCount(2)
  await row(page, 'District').click()
  await row(page, 'District').press('Delete')
  // Without a choice nothing is lost: the boundary stays, since the figures depend on it.
  await button(page, 'Keep results and boundary').click()
  const kept = await current(page)
  expect([Object.keys(kept.results).length, kept.features.district!.type === 'polygon' && kept.features.district!.studyArea]).toEqual([2, undefined])
  await page.getByRole('button', { name: /^Undo/ }).click()
  await row(page, 'District').click()
  await row(page, 'District').press('Delete')
  await remove.getByLabel('Results').selectOption({ label: 'Move to ' + city })
  await button(page, 'Move results and delete area').click()
  expect(Object.values((await current(page)).results).every(r => r.kind === 'areaProfile' && r.inputs.ids[0] !== 'district')).toBe(true)
  await expect(row(page, 'Area Profile 2')).toBeVisible()
})

test('Adding a study area leaves the map and the rest of the app in use', async ({ page }) => {
  await openDenver(page, withDistrict())
  await button(page, 'Add').click()
  await item(page, 'Study area').click()
  const panel = page.getByRole('dialog', { name: 'Add study area' })
  // Nothing lies over the map, and what is chosen in the list or on the map is chosen here.
  expect(await page.evaluate(() => document.elementFromPoint(600, 450)?.closest('.map') !== null)).toBe(true)
  await panel.getByLabel('Source').selectOption({ label: 'Existing polygon' })
  await row(page, 'District').click()
  await expect(panel.getByRole('checkbox', { name: 'District' })).toBeChecked()
  // Something else has details of its own.
  await row(page, '15 Colfax').click()
  await expect(panel).toHaveCount(0)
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
    // A last box cannot be turned off.
    await expect(page.getByRole('checkbox', { name: 'Proposed' })).toBeDisabled()
    await page.getByRole('checkbox', { name: 'Existing' }).press('Space')
    await page.getByRole('checkbox', { name: 'Proposed' }).press('Space')
    const routes = (await current(page)).transitRoutes
    expect(Object.values(routes).filter(r => ['15', '24'].includes(r.number)).map(r => r.network)).toEqual(['existing', 'existing'])
    let from = 'All routes'
    for (const label of ['Existing', 'Proposed', 'Changes', 'All routes']) {
      await button(page, from).press('Enter')
      await page.getByRole('menuitemcheckbox', { name: label, exact: true }).press('Enter')
      await expect(button(page, label)).toBeVisible()
      if (label === 'Changes') await expect(page.getByRole('region', { name: 'Legend' })).toContainText('In both networks')
      from = label
    }
    expect((await current(page)).transitRoutes).toEqual(routes)
    await checkAccess(page)
  })
}

const ANSWERED = { timeout: 20000 }
const panel = (page: Page) => page.getByRole('complementary', { name: 'Details' })

test('An analysis runs at once from what is selected, or from the whole network in the last study area', async ({ page }) => {
  await openDenver(page)
  const run = async (name: string) => { await button(page, 'Analyze').click(); await item(page, name).click() }
  const latest = async () => { const { results, order } = await current(page); return results[order.find((id) => results[id])!]! }
  await run('Service Levels')
  await expect(page.locator('.answer .figures').first()).toBeVisible(ANSWERED)
  await expect(button(page, 'Run')).toHaveCount(0)
  expect((await latest()).inputs).toMatchObject({ routes: 'all' })
  await row(page, '15 Colfax').click()
  await row(page, '24 University').click({ modifiers: ['ControlOrMeta'] })
  await run('Service Levels')
  const both = await latest()
  expect(both.kind === 'coverage' && [both.inputs.routes.length, !!both.inputs.areaId]).toEqual([2, true])
  await page.keyboard.press('Escape')
  await run('Area Profile')
  const profile = await latest()
  expect(profile.kind === 'areaProfile' && profile.inputs.ids).toEqual([(await current(page)).study.areaId])
})

test('An analysis asks first when nothing says what it is about, and the first click replaces what it starts with', async ({ page }) => {
  await openDenver(page)
  await button(page, 'Analyze').click()
  await item(page, 'Travel Times').click()
  const from = panel(page).getByRole('button', { name: 'Location', exact: true })
  await expect(button(page, 'Run')).toBeEnabled()
  await expect(from).toHaveText('Hub sites')
  await row(page, 'Evans Station').click()
  await expect(from).toHaveText('Evans Station')
  // What is no point changes nothing.
  await row(page, city).click()
  await expect(from).toHaveText('Evans Station')
  await row(page, 'Cherry Creek hub').click()
  await expect(from).toContainText('Cherry Creek hub')
  await button(page, 'Run').click()
  const [first] = Object.values((await current(page)).results)
  expect(first!.kind === 'reach' && first!.inputs.ids.length).toBe(2)
  // With a point selected, only how people travel is left to choose.
  await row(page, 'Evans Station').click()
  await button(page, 'Analyze').click()
  await item(page, 'Travel Times').click()
  await expect(from).toHaveText('Evans Station')
  await panel(page).getByLabel('Third time').fill('20')
  await button(page, 'Run').click()
  await expect(button(page, 'Cancel analysis')).toHaveCount(0)
  expect(Object.values((await current(page)).results).some((one) => one.kind === 'reach' && one.inputs.minutes.join() === '5,10,20')).toBe(true)
  expect(Object.values((await current(page)).results).some((one) => one.kind === 'reach' && one.inputs.ids.length === 1)).toBe(true)
})

test('Area Profile asks first without a selection or a study area', async ({ page }) => {
  const project = denver()
  const area = project.features[project.study.areaId!]!
  project.study.areaId = null
  if (area.type === 'polygon') delete area.studyArea
  await openDenver(page, project)
  await button(page, 'Analyze').click()
  await item(page, 'Area Profile').click()
  await expect(button(page, 'Cancel analysis')).toBeVisible()
  await button(page, 'Cancel').click()
  await row(page, '15 Colfax').click()
  await button(page, 'Analyze').click()
  await item(page, 'Area Profile').click()
  await expect(button(page, 'Cancel analysis')).toHaveCount(0)
  expect(Object.keys((await current(page)).results)).toHaveLength(1)
})

test('Travel Times asks what it is about before it runs', async ({ page }) => {
  await openDenver(page)
  await button(page, 'Analyze').click()
  await item(page, 'Travel Times').click()
  await panel(page).getByRole('radio', { name: 'Jobs within reach' }).click()
  await panel(page).getByLabel('Within minutes').fill('30')
  await page.keyboard.press('Enter')
  await panel(page).getByRole('radio', { name: 'Location' }).click()
  await panel(page).getByRole('radio', { name: 'To here' }).click()
  await panel(page).getByRole('radio', { name: 'Minutes' }).click()
  await expect(panel(page).getByRole('button', { name: 'Location', exact: true })).toHaveText('Hub sites')
  await row(page, 'Evans Station').click()
  await expect(panel(page).getByRole('button', { name: 'Location', exact: true })).toHaveText('Evans Station')
  await button(page, 'Run').click()
  const [result] = Object.values((await current(page)).results)
  expect(result!.kind === 'times' && [result.inputs.measure, result.inputs.ids.length, !!result.inputs.areaId]).toEqual(['to', 1, true])
})

test('A right-click says which study area an analysis is limited to', async ({ page }) => {
  await openDenver(page)
  await row(page, '15 Colfax').click({ button: 'right' })
  await item(page, 'Analyze').click()
  await item(page, 'Service Levels').click()
  await row(page, '15 Colfax').click({ button: 'right' })
  await item(page, 'Analyze').click()
  await item(page, `Service Levels in ${city}`).click()
  await expect.poll(async () => Object.values((await current(page)).results).map((one) => one.kind === 'coverage' && !!one.inputs.areaId).sort()).toEqual([false, true])
})

test('A locked result keeps its figures and says when they are old', async ({ page }) => {
  await openDenver(page)
  await analyze(page, 'Service Levels')
  const headline = page.locator('.headline strong').first()
  await expect(headline).toContainText('20.6%', ANSWERED)
  await page.getByRole('switch', { name: 'Locked' }).click()
  await expect(panel(page).getByRole('combobox', { name: 'Area' })).toBeDisabled()
  await page.evaluate(() => window.session.store.edit('Set distance', (draft) => { draft.study.near.bus = { along: 'straight', miles: 0.5 } }))
  await expect(panel(page)).toContainText('Locked. These figures are out of date.')
  await expect(headline).toContainText('20.6%')
  await checkAccess(page)
  await page.getByRole('switch', { name: 'Locked' }).click()
  await expect(headline).toContainText('44.0%', ANSWERED)
})

test('Study areas are compared by an analysis with the same settings', async ({ page }) => {
  const project = withDistrict()
  const district = project.features.district!
  if (district.type === 'polygon') district.studyArea = true
  await openDenver(page, project)
  await row(page, city).click()
  await button(page, 'Compare study areas').click()
  const dialog = page.getByRole('dialog', { name: 'Compare study areas' })
  await expect(dialog.getByRole('row', { name: /^District/ })).toContainText('675,547', ANSWERED)
  await expect(dialog.getByRole('columnheader', { name: 'Data notes' })).toHaveCount(0)
  await dialog.getByRole('combobox', { name: 'Compare' }).selectOption('Service Levels')
  await expect(dialog.getByRole('row', { name: /^District/ })).toContainText('20.6', ANSWERED)
  await expect(dialog.getByRole('row', { name: new RegExp('^' + city) })).toContainText('20.6', ANSWERED)
  await checkAccess(page)
  await dialog.getByRole('combobox', { name: 'Compare' }).selectOption('Area Profile')
  await expect(dialog.getByRole('columnheader', { name: 'No vehicle, %' })).toBeVisible()
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Export CSV' }).click(ANSWERED)])
  expect(download.suggestedFilename()).toContain('Study areas - Area Profile')
})

test('A project from the version before offers a backup in its own format', async ({ page }) => {
  await openApp(page)
  const id = await page.evaluate(async () => {
    const { library, store } = window.session
    const old = { ...structuredClone(store.get()), id: 'old', name: 'Old', version: 10 as never }
    old.features.a = { type: 'point', id: 'a', name: 'A', at: [-104.9, 39.7], role: null }
    old.order = ['a']
    await library.save(old, 0)
    return (await window.session.openSaved('old')) && old.id
  })
  expect(id).toBe('old')
  const dialog = page.getByRole('dialog', { name: 'Save a backup of Old?' })
  await expect(dialog).toBeVisible()
  await checkAccess(page)
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Save backup' }).click()])
  expect(download.suggestedFilename()).toBe('Old backup.transitproject')
  const { unzipSync, strFromU8 } = await import('fflate')
  const { readFileSync } = await import('node:fs')
  const texts = Object.values(unzipSync(new Uint8Array(readFileSync(await download.path())))).map((bytes) => strFromU8(bytes))
  expect(texts.some((text) => /"version":\s*10/.test(text))).toBe(true)
  await expect(dialog).toHaveCount(0)
})
