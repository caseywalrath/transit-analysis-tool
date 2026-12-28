// Every view of the Demand Response analyses in one project: they answer beside each other, print, export, and come back from a project file.
import { readFileSync } from 'node:fs'
import type { Locator, Page } from '@playwright/test'
import { unzipSync } from 'fflate'
import { denver } from '../fixtures/denver/servers.ts'
import type { ParatransitResult, PolygonFeature } from '../../src/project/types.ts'
import { analyze, expect, openDenver, test } from './helpers.ts'

const NAMES = ['Paratransit Area', 'Paratransit Cost', 'Microtransit', 'Commingling'] as const
/** With a zone of 13 square miles as the study area, and an agency that counts its trips. */
function withAgency() {
  const project = denver()
  const area = Object.values(project.features).find((one): one is PolygonFeature => one.type === 'polygon')!
  const [west, south, east, north] = [-105, 39.68, -104.94, 39.74]
  project.features.zone = { ...area, id: 'zone', name: 'Baker', zone: { hours: { weekday: { from: 360, to: 1200 }, saturday: null, sunday: null } }, parts: [[[[west, south], [east, south], [east, north], [west, north], [west, south]]]] }
  project.order.unshift('zone')
  project.study.areaId = 'zone'
  project.study.paratransit = { trips: 120_000 }
  return project
}
const results = (page: Page) => page.evaluate(() => Object.values(window.session.store.get().results).map(({ kind, inputsHash, output, ...result }) => ({ kind, inputsHash, output, estimate: 'estimate' in result ? result.estimate : null })).sort((a, b) => (a.kind < b.kind ? -1 : 1)))
const answered = async (page: Page) => (await results(page)).filter(({ output, inputsHash }) => output && inputsHash).length
async function exported(page: Page, name: string) {
  const waiting = page.waitForEvent('download')
  await page.locator('header').getByRole('button', { name: 'Export' }).click()
  await page.getByRole('menuitem', { name, exact: true }).click()
  return readFileSync(await (await waiting).path())
}
/** The result with this name, in the list. */
const choose = (page: Page, name: string) => page.getByRole('tree').getByRole('treeitem', { name: new RegExp(`^${name}`) }).click()

test('the views and analyses of Demand Response are one project: answered, printed, exported and opened again', async ({ page }, info) => {
  test.setTimeout(60000)
  await page.addInitScript(() => { window.print = () => {} })
  await openDenver(page, withAgency())
  const panel = page.getByRole('complementary', { name: 'Details' })
  for (const [i, name] of NAMES.entries()) {
    if (name === 'Paratransit Cost' || name === 'Commingling') {
      // Another one about the same, in another view.
      if (name === 'Commingling') await choose(page, 'Paratransit Area')
      await panel.getByRole('button', { name: 'New', exact: true }).click()
      await panel.getByRole('radio', { name: name === 'Commingling' ? name : 'Cost', exact: true }).click()
    } else await analyze(page, name === 'Paratransit Area' ? 'Paratransit' : name)
    await expect.poll(() => answered(page), { timeout: 30000 }).toBe(i + 1)
  }
  // A wider area, so that Paratransit has its three cases.
  await page.evaluate(() => window.session.store.edit('Set distance', (draft) => { (Object.values(draft.results).find(({ kind }) => kind === 'paratransit') as ParatransitResult).inputs.miles = 1 }))
  const isWider = () => page.evaluate(() => (Object.values(window.session.store.get().results).find(({ kind }) => kind === 'paratransit') as ParatransitResult).estimate?.cases.length)
  await choose(page, 'Paratransit Cost')
  await expect.poll(isWider, { timeout: 30000 }).toBe(3)
  // Nothing is wider than the panel, or than its column on paper, also with the widest figures that there are.
  const tooWide = (tables: Locator) => tables.evaluateAll((all) => all.filter((table) => table.getBoundingClientRect().width > table.parentElement!.getBoundingClientRect().width + 0.5).length)
  await page.evaluate(() => window.session.store.edit('Set rate', ({ study }) => { study.paratransit!.perHour = 12 }))
  await expect(panel.getByRole('row', { name: /^Cost \$758,000/ })).toBeVisible()
  expect(await tooWide(panel.locator('.figures'))).toBe(0)
  await page.evaluate(() => window.session.store.edit('Set rate', ({ study }) => { delete study.paratransit!.perHour }))

  for (const name of NAMES) {
    await choose(page, name)
    await expect(panel.locator('.answer .figures').first()).toBeVisible()
    expect(await tooWide(panel.locator('.figures')), name).toBe(0)
    await page.screenshot({ path: info.outputPath(`${name}.png`) })
    await page.keyboard.press('Control+p')
    const sheet = page.locator('.print')
    await expect(sheet.locator('h1')).toContainText(name, { timeout: 15000 })
    await expect(sheet.locator('footer')).toContainText('American Community Survey')
    expect(await tooWide(sheet.locator('.figures')), name).toBe(0)
    await page.pdf({ path: info.outputPath(`${name}.pdf`), preferCSSPageSize: true })
    await page.evaluate(() => dispatchEvent(new Event('afterprint')))
    await expect(sheet).toHaveCount(0)
  }

  // Three have shapes. Commingling is about one zone and has none.
  for (const [name, layers] of [['Paratransit Area', /ada|peak|area/i], ['Paratransit Cost', /./], ['Microtransit', /./]] as const) {
    await choose(page, name)
    const { features } = JSON.parse((await exported(page, 'GeoJSON')).toString()) as { features: { properties: object }[] }
    expect(features.length, name).toBeGreaterThan(0)
    expect(Object.keys(unzipSync(await exported(page, 'Shapefile'))).join(' '), name).toMatch(layers)
  }

  const before = await results(page)
  expect(before.map(({ output }) => !!output)).toEqual([true, true, true, true])
  const file = await exported(page, 'Project file')
  // As on another computer: nothing of it is left, and nothing is asked for again.
  await page.evaluate(() => window.session.deleteSaved(window.session.store.get().id))
  await expect(page.getByRole('treeitem')).toHaveCount(0)
  const data = await page.evaluateHandle((bytes) => { const transfer = new DataTransfer(); transfer.items.add(new File([new Uint8Array(bytes)], 'study.transitproject')); return transfer }, [...file])
  await page.dispatchEvent('.map', 'dragover', { dataTransfer: data })
  await page.dispatchEvent('.map', 'drop', { dataTransfer: data })
  await expect(page.getByRole('tree').getByRole('treeitem', { name: 'Commingling', exact: true })).toBeVisible()
  expect(await results(page)).toEqual(before)
  await choose(page, 'Commingling')
  await expect(panel.getByRole('row', { name: /^Total cost/ })).toBeVisible()
  await expect(panel.locator('.answer')).not.toContainText('Out of date')
})
