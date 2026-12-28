// The headings of the list, the places of a layer in it, short menus, and one table for all transit routes.
import type { Page } from '@playwright/test'
import type { Project, ShapesSource } from '../../src/project/types.ts'
import { timetable, zipped } from '../fixtures/timetable.ts'
import { checkAccess, chooseToAdd, expect, openApp, openDenver, stub, test } from './helpers.ts'

const project = (page: Page): Promise<Project> => page.evaluate(() => window.session.store.get())
const row = (page: Page, name: string) => page.getByRole('treeitem', { name, exact: true })
const details = (page: Page) => page.getByRole('complementary', { name: 'Details' })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const choice = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true })
const add = async (page: Page, name: string) => {
  await button(page, 'Add').click()
  await choice(page, name).click()
}
const READ = { timeout: 15000 }

test('an empty project shows every heading, each with a way to add something', async ({ page }) => {
  await openApp(page)
  await page.evaluate(() => window.session.openNew())
  await expect(page.locator('.tree .heading')).toHaveText(['Study areas', 'Analyses', 'Transit routes', 'Features', 'Layers'])
  await expect(page.getByRole('treeitem')).toHaveCount(0)
  await checkAccess(page)
  await button(page, 'Draw transit route').click()
  await expect(page.getByRole('switch', { name: 'Transit route' })).toBeChecked()
  await button(page, 'Add feature').click()
  await choice(page, 'Line').click()
  await expect(page.getByRole('switch', { name: 'Transit route' })).not.toBeChecked()
  await button(page, 'Add layer').click()
  await choice(page, 'OpenStreetMap data').click()
  await expect(details(page)).toContainText('OpenStreetMap data')
  await button(page, 'Add study area').click()
  await expect(page.getByRole('heading', { name: 'Add study area' })).toBeVisible()
})

const place = (id: number, name: string | undefined, lat: number, street?: string) => ({ type: 'node', id, lat, lon: -104.98, tags: { amenity: 'pharmacy', ...(name && { name }), ...(street && { 'addr:street': street }) } })
test('a layer from OpenStreetMap opens in the list, and its places are hidden one by one', async ({ page }) => {
  await openDenver(page)
  const answer = { json: { elements: [place(1, 'Corner', 39.73, 'Colfax Ave'), place(2, 'Corner', 39.74, 'Evans Ave'), place(3, 'Aspen', 39.75), place(4, undefined, 39.76)] } }
  for (const server of ['overpass-api.de', 'overpass.private.coffee']) await stub(page, server, answer)
  await add(page, 'OpenStreetMap data')
  await details(page).getByRole('checkbox', { name: 'Pharmacies' }).click()
  await details(page).getByRole('button', { name: 'Add', exact: true }).click()
  await row(page, 'Pharmacies').locator('[data-fold]').click(READ)
  await expect(row(page, 'Pharmacies')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('treeitem', { name: /Corner|Aspen/ })).toHaveText(['Aspen', 'Corner, Colfax Ave', 'Corner, Evans Ave'])
  const shown = () => page.evaluate(() => new Set(window.map.queryRenderedFeatures().filter(({ layer }) => /^layer:.*:dot$/.test(layer.id)).map(({ id }) => id)).size)
  await page.evaluate(() => window.map.jumpTo({ center: [-104.98, 39.745], zoom: 12 }))
  await expect.poll(shown).toBe(4)
  await row(page, 'Aspen').hover()
  await button(page, 'Hide Aspen').first().click()
  await expect.poll(shown).toBe(3)
  const source = async () => Object.values((await project(page)).layers)[0]!.source as ShapesSource
  expect((await source()).hiddenPlaces).toEqual(['Aspen'])
  await row(page, 'Corner, Evans Ave').click()
  await expect(details(page)).toContainText('Evans Ave')
  await row(page, 'Corner, Evans Ave').click({ button: 'right' })
  await choice(page, 'Hide item').click()
  await expect.poll(shown).toBe(2)
  await page.keyboard.press('Control+z')
  await expect.poll(shown).toBe(3)
})

