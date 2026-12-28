import { areaSqMi } from '../../src/engines/areas.ts'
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

    await panel.getByRole('combobox', { name: 'Network' }).selectOption('compare')
    await expect(panel.getByRole('heading', { name: 'Change in area' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Legend' })).toContainText('Gained')
    const [, existing, proposed, change] = (await panel.getByRole('row', { name: /^Square miles/ }).first().innerText()).split(/\s*\t\s*/).map((text) => Number(text.replace('−', '-').replace('+', '')))
    expect(proposed).toBe(size)
    expect(proposed! - existing!).toBeCloseTo(change!, 0)
    await expect(panel.getByRole('heading', { name: 'Existing transit routes' })).toBeVisible()
    await panel.getByRole('button', { name: 'Analysis settings' }).click()
    await page.screenshot({ path: info.outputPath(`compare-${theme}.png`) })
    await checkAccess(page)
  })
}

test('the service timeline moves the map, the legend, the panel and the table through a day', async ({ page }, info) => {
  await openDenver(page, denver())
  await analyze(page, 'ADA Service Area')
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
  await page.getByRole('treeitem', { name: 'ADA Service Area' }).click()
  await page.getByRole('button', { name: 'Present' }).click()
  await time.focus()
  await page.keyboard.press('PageUp')
  await expect(legend).toContainText('6:00 AM')
  await checkAccess(page)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'ADA Service Area' })).toBeVisible()
})

test('a click in the area shows the transit routes that make it, and one of them alone', async ({ page }, info) => {
  await openDenver(page, denver())
  await analyze(page, 'ADA Service Area')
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
