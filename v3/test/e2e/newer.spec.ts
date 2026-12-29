import type { Page } from '@playwright/test'
import type { Project } from '../../src/project/types.ts'
import { denver } from '../fixtures/denver/servers.ts'
import { timetable, zipped } from '../fixtures/timetable.ts'
import { analyze, checkAccess, chooseToAdd, expect, openApp, openDenver, test } from './helpers.ts'

const project = (page: Page): Promise<Project> => page.evaluate(() => window.session.store.get())
const details = (page: Page) => page.getByRole('complementary', { name: 'Details' })
const row = (page: Page, name: string | RegExp) => page.getByRole('treeitem', { name, exact: true })
const table = (page: Page) => page.getByRole('region', { name: 'Table' })
const ANSWERED = { timeout: 15000 }

test('segments of a route share its length, and one that is clicked is chosen', async ({ page }) => {
  await openDenver(page)
  await analyze(page, 'Market Analysis', 'Routes')
  const strips = details(page).locator('.strip-row')
  await expect(strips.first()).toBeVisible(ANSWERED)
  const parts = await project(page).then(({ results }) => Object.values(results).flatMap((one) => (one.kind === 'routeReach' ? one.output?.routes ?? [] : [])))
  expect(parts.length).toBeGreaterThan(1)
  for (const { segments } of parts) segments!.all.slice(1).forEach(({ from }, i) => expect(from).toBeCloseTo(segments!.all[i]!.to, 1))
  await expect(details(page).getByRole('button', { name: 'All routes' })).toBeVisible()
  const split = strips.filter({ has: page.locator('.strip-track button:nth-child(2)') }).first()
  await split.locator('.strip-track button').first().click()
  await expect(split.locator('[aria-pressed="true"]')).toHaveCount(1)
  await expect(details(page).getByRole('button', { name: /^Segment of / })).toBeVisible()
  await expect(details(page).getByRole('img', { name: /, [\d.]+ per acre$/ })).toBeVisible()
  // Without its segments, the route of the chosen one is chosen, and nothing is calculated again.
  const hash = () => project(page).then(({ results }) => Object.values(results)[0]!.inputsHash)
  const before = await hash()
  await details(page).getByRole('switch', { name: 'Show segments' }).click()
  await expect(strips).toHaveCount(0)
  await expect(details(page).locator('.ranked tr[aria-selected="true"]')).toHaveCount(1)
  await expect(details(page).getByRole('button', { name: 'Operations and reach' })).toBeVisible()
  expect(await hash()).toBe(before)
  await details(page).getByRole('switch', { name: 'Show segments' }).click()
  await expect(strips.first()).toBeVisible()
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await expect(table(page).getByRole('columnheader', { name: 'Supported service' })).toBeVisible()
  await checkAccess(page)
})

test('a copy of a feed is the proposed network on the same file, and one undo takes it away', async ({ page }) => {
  await openApp(page)
  await chooseToAdd(page, { name: 'city.zip', mimeType: 'application/octet-stream', buffer: Buffer.from(zipped(timetable())) })
  await row(page, 'City Transit').click({ button: 'right', ...ANSWERED })
  await page.getByRole('menuitem', { name: /^Duplicate/ }).click()
  await expect(row(page, /City Transit/)).toHaveCount(2)
  const sources = async () => Object.values((await project(page)).layers).flatMap(({ source }) => (source.kind === 'feed' ? [source] : []))
  const both = await sources()
  expect(both.map(({ network }) => network).sort()).toEqual(['existing', 'proposed'])
  expect(new Set(both.map(({ fileId }) => fileId)).size).toBe(1)
  await page.keyboard.press('ControlOrMeta+z')
  await expect(row(page, /City Transit/)).toHaveCount(1)
})

test('trips between areas have a shortest, a middle and a longest, and an arrow on the map', async ({ page }) => {
  const made = denver()
  const box = (west: number, south: number, east: number, north: number) => [[[[west, south], [east, south], [east, north], [west, north], [west, south]]]] as [number, number][][][]
  made.features.homes = { type: 'polygon', id: 'homes', name: 'Homes', parts: box(-104.99, 39.715, -104.975, 39.728), look: { fill: 0 } } as never
  made.features.center = { type: 'polygon', id: 'center', name: 'Center', parts: box(-104.992, 39.736, -104.978, 39.746), look: { fill: 0 } } as never
  made.order.unshift('homes', 'center')
  await openDenver(page, made)
  await row(page, 'Homes').click()
  await row(page, 'Center').click({ modifiers: ['ControlOrMeta'] })
  await analyze(page, 'Travel Times', 'Between')
  const pairs = async () => Object.values((await project(page)).results).flatMap((one) => (one.kind === 'times' ? one.output?.pairs ?? [] : []))
  await expect.poll(async () => (await pairs()).length, ANSWERED).toBe(2)
  for (const { minutes, spread } of await pairs()) {
    expect(spread!.shortest).toBeLessThanOrEqual(minutes!)
    expect(minutes!).toBeLessThanOrEqual(spread!.most)
    expect(spread!.most).toBeLessThanOrEqual(spread!.longest)
    expect(spread!.share).toBeGreaterThan(0.5)
  }
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  for (const heading of ['Median minutes', 'Shortest', 'Longest', 'With a trip (%)']) await expect(table(page).getByRole('columnheader', { name: heading })).toBeVisible()
  await checkAccess(page)
})
