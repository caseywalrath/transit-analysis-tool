// Choosing on the map: a whole result, one of its hexagons, or those in a box. Also which legends show, and text that goes with the map.
import type { Page } from '@playwright/test'
import { analyze, expect, openDenver, test } from './helpers.ts'

const details = (page: Page) => page.getByRole('complementary', { name: 'Details' })
const legend = (page: Page) => page.getByRole('region', { name: 'Legend' })
const row = (page: Page, name: string) => page.getByRole('treeitem', { name, exact: true })
const summary = (page: Page, name: string | RegExp) => details(page).getByRole('region', { name })
const ANSWERED = { timeout: 30_000 }
const CENTER = { x: 640, y: 400 }

test('a click selects a result, the next one a hexagon, and a box those inside it', async ({ page }) => {
  await openDenver(page)
  await analyze(page, 'Market Analysis')
  await expect(summary(page, 'All hexagons')).toBeVisible(ANSWERED)
  // Away from what is drawn, so that every click lands on the result.
  await page.evaluate(() => window.session.store.edit('Hide', (draft) => { for (const item of [...Object.values(draft.features), ...Object.values(draft.transitRoutes)]) if (!('type' in item) || item.type !== 'polygon') item.hidden = true }))
  await details(page).getByRole('button', { name: 'Close' }).click()
  const click = (dx = 0) => page.mouse.click(CENTER.x + dx, CENTER.y)
  await click()
  await expect(summary(page, 'All hexagons')).toBeVisible()
  await click()
  await expect(summary(page, /^Hexagon \d+$/)).toBeVisible()
  await click(140)
  await expect(summary(page, /^Hexagon \d+$/)).toBeVisible()
  await click(140)
  await expect(summary(page, 'All hexagons')).toBeVisible()
  await click()
  await expect(summary(page, /^Hexagon \d+$/)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(summary(page, 'All hexagons')).toBeVisible()

  const drag = async (by: number) => {
    await page.mouse.move(CENTER.x - 100, CENTER.y - 100)
    await page.mouse.down()
    await page.mouse.move(CENTER.x + by, CENTER.y + by, { steps: 4 })
    await page.mouse.up()
  }
  // The choice shows after a click on Select, until it is made or a click lands elsewhere.
  const choice = page.getByRole('radiogroup', { name: 'Select with' })
  await expect(choice).toHaveCount(0)
  const tool = page.getByRole('button', { name: 'Select', exact: true })
  await tool.click()
  await expect(choice).toBeVisible()
  await tool.click()
  await expect(choice).toHaveCount(0)
  await tool.click()
  await legend(page).getByRole('heading', { level: 2 }).click()
  await expect(choice).toHaveCount(0)
  await tool.click()
  await page.getByRole('radio', { name: 'Box' }).click()
  await expect(choice).toHaveCount(0)
  await drag(100)
  await expect(summary(page, /^\d+ hexagons$/)).toBeVisible()
  const count = async () => parseInt(await details(page).getByRole('heading', { name: /hexagons$/ }).innerText())
  const some = await count()
  await drag(0)
  await expect.poll(count).toBeLessThan(some)
  // Without anything selected, a box still picks drawings.
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(details(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await tool.click()
  await expect(page.getByRole('radio', { name: 'Pointer' })).toBeChecked()
})

test('the selected result lies over the others, which fade while it is selected', async ({ page }) => {
  await openDenver(page)
  await analyze(page, 'Transit Coverage')
  await expect(details(page).locator('.answer')).toBeVisible(ANSWERED)
  await analyze(page, 'Market Analysis')
  await expect(summary(page, 'All hexagons')).toBeVisible(ANSWERED)
  const top = () => page.evaluate(() => {
    const ids = Object.values(window.session.store.get().results).map(({ id, kind }) => [id, kind])
    const [order, opacity] = [window.map.getLayoutProperty('result-fill', 'fill-sort-key'), window.map.getPaintProperty('result-fill', 'fill-opacity')].map((one) => JSON.stringify(one))
    return ids.filter(([id]) => order!.includes(id!)).map(([id, kind]) => `${kind}${opacity!.includes(id!) ? ', others faded' : ''}`)
  })
  await expect.poll(top).toEqual(['demand, others faded'])
  await row(page, 'Transit Coverage').click()
  await expect.poll(top).toEqual(['coverage, others faded'])
  await page.keyboard.press('Escape')
  // It stays on top with its legend.
  await expect.poll(top).toEqual(['coverage'])
})

test('the legend is that of what was selected last, and of those kept open', async ({ page }) => {
  await openDenver(page)
  await analyze(page, 'Transit Coverage')
  await expect(details(page).locator('.answer')).toBeVisible(ANSWERED)
  await analyze(page, 'Market Analysis')
  await expect(summary(page, 'All hexagons')).toBeVisible(ANSWERED)
  const titles = legend(page).getByRole('heading', { level: 2 })
  await expect(titles).toHaveText([/Market Analysis/])
  await row(page, 'Transit Coverage').click()
  await expect(titles).toHaveText([/Transit Coverage/])
  // One that is on the map has nothing to open.
  await row(page, 'Transit Coverage').click({ button: 'right' })
  await expect(page.getByRole('menuitem', { name: 'Open legend' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  // The menu of another leaves the legends as they are, and opens its own beside them.
  await row(page, 'Market Analysis').click({ button: 'right' })
  await expect(titles).toHaveText([/Transit Coverage/])
  await page.getByRole('menuitem', { name: 'Open legend' }).click()
  await expect(titles).toHaveCount(2)
  await row(page, 'Transit Coverage').click()
  await expect(titles).toHaveCount(2)
  await legend(page).getByRole('button', { name: /Close legend of .*Transit Coverage/ }).click()
  await expect(titles).toHaveText([/Market Analysis/])
  await legend(page).getByRole('button', { name: /Close legend of .*Market Analysis/ }).click()
  await expect(legend(page)).toHaveCount(0)
})

test('a double click on a row goes there, and text can go with the map', async ({ page }) => {
  await openDenver(page)
  await page.keyboard.press('t')
  await page.mouse.click(CENTER.x, CENTER.y)
  await page.keyboard.press('v')
  await details(page).getByRole('switch', { name: 'Scale with map' }).click()
  const frame = page.locator('.text-frame')
  const width = async () => (await frame.boundingBox())!.width - 12
  const before = await width()
  await page.evaluate(() => { window.map.jumpTo({ zoom: window.map.getZoom() - 1 }) })
  await expect.poll(async () => Math.abs((await width()) / before - 0.5) < 0.05).toBe(true)
  await details(page).getByRole('switch', { name: 'Scale with map' }).click()
  await expect.poll(async () => Math.abs((await width()) / before - 1) < 0.05).toBe(true)

  await page.evaluate(() => { window.map.jumpTo({ center: [-100, 41], zoom: 6 }) })
  const area = page.getByRole('tree').getByRole('treeitem').filter({ hasText: 'East Denver study area' }).first()
  await area.dblclick()
  await expect.poll(() => page.evaluate(() => window.map.getZoom())).toBeGreaterThan(9)
  await expect(page.getByRole('tree').getByRole('textbox')).toHaveCount(0)
})
