import type { Page } from '@playwright/test'
import type { LngLat, Project, RouteFeature, TransitRoute } from '../../src/project/types.ts'
import { sampleProject } from '../fixtures/sample.ts'
import { checkAccess, expect, openApp, test, useTheme } from './helpers.ts'

/** An empty part of the map, and places around it. */
const C: LngLat = [-104.9, 39.68]
const p = (east: number, north: number): LngLat => [C[0] + east / 1000, C[1] + north / 1000]
const reply = (json: unknown) => ({ headers: { 'Access-Control-Allow-Origin': '*' }, json })

/** Streets lead straight there. Cross streets are Ash, Birch and Cedar, running north to south. */
async function openSample(page: Page, streets = true) {
  await page.context().route(/router\.project-osrm\.org/, (route) => {
    const ends = decodeURIComponent(new URL(route.request().url()).pathname.split('/').at(-1)!).split(';').map((pair) => pair.split(',').map(Number))
    return route.fulfill(reply({ code: 'Ok', routes: [{ geometry: { coordinates: ends } }] }))
  })
  await openApp(page)
  await page.context().route(/overpass/, (route) => (streets
    ? route.fulfill(reply({ elements: [-6, -4, -1.5].map((east, i) => ({ type: 'way', tags: { name: ['Ash', 'Birch', 'Cedar'][i] }, geometry: [p(east, 9), p(east, -9)].map(([lon, lat]) => ({ lat, lon })) })) }))
    : route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, body: 'busy' })))
  await page.evaluate((project) => window.session.openNew(project), sampleProject())
  await drawn(page)
  await page.evaluate((center) => window.map.jumpTo({ center, zoom: 14 }), C)
  await drawn(page)
}
const drawn = (page: Page) => page.waitForFunction(() => window.map?.getLayer('handle') && window.map.loaded() && !window.map.isMoving())
const at = (page: Page, place: LngLat) => page.evaluate(([lng, lat]) => {
  const { left, top } = window.map.getContainer().getBoundingClientRect()
  const { x, y } = window.map.project([lng, lat])
  return { x: left + x, y: top + y }
}, place)
const click = async (page: Page, ...places: LngLat[]) => {
  for (const place of places) {
    await drawn(page)
    const { x, y } = await at(page, place)
    await page.mouse.click(x, y)
  }
}
const drag = async (page: Page, from: LngLat, to: LngLat) => {
  await drawn(page)
  const [a, b] = [await at(page, from), await at(page, to)]
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await page.mouse.move(b.x, b.y, { steps: 4 })
  await page.mouse.up()
}
const project = (page: Page): Promise<Project> => page.evaluate(() => window.session.store.get())
const route = async (page: Page, id = 'r15'): Promise<TransitRoute> => (await project(page)).transitRoutes[id]!
/** The transit route the sample does not have. */
const made = async (page: Page) => Object.values((await project(page)).transitRoutes).find(({ id }) => id !== 'r15' && id !== 'r0')
const bar = (page: Page) => page.getByRole('group', { name: 'Drawing' })
const details = (page: Page) => page.getByRole('complementary', { name: 'Details' })
const field = (page: Page, name: string) => details(page).getByRole('combobox', { name, exact: true })
const value = (page: Page, label: string) => details(page).locator('.c-row', { hasText: label }).locator('.num').last()
const more = async (page: Page, name: string) => {
  await details(page).getByRole('button', { name: 'More', exact: true }).click()
  if (/pattern|line/.test(name)) await page.getByRole('menuitem', { name: 'Edit path' }).click()
  await page.getByRole('menuitem', { name }).click()
}
const undo = (page: Page) => page.keyboard.press('Control+z')
const transit = (page: Page) => bar(page).getByRole('switch', { name: 'Transit route' })
/** Draws a line along streets. */
const draw = async (page: Page, as: 'transit route' | 'drawing', ...places: LngLat[]) => {
  await page.keyboard.press('l')
  if ((await transit(page).isChecked()) !== (as === 'transit route')) await transit(page).click()
  await click(page, ...places)
  await page.keyboard.press('Enter')
}

