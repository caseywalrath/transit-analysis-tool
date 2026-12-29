import { areaSqMi } from '../../src/engines/areas.ts'
import { denver } from '../fixtures/denver/servers.ts'
import type { AdaAreaResult } from '../../src/project/types.ts'
import { setMembership } from '../../src/project/routes.ts'
import { analyze, checkAccess, expect, openDenver, test, useTheme } from './helpers.ts'

/** Without route 15, and with route 24, which is new. */
const changed = () => {
  const project = denver()
  for (const { id, number } of Object.values(project.transitRoutes)) setMembership(project, id, number === '15' ? 'existing' : number === '24' ? 'proposed' : 'both')
  return project
}

for (const theme of ['light', 'dark'] as const) {
  test(`Paratransit says who is inside, and what a transit route adds, in ${theme}`, async ({ page }, info) => {
    await useTheme(page, theme)
    await openDenver(page, changed())
    await analyze(page, 'Paratransit')
    const panel = page.getByRole('complementary', { name: 'Details' })
    const figure = async (label: string) => Number((await panel.getByRole('row', { name: new RegExp(`^${label} `) }).first().getByRole('cell').first().innerText()).replace(/[^\d.]/g, ''))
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

    await panel.getByRole('radio', { name: 'Change', exact: true }).click()
    await expect(panel.getByRole('heading', { name: 'Change in area' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Legend' })).toContainText('Gained')
    const [, existing, proposed, change] = (await panel.getByRole('row', { name: /^Square miles/ }).nth(1).innerText()).split(/\s*\t\s*/).map((text) => Number(text.replace('−', '-').replace('+', '')))
    expect(proposed).toBe(size)
    await expect(panel.getByRole('row', { name: /^Difficulty walking/ }).first()).toBeVisible()
    // Trips of today can be counted from here.
    await expect(panel.getByRole('row', { name: /^Trips per year/ })).toHaveCount(0)
    await page.evaluate(() => window.session.store.edit('Set trips', ({ study }) => { study.paratransit = { trips: 120_000 } }))
    await expect(panel.getByRole('row', { name: /^Trips per year [\d,]+ [\d,]+ [\d,]+$/ })).toBeVisible()
    expect(proposed! - existing!).toBeCloseTo(change!, 0)
    await expect(panel.getByRole('heading', { name: 'Existing transit routes' })).toBeVisible()
    await panel.getByRole('button', { name: 'Analysis settings' }).click()
    await page.screenshot({ path: info.outputPath(`compare-${theme}.png`) })
    await checkAccess(page)
  })
}

test('the service timeline moves the map, the legend, the panel and the table through a day', async ({ page }, info) => {
  await openDenver(page, denver())
  await analyze(page, 'Paratransit')
  const line = page.getByRole('region', { name: 'Timeline' })
  const time = line.getByRole('slider', { name: 'Time of day' })
  const panel = page.getByRole('complementary', { name: 'Details' })
  const legend = page.getByRole('region', { name: 'Legend' })
  const size = async () => Number((await line.innerText()).match(/([\d.]+) sq mi/)?.[1])
  /** Square miles of what is drawn as in service. */
  const drawn = async () => {
    const { features } = await page.evaluate(async () => (window as unknown as { map: { getSource: (name: string) => { getData: () => Promise<GeoJSON.FeatureCollection> } } }).map.getSource('results').getData())
    return areaSqMi(features.filter(({ properties }) => String(properties!.key).includes('|now ')).flatMap(({ geometry }) => (geometry as GeoJSON.MultiPolygon).coordinates as [number, number][][][]))
  }
  const same = () => expect.poll(async () => Math.abs((await drawn()) - (await size()))).toBeLessThan(0.3)
  await expect(line).toContainText('sq mi', { timeout: 20000 })
  await expect(time).toHaveAttribute('aria-valuetext', /^Weekday, 7:30 AM, [\d.]+ sq mi$/)
  await expect(legend).toContainText('In service, Weekday, 7:30 AM')
  const peak = await size()
  await same()

  // The pointer drags it, and the handle stays under the pointer.
  const box = (await time.boundingBox())!
  const at = (minutes: number) => box.x + 8 + ((box.width - 16) * (minutes - 180)) / 1440
  await page.mouse.move(at(450), box.y + 30)
  await page.mouse.down()
  for (let minutes = 465; minutes <= 1440; minutes += 45) await page.mouse.move(at(minutes), box.y + 30)
  await page.mouse.move(at(1440), box.y + 30)
  await page.mouse.up()
  await expect(time).toHaveValue('1440')
  await expect(line).toContainText('12:00 AM')
  expect(await size()).toBeLessThan(peak)
  await same()
  await expect(panel.getByRole('columnheader', { name: '12:00 AM' })).toBeVisible()
  await expect(panel.getByRole('row', { name: /^Square miles/ })).toContainText((await size()).toFixed(1))

  for (const [key, value] of [['Home', '300'], ['ArrowRight', '315'], ['PageUp', '375'], ['PageDown', '315'], ['ArrowLeft', '300'], ['ArrowLeft', '285']] as const) {
    await page.keyboard.press(key)
    await expect(time).toHaveValue(value)
  }
  await expect.poll(size).toBe(0)
  await expect.poll(drawn).toBe(0)
  await page.keyboard.press('End')
  expect(await size()).toBeGreaterThan(0)
  await line.getByRole('radio', { name: 'Sunday' }).click()
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await page.getByRole('radio', { name: 'By time' }).click()
  await expect(page.getByRole('region', { name: 'Table' }).getByRole('row', { name: /^Sunday/ }).first()).toBeVisible()
  await page.screenshot({ path: info.outputPath('table.png') })
  await checkAccess(page)
  await page.getByRole('button', { name: 'Table', exact: true }).click()

  // Another requirement is another day.
  await line.getByRole('radio', { name: 'Weekday' }).click()
  await time.focus()
  await page.keyboard.press('Home')
  const before = await size()
  await panel.getByRole('checkbox', { name: /Broadway/ }).click()
  await expect.poll(size, { timeout: 15000 }).toBeLessThan(before)

  // It gives way to drawing, and stays while presenting.
  await page.getByRole('button', { name: 'Line', exact: true }).click()
  await expect(line).toBeHidden()
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  await page.getByRole('treeitem', { name: 'Paratransit Area' }).click()
  await page.getByRole('button', { name: 'Present' }).click()
  await time.focus()
  await page.keyboard.press('PageUp')
  await expect(legend).toContainText('6:00 AM')
  await checkAccess(page)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'Paratransit Area' })).toBeVisible()
})