test('the menu of a transit route is short, and the rest is in the details', async ({ page }) => {
  await openDenver(page)
  await row(page, '15 Colfax').click({ button: 'right' })
  const menu = page.getByRole('menu')
  await expect(menu.getByRole('menuitem')).toHaveText([/^Zoom to/, /^Hide/, /^Rename/, /^Duplicate/, /^Edit path/, /^Analyze/, /^Delete/])
  await choice(page, 'Analyze').click()
  await expect(choice(page, 'Transit Coverage')).toBeVisible()
  await page.keyboard.press('Escape')
  const ada = details(page).getByRole('switch', { name: 'ADA paratransit' })
  await expect(ada).toBeChecked()
  await ada.click()
  await expect.poll(async () => Object.values((await project(page)).transitRoutes).find(({ number }) => number === '15')!.ada).toBe('exempt')
})

test('one table has the drawn transit routes and those of a feed, and changes both', async ({ page }) => {
  await openDenver(page)
  await chooseToAdd(page, { name: 'city.zip', mimeType: 'application/octet-stream', buffer: Buffer.from(zipped(timetable())) })
  await expect(row(page, 'City Transit')).toBeVisible(READ)
  await button(page, 'Table').click()
  await page.getByRole('tab', { name: 'All routes' }).click()
  const table = page.getByRole('region', { name: 'Table' })
  const line = (name: RegExp) => table.getByRole('row', { name })
  await expect(line(/15 ?Colfax ?Drawn/)).toBeVisible()
  await expect(line(/Rail ?City Transit/)).toBeVisible()
  await line(/15 ?Colfax ?Drawn/).getByRole('gridcell').nth(2).click()
  await expect(row(page, '15 Colfax')).toHaveAttribute('aria-selected', 'true')
  await line(/Rail ?City Transit/).getByRole('gridcell').nth(2).click({ modifiers: ['ControlOrMeta'] })
  await expect(table.getByRole('row', { selected: true })).toHaveCount(2)
  await expect(page.getByRole('tab', { name: 'All routes' })).toHaveAttribute('aria-selected', 'true')
  const cell = line(/Rail ?City Transit/).getByRole('gridcell').nth(4)
  await cell.dblclick()
  await table.getByRole('combobox').selectOption('existing')
  await page.keyboard.press('Enter')
  await expect.poll(async () => Object.values((await project(page)).layers).map(({ source }) => (source.kind === 'feed' ? source.networks?.R ?? Object.values(source.networks ?? {})[0] : null))).toEqual(['existing'])
  // Both of the rows that were chosen.
  expect(Object.values((await project(page)).transitRoutes).find(({ number }) => number === '15')!.network).toBe('existing')
})

test('the table opens from anywhere on its bar, by its handle and by dragging it up', async ({ page }) => {
  await openDenver(page)
  const table = page.getByRole('region', { name: 'Table' })
  const [bar, handle, toggle] = [table.locator('.table-bar'), table.locator('.table-handle'), table.getByRole('button', { name: 'Table', exact: true })]
  const empty = async () => { const box = (await bar.boundingBox())!; return { x: box.x + box.width - 300, y: box.y + box.height / 2 } }
  const height = async () => (await table.boundingBox())!.height
  const isOpen = (is: boolean) => expect(toggle).toHaveAttribute('aria-expanded', String(is))
  await isOpen(false)
  const at = await empty()
  await page.mouse.click(at.x, at.y)
  await isOpen(true)
  await handle.click()
  await isOpen(false)
  const from = (await handle.boundingBox())!
  await page.mouse.move(from.x + 20, from.y + 5)
  await page.mouse.down()
  await page.mouse.move(from.x + 20, from.y - 195, { steps: 6 })
  await page.mouse.up()
  await isOpen(true)
  expect(Math.abs((await height()) - 236)).toBeLessThan(6)
  // Dragged from the bar too, which is no click.
  const again = await empty()
  await page.mouse.move(again.x, again.y)
  await page.mouse.down()
  await page.mouse.move(again.x, again.y - 60, { steps: 4 })
  await page.mouse.up()
  await isOpen(true)
  expect(Math.abs((await height()) - 296)).toBeLessThan(6)
})
