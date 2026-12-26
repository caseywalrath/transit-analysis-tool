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
    const kept = () => page.evaluate(() => { const one = Object.values(window.session.store.get().results).find((result): result is MicrotransitResult => result.kind === 'microtransit')!; return { inputs: one.inputs, typical: one.estimate?.zones[0]!.cases[1], waits: one.output?.zones[0]!.waits.length } })
    await expect(figure(/^Weekday trips/)).toBeVisible({ timeout: 30000 })
    await expect(page.getByRole('region', { name: 'Legend' })).toContainText('Weekday trips per sq mi')
    const { inputs, typical, waits } = await kept()
    expect([inputs.zones.length, inputs.hours.saturday, typical!.revenueHours]).toEqual([1, null, typical!.vehicles! * 14 * 255])
    expect(waits).toBeGreaterThan(2)
    const usual = await cost()
    await page.screenshot({ path: info.outputPath(`zone-${theme}.png`) })
    await checkAccess(page)

    // Service on another day costs more, and so does a shorter wait.
    await panel.getByRole('switch', { name: 'Saturday service' }).click()
    await expect.poll(cost).not.toBe(usual)
    const saturday = await cost()
    const wait = panel.getByRole('textbox', { name: 'Average wait' })
    await wait.fill('5')
    await wait.press('Enter')
    await expect.poll(async () => (await kept()).inputs.waitMin).toBe(5)
    await expect.poll(cost).not.toBe(saturday)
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
    await page.screenshot({ path: info.outputPath(`method-${theme}.png`) })
    await checkAccess(page)
  })
}