test('a line becomes a transit route, unless that is switched off', async ({ page }) => {
  await openSample(page)
  await draw(page, 'transit route', p(-7, 1), p(-1, 1))
  await expect.poll(async () => (await made(page))?.directions.length).toBe(2)
  await expect(details(page).getByRole('textbox', { name: 'Number' })).toBeVisible()
  await expect(details(page).getByRole('radio', { name: 'Eastbound' })).toBeVisible()
  await undo(page)
  await expect.poll(() => made(page)).toBeUndefined()

  // Partway through is early enough.
  await page.keyboard.press('l')
  await click(page, p(-7, 1), p(-1, 1))
  await transit(page).click()
  await page.keyboard.press('Enter')
  await expect(details(page).getByRole('textbox', { name: 'Name' })).toHaveValue('Line 1')
  await expect(details(page).getByText('Length')).toBeVisible()
  expect(await made(page)).toBeUndefined()
})

test('one transit route goes along streets, straight, and along streets again', async ({ page }) => {
  await openSample(page)
  await page.keyboard.press('l')
  await click(page, p(-7, 1), p(-5, 1))
  await page.keyboard.press('r')
  await click(page, p(-3, 1))
  await page.keyboard.press('r')
  await click(page, p(-1, 1))
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await made(page))?.directions.length).toBe(2)
  const drawing = async () => {
    const { features } = await project(page)
    return features[(await made(page))!.directions[0]!.patterns[0]!.path.featureId]
  }
  await expect.poll(drawing).toMatchObject({ waypoints: [0, 1, 2, 3], straight: [1] })
  // A stretch of it is changed like that of any line.
  await page.waitForTimeout(400)
  const { x, y } = await at(page, p(-4, 1))
  await page.mouse.click(x, y, { button: 'right' })
  await page.getByRole('menuitem', { name: 'Edit path' }).click()
  await page.getByRole('menuitemcheckbox', { name: 'Follow streets', checked: false }).click()
  await expect.poll(drawing).not.toHaveProperty('straight')
  await undo(page)
  await undo(page)
  await expect.poll(() => made(page)).toBeUndefined()
})

test('a drawing becomes a transit route, and a drawing again', async ({ page }) => {
  await openSample(page)
  await draw(page, 'drawing', p(-7, 1), p(-1, 1))
  await field(page, 'Transit route').selectOption({ label: 'New' })
  await expect.poll(async () => (await made(page))?.name).toBe('Line 1')
  await more(page, 'Change to line')
  await expect.poll(() => made(page)).toBeUndefined()
  await expect(field(page, 'Transit route')).toHaveValue('none')
  // Another line back to its start becomes the way back.
  await field(page, 'Transit route').selectOption({ label: 'New' })
  await draw(page, 'drawing', p(-1, 2), p(-7, 2))
  await field(page, 'Transit route').selectOption({ label: 'Line 1' })
  await expect(field(page, 'Directions')).toHaveValue('separate')
  // A click on either path gives that one its handles.
  await click(page, p(-4, 2))
  await drag(page, p(-1, 2), p(-1, 4))
  const paths = async () => {
    const { features, transitRoutes } = await project(page)
    const { directions } = Object.values(transitRoutes).find(({ name }) => name === 'Line 1')!
    return directions.map(({ patterns }) => (features[patterns[0]!.path.featureId] as RouteFeature).path)
  }
  await expect.poll(async () => (await paths())[1]![0]![1]).toBeCloseTo(p(0, 4)[1], 3)
  expect((await paths())[0]).toHaveLength(2)
})

