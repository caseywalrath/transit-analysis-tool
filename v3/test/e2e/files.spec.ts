import { readFileSync } from 'node:fs'
import type { Download, Page } from '@playwright/test'
import { unzipSync } from 'fflate'
import { sampleProject } from '../fixtures/sample.ts'
import { checkAccess, expect, openApp, test } from './helpers.ts'

type Given = { name: string; mimeType: string; buffer: Buffer }
const given = (name: string, data: string | Buffer): Given => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(data) })
const fixture = (name: string) => readFileSync(new URL(`../fixtures/${name}`, import.meta.url))
const square = (x: number, y: number) => {
  const [a, b] = [-105.05 + x * 0.01, 39.7 + y * 0.01]
  return [[[a, b], [a + 0.01, b], [a + 0.01, b + 0.01], [a, b + 0.01], [a, b]]]
}
const areas = given('areas.geojson', JSON.stringify({
  type: 'FeatureCollection',
  features: Array.from({ length: 120 }, (_, i) => ({ type: 'Feature', properties: { AREA_NAME: `Area ${i + 1}`, households: 1000 + i }, geometry: { type: 'Polygon', coordinates: square(i % 12, Math.floor(i / 12)) } })),
}))
const stops = given('stops.csv', 'stop_id,stop_name,stop_lat,stop_lon\n1,Colfax & Broadway,39.7402,-104.9875\n2,Colfax & York,39.7402,-104.9598\n3,Nowhere,,\n')

const details = (page: Page) => page.getByRole('complementary', { name: 'Details' })
const list = (page: Page) => page.getByRole('tree')
async function addFiles(page: Page, ...files: Given[]) {
  const chooser = page.waitForEvent('filechooser')
  await page.locator('header').getByRole('button', { name: 'Add', exact: true }).click()
  await (await chooser).setFiles(files)
}
async function dropFiles(page: Page, ...files: Given[]) {
  const data = await page.evaluateHandle((all) => {
    const transfer = new DataTransfer()
    for (const { name, bytes } of all) transfer.items.add(new File([new Uint8Array(bytes)], name))
    return transfer
  }, files.map(({ name, buffer }) => ({ name, bytes: [...buffer] })))
  await page.dispatchEvent('.map', 'dragover', { dataTransfer: data })
  await expect(page.locator('.drop-area')).toBeVisible()
  await page.dispatchEvent('.map', 'drop', { dataTransfer: data })
  await expect(page.locator('.drop-area')).toHaveCount(0)
}
async function exported(page: Page, item: string): Promise<{ name: string; data: Buffer }> {
  await page.locator('header').getByRole('button', { name: 'Export' }).click()
  const waiting = page.waitForEvent('download')
  await page.getByRole('menuitem', { name: item, exact: true }).click()
  const download: Download = await waiting
  return { name: download.suggestedFilename(), data: readFileSync(await download.path()) }
}
const openSample = (page: Page) => page.evaluate((project) => (window as never as { session: { openNew: (p: unknown) => unknown } }).session.openNew(project), sampleProject() as never)
/** Clicks a layer on the map until the shape there is chosen: the map may still be reading the layer, or moving to it. */
const clickShape = (page: Page, at: [number, number], name: string) => expect(async () => {
  await clickPlace(page, at)
  await expect(details(page).getByRole('heading', { name, exact: true })).toBeVisible({ timeout: 500 })
}).toPass()
async function clickPlace(page: Page, at: [number, number], button: 'left' | 'right' = 'left') {
  const point = await page.evaluate((place) => {
    const { map } = window as never as { map: { project: (p: unknown) => { x: number; y: number }; getContainer: () => HTMLElement } }
    const { x, y } = map.project(place)
    const { left, top } = map.getContainer().getBoundingClientRect()
    return { x: x + left, y: y + top }
  }, at)
  await page.mouse.click(point.x, point.y, { button })
}

test('a few shapes become features in a group, as one step', async ({ page }) => {
  await openApp(page)
  await addFiles(page, stops)
  const panel = details(page)
  await expect(panel.getByRole('combobox', { name: 'Names' })).toHaveValue('stop_name')
  await expect(panel.getByRole('radio', { name: 'Features' })).toBeChecked()
  await expect(panel.getByText('1 row without a place')).toBeVisible()
  await checkAccess(page)
  await panel.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(list(page).getByRole('treeitem')).toHaveText(['stops', 'Colfax & Broadway', 'Colfax & York'])
  await expect(panel.getByRole('heading', { name: '2 selected' })).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(page.getByRole('treeitem')).toHaveCount(0)
})

