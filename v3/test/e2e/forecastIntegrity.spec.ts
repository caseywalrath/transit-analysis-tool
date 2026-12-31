import { denver } from '../fixtures/denver/servers.ts'
import { USUAL_ZONE } from '../../src/engines/microtransit.ts'
import type { MicrotransitResult, PolygonFeature } from '../../src/project/types.ts'
import { analyze, checkAccess, chooseToAdd, expect, openDenver, test, useTheme } from './helpers.ts'

for (const theme of ['light', 'dark'] as const) {
  test(`zone hours pay for the scheduled day and finishing rides in ${theme}`, async ({ page }, info) => {
    await useTheme(page, theme)
    const p = denver()
    p.study.areaId = null
    const area = Object.values(p.features).find((f): f is PolygonFeature => f.type === 'polygon')!
    const [w, s, e, n] = [-104.99, 39.725, -104.95, 39.755]
    p.features.A = { ...area, id: 'A', name: 'East', zone: { hours: USUAL_ZONE.hours }, parts: [[[[w, s], [e, s], [e, n], [w, n], [w, s]]]] }
    p.order.push('A')
    await openDenver(page, p)
    await analyze(page, 'Microtransit')
    const panel = page.getByRole('complementary', { name: 'Details' })
    await expect(panel.getByRole('row', { name: /^Weekday requests/ }).first()).toBeVisible({ timeout: 30000 })
    const result = await page.evaluate(() => Object.values(window.session.store.get().results).find((r): r is MicrotransitResult => r.kind === 'microtransit')!)
    const day = result.output!.zones[0]!.cases[1]!.weekday!
    const typical = result.estimate!.total[1]!
    const scheduled = day.vehicles! * 14 * 255
    expect(day.extraHours).toBeGreaterThan(0)
    expect(typical.revenueHours! - scheduled).toBeCloseTo(day.extraHours! * 255, 7)
    expect(typical.cost).toBeCloseTo((scheduled + day.extraHours! * 255) * 90, 5)
    expect(typical.perTrip).toBeCloseTo(typical.cost! / (day.trips * day.completion! * 255), 6)
    await panel.screenshot({ path: info.outputPath(`requests-${theme}.png`) })
    await page.setViewportSize({ width: 1800, height: 900 })
    await page.getByRole('button', { name: 'Table', exact: true }).click()
    const table = page.getByRole('region', { name: 'Table' })
    await table.getByRole('radio', { name: 'Days', exact: true }).click()
    await expect(table.getByRole('columnheader', { name: 'After closing (hours)' })).toBeInViewport()
    await table.screenshot({ path: info.outputPath(`days-${theme}.png`) })
    await checkAccess(page)
  })

  test(`unsafe boardings never replace an observed count in ${theme}`, async ({ page }) => {
    await useTheme(page, theme)
    await openDenver(page)
    const read = () => page.evaluate(() => Object.values(window.session.store.get().transitRoutes).find((route) => route.number === '15')?.riders?.weekday)
    const add = (data: string) => chooseToAdd(page, [{ name: 'boardings.csv', mimeType: 'text/csv', buffer: Buffer.from(data) }])
    const before = await read()
    const panel = page.getByRole('complementary', { name: 'Details' })
    for (const [csv, warning] of [
      ['Route,Annual Boardings\n15,75000\n', 'Expected daily boardings for one period.'],
      ['Route,Weekday\n15,200\n15,200\n', 'Duplicate rows: 15.'],
    ] as const) {
      await add(csv)
      await expect(panel.getByRole('alert')).toContainText(warning)
      expect(await read()).toEqual(before)
      await checkAccess(page)
      await page.keyboard.press('Escape')
      await expect(panel.getByRole('alert')).toHaveCount(0)
    }
    await add('Route,Direction,Average Weekday Boardings\n15,East,200\n15,West,200\n')
    await expect.poll(read).toBe(400)
  })
}
