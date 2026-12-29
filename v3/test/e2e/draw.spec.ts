import type { Locator, Page } from '@playwright/test'
import type { Map as LibreMap } from 'maplibre-gl'
import type * as Session from '../../src/session.ts'
import type { Feature, LngLat, Project } from '../../src/project/types.ts'
import { sampleProject } from '../fixtures/sample.ts'
import { checkAccess, expect, openApp, plainLines, stub, test, useTheme } from './helpers.ts'

declare global {
  interface Window { session: typeof Session; map: LibreMap }
}

const SHOTS = '/tmp/claude-0/s/058436752119/scratchpad/shots'
/** An empty part of the map, and places around it. */
const C: LngLat = [-104.9, 39.68]
const p = (east: number, north: number): LngLat => [C[0] + east / 1000, C[1] + north / 1000]

/** OSRM's answer: from one end to the other by way of a corner. */
const routing = (page: Page) =>
  page.context().route(/router\.project-osrm\.org|routing\.openstreetmap\.de/, (route) => {
    const [from, to] = decodeURIComponent(new URL(route.request().url()).pathname.split('/').at(-1)!).split(';').map((pair) => pair.split(',').map(Number))
    return route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: { code: 'Ok', routes: [{ geometry: { coordinates: [from, [from![0], to![1]], to] } }] } })
  })

const drawn = (page: Page) => page.waitForFunction(() => window.map?.getLayer('handle') && window.map.loaded() && !window.map.isMoving())
const openSample = async (page: Page, center: LngLat | null = C, plain = true) => {
  await routing(page)
  if (plain) await plainLines(page)
  await openApp(page)
  await page.evaluate((project) => window.session.openNew(project), sampleProject())
  await expect(page.getByRole('treeitem', { name: '15 Colfax' })).toBeVisible()
  await drawn(page)
  if (center) await page.evaluate((at) => window.map.jumpTo({ center: at, zoom: 14 }), center)
  await drawn(page)
}
const at = (page: Page, place: LngLat) =>
  page.evaluate(([lng, lat]) => {
    const { left, top } = window.map.getContainer().getBoundingClientRect()
    const { x, y } = window.map.project([lng, lat])
    return { x: left + x, y: top + y }
  }, place)
const click = async (page: Page, place: LngLat, options: Parameters<Page['mouse']['click']>[2] & { modifier?: string } = {}) => {
  await drawn(page)
  const { x, y } = await at(page, place)
  if (options.modifier) await page.keyboard.down(options.modifier)
  await page.mouse.click(x, y, options)
  if (options.modifier) await page.keyboard.up(options.modifier)
}
const clicks = async (page: Page, ...places: LngLat[]) => {
  for (const place of places) await click(page, place)
}
const press = async (page: Page, from: LngLat, to: LngLat) => {
  await drawn(page)
  const [a, b] = [await at(page, from), await at(page, to)]
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await page.mouse.move(b.x, b.y, { steps: 4 })
}
const drag = async (page: Page, from: LngLat, to: LngLat) => {
  await press(page, from, to)
  await page.mouse.up()
}

const project = (page: Page): Promise<Project> => page.evaluate(() => window.session.store.get())
/** The features the sample does not have, oldest first. */
const made = async (page: Page) => {
  const known = sampleProject().features
  return Object.values((await project(page)).features).filter(({ id }) => !(id in known))
}
const count = async (page: Page) => (await made(page)).length
const lengthOf = (feature: Feature | undefined) => (feature && 'path' in feature ? feature.path.length : 0)
const add = (page: Page, ...features: Feature[]) =>
  page.evaluate((list) => window.session.store.edit('Add', (draft) => {
    for (const feature of list) {
      draft.features[feature.id] = feature
      draft.order.unshift(feature.id)
    }
  }), features)
const line = (id: string, name: string, ...path: LngLat[]): Feature => ({ type: 'line', id, name, path })
const point = (id: string, name: string, place: LngLat): Feature => ({ type: 'point', id, name, at: place, role: null })

const tool = (page: Page, name: string) => page.getByRole('toolbar', { name: 'Tools' }).getByRole('button', { name, exact: true })
const bar = (page: Page) => page.getByRole('group', { name: 'Drawing' })
const follow = (page: Page) => bar(page).getByRole('switch', { name: 'Follow streets' })
const finish = (page: Page) => bar(page).getByRole('button', { name: 'Finish' })
const details = (page: Page) => page.getByRole('complementary', { name: 'Details' })
const item = (page: Page, name: string) => page.getByRole('treeitem', { name, exact: true })
const menuItem = (page: Page, name: string) => page.getByRole('menuitem', { name })
const undo = (page: Page) => page.keyboard.press('Control+z')