test('stops go at cross streets or a spacing, and follow the points on the map', async ({ page }) => {
  await openSample(page)
  await draw(page, 'transit route', p(-7, 1), p(0, 1))
  const stops = async () => {
    const { features, transitRoutes } = await project(page)
    const mine = Object.values(transitRoutes).find(({ id }) => id !== 'r15' && id !== 'r0')!
    return mine.directions[0]!.patterns[0]!.stopIds.map((id) => features[id]!.name)
  }
  const place = async (name: string) => {
    await details(page).getByRole('button', { name: 'Place' }).click()
    await page.getByRole('menuitem', { name }).click()
  }
  await place('Cross streets')
  await expect.poll(stops).toEqual(['Stop 1', 'Ash', 'Birch', 'Cedar', 'Stop 2'])
  await undo(page)
  await expect.poll(stops).toEqual([])
  await place('Every ⅛ mi')
  await expect.poll(async () => (await stops()).length).toBe(4)
  await place('None')
  await expect.poll(stops).toEqual([])

  // What is chosen is what is placed, and only a stop joins. Each is one step.
  const names = async () => Object.values((await project(page)).features).filter(({ name }) => /^(Point|Stop) \d/.test(name)).map(({ name }) => name)
  for (const [name, east] of [['Point', -5.5], ['Stop', -3]] as const) {
    await page.keyboard.press('s')
    await bar(page).getByRole('radio', { name }).click()
    await click(page, p(east, 1))
    await expect(details(page).getByRole('textbox', { name: 'Name' })).toHaveValue(`${name} 1`)
    await expect(details(page).getByRole('radio', { name })).toBeChecked()
  }
  await expect.poll(stops).toEqual(['Stop 1'])
  await undo(page)
  await expect.poll(names).toEqual(['Point 1'])
  await expect.poll(stops).toEqual([])
  await page.keyboard.press('Control+y')
  await expect.poll(async () => (await stops()).length).toBe(1)
  // Dragged away, it leaves.
  await click(page, p(-3, 1))
  await drag(page, p(-3, 1), p(-3, -3))
  await expect.poll(stops).toEqual([])
  await undo(page)
  await expect.poll(async () => (await stops()).length).toBe(1)
})

test('a transit route is split into two', async ({ page }) => {
  await openSample(page)
  await draw(page, 'drawing', p(-7, 1), p(-1, 1))
  await field(page, 'Transit route').selectOption({ label: 'New' })
  await expect.poll(async () => (await made(page))?.name).toBe('Line 1')
  await page.waitForTimeout(400)
  const { x, y } = await at(page, p(-3, 1))
  await page.mouse.click(x, y, { button: 'right' })
  await page.getByRole('menuitem', { name: 'Edit path' }).click()
  await page.getByRole('menuitem', { name: 'Split here' }).click()
  const routes = async () => Object.values((await project(page)).transitRoutes).filter(({ name }) => /^Line/.test(name)).map(({ name }) => name).sort()
  await expect.poll(routes).toEqual(['Line 1', 'Line 2'])
  await undo(page)
  await expect.poll(routes).toEqual(['Line 1'])
})

test('without cross streets it says so, and offers to retry', async ({ page }) => {
  await openSample(page, false)
  await page.getByRole('treeitem', { name: '15 Colfax' }).click()
  await details(page).getByRole('button', { name: 'Place' }).click()
  await page.getByRole('menuitem', { name: 'Cross streets' }).click()
  await expect(details(page).getByRole('alert')).toContainText('Cross streets not found')
  await expect(details(page).getByRole('alert').getByRole('button', { name: 'Retry' })).toBeVisible()
  expect((await route(page)).directions[0]!.patterns[0]!.stopIds).toHaveLength(3)
})

test('a short turn, a separate way back, and one direction at a time', async ({ page }) => {
  await openSample(page)
  await page.getByRole('treeitem', { name: '15 Colfax' }).click()
  await expect(value(page, 'Cost per year')).toHaveText(/^\$[\d,]+$/)
  const before = await value(page, 'Cost per year').textContent()
  await more(page, 'Add pattern')
  await field(page, 'From').selectOption({ label: 'Colfax & Broadway' })
  await expect(value(page, 'Length')).toHaveText('2.51 mi')
  await expect(field(page, 'Pattern')).toHaveValue('1')
  await expect(value(page, 'Cost per year')).not.toHaveText(before!)
  expect((await route(page)).directions[1]!.patterns[1]!.path).toMatchObject({ to: 's-broadway', reversed: true })
  await more(page, 'Delete pattern')
  await expect(field(page, 'Pattern')).toHaveCount(0)
  await expect(value(page, 'Cost per year')).toHaveText(before!)

  await field(page, 'Directions').selectOption({ label: 'Both ways, different paths' })
  await expect(value(page, 'Cost per year')).toHaveText(before!)
  await details(page).getByRole('radio', { name: 'Westbound' }).click()
  await details(page).getByRole('textbox', { name: 'Direction' }).fill('Inbound')
  await expect(details(page).getByRole('radio', { name: 'Inbound' })).toBeChecked()
  await details(page).getByRole('textbox', { name: 'Run time' }).fill('40')
  await expect.poll(async () => (await route(page)).directions.map(({ patterns }) => patterns[0]!.runMinutes)).toEqual([undefined, 40])
  await details(page).getByRole('button', { name: /every 15/i }).first().click()
  await page.getByRole('textbox', { name: 'Every' }).fill('30')
  await page.keyboard.press('Enter')
  // The timeline is that of both directions, whichever is chosen.
  await expect.poll(async () => (await route(page)).schedule.weekday[0]!.everyMin).toBe(30)
  expect((await route(page)).directions[1]!.patterns[0]!.schedule).toBeUndefined()
  await field(page, 'Directions').selectOption({ label: 'One way' })
  await expect(details(page).getByRole('radio', { name: 'Eastbound' })).toHaveCount(0)
  await expect.poll(async () => (await route(page)).directions.length).toBe(1)
})

