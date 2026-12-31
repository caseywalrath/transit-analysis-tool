import { denver } from '../fixtures/denver/servers.ts'
import type { ComminglingResult, LngLat, MicrotransitResult, PolygonFeature } from '../../src/project/types.ts'
import { analyze, checkAccess, expect, openDenver, test, useTheme } from './helpers.ts'

const CENTER: LngLat = [-104.985, 39.735]
/** A rectangle beside the center, west or east of it. */
const corners = (side: -1 | 1) => ([[0.05, 1], [1, 1], [1, -1], [0.05, -1], [0.05, 1]] as const).map(([x, y]): LngLat => [CENTER[0] + side * x * 0.018, CENTER[1] + y * 0.0145])

for (const theme of ['light', 'dark'] as const) {
  test(`a polygon is a microtransit zone with a service of its own, which its analyses go by, in ${theme}`, async ({ page }, info) => {
    await useTheme(page, theme)
    const project = denver()
    project.study.areaId = null
    project.study.paratransit = { trips: 120_000, perRevenueHour: 1.9, perHour: 115 }
    await openDenver(page, project)
    await page.waitForFunction(() => window.map?.getLayer('handle') && window.map.loaded() && !window.map.isMoving())
    await page.evaluate((center) => window.map.jumpTo({ center, zoom: 12 }), CENTER)
    const panel = page.getByRole('complementary', { name: 'Details' })
    const bar = page.getByRole('group', { name: 'Drawing' })
    const trace = async (side: -1 | 1) => {
      for (const corner of corners(side)) {
        const { x, y } = await page.evaluate((at) => { const { left, top } = window.map.getCanvas().getBoundingClientRect(); const found = window.map.project(at); return { x: found.x + left, y: found.y + top } }, corner)
        await page.mouse.click(x, y)
      }
    }
    const zones = page.getByRole('tree', { name: 'Microtransit zones' })
    await expect(zones).toHaveCount(0)
    await page.keyboard.press('p')
    await bar.getByRole('switch', { name: 'Microtransit zone' }).click()
    await page.screenshot({ path: info.outputPath(`bar-${theme}.png`) })
    await trace(-1)
    await expect(zones.getByRole('treeitem', { name: 'Zone 1' })).toBeVisible()
    // A zone that is only shown asks for nothing.
    await expect(panel.getByText('Weekday 6 AM–8 PM, 15 min wait')).toBeVisible()
    await panel.getByRole('button', { name: 'Zone settings' }).click()
    await panel.getByRole('switch', { name: 'Saturday service' }).click()
    await panel.getByRole('textbox', { name: 'Target wait' }).fill('20')
    await page.keyboard.press('Enter')
    await panel.getByRole('textbox', { name: 'Rate per hour' }).fill('75')
    await page.keyboard.press('Enter')
    await page.screenshot({ path: info.outputPath(`zone-${theme}.png`) })
    await checkAccess(page)

    // Another one, from a polygon that is there. The tool still makes zones until that is turned off.
    await page.getByRole('button', { name: 'Polygon', exact: true }).click()
    await bar.getByRole('switch', { name: 'Microtransit zone' }).click()
    await trace(1)
    await expect(panel.getByRole('switch', { name: 'Microtransit zone' })).not.toBeChecked()
    await panel.getByRole('switch', { name: 'Microtransit zone' }).click()
    await expect(zones.getByRole('treeitem')).toHaveCount(2)

    const kept = () => page.evaluate(() => {
      const { features, results } = window.session.store.get()
      const of = <R,>(kind: string) => Object.values(results).find((one) => one.kind === kind) as R | undefined
      return { zones: Object.values(features).flatMap((one) => (one as PolygonFeature).zone ?? []), micro: of<MicrotransitResult>('microtransit'), share: of<ComminglingResult>('commingling') }
    })
    expect((await kept()).zones.map(({ waitMin, perHour, hours }) => [waitMin, perHour, !!hours.saturday])).toEqual([[20, 75, true], [undefined, undefined, false]])

    // Microtransit starts with every zone there is, the newest first, and asks nothing about their service.
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await analyze(page, 'Microtransit')
    await expect(panel.getByRole('row', { name: /^Weekday requests/ }).first()).toBeVisible({ timeout: 30000 })
    await expect(panel.getByRole('textbox', { name: 'Target wait' })).toHaveCount(0)
    const { micro } = await kept()
    expect(micro!.output!.zones.map(({ cases }) => Object.keys(cases[1]!))).toEqual([['weekday'], ['weekday', 'saturday']])
    await page.screenshot({ path: info.outputPath(`both-${theme}.png`) })
    await checkAccess(page)

    // From there to a zone, whose rate changes the cost at once.
    await panel.getByRole('button', { name: /^Weekday 6 AM–8 PM, Saturday 6 AM–8 PM, 20 min wait, Shared rides Short detours$/ }).click()
    await panel.getByRole('textbox', { name: 'Rate per hour' }).fill('150')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await kept()).micro!.estimate!.zones[1]!.cases[1]!.cost).toBe(micro!.estimate!.zones[1]!.cases[1]!.cost! * 2)

    await page.keyboard.press('Escape')
    await analyze(page, 'Paratransit')
    await panel.getByRole('radio', { name: 'Commingling', exact: true }).click()
    await panel.getByRole('combobox', { name: 'Zone' }).selectOption(await page.evaluate(() => Object.values(window.session.store.get().features).find((one) => (one as PolygonFeature).zone?.perHour === 150)!.id))
    await expect.poll(async () => (await kept()).share?.estimate?.apart.zoneCost, { timeout: 30000 }).toBe((await kept()).micro!.estimate!.zones[1]!.cases[1]!.cost)
    await expect(panel.getByRole('button', { name: /20 min wait, Shared rides Short detours$/ })).toBeVisible()
    await page.screenshot({ path: info.outputPath(`share-${theme}.png`) })
    await checkAccess(page)
  })
}
