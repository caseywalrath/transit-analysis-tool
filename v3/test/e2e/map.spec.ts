import type { Page } from '@playwright/test'
import type { Map as LibreMap } from 'maplibre-gl'
import type * as Session from '../../src/session.ts'
import type { LngLat } from '../../src/project/types.ts'
import { sampleProject } from '../fixtures/sample.ts'
import { expect, openApp, test } from './helpers.ts'

declare global {
  interface Window { session: typeof Session; map: LibreMap }
}

const openSample = async (page: Page) => {
  await openApp(page)
  await page.evaluate((project) => window.session.openNew(project), sampleProject())
  await expect(page.getByRole('treeitem', { name: '15 Colfax' })).toBeVisible()
  await drawn(page)
}
/** Waits until the map has drawn everything it was sent. */
const drawn = (page: Page) => page.waitForFunction(() => window.map?.getLayer('handle') && window.map.loaded() && !window.map.isMoving())
/** Where a place is in the window. */
const at = (page: Page, place: LngLat) =>
  page.evaluate(([lng, lat]) => {
    const { left, top } = window.map.getContainer().getBoundingClientRect()
    const { x, y } = window.map.project([lng, lat])
    return { x: left + x, y: top + y }
  }, place)
const click = async (page: Page, place: LngLat, options?: Parameters<Page['mouse']['click']>[2] & { modifier?: string }) => {
  await drawn(page)
  const { x, y } = await at(page, place)
  if (options?.modifier) await page.keyboard.down(options.modifier)
  await page.mouse.click(x, y, options)
  if (options?.modifier) await page.keyboard.up(options.modifier)
}
const chosen = (page: Page) => page.locator('[role="treeitem"][aria-selected="true"]').evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')))
const name = (page: Page) => page.getByRole('complementary', { name: 'Details' }).getByRole('textbox', { name: 'Name' })

const CROSSING: LngLat = [-104.9875, 39.7402]

test('clicking the map selects in the list, and the same spot again goes to what is under it', async ({ page }) => {
  await openSample(page)
  await click(page, [-105.0002, 39.7527])
  await expect.poll(() => chosen(page)).toEqual(['Union Station'])
  await click(page, CROSSING)
  await expect(name(page)).toHaveValue('Colfax & Broadway')
  // The details opened over nothing that was clicked, so the map stayed where it was.
  await page.waitForTimeout(600)
  await click(page, CROSSING)
  await expect.poll(() => chosen(page)).toEqual(['15 Colfax'])
  await page.waitForTimeout(600)
  await click(page, CROSSING)
  await expect.poll(() => chosen(page)).toEqual(['0 Broadway'])
  await click(page, [-104.9950, 39.7200])
  await expect.poll(() => chosen(page)).toEqual([])
})

test('Shift adds to the selection, and a right click opens the menu for what is there', async ({ page }) => {
  await openSample(page)
  await click(page, [-105.0002, 39.7527])
  await click(page, [-104.9700, 39.7250], { modifier: 'Shift' })
  await expect.poll(() => chosen(page)).toEqual(['Union Station', 'Vacant lot'])
  await click(page, [-105.0060, 39.7550], { button: 'right' })
  await expect.poll(() => chosen(page)).toEqual(['Downtown'])
  await page.getByRole('menuitem', { name: 'Hide' }).click()
  await expect.poll(() => page.evaluate(() => window.map.queryRenderedFeatures({ layers: ['polygon-fill'] }).length)).toBe(0)
})

test('hovering lights the row, and hovering a row lights the map', async ({ page }) => {
  await openSample(page)
  await drawn(page)
  const { x, y } = await at(page, [-105.0002, 39.7527])
  await page.mouse.move(x, y)
  await expect(page.getByRole('treeitem', { name: 'Union Station' })).toHaveClass(/row-hover/)
  await page.getByRole('treeitem', { name: '0 Broadway' }).hover()
  await expect.poll(() => page.evaluate(() => window.map.queryRenderedFeatures({ layers: ['glow-line'] })[0]?.properties.owner)).toBe('r0')
})

test('the map glides when the details would cover what was clicked', async ({ page }) => {
  await openSample(page)
  await drawn(page)
  await page.evaluate(() => window.map.jumpTo({ center: [-105.0, 39.7402] }))
  const place: LngLat = [-104.9598, 39.7402]
  const before = await at(page, place)
  await click(page, place)
  await expect(name(page)).toBeVisible()
  await expect.poll(async () => (await at(page, place)).x).toBeLessThan(before.x - 50)
  const box = (await page.getByRole('complementary', { name: 'Details' }).boundingBox())!
  expect((await at(page, place)).x).toBeLessThan(box.x)
})

test('each project keeps its own place, and base maps change with the theme or by choice', async ({ page }) => {
  await openSample(page)
  await page.evaluate(() => window.map.jumpTo({ center: [-105.2, 39.9], zoom: 12 }))
  await page.reload()
  await drawn(page)
  expect(await page.evaluate(() => [window.map.getCenter().lng, window.map.getZoom()])).toEqual([-105.2, 12])
  const tiles = () => page.evaluate(() => (window.map.getStyle().sources.base as { tiles: string[] }).tiles[0])
  expect(await tiles()).toContain('light_all')
  await page.getByRole('button', { name: 'Dark theme' }).click()
  await expect.poll(tiles).toContain('dark_all')
  await page.getByRole('button', { name: 'Base map' }).click()
  await page.getByRole('menuitemcheckbox', { name: 'Streets' }).click()
  await expect.poll(tiles).toContain('voyager')
})
