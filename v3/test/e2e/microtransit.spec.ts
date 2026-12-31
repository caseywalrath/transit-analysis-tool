import { denver } from '../fixtures/denver/servers.ts'
import type { LngLat, MicrotransitResult } from '../../src/project/types.ts'
import { analyze, checkAccess, expect, openDenver, test, useTheme } from './helpers.ts'

const CENTER: LngLat = [-104.985, 39.735]
/** About four square miles around it. */
const CORNERS = ([[-1, 1], [1, 1], [1, -1], [-1, -1], [-1, 1]] as const).map(([x, y]): LngLat => [CENTER[0] + x * 0.018, CENTER[1] + y * 0.0145])

for (const theme of ['light', 'dark'] as const) {
  test(`Microtransit asks for zones, takes one that was drawn, and follows its hours and wait, in ${theme}`, async ({ page }, info) => {
    await useTheme(page, theme)
    const project = denver()
    project.study.areaId = null
    await openDenver(page, project)
    await page.waitForFunction(() => window.map?.getLayer('handle') && window.map.loaded() && !window.map.isMoving())
    const panel = page.getByRole('complementary', { name: 'Details' })
    await page.getByRole('button', { name: 'Analyze', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Microtransit', exact: true }).click()
    await expect(panel.getByRole('button', { name: 'Run', exact: true })).toBeDisabled()
    await page.screenshot({ path: info.outputPath(`setup-${theme}.png`) })
    await checkAccess(page)
    await panel.getByRole('button', { name: 'Cancel analysis' }).click()

    await page.evaluate((center) => window.map.jumpTo({ center, zoom: 12 }), CENTER)
    await page.keyboard.press('p')
    for (const corner of CORNERS) {
      const { x, y } = await page.evaluate((at) => { const { left, top } = window.map.getCanvas().getBoundingClientRect(); const found = window.map.project(at); return { x: found.x + left, y: found.y + top } }, corner)
      await page.mouse.click(x, y)
    }
    await expect(panel.getByText('Area', { exact: true })).toBeVisible()
    await analyze(page, 'Microtransit')

    const figure = (name: string | RegExp) => panel.getByRole('row', { name }).first()
    const cost = async () => (await figure(/^Cost per year \$/).getByRole('cell').nth(1).innerText())
    const kept = () => page.evaluate(() => { const one = Object.values(window.session.store.get().results).find((result): result is MicrotransitResult => result.kind === 'microtransit')!; return { inputs: one.inputs, typical: one.estimate?.zones[0]!.cases[1], day: one.output?.zones[0]!.cases[1]!.weekday, waits: one.output?.zones[0]!.waits.length } })
    await expect(figure(/^Weekday requests/)).toBeVisible({ timeout: 30000 })
    await expect(page.getByRole('region', { name: 'Legend' })).toContainText('Weekday requests per sq mi')
    const { inputs, typical, day, waits } = await kept()
    expect([inputs.zones.length, inputs.hours.saturday, day!.hours]).toEqual([1, null, 14])
    const scheduled = typical!.vehicles! * 14 * 255
    expect(day!.extraHours).toBeGreaterThan(0)
    const finishing = day!.extraHours! * 255
    expect(typical!.revenueHours! - scheduled).toBeCloseTo(finishing, 7)
    expect(typical!.cost).toBeCloseTo((scheduled + finishing) * 90, 5)
    expect(waits).toBeGreaterThan(2)
    await expect(panel.getByRole('radio', { name: 'Short detours' })).toBeChecked()
    await expect(panel.getByRole('textbox', { name: 'Trips per 1,000 people' })).toBeVisible()
    const usual = await cost()
    await page.screenshot({ path: info.outputPath(`zone-${theme}.png`) })
    await checkAccess(page)

    // Service on another day costs more, and so does a shorter wait.
    await panel.getByRole('switch', { name: 'Saturday service' }).click()
    await expect.poll(cost).not.toBe(usual)
    const saturday = await cost()
    const wait = panel.getByRole('textbox', { name: 'Target wait' })
    await wait.fill('5')
    await wait.press('Enter')
    await expect.poll(async () => (await kept()).inputs.waitMin).toBe(5)
    await expect.poll(cost).not.toBe(saturday)
    // The vehicles follow from the wait, and the other way around.
    const vehicles = panel.getByRole('textbox', { name: 'Vehicles in service' })
    await expect(vehicles).toHaveAttribute('placeholder', `${(await kept()).typical!.vehicles}, estimated`)
    await vehicles.fill('1')
    await vehicles.press('Enter')
    await expect(panel.getByRole('textbox', { name: 'Average wait' })).toHaveAttribute('placeholder', /^\d+, estimated$/)
    await expect(figure(/^Trips served/)).toBeVisible()
    await page.screenshot({ path: info.outputPath(`vehicles-${theme}.png`) })
    await checkAccess(page)
    await panel.getByRole('textbox', { name: 'Average wait' }).fill('5')
    await page.keyboard.press('Enter')
    await expect.poll(async () => { const { waitMin, vehicles: own } = (await kept()).inputs; return [waitMin, own] }).toEqual([5, undefined])
    await expect(vehicles).toHaveValue('')

    // A simulated day plays over the map and ends by itself.
    const play = page.getByRole('region', { name: 'Simulated weekday' }).getByRole('button', { name: 'Play' })
    const drawn = () => page.evaluate(() => window.map.querySourceFeatures('replay').length)
    await play.click()
    await expect.poll(drawn).toBeGreaterThan(3)
    await page.screenshot({ path: info.outputPath(`replay-${theme}.png`) })
    await expect.poll(drawn, { timeout: 15000 }).toBe(0)

    // Every trip has an end at a hub, once there is one.
    await panel.getByRole('radio', { name: 'To or from hubs', exact: true }).click()
    await expect(panel.getByText('No hub chosen')).toBeVisible()
    await panel.getByRole('radio', { name: 'Anywhere', exact: true }).click()
    await expect(panel.getByText('No hub chosen')).toHaveCount(0)
    await panel.getByRole('button', { name: 'Analysis settings' }).click()
    const rate = panel.getByRole('textbox', { name: 'Rate per hour' })
    const before = (await kept()).typical!
    await rate.fill('45')
    await rate.press('Enter')
    await expect.poll(async () => (await kept()).typical!.cost).toBe(before.cost! / 2)
    await page.screenshot({ path: info.outputPath(`changed-${theme}.png`) })
    await checkAccess(page)

    await panel.getByRole('button', { name: 'Method and sources' }).click()
    await expect(page.getByRole('dialog')).toContainText('Trips per 1,000 residents and jobs')
    await expect(page.getByRole('dialog')).toContainText('10 simulated days, every trip dispatched')
    await page.screenshot({ path: info.outputPath(`method-${theme}.png`) })
    await checkAccess(page)
  })
}