test('tools are chosen by button and key; points and text are placed', async ({ page }) => {
  await openSample(page)
  await tool(page, 'Select').focus()
  await page.keyboard.press('ArrowRight')
  await expect(tool(page, 'Point')).toBeFocused()
  await expect(page.locator('[role="toolbar"] [tabindex="0"]')).toHaveCount(1)
  await page.getByRole('textbox', { name: 'Search' }).pressSequentially('slrp')
  await expect(tool(page, 'Select')).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('textbox', { name: 'Search' }).press('Escape')
  await page.getByRole('textbox', { name: 'Search' }).blur()

  await page.keyboard.press('s')
  await expect(tool(page, 'Point')).toHaveAttribute('aria-pressed', 'true')
  // Right under its button.
  const middle = async (one: Locator) => { const { x, width } = (await one.boundingBox())!; return x + width / 2 }
  expect(Math.abs(await middle(tool(page, 'Point')) - await middle(bar(page).getByRole('radiogroup')))).toBeLessThan(1)
  // Shift keeps the tool for another.
  await click(page, p(-6, 2), { modifier: 'Shift' })
  await expect(tool(page, 'Point')).toHaveAttribute('aria-pressed', 'true')
  await click(page, p(-4, 2))
  await expect.poll(() => count(page)).toBe(2)
  await expect(details(page)).toBeVisible()
  await expect(tool(page, 'Select')).toHaveAttribute('aria-pressed', 'true')
  await undo(page)
  await expect.poll(() => count(page)).toBe(1)
  await page.keyboard.press('s')
  await tool(page, 'Point').click()
  await expect(tool(page, 'Select')).toHaveAttribute('aria-pressed', 'true')

  await page.keyboard.press('t')
  await click(page, p(-6, -2))
  const field = details(page).getByRole('textbox', { name: 'Text' })
  await expect(field).toBeFocused()
  await expect(tool(page, 'Select')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.type('Depot')
  await expect.poll(async () => (await made(page)).at(-1)).toMatchObject({ type: 'text', text: 'Depot' })
  await field.blur()
  await undo(page)
  await expect.poll(async () => (await made(page)).at(-1)).toMatchObject({ text: 'Text' })
  await undo(page)
  await expect.poll(() => count(page)).toBe(1)

  // The list stays usable while a tool is active.
  await page.keyboard.press('l')
  await item(page, 'Downtown').click()
  await expect(tool(page, 'Select')).toHaveAttribute('aria-pressed', 'true')
  await expect(details(page).getByText(/sq mi/)).toBeVisible()
  await page.keyboard.press('a')
  await page.keyboard.press('Escape')
  await expect(details(page)).toHaveCount(0)
})

test('a line finishes by double-click, Enter or button, and can be cancelled', async ({ page }) => {
  await openSample(page)
  await page.keyboard.press('l')
  await clicks(page, p(-8, 3), p(-5, 3))
  await expect(bar(page)).toContainText('843 ft')
  const last = await at(page, p(-2, 1))
  await page.mouse.dblclick(last.x, last.y)
  await expect.poll(async () => lengthOf((await made(page))[0])).toBe(3)
  await expect(tool(page, 'Select')).toHaveAttribute('aria-pressed', 'true')
  await expect(details(page).getByText('Length')).toBeVisible()

  // Enter right after choosing the tool with the mouse, so the tool button still may have focus.
  await tool(page, 'Line').click()
  await clicks(page, p(-8, 1), p(-5, 1))
  await page.keyboard.press('Enter')
  await expect.poll(() => count(page)).toBe(2)

  await page.keyboard.press('l')
  await click(page, p(-8, -1))
  await expect(finish(page)).toBeDisabled()
  await clicks(page, p(-5, -1), p(-3, -1))
  await page.keyboard.press('Backspace')
  await clicks(page, p(-2, -2))
  await undo(page)
  await bar(page).getByRole('button', { name: 'Undo point' }).click()
  await clicks(page, p(-2, -3))
  await finish(page).click()
  // Three points, less one by Backspace, plus one, less one by Ctrl+Z and one by the button, plus one.
  await expect.poll(async () => lengthOf((await made(page))[2])).toBe(2)

  await page.keyboard.press('l')
  await clicks(page, p(-8, -4), p(-5, -4))
  await page.keyboard.press('Escape')
  await expect(finish(page)).toHaveCount(0)
  await expect(tool(page, 'Line')).toHaveAttribute('aria-pressed', 'true')
  expect(await count(page)).toBe(3)
  // Choosing another tool keeps what was drawn.
  await clicks(page, p(-8, -4), p(-5, -4))
  await page.keyboard.press('s')
  await expect.poll(() => count(page)).toBe(4)
  await expect(tool(page, 'Point')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await expect(tool(page, 'Select')).toHaveAttribute('aria-pressed', 'true')
  await undo(page)
  await expect.poll(() => count(page)).toBe(3)
})

test('a polygon closes on its first point, and measuring saves nothing', async ({ page }) => {
  await openSample(page)
  await page.keyboard.press('p')
  await clicks(page, p(-8, 3), p(-3, 3), p(-3, -1))
  await expect(bar(page)).toContainText(/sq mi|acres/)
  await click(page, p(-8, 3))
  await expect.poll(async () => (await made(page))[0]?.type).toBe('polygon')
  await expect(details(page).getByText('Area', { exact: true })).toBeVisible()

  await page.keyboard.press('m')
  await clicks(page, p(-8, -3), p(-3, -3))
  await expect(bar(page)).toContainText('mi')
  await expect(finish(page)).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(bar(page)).toBeVisible()
  await bar(page).getByRole('button', { name: 'Close measure' }).click()
  await expect(bar(page).getByRole('button', { name: 'Close measure' })).toHaveCount(0)
  expect(await count(page)).toBe(1)
})

test('measuring shows the length of each segment once there are several', async ({ page }) => {
  await openSample(page)
  const lengths = async () => {
    await drawn(page)
    return page.evaluate(() => window.map.querySourceFeatures('draft', { filter: ['in', ['get', 'kind'], ['literal', ['length', 'label']]] }).map(({ properties }) => `${properties.kind} ${properties.text}`).filter((text, i, all) => all.indexOf(text) === i).sort())
  }
  await page.keyboard.press('m')
  await clicks(page, p(-8, 3), p(-3, 3))
  await expect.poll(lengths).toEqual(['label 0.27 mi', 'length 0.27 mi'])
  await click(page, p(-3, -1))
  await expect.poll(lengths).toEqual(['label 0.54 mi', 'length 0.27 mi', 'length 0.28 mi'])
  // Also of what is measured already, and kept for the next visit.
  await bar(page).getByRole('radio', { name: 'Feet' }).click()
  await expect.poll(async () => (await lengths()).every((text) => /^\w+ [\d,]+ ft$/.test(text))).toBe(true)
  await expect(bar(page)).toContainText(/\d,\d{3} ft/)
  await page.reload()
  await page.getByRole('button', { name: 'Measure' }).click()
  await expect(bar(page).getByRole('radio', { name: 'Feet' })).toBeChecked()
})

test('a label is resized by its frame: sides set where it breaks, corners its size', async ({ page }) => {
  await openSample(page)
  await add(page, { type: 'text', id: 't', name: '', at: p(-5, 0), text: 'Colfax Avenue at Federal Boulevard' })
  const label = async () => { const { width, look } = (await project(page)).features.t as Extract<Feature, { type: 'text' }>; return [width, look?.size] }
  const frame = page.locator('.text-frame')
  await expect(frame).toHaveCount(0)
  await click(page, p(-5, 0))
  await expect(details(page).getByRole('textbox', { name: 'Size' })).toHaveValue('15')
  const pull = async (x: number, y: number, by: [number, number]) => {
    await drawn(page)
    const box = (await frame.boundingBox())!
    const from = { x: box.x + box.width * x, y: box.y + box.height * y }
    await page.mouse.move(from.x, from.y)
    await expect(page.locator('.map canvas')).toHaveCSS('cursor', /resize/)
    await page.mouse.down()
    await page.mouse.move(from.x + by[0], from.y + by[1], { steps: 4 })
    await page.mouse.up()
    return { before: box, after: (await frame.boundingBox())! }
  }
  // It stays centered on its spot, so half as much on each side.
  const wider = await pull(1, 0.5, [100, 0])
  expect(wider.after.width).toBeGreaterThan(wider.before.width + 100)
  expect(wider.after.height).toBeLessThan(wider.before.height)
  const [width] = await label()
  expect(width).toBeGreaterThan(200)
  const larger = await pull(1, 1, [60, 20])
  expect(larger.after.height).toBeGreaterThan(larger.before.height)
  await expect.poll(async () => (await label())[1]).toBeGreaterThan(15)
  await undo(page)
  await expect.poll(label).toEqual([width, undefined])
  await undo(page)
  await expect.poll(label).toEqual([undefined, undefined])

  // A click on the frame keeps the label, and dragging the label moves it.
  const box = (await frame.boundingBox())!
  await page.mouse.click(box.x + box.width, box.y + box.height)
  await expect(frame).toBeVisible()
  await drag(page, p(-5, 0), p(-7, 1))
  await expect.poll(async () => ((await project(page)).features.t as { at: LngLat }).at[0]).toBeCloseTo(p(-7, 1)[0], 3)
  await details(page).getByRole('textbox', { name: 'Size' }).fill('30')
  await expect.poll(label).toEqual([undefined, 30])
  await page.keyboard.press('Enter')
  // Leave the bottom-right network control clear.
  await click(page, p(0, -4))
  await expect(frame).toHaveCount(0)

  // Near the end of its letters too, a short one is moved.
  await add(page, { type: 'text', id: 'short', name: '', at: p(5, 5), text: 'Hi' })
  await click(page, p(5, 5))
  await expect(frame).toBeVisible()
  // The map may glide out from under the details.
  await drawn(page)
  const { x, y, width: across, height: down } = (await frame.boundingBox())!
  await page.mouse.move(x + across - 8, y + down / 2)
  await page.mouse.down()
  await page.mouse.move(x + across + 52, y + down / 2, { steps: 4 })
  await page.mouse.up()
  await expect.poll(async () => { const { at, width: own } = (await project(page)).features.short as Extract<Feature, { type: 'text' }>; return [at[0] > p(5, 5)[0], own] }).toEqual([true, undefined])
})

test('the inside and the border of a polygon are as strong as each is set', async ({ page }) => {
  await openSample(page)
  await add(page, { type: 'polygon', id: 'a', name: 'City', parts: [[[p(-8, 3), p(-3, 3), p(-3, -1), p(-8, -1), p(-8, 3)]]] })
  await item(page, 'City').click()
  await expect(details(page).getByRole('slider', { name: 'Opacity' })).toHaveCount(0)
  await details(page).getByRole('slider', { name: 'Fill' }).fill('0')
  await details(page).getByRole('slider', { name: 'Border' }).fill('60')
  await expect.poll(async () => (await project(page)).features.a!.look).toEqual({ fill: 0, opacity: 0.6 })
  await expect.poll(() => page.evaluate(() => window.map.queryRenderedFeatures({ filter: ['all', ['==', ['get', 'key'], 'a'], ['has', 'fill']] })[0]?.properties)).toMatchObject({ fill: 0, opacity: 0.6 })
})

test('a polygon moves by its handle, and its border stays as it is', async ({ page }) => {
  await openSample(page)
  const ring = [p(-8, 3), p(-3, 3), p(-3, -1), p(-8, -1), p(-8, 3)]
  await add(page, { type: 'polygon', id: 'a', name: 'City', parts: [[ring]] })
  const partsNow = async () => ((await project(page)).features.a as Extract<Feature, { type: 'polygon' }>).parts
  await item(page, 'City').click()
  await expect.poll(() => page.evaluate(() => window.map.queryRenderedFeatures({ layers: ['handle-move'] }).length)).toBe(1)
  // A drag of the border, away from its corners and the dots between them, leaves the polygon alone.
  await drag(page, p(-4, 3), p(-4, 3.4))
  expect(await partsNow()).toEqual([[ring]])
  const from = p(-5.5, 1)
  await drag(page, from, p(-4.5, 2))
  await expect.poll(async () => Math.abs((await partsNow())[0]![0]![0]![0] - p(-7, 4)[0]) < 0.0003).toBe(true)
  expect((await partsNow())[0]![0]).toHaveLength(5)
  await page.keyboard.press('Control+z')
  await expect.poll(partsNow).toEqual([[ring]])
})

test('new points snap to a stop, but not with Alt', async ({ page }) => {
  const york: LngLat = [-104.9598, 39.7402]
  await openSample(page, york)
  await page.keyboard.press('s')
  const { x, y } = await at(page, york)
  await page.mouse.click(x + 6, y + 4)
  await expect.poll(async () => (await made(page))[0]).toMatchObject({ at: york })
  await page.waitForTimeout(600)
  await page.keyboard.press('s')
  await page.keyboard.down('Alt')
  await page.mouse.click(x - 7, y + 5)
  await page.keyboard.up('Alt')
  await expect.poll(() => count(page)).toBe(2)
  expect((await made(page))[1]).not.toMatchObject({ at: york })
})

test('what comes next is chosen before drawing, stays in place and is remembered', async ({ page }) => {
  await openSample(page, C, false)
  await page.keyboard.press('l')
  const transit = bar(page).getByRole('switch', { name: 'Transit route' })
  for (const one of [follow(page), transit]) await expect(one).toBeChecked()
  await expect(finish(page)).toHaveCount(0)
  const places = async () => Promise.all([tool(page, 'Line'), follow(page), transit].map(async (one) => (await one.boundingBox())!.x))
  const before = await places()
  await clicks(page, p(-8, 3), p(-5, 3))
  await expect(finish(page)).toBeEnabled()
  expect(await places()).toEqual(before)
  await transit.click()
  await page.keyboard.press('Escape')

  // R is for the Line tool alone.
  await page.keyboard.press('s')
  const kind = (name: string) => bar(page).getByRole('radio', { name })
  await expect(kind('Point')).toBeChecked()
  await page.keyboard.press('r')
  await kind('Stop').click()
  await page.reload()
  await drawn(page)
  await page.keyboard.press('s')
  await expect(kind('Stop')).toBeChecked()
  await page.keyboard.press('l')
  await expect(follow(page)).toBeChecked()
  await expect(transit).not.toBeChecked()
  await page.keyboard.press('r')
  await expect(follow(page)).not.toBeChecked()
})

test('a line follows streets, goes straight, and closes on its first point', async ({ page }) => {
  await openSample(page)
  await page.keyboard.press('l')
  await page.keyboard.press('r')
  await clicks(page, p(-8, 3), p(-4, 1))
  await page.keyboard.press('r')
  await click(page, p(-2, -1))
  await follow(page).click()
  await click(page, p(-6, -3))
  await finish(page).click()
  await expect.poll(async () => (await made(page))[0]).toMatchObject({ type: 'route', name: 'Line 1', waypoints: [0, 2, 3, 5], straight: [1] })
  await undo(page)
  await expect.poll(() => count(page)).toBe(0)

  await page.keyboard.press('l')
  await clicks(page, p(-8, 3), p(-4, 3), p(-4, 0))
  // With Alt, a point there is one more point.
  await click(page, p(-8, 3), { modifier: 'Alt' })
  await expect(finish(page)).toBeEnabled()
  await page.keyboard.press('Backspace')
  await click(page, p(-8, 3))
  await expect(tool(page, 'Select')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(async () => ((await made(page))[0] as { pending?: number[] }).pending).toBeUndefined()
  const loop = (await made(page))[0] as { path: LngLat[]; waypoints: number[] }
  expect(loop.waypoints).toHaveLength(4)
  expect(loop.path.at(-1)).toEqual(loop.path[0])
  // Its first point is its last point too.
  await drag(page, p(-8, 3), p(-9, 4))
  await expect.poll(async () => ((await made(page))[0] as { path: LngLat[] }).path[0]![1]).toBeCloseTo(p(0, 4)[1], 3)
  const { path } = (await made(page))[0] as { path: LngLat[] }
  expect(path.at(-1)).toEqual(path[0])
})

test('a stretch of a finished line follows streets, and goes straight again', async ({ page }) => {
  await openSample(page)
  await add(page, line('a', 'Trail', p(-8, 2), p(-5, 2), p(-2, 0)))
  const trail = async () => (await project(page)).features.a
  const stretch = async (place: LngLat, isFollowing: boolean) => {
    // Two clicks close together would be a double-click.
    await page.waitForTimeout(400)
    await click(page, place, { button: 'right' })
    await menuItem(page, 'Edit path').click()
    const choice = page.getByRole('menuitemcheckbox', { name: 'Follow streets' })
    await expect(choice).toBeChecked({ checked: isFollowing })
    await choice.click()
  }
  await stretch(p(-3.5, 1), false)
  await expect.poll(trail).toMatchObject({ type: 'route', name: 'Trail', waypoints: [0, 1, 3], straight: [0] })
  await undo(page)
  await expect.poll(trail).toMatchObject({ type: 'line' })
  await page.keyboard.press('Control+y')
  // Now by way of the corner.
  await stretch(p(-5, 1), true)
  await expect.poll(trail).toMatchObject({ type: 'line', path: [p(-8, 2), p(-5, 2), p(-2, 0)] })
  // At a point the menu is about the point.
  await page.waitForTimeout(400)
  await click(page, p(-5, 2), { button: 'right' })
  await expect(menuItem(page, 'Delete point')).toBeVisible()
  await expect(page.getByRole('menuitemcheckbox')).toHaveCount(0)
})

test('streets that did not answer can be asked again', async ({ page }) => {
  await openSample(page)
  await page.keyboard.press('l')
  await page.keyboard.press('r')
  await clicks(page, p(-8, 3), p(-4, 1))
  await finish(page).click()
  await expect.poll(async () => lengthOf((await made(page))[0])).toBe(3)

  await stub(page, 'router.project-osrm.org', { body: 'no' })
  await stub(page, 'routing.openstreetmap.de', { body: 'no' })
  await page.keyboard.press('l')
  await clicks(page, p(-8, -2), p(-4, -4))
  await expect(page.getByRole('alert')).toContainText('Street routing failed')
  await page.keyboard.press('Enter')
  await expect.poll(() => count(page)).toBe(2)
  await expect(page.getByRole('alert')).toContainText('Street routing failed')
  expect(lengthOf((await made(page))[1])).toBe(2)
  await routing(page)
  await page.getByRole('alert').getByRole('button', { name: 'Retry' }).click()
  await expect.poll(async () => lengthOf((await made(page))[1])).toBe(3)
  await expect(page.getByRole('alert')).toHaveCount(0)
  // The answer joined the step that drew it.
  await undo(page)
  await expect.poll(() => count(page)).toBe(1)

  await stub(page, 'router.project-osrm.org', { body: 'no' })
  await stub(page, 'routing.openstreetmap.de', { body: 'no' })
  await page.keyboard.press('l')
  await clicks(page, p(-7, -3), p(-3, -5))
  await page.getByRole('alert').getByRole('button', { name: 'Dismiss' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  // Retry works before the line is finished too.
  await clicks(page, p(-1, -3))
  await expect(page.getByRole('alert')).toBeVisible()
  await routing(page)
  await page.getByRole('alert').getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await made(page))[1]).toMatchObject({ waypoints: [0, 2, 4] })
  expect((await made(page))[1]).not.toHaveProperty('pending')
})

test('the middle of a stretch becomes a point, and bends', async ({ page }) => {
  await openSample(page)
  await add(page, line('a', 'Trail', p(-8, 2), p(-2, 2)))
  const trail = async () => (await project(page)).features.a as { type: string; path: LngLat[]; bends?: { bend: number }[]; waypoints?: number[] }
  await click(page, p(-6.5, 2))
  await page.waitForTimeout(400)
  await click(page, p(-5, 2))
  await expect.poll(async () => (await trail()).path.length).toBe(3)
  expect((await trail()).path[1]![0]).toBeCloseTo(p(-5, 2)[0], 6)
  await page.keyboard.press('Delete')
  await expect.poll(async () => (await trail()).path.length).toBe(2)

  // Ctrl bends it, and once bent its middle is pulled without Ctrl.
  await page.waitForTimeout(400)
  await click(page, p(-5, 2), { modifier: 'Control' })
  await expect.poll(async () => (await trail()).bends?.length).toBe(1)
  await undo(page)
  await page.keyboard.down('Control')
  await drag(page, p(-5, 2), p(-5, 3))
  await page.keyboard.up('Control')
  const top = async () => Math.max(...(await trail()).path.map(([, north]) => north))
  await expect.poll(top).toBeCloseTo(p(0, 3)[1], 4)
  await drag(page, p(-5, 3), p(-5, 4))
  await expect.poll(top).toBeCloseTo(p(0, 4)[1], 4)
  expect((await trail()).waypoints).toHaveLength(2)
  // Close to straight is straight.
  await drag(page, p(-5, 4), p(-5, 2.05))
  await expect.poll(trail).toMatchObject({ type: 'line', path: [p(-8, 2), p(-2, 2)] })
  await page.waitForTimeout(400)
  await click(page, p(-6.5, 2), { button: 'right' })
  await menuItem(page, 'Edit path').click()
  await page.getByRole('menuitemcheckbox', { name: 'Bend', checked: false }).click()
  await expect.poll(async () => (await trail()).bends?.length).toBe(1)
})

test('Shift draws right angles', async ({ page }) => {
  await openSample(page)
  await page.keyboard.press('p')
  await page.keyboard.down('Shift')
  await clicks(page, p(-8, 3), p(-4, 3.2), p(-3.9, 1), p(-7.95, 0.8))
  await page.keyboard.up('Shift')
  await page.keyboard.press('Enter')
  const ring = async () => ((await made(page))[0] as { parts: LngLat[][][] } | undefined)?.parts[0]![0]!
  await expect.poll(async () => (await ring())?.length).toBe(5)
  const [a, b, c, d] = await ring() as [LngLat, LngLat, LngLat, LngLat]
  for (const [one, other, axis] of [[a, b, 1], [b, c, 0], [c, d, 1], [d, a, 0]] as const) expect(one[axis]).toBeCloseTo(other[axis], 5)
})

test('polygons as regular shapes, clicked or pulled', async ({ page }) => {
  await openSample(page)
  const shape = (name: string) => bar(page).getByRole('radio', { name, exact: true })
  const last = async () => (await made(page)).at(-1) as { parts: LngLat[][][]; bends?: unknown[] } | undefined
  await page.keyboard.press('p')
  await shape('Rectangle').click()
  await clicks(page, p(-8, 3), p(-6, 1))
  await expect.poll(async () => (await last())?.parts[0]![0]!.length).toBe(5)
  await expect(tool(page, 'Select')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('p')
  await expect(shape('Rectangle')).toBeChecked()
  await shape('Circle').click()
  await press(page, p(-4, 0), p(-3, 0))
  await expect(bar(page)).toContainText('Radius')
  await page.mouse.up()
  await expect.poll(async () => (await last())?.bends?.length).toBe(4)
  expect(await count(page)).toBe(2)
  // Escape takes back the first corner.
  await page.keyboard.press('p')
  await click(page, p(-8, -3))
  await page.keyboard.press('Escape')
  await expect(bar(page)).not.toContainText('Radius')
  expect(await count(page)).toBe(2)
})

test('each analysis says what it is on hover, also one that cannot be chosen', async ({ page }) => {
  await openSample(page)
  await page.evaluate(() => window.session.openNew())
  await page.getByRole('button', { name: 'Analyze' }).click()
  const items = page.getByRole('menuitem')
  for (const [name, words] of [['Service Levels', 'who is near it'], ['Operating Cost', 'vehicles, hours and funding']] as const) {
    await items.filter({ hasText: name }).hover()
    await expect(page.locator('.c-tooltip')).toContainText(words)
  }
})

test('points of a drawing are moved, pulled out and deleted', async ({ page }) => {
  await openSample(page)
  await add(page, line('a', 'Trail', p(-8, 2), p(-5, 2), p(-2, 2)))
  const path = async () => ((await project(page)).features.a as { path: LngLat[] }).path
  await click(page, p(-6.5, 2))
  await expect(details(page).getByRole('textbox', { name: 'Name' })).toHaveValue('Trail')

  await drag(page, p(-5, 2), p(-5, 4))
  await expect.poll(async () => (await path())[1]![1]).toBeCloseTo(p(0, 4)[1], 3)
  await undo(page)
  await expect.poll(async () => (await path())[1]).toEqual(p(-5, 2))

  await drag(page, p(-3.5, 2), p(-3.5, 0))
  await expect.poll(async () => (await path()).length).toBe(4)
  await page.keyboard.press('Delete')
  await expect.poll(async () => (await path()).length).toBe(3)
  await undo(page)
  await expect.poll(async () => (await path()).length).toBe(4)

  await page.waitForTimeout(400)
  await click(page, p(-3.5, 0), { button: 'right' })
  await expect(menuItem(page, 'Delete point')).toBeVisible()
  await expect(menuItem(page, 'Split here')).toBeVisible()
  await expect(page.getByRole('menuitem')).toHaveCount(2)
  await menuItem(page, 'Delete point').click()
  await expect.poll(async () => (await path()).length).toBe(3)

  // Escape clears the chosen point first, and then the selection.
  await click(page, p(-5, 2))
  await page.keyboard.press('Escape')
  await expect(details(page)).toBeVisible()
  await press(page, p(-5, 2), p(-5, 5))
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect.poll(path).toEqual([p(-8, 2), p(-5, 2), p(-2, 2)])
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(details(page)).toHaveCount(0)
})

test('only what is selected moves; a box selects', async ({ page }) => {
  await openSample(page)
  await add(page, point('a', 'One', p(-7, 1)), point('b', 'Two', p(-5, 1)))
  const places = async () => {
    const { features } = await project(page)
    return ['a', 'b'].map((id) => (features[id] as { at: LngLat }).at)
  }
  const center = () => page.evaluate(() => window.map.getCenter().lat)
  const before = await center()
  await drag(page, p(-7, 1), p(-7, -1))
  await expect.poll(center).not.toBe(before)
  expect((await places())[0]).toEqual(p(-7, 1))

  await click(page, p(-7, 1))
  await click(page, p(-5, 1), { modifier: 'Shift' })
  await expect(details(page).getByRole('heading', { name: '2 selected' })).toBeVisible()
  await drag(page, p(-7, 1), p(-7, 3))
  await expect.poll(async () => (await places())[1]![1]).toBeCloseTo(p(0, 3)[1], 3)
  await undo(page)
  await expect.poll(places).toEqual([p(-7, 1), p(-5, 1)])

  await page.keyboard.press('Escape')
  await page.keyboard.down('Shift')
  await drag(page, p(-8, 2), p(-4, 0))
  await page.keyboard.up('Shift')
  await expect(details(page).getByRole('heading', { name: '2 selected' })).toBeVisible()
})

test('merge, split and duplicate', async ({ page }) => {
  await openSample(page)
  await add(page, line('b', 'East', p(-4, 2), p(-1, 2)), line('a', 'Colfax', p(-8, 2), p(-5, 2)))
  await item(page, 'Colfax').click()
  await item(page, 'East').click({ modifiers: ['Control'] })
  await item(page, 'East').click({ button: 'right' })
  await menuItem(page, 'Merge').click()
  await expect.poll(async () => (await made(page)).map(({ name }) => name)).toEqual(['Colfax'])
  await undo(page)
  await expect.poll(() => count(page)).toBe(2)
  await expect(details(page).getByRole('textbox', { name: 'Name' })).toHaveValue('Colfax')

  await details(page).getByRole('button', { name: 'More' }).click()
  await expect(menuItem(page, 'Duplicate')).toBeVisible()
  await expect(menuItem(page, 'Split here')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await click(page, p(-6.5, 2), { button: 'right' })
  await menuItem(page, 'Edit path').click()
  await menuItem(page, 'Split here').click()
  await expect(details(page).getByRole('heading', { name: '2 selected' })).toBeVisible()
  const { order, features } = await project(page)
  const second = order[order.indexOf('a') + 1]!
  expect(features[second]!.name).toBe('Colfax 2')
  await undo(page)
  await expect.poll(() => count(page)).toBe(2)

  await item(page, 'Colfax').click()
  await page.keyboard.press('Control+d')
  await expect(item(page, 'Colfax copy')).toHaveAttribute('aria-selected', 'true')
  await undo(page)
  await expect.poll(() => count(page)).toBe(2)
})

test('the look of several things is set at once', async ({ page }) => {
  await openSample(page)
  await add(page, point('a', 'One', p(-7, 1)), point('b', 'Two', p(-5, 1)), line('c', 'Trail', p(-7, -1), p(-5, -1)))
  const looks = async (...ids: string[]) => {
    const { features } = await project(page)
    return ids.map((id) => features[id]!.look)
  }
  await item(page, 'One').click()
  await item(page, 'Two').click({ modifiers: ['Control'] })
  await details(page).getByRole('radio', { name: 'Green' }).click()
  // One visit to the panel is one step to undo.
  await details(page).getByRole('button', { name: 'All colors' }).click()
  const colors = page.getByRole('dialog', { name: 'All colors' })
  await expect(colors.getByRole('radiogroup', { name: 'In use' }).getByRole('radio', { name: '#008766' })).toBeVisible()
  await colors.getByRole('radio', { name: 'Deep blue' }).click()
  await expect(colors.getByLabel('Hex')).toHaveValue('#1864AB')
  await colors.getByRole('textbox', { name: 'Red', exact: true }).fill('18')
  await expect.poll(() => looks('a', 'b')).toEqual([{ color: '#1264ab' }, { color: '#1264ab' }])
  await colors.getByLabel('Hex').fill('#abcdef')
  await expect.poll(() => looks('a', 'b')).toEqual([{ color: '#abcdef' }, { color: '#abcdef' }])
  await page.keyboard.press('Escape')
  await expect.poll(() => looks('a', 'b')).toEqual([{ color: '#1264ab' }, { color: '#1264ab' }])
  await colors.getByLabel('Hex').fill('123456')
  await page.keyboard.press('Enter')
  await expect.poll(() => looks('a', 'b')).toEqual([{ color: '#123456' }, { color: '#123456' }])
  await page.keyboard.press('Escape')
  await expect(details(page).getByRole('button', { name: 'All colors' })).toBeFocused()
  await undo(page)
  await expect.poll(() => looks('a', 'b')).toEqual([{ color: '#008766' }, { color: '#008766' }])
  await page.keyboard.press('Control+y')
  await expect.poll(() => looks('a', 'b')).toEqual([{ color: '#123456' }, { color: '#123456' }])
  await details(page).getByRole('button', { name: /^Icon/ }).click()
  await page.getByRole('radio', { name: 'Rail', exact: true }).click()
  await details(page).getByRole('button', { name: 'Icon: Rail' }).click()
  await expect(page.getByRole('dialog', { name: 'Icon' }).locator('[aria-checked="true"]')).toHaveCount(1)
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('radio', { name: 'Metro / subway' })).toBeFocused()
  await page.keyboard.press('Escape')

  const size = details(page).getByRole('slider', { name: 'Size' })
  const box = (await size.boundingBox())!
  await page.mouse.move(box.x + 10, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2, { steps: 5 })
  await page.mouse.up()
  await expect.poll(async () => (await looks('a'))[0]).toMatchObject({ icon: 'rail', size: 40 })
  await page.getByRole('button', { name: 'Undo size' }).click()
  await expect.poll(async () => (await looks('a'))[0]).toEqual({ color: '#123456', icon: 'rail' })
  await details(page).getByRole('button', { name: 'Reset' }).click()
  await expect.poll(() => looks('a', 'b')).toEqual([undefined, undefined])
  await expect(details(page).getByRole('button', { name: 'Reset' })).toHaveCount(0)

  await item(page, 'Trail').click()
  await details(page).getByRole('radio', { name: 'Dotted' }).click()
  await details(page).getByRole('slider', { name: 'Width' }).fill('6.5')
  await details(page).getByRole('slider', { name: 'Opacity' }).fill('50')
  await expect.poll(() => looks('c')).toEqual([{ dash: 'dotted', width: 6.5, opacity: 0.5 }])
  await item(page, '15 Colfax').click({ modifiers: ['Control'] })
  await expect(details(page).getByRole('slider', { name: 'Width' })).toBeVisible()
  await expect(details(page).getByRole('slider', { name: 'Size' })).toHaveCount(0)

  // Five hundred at once.
  await add(page, ...Array.from({ length: 500 }, (_, i) => point(`n${i}`, `N${i}`, p(-9 - (i % 20) / 10, 3 - i / 200))))
  await item(page, 'One').click()
  await item(page, 'N0').click({ modifiers: ['Shift'] })
  await expect(details(page).getByRole('heading', { name: /selected/ })).toBeVisible()
  const took = await page.evaluate(() => {
    const swatch = document.querySelector<HTMLButtonElement>('.details [aria-label="Red"]')!
    const start = performance.now()
    swatch.click()
    return performance.now() - start
  })
  console.log(`color of 500 things: ${Math.round(took)} ms`)
})

test('the toolbar, bar and notice stay clear of the panels at three widths', async ({ page }) => {
  await openApp(page)
  await stub(page, 'router.project-osrm.org', { body: 'no' })
  await stub(page, 'routing.openstreetmap.de', { body: 'no' })
  await page.evaluate((next) => window.session.openNew(next), sampleProject())
  const box = async (name: string) => (await page.locator(name).boundingBox())!
  for (const width of [1280, 1000, 860]) {
    await page.setViewportSize({ width, height: 800 })
    // With details open, then drawing: choosing a tool closes them again.
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Control+a')
    await expect(details(page)).toBeVisible()
    await expect.poll(async () => {
      const [bars, panel] = [await box('.toolbar'), (await details(page).boundingBox())!]
      return bars.x + bars.width - panel.x
    }).toBeLessThanOrEqual(0)
    await drawn(page)
    await page.evaluate((center) => window.map.jumpTo({ center, zoom: 14 }), C)
    await page.keyboard.press('l')
    await clicks(page, p(-3, 1), p(-1, -1))
    await expect(page.getByRole('alert')).toBeVisible()
    const stack = [await box('.toolbar'), await box('.drawing-bar'), await box('.streets-failed')]
    stack.forEach((one, i) => {
      expect(one.x).toBeGreaterThanOrEqual(8)
      expect(one.x + one.width).toBeLessThanOrEqual(width)
      if (i) expect(one.y).toBeGreaterThanOrEqual(stack[i - 1]!.y + stack[i - 1]!.height)
    })
    await page.keyboard.press('Escape')
  }
})

for (const theme of ['light', 'dark'] as const) {
  test(`accessibility with the drawing bar open, and screenshots, ${theme}`, async ({ page }) => {
    // Seven audits.
    test.slow()
    await useTheme(page, theme)
    await openSample(page)
    const shot = async (name: string) => {
      await drawn(page)
      await page.screenshot({ path: `${SHOTS}/draw-${theme}-${name}.png` })
    }
    await add(page, line('a', 'Trail', p(-8, 3), p(-5, 4), p(-2, 3)), point('b', 'One', p(-7, -3)), point('c', 'Two', p(-5, -3)))
    await shot('1-toolbar')
    await page.keyboard.press('s')
    await checkAccess(page)
    await shot('1-point')
    await page.keyboard.press('l')
    await page.keyboard.press('r')
    await shot('1-line')
    await clicks(page, p(-8, 1), p(-4, -1))
    const next = await at(page, p(-2, -2))
    await page.mouse.move(next.x, next.y)
    await checkAccess(page)
    await shot('2-streets')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')

    await click(page, p(-6.5, 3.5))
    await expect(details(page).getByRole('textbox', { name: 'Name' })).toHaveValue('Trail')
    await page.mouse.move(600, 600)
    await checkAccess(page)
    await shot('3-line')
    await item(page, 'One').click()
    await details(page).getByRole('button', { name: /^Icon/ }).click()
    await page.getByRole('radio', { name: 'Rail', exact: true }).hover()
    await expect(page.locator('.c-tooltip')).toHaveText('Rail')
    await checkAccess(page)
    await shot('4-icons')
    await page.keyboard.press('Escape')
    await item(page, 'Two').click({ modifiers: ['Control'] })
    await page.mouse.move(600, 600)
    await checkAccess(page)
    await shot('5-several')
    await page.keyboard.press('Escape')

    await page.keyboard.press('m')
    await clicks(page, p(-8, 1), p(-3, 1), p(-3, -2), p(-8, 1))
    await checkAccess(page)
    await shot('6-measure')
    await page.keyboard.press('Escape')

    await stub(page, 'router.project-osrm.org', { body: 'no' })
    await stub(page, 'routing.openstreetmap.de', { body: 'no' })
    await page.keyboard.press('l')
    await clicks(page, p(-8, -1), p(-4, -4))
    await expect(page.getByRole('alert')).toBeVisible()
    await checkAccess(page)
    await shot('7-notice')
  })
}