test('many shapes become a layer with a table, and stay after a reload', async ({ page }) => {
  await openApp(page)
  await dropFiles(page, areas)
  const panel = details(page)
  await expect(panel.getByRole('radio', { name: 'Layer' })).toBeChecked()
  await panel.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(list(page).getByRole('treeitem', { name: 'areas' })).toHaveAttribute('aria-selected', 'true')
  // Its middle, clear of the legend.
  await clickShape(page, [-105.045, 39.755], 'Area 61')
  await expect(panel.getByText('1,060')).toBeVisible()
  await page.getByRole('button', { name: 'Table' }).click()
  const grid = page.getByRole('grid', { name: 'areas' })
  await expect(grid.getByRole('row', { selected: true })).toContainText('Area 61')
  await grid.getByText('Area 63', { exact: true }).click()
  await expect(panel.getByRole('heading', { name: 'Area 63', exact: true })).toBeVisible()
  await checkAccess(page)
  const { name, data } = await exported(page, 'Table')
  expect(name).toBe('areas.csv')
  expect(data.toString().trim().split('\r\n')).toHaveLength(121)

  await expect.poll(() => page.evaluate(() => (window as never as { session: { autosave: { status: () => string } } }).session.autosave.status())).toBe('saved')
  await page.reload()
  await list(page).getByRole('treeitem', { name: 'areas' }).click()
  await clickShape(page, [-105.045, 39.755], 'Area 61')
  await page.keyboard.press('Delete')
  await expect(page.getByRole('treeitem')).toHaveCount(0)
})

test('a right-click on a shape is about its layer, and the shape is forgotten with it', async ({ page }) => {
  await openApp(page)
  await dropFiles(page, areas)
  await details(page).getByRole('button', { name: 'Add', exact: true }).click()
  await clickShape(page, [-105.045, 39.755], 'Area 61')
  await clickPlace(page, [-105.035, 39.755], 'right')
  await expect(details(page).getByRole('heading', { name: 'Area 62', exact: true })).toBeVisible()
  await expect(page.getByRole('menuitem')).toHaveText([/^Zoom to/, /^Rename layer/, /^Hide layer/, /^Delete layer/])
  await page.getByRole('menuitem', { name: 'Hide layer' }).click()
  await expect(list(page).getByRole('button', { name: 'Show' })).toBeVisible()
  await page.keyboard.press('Control+z')
  // Undoing the layer takes the choice of a shape along, so doing it again brings back only the layer.
  await page.keyboard.press('Control+z')
  await expect(page.getByRole('treeitem')).toHaveCount(0)
  await page.keyboard.press('Control+y')
  await list(page).getByRole('treeitem', { name: 'areas' }).click()
  await expect(details(page).getByRole('textbox', { name: 'Name' })).toHaveValue('areas')
  await expect(details(page).getByRole('heading', { name: 'Area 62', exact: true })).toHaveCount(0)
})