test('several transit routes, the table and the cost settings', async ({ page }) => {
  await openSample(page)
  await page.getByRole('treeitem', { name: '15 Colfax' }).click()
  await page.getByRole('treeitem', { name: '0 Broadway' }).click({ modifiers: ['Control'] })
  await details(page).getByRole('textbox', { name: 'Speed' }).fill('20')
  await field(page, 'Mode').selectOption({ label: 'Streetcar' })
  await expect.poll(async () => Object.values((await project(page)).transitRoutes).map(({ speedMph, mode }) => [speedMph, mode])).toEqual([[20, 'streetcar'], [20, 'streetcar']])

  await page.getByRole('button', { name: 'Table' }).click()
  const cell = (row: number, column: number) => page.getByRole('row').nth(row).getByRole('gridcell').nth(column)
  await expect(page.getByRole('columnheader', { name: 'Length (mi)' })).toBeVisible()
  await expect(cell(1, 3)).toHaveText('Proposed')
  await expect(cell(1, 4)).toHaveText('Required')
  await expect(cell(1, 5)).toHaveText('4.51')
  await page.getByRole('button', { name: 'Table' }).click()

  await page.keyboard.press('Escape')
  await page.getByRole('treeitem', { name: '15 Colfax' }).click()
  const cost = Number((await value(page, 'Cost per year').textContent())!.replace(/\D/g, ''))
  await page.getByRole('button', { name: 'Settings' }).click()
  await details(page).getByRole('button', { name: 'Cost' }).click()
  await details(page).getByRole('textbox', { name: 'Rate per hour' }).fill('400')
  await page.getByRole('treeitem', { name: '15 Colfax' }).click()
  await expect.poll(async () => Number((await value(page, 'Cost per year').textContent())!.replace(/\D/g, '')) / cost).toBeCloseTo(2, 1)
  // 13% to 28% layover is a fifth more.
  await page.getByRole('button', { name: 'Settings' }).click()
  await details(page).getByRole('textbox', { name: 'Layover' }).fill('28')
  await page.getByRole('treeitem', { name: '15 Colfax' }).click()
  await expect.poll(async () => Number((await value(page, 'Cost per year').textContent())!.replace(/\D/g, '')) / cost).toBeCloseTo(2.4, 1)
})

for (const theme of ['light', 'dark'] as const) {
  test(`accessibility of a transit route's details, ${theme}`, async ({ page }) => {
    await useTheme(page, theme)
    await openSample(page)
    await page.getByRole('treeitem', { name: '15 Colfax' }).click()
    await more(page, 'Add pattern')
    await details(page).getByRole('radio', { name: 'Westbound' }).click()
    await checkAccess(page)
    await page.getByRole('button', { name: 'Settings' }).click()
    for (const name of ['Transit trip assumptions', 'Supported frequency', 'Ridership elasticity', 'Cost']) await details(page).getByRole('button', { name }).click()
    await details(page).getByRole('textbox', { name: 'Every 15 min, jobs per acre' }).fill('20')
    await checkAccess(page)
  })
}