test('a click in the area shows the transit routes that make it, and one of them alone', async ({ page }, info) => {
  await openDenver(page, denver())
  await analyze(page, 'Paratransit')
  const panel = page.getByRole('complementary', { name: 'Details' })
  await expect(panel.getByRole('checkbox', { name: /Broadway/ })).toBeVisible({ timeout: 20000 })
  const corridors = () => page.evaluate(() => (window as unknown as { map: { queryRenderedFeatures: (options: object) => { properties: { key: string } }[] } }).map.queryRenderedFeatures({ layers: ['result-fill'] }).filter(({ properties }) => properties.key.includes('|corridor')).length)
  // The area is on the map, and the map is still.
  await expect.poll(() => page.evaluate(() => { const { map } = window as unknown as { map: { isMoving: () => boolean; loaded: () => boolean; queryRenderedFeatures: (options: object) => unknown[] } }; return !map.isMoving() && map.loaded() && map.queryRenderedFeatures({ layers: ['result-fill'] }).length > 0 }), { timeout: 20000 }).toBe(true)
  const { x, y } = await page.evaluate(() => {
    const { map } = window as unknown as { map: { project: (at: [number, number]) => { x: number; y: number }; getCanvas: () => HTMLCanvasElement } }
    const [at, box] = [map.project([-104.9835, 39.7355]), map.getCanvas().getBoundingClientRect()]
    return { x: at.x + box.x, y: at.y + box.y }
  })
  await page.mouse.click(x, y)
  const here = panel.getByRole('region', { name: 'Transit routes here' })
  await expect(here.getByRole('button', { name: /Broadway/ })).toBeVisible({ timeout: 20000 })
  await expect.poll(corridors).toBeGreaterThan(1)
  await page.screenshot({ path: info.outputPath('here.png') })
  await here.getByRole('button', { name: /Broadway/ }).click()
  await expect(here.getByRole('button', { name: /Broadway/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(here.getByRole('row', { name: /^Buffer/ })).toHaveText(/0.75 mi around route/)
  await expect(here.getByRole('row', { name: /^Sunday/ })).toBeVisible()
  await expect.poll(corridors).toBe(1)
  await checkAccess(page)
  // The figures go back to all of the area, and so does the map.
  await page.keyboard.press('Escape')
  await expect(here).toHaveCount(0)
  await expect.poll(corridors).toBe(0)
})

test('a gained piece has its own figures, the three views share the settings, and one distance is set against another', async ({ page }, info) => {
  await openDenver(page, changed())
  await page.evaluate(() => window.session.store.edit('Set trips', ({ study }) => { study.paratransit = { trips: 120_000 } }))
  await analyze(page, 'Paratransit')
  const panel = page.getByRole('complementary', { name: 'Details' })
  const legend = page.getByRole('region', { name: 'Legend' })
  await expect(panel.getByRole('checkbox', { name: /Broadway/ })).toBeVisible({ timeout: 20000 })
  await panel.getByRole('radio', { name: 'Change', exact: true }).click()
  await expect(panel.getByRole('heading', { name: 'Change in area' })).toBeVisible({ timeout: 20000 })
  /** In the middle of the largest piece that is gained, on the screen. */
  const spot = () => page.evaluate(() => {
    const { output } = Object.values(window.session.store.get().results).at(-1) as AdaAreaResult
    const size = ([ring]: [number, number][][]) => { const all = [0, 1].map((i) => ring!.map((at) => at[i]!)); return (Math.max(...all[0]!) - Math.min(...all[0]!)) * (Math.max(...all[1]!) - Math.min(...all[1]!)) }
    const [largest] = output!.changed![0]!.parts.toSorted((a, b) => size(b) - size(a))
    const { map } = window as unknown as { map: { project: (at: [number, number]) => { x: number; y: number }; getCanvas: () => HTMLCanvasElement; loaded: () => boolean; isMoving: () => boolean; queryRenderedFeatures: (at: [number, number], options: object) => { properties: { at: number } }[] } }
    const box = map.getCanvas().getBoundingClientRect()
    const [xs, ys] = [0, 1].map((i) => largest![0]!.map((at) => at[i]!))
    if (map.isMoving() || !map.loaded()) return null
    for (let i = 1; i < 40; i++) for (let j = 1; j < 40; j++) {
      const at = map.project([Math.min(...xs!) + ((Math.max(...xs!) - Math.min(...xs!)) * i) / 40, Math.min(...ys!) + ((Math.max(...ys!) - Math.min(...ys!)) * j) / 40])
      const found = map.queryRenderedFeatures([at.x, at.y], { layers: ['result-fill'] })
      if (found.length && found.every(({ properties }) => properties.at === 0) && document.elementFromPoint(at.x + box.x, at.y + box.y) === map.getCanvas()) return { x: at.x + box.x, y: at.y + box.y }
    }
    return null
  })
  await expect.poll(spot, { timeout: 20000 }).not.toBeNull()
  const { x, y } = (await spot())!
  await page.mouse.click(x, y)
  const piece = panel.getByRole('region', { name: 'Gained here' })
  await expect(piece.getByRole('row', { name: /^Trips per year \d/ })).toBeVisible({ timeout: 20000 })
  await expect(panel.getByRole('region', { name: 'Transit routes here' })).toContainText('Proposed only')
  await page.screenshot({ path: info.outputPath('piece.png') })
  await checkAccess(page)
  await page.keyboard.press('Escape')
  await expect(piece).toHaveCount(0)

  // The other views have the same settings, and each has its own answer.
  await panel.getByRole('textbox', { name: 'Distance in miles' }).fill('1.5')
  await panel.getByRole('radio', { name: 'Demand', exact: true }).click()
  await expect(panel.getByRole('textbox', { name: 'Distance in miles' })).toHaveValue('1.50')
  await expect(legend).toContainText('Difficulty walking per sq mi', { timeout: 20000 })
  await panel.getByRole('radio', { name: 'Jobs', exact: true }).click()
  await expect(legend).toContainText('Jobs per sq mi')
  await page.screenshot({ path: info.outputPath('demand.png') })
  await checkAccess(page)
  await panel.getByRole('radio', { name: 'Cost', exact: true }).click()
  await expect(panel.getByRole('row', { name: /^Peak vehicles/ })).toBeVisible()
  await expect(legend).toContainText('Paratransit trips per year per sq mi')
  await panel.getByRole('radio', { name: 'Area', exact: true }).click()
  await expect(panel.getByRole('radio', { name: 'Change', exact: true })).toBeChecked()
  await panel.getByRole('radio', { name: 'Proposed', exact: true }).click()
  await panel.getByRole('textbox', { name: 'Compared with' }).fill('0.75')
  // The table of the busiest time has the same columns, and comes a moment later.
  for (const about of ['Peak extent', /^Weekday, /]) {
    const distances = panel.getByRole('table').filter({ has: page.getByRole('cell', { name: about }) }).filter({ has: page.getByRole('columnheader', { name: '0.75 mi' }) })
    await expect(distances.getByRole('columnheader', { name: '1.5 mi' })).toBeVisible({ timeout: 20000 })
  }
  await page.screenshot({ path: info.outputPath('distances.png') })
})