test('a layer whose file is missing says so, and the rest works', async ({ page }) => {
  await openApp(page)
  const project = sampleProject()
  project.files.gone = { id: 'gone', name: 'parks', kind: 'data', bytes: 3 }
  project.layers.parks = { id: 'parks', name: 'Parks', source: { kind: 'shapes', fileId: 'gone', has: ['polygon'] } }
  project.order.push('parks')
  await page.evaluate((one) => (window as never as { session: { openNew: (p: unknown) => unknown } }).session.openNew(one), project as never)
  await list(page).getByRole('treeitem', { name: 'Parks' }).click()
  await expect(details(page).getByRole('alert')).toHaveText('File is missing')
  await page.getByRole('button', { name: 'Table' }).click()
  await expect(page.getByRole('tab', { name: 'Parks' })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveText(['File is missing', 'File is missing'])
  await checkAccess(page)
  await page.keyboard.press('Delete')
  await expect(list(page).getByRole('treeitem', { name: 'Parks' })).toHaveCount(0)
  await expect(list(page).getByRole('treeitem', { name: '15 Colfax' })).toBeVisible()
})

test('unclear place columns are asked for, and what cannot be read is named', async ({ page }) => {
  await openApp(page)
  await addFiles(page, given('trees.csv', 'kind,northing,easting\nElm,39.74,-104.98\nOak,39.75,-104.97\n'), given('notes.txt', 'Call the city'))
  const panel = details(page)
  await expect(panel.getByRole('alert')).toHaveText('Cannot read notes.txt')
  await expect(panel.getByRole('button', { name: 'Add', exact: true })).toHaveCount(0)
  // The wrong ones can be corrected.
  await panel.getByRole('combobox', { name: 'Latitude' }).selectOption('kind')
  await panel.getByRole('combobox', { name: 'Longitude' }).selectOption('easting')
  await expect(panel.getByText('2 rows without a place')).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Add', exact: true })).toHaveCount(0)
  await panel.getByRole('combobox', { name: 'Latitude' }).selectOption('northing')
  await panel.getByRole('combobox', { name: 'Names' }).selectOption('kind')
  await panel.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(list(page).getByRole('treeitem')).toHaveText(['trees', 'Elm', 'Oak'])
  await addFiles(page, stops)
  await expect(panel.getByRole('heading', { name: 'stops' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel.getByRole('heading', { name: 'stops' })).toHaveCount(0)
  await expect(list(page).getByRole('treeitem')).toHaveCount(3)
})

test('a session of the current app opens beside the project that was open', async ({ page }) => {
  await openApp(page)
  await openSample(page)
  await dropFiles(page, given('My plan.json', fixture('sessions/drawn.json')))
  await expect(page.locator('header').getByRole('button', { name: 'My plan' })).toBeVisible()
  await expect(list(page).getByRole('treeitem', { name: '15 Colfax' })).toBeVisible()
  await page.locator('header').getByRole('button', { name: 'My plan' }).click()
  const menu = page.getByRole('dialog', { name: 'Project' })
  const projects = menu.getByRole('region', { name: 'Projects' })
  await expect(projects.locator('.row-name')).toHaveText(['Colfax study'])
  await checkAccess(page)
  await menu.getByRole('button', { name: 'More for My plan' }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByRole('dialog', { name: 'Delete My plan?' }).getByRole('button', { name: 'Delete' }).click()
  await expect(page.locator('header').getByRole('button', { name: 'Untitled' })).toBeVisible()
  await page.locator('header').getByRole('button', { name: 'Untitled' }).click()
  await expect(projects.locator('.row-name')).toHaveText(['Colfax study'])
})

test('a project file brings back the project with its layers', async ({ page }) => {
  await openApp(page)
  await openSample(page)
  await dropFiles(page, areas)
  await details(page).getByRole('button', { name: 'Add', exact: true }).click()
  await expect(list(page).getByRole('treeitem', { name: 'areas' })).toBeVisible()
  const { name, data } = await exported(page, 'Project file')
  expect(name).toBe('Colfax study.transitproject')
  expect(Object.keys(unzipSync(data))).toHaveLength(2)
  // As on another computer.
  await page.evaluate(() => (window as never as { session: { deleteSaved: (id: string) => unknown; store: { get: () => { id: string } } } }).session.deleteSaved((window as never as { session: { store: { get: () => { id: string } } } }).session.store.get().id))
  await expect(page.getByRole('treeitem')).toHaveCount(0)
  await dropFiles(page, given(name, data))
  await expect(page.locator('header').getByRole('button', { name: 'Colfax study' })).toBeVisible()
  await list(page).getByRole('treeitem', { name: 'areas' }).click()
  // The map looks at the drawings of a project it has not seen, so this is a shape among them.
  await clickShape(page, [-104.995, 39.725], 'Area 30')
})

test('exports hold what is selected, or everything that shows', async ({ page }) => {
  await openApp(page)
  await openSample(page)
  const kinds = ({ data }: { data: Buffer }) => (JSON.parse(data.toString()) as { features: { properties: { type: string } }[] }).features.map(({ properties }) => properties.type)
  const all = await exported(page, 'GeoJSON')
  expect(all.name).toBe('Colfax study.geojson')
  expect(kinds(all).filter((kind) => kind === 'Transit route')).toHaveLength(4)
  expect(kinds(all)).toHaveLength(4 + 9)
  await list(page).getByRole('treeitem', { name: '15 Colfax' }).click()
  const one = await exported(page, 'GeoJSON')
  expect(one.name).toBe('15 Colfax.geojson')
  expect(kinds(one)).toEqual(['Transit route', 'Transit route', 'Stop', 'Stop', 'Stop'])
  const shapefile = await exported(page, 'Shapefile')
  expect(Object.keys(unzipSync(shapefile.data)).filter((file) => file.endsWith('.shp'))).toEqual(['15 Colfax-points.shp', '15 Colfax-lines.shp'])
  expect((await exported(page, 'KML')).data.toString()).toContain('<name>Colfax</name>')
  expect((await exported(page, 'CSV')).data.toString()).toContain('LINESTRING')
  const picture = await exported(page, 'Map image')
  expect(picture.name).toBe('Colfax study.png')
  expect(picture.data.subarray(1, 4).toString()).toBe('PNG')
  // The selection shows again once the picture is taken.
  expect(await page.evaluate(() => (window as never as { map: { getLayoutProperty: (id: string, name: string) => string } }).map.getLayoutProperty('glow-line', 'visibility'))).toBe('visible')
})
