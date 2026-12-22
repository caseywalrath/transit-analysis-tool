import type { Locator, Page } from '@playwright/test'
import { checkAccess, expect, test, useTheme } from './helpers.ts'

const open = async (page: Page, name = 'peaks') => {
  await page.goto('/v3/controls.html')
  const demo = page.locator('.half[data-theme="light"]').getByTestId(`schedule-${name}`)
  await demo.scrollIntoViewIfNeeded()
  return demo
}
const stored = async (demo: Locator) => JSON.parse((await demo.locator('[data-part=value]').textContent())!)
const events = async (demo: Locator) => (await demo.locator('[data-part=events]').textContent())!.split(' ').filter(Boolean)
const blocks = (demo: Locator) => demo.locator('.sch-block')
const popover = (page: Page) => page.getByRole('dialog', { name: 'Period' })

/** The screen position of a time on a demo's bar. */
const point = async (demo: Locator, minutes: number) => {
  const box = (await demo.locator('.sch-track').boundingBox())!
  return { x: box.x + ((minutes - 180) / 1440) * box.width, y: box.y + box.height / 2 }
}
const drag = async (page: Page, demo: Locator, from: number, to: number) => {
  const [start, end] = [await point(demo, from), await point(demo, to)]
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps: 5 })
}
const clickAt = async (page: Page, demo: Locator, minutes: number) => {
  const { x, y } = await point(demo, minutes)
  await page.mouse.click(x, y)
}

test('blocks are named, and narrow ones keep their frequency in a tooltip', async ({ page }) => {
  const demo = await open(page)
  await expect(blocks(demo)).toHaveCount(5)
  await expect(blocks(demo).nth(1)).toHaveAccessibleName('6:30 AM to 9:00 AM, every 10 min')
  await expect(blocks(demo).nth(2)).toHaveText('30 min')
  const first = blocks(demo).first()
  await expect(first).toHaveText('')
  await first.hover()
  await expect(page.locator('.c-tooltip')).toHaveText('5:00 AM to 6:30 AM, every 30 min')
})

test('dragging a shared edge moves both periods and shows the time', async ({ page }) => {
  const demo = await open(page)
  const edge = await point(demo, 540)
  await page.mouse.move(edge.x, edge.y)
  await expect(demo.locator('.sch-track')).toHaveCSS('cursor', 'ew-resize')
  await drag(page, demo, 540, 600)
  await expect(demo.locator('.sch-tag')).toHaveText('10:00 AM')
  await page.mouse.up()
  await expect(demo.locator('.sch-tag')).toHaveCount(0)
  const { weekday } = await stored(demo)
  expect([weekday[1].to, weekday[2].from]).toEqual([600, 600])
  const seen = await events(demo)
  expect([seen[0], seen.at(-1)]).toEqual(['start', 'end'])
  await expect(popover(page)).toHaveCount(0)
})

test('a drag stops one step short of the other end, and Escape cancels it', async ({ page }) => {
  const demo = await open(page)
  await drag(page, demo, 1110, 600)
  await page.mouse.up()
  expect((await stored(demo)).weekday[3]).toEqual({ from: 930, to: 945, everyMin: 15 })
  await drag(page, demo, 1200, 1140)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  expect((await stored(demo)).weekday[4].from).toBe(1200)
  expect((await events(demo)).at(-1)).toBe('cancel')
})

test('a block opens its popover, and the fields edit the period', async ({ page }) => {
  const demo = await open(page)
  await clickAt(page, demo, 700)
  const form = popover(page)
  const every = form.getByLabel('Every')
  await expect(every).toBeFocused()
  expect(await every.evaluate((input: HTMLInputElement) => input.value.slice(input.selectionStart!, input.selectionEnd!))).toBe('30')
  await expect(blocks(demo).nth(2)).toHaveAttribute('data-chosen', 'true')
  await page.keyboard.type('12.5')
  expect((await stored(demo)).weekday[2].everyMin).toBe(12.5)
  // From gives way to its neighbor; unreadable text goes back.
  await form.getByLabel('From').fill('10')
  await form.getByLabel('From').press('Enter')
  await expect(form.getByLabel('From')).toHaveValue('10:00 AM')
  expect((await stored(demo)).weekday[1].to).toBe(600)
  await form.getByLabel('To').fill('soon')
  await form.getByLabel('To').press('Tab')
  await expect(form.getByLabel('To')).toHaveValue('3:30 PM')
  await form.getByRole('button', { name: 'Split' }).click()
  await expect(blocks(demo)).toHaveCount(6)
  await form.getByRole('button', { name: 'Delete' }).click()
  await expect(form).toHaveCount(0)
  await expect(demo.getByRole('group', { name: 'Periods' })).toBeFocused()
  await expect(blocks(demo)).toHaveCount(5)
  const seen = await events(demo)
  expect(seen.filter((word) => word === 'start')).toHaveLength(1)
  expect(seen.filter((word) => word === 'end')).toHaveLength(1)
})

test('the popover follows an undo and closes when its period is gone', async ({ page }) => {
  const demo = await open(page)
  await clickAt(page, demo, 1155)
  await expect(popover(page)).toBeVisible()
  await expect(blocks(demo)).toHaveCount(6)
  await expect(popover(page).getByLabel('From')).toHaveValue('6:30 PM')
  await popover(page).getByLabel('To').fill('7:45p')
  await popover(page).getByLabel('To').press('Enter')
  await page.keyboard.press('Control+z')
  await expect(popover(page).getByLabel('To')).toHaveValue('8:00 PM')
  await page.keyboard.press('Control+z')
  await expect(popover(page)).toHaveCount(0)
  await expect(blocks(demo)).toHaveCount(5)
})

test('a 15-minute period can be clicked and dragged at both edges', async ({ page }) => {
  const demo = await open(page, 'short')
  await clickAt(page, demo, 727)
  await expect(popover(page).getByLabel('From')).toHaveValue('12:00 PM')
  await page.keyboard.press('Escape')
  await expect(popover(page)).toHaveCount(0)
  await expect(blocks(demo).nth(1)).toBeFocused()
  await drag(page, demo, 721, 661)
  await page.mouse.up()
  expect((await stored(demo)).weekday[1]).toEqual({ from: 660, to: 735, everyMin: 7.5 })
  await page.keyboard.press('Control+z')
  await drag(page, demo, 734, 794)
  await page.mouse.up()
  expect((await stored(demo)).weekday[1].to).toBeGreaterThanOrEqual(780)
})

test('clicking free time adds a period, with a ghost on hover', async ({ page }) => {
  const demo = await open(page, 'empty')
  await expect(blocks(demo)).toHaveCount(0)
  const middle = await point(demo, 720)
  await page.mouse.move(middle.x, middle.y)
  await expect(demo.locator('.sch-ghost')).toBeVisible()
  await page.mouse.click(middle.x, middle.y)
  await expect(popover(page).getByLabel('Every')).toBeFocused()
  expect((await stored(demo)).weekday).toEqual([{ from: 180, to: 1620, everyMin: 30 }])
  await expect(demo.getByRole('button', { name: 'Add period' })).toHaveCount(0)
})

test('Saturday without periods is stored as none, and Sunday can follow it', async ({ page }) => {
  const demo = await open(page)
  await demo.getByRole('tab', { name: 'Saturday' }).click()
  await expect(blocks(demo)).toHaveCount(0)
  await clickAt(page, demo, 720)
  await popover(page).getByRole('button', { name: 'Delete' }).click()
  expect((await stored(demo)).saturday).toBe('none')
  await demo.getByRole('button', { name: 'Add period' }).click()
  await page.keyboard.press('Escape')
  await demo.getByRole('tab', { name: 'Sunday' }).click()
  const same = demo.getByRole('switch', { name: 'Same as Saturday' })
  await same.click()
  expect((await stored(demo)).sunday).toBe('saturday')
  await expect(blocks(demo)).toBeDisabled()
  await expect(demo.getByRole('button', { name: 'Add period' })).toHaveCount(0)
  await clickAt(page, demo, 720)
  await expect(popover(page)).toHaveCount(0)
  await same.click()
  const value = await stored(demo)
  expect(value.sunday).toEqual(value.saturday)
  await demo.getByRole('tab', { name: 'Weekday' }).click()
  for (let left = 5; left; left--) {
    await blocks(demo).first().focus()
    await page.keyboard.press('Delete')
  }
  expect((await stored(demo)).weekday).toEqual([])
})

test('the menu copies to the other days and clears', async ({ page }) => {
  const demo = await open(page)
  const choose = async (name: string) => {
    await demo.getByRole('button', { name: 'Schedule actions' }).click()
    await page.getByRole('menuitem', { name }).click()
  }
  await choose('Copy to Saturday')
  expect(Object.keys(await sent(demo))).toEqual(['saturday'])
  await choose('Copy to Sunday')
  let value = await stored(demo)
  expect([value.saturday, value.sunday]).toEqual([value.weekday, value.weekday])
  await choose('Clear')
  value = await stored(demo)
  expect(value.weekday).toEqual([])
  await demo.getByRole('tab', { name: 'Saturday' }).click()
  await choose('Copy to Weekday')
  await choose('Clear')
  value = await stored(demo)
  expect([value.weekday.length, value.saturday]).toEqual([5, 'none'])
})

test('the keyboard moves between periods, moves edges, opens and removes', async ({ page }) => {
  const demo = await open(page)
  await demo.getByRole('tab', { name: 'Weekday' }).focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(blocks(demo).first()).toBeFocused()
  expect(await blocks(demo).evaluateAll((all) => all.filter((block) => (block as HTMLElement).tabIndex === 0).length)).toBe(1)
  await page.keyboard.press('ArrowRight')
  await expect(blocks(demo).nth(1)).toBeFocused()
  await page.keyboard.press('Shift+ArrowRight')
  await page.keyboard.press('Alt+ArrowLeft')
  let { weekday } = await stored(demo)
  expect([weekday[0].to, weekday[1].from, weekday[1].to, weekday[2].from]).toEqual([405, 405, 525, 525])
  expect(await events(demo)).toEqual(['change', 'change'])
  await page.keyboard.press('Enter')
  await expect(popover(page).getByLabel('Every')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(blocks(demo).nth(1)).toBeFocused()
  await page.keyboard.press('Delete')
  await expect(blocks(demo)).toHaveCount(4)
  // The longest free stretch is the night, from midnight to 3 a.m., against 90 minutes in the evening.
  await demo.getByRole('button', { name: 'Add period' }).press('Enter')
  await expect(popover(page).getByLabel('From')).toHaveValue('12:00 AM')
  weekday = (await stored(demo)).weekday
  expect(weekday.at(-1)).toEqual({ from: 1440, to: 1620, everyMin: 60 })
})

const sent = async (demo: Locator) => JSON.parse((await demo.locator('[data-part=sent]').textContent())!)

test('only a day that differs is Mixed, and only changed days are sent', async ({ page }) => {
  const demo = await open(page, 'mixed')
  const word = demo.getByText('Mixed', { exact: true })
  const copy = async (name: string) => {
    await demo.getByRole('button', { name: 'Schedule actions' }).click()
    return page.getByRole('menuitem', { name })
  }
  await expect(word).toBeVisible()
  await expect(await copy('Copy to Saturday')).toBeDisabled()
  await page.keyboard.press('Escape')
  await demo.getByRole('tab', { name: 'Saturday' }).click()
  await expect(word).toHaveCount(0)
  await (await copy('Copy to Sunday')).click()
  expect(await sent(demo)).toEqual({ sunday: 'none' })
  await page.keyboard.press('Control+z')
  await demo.getByRole('tab', { name: 'Sunday' }).click()
  await expect(word).toBeVisible()
  const same = demo.getByRole('switch', { name: 'Same as Saturday' })
  await expect(same).not.toBeChecked()
  await same.click()
  expect(await sent(demo)).toEqual({ sunday: 'saturday' })
  await expect(word).toHaveCount(0)
  await demo.getByRole('tab', { name: 'Weekday' }).click()
  await clickAt(page, demo, 720)
  await expect(popover(page)).toBeVisible()
  expect(await sent(demo)).toEqual({ weekday: [{ from: 180, to: 1620, everyMin: 30 }] })
})

test('a Sunday that follows differing Saturdays is Mixed until switched off', async ({ page }) => {
  const demo = await open(page, 'follows')
  await demo.getByRole('tab', { name: 'Sunday' }).click()
  await expect(demo.getByText('Mixed', { exact: true })).toBeVisible()
  await expect(demo.getByRole('button', { name: 'Add period' })).toHaveCount(0)
  await clickAt(page, demo, 720)
  await expect(popover(page)).toHaveCount(0)
  await demo.getByRole('switch', { name: 'Same as Saturday' }).click()
  expect(await sent(demo)).toEqual({ sunday: 'none' })
})

test.describe('touch', () => {
  test.use({ hasTouch: true })
  test('a drag moves an edge without scrolling the page', async ({ page }) => {
    const demo = await open(page)
    const [start, end] = [await point(demo, 540), await point(demo, 660)]
    const scroll = () => page.evaluate(() => [scrollX, scrollY])
    const before = await scroll()
    const client = await page.context().newCDPSession(page)
    const touch = (type: string, at?: { x: number; y: number }) => client.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: at ? [at] : [] })
    await touch('touchStart', start)
    for (const share of [0.25, 0.5, 0.75, 1]) await touch('touchMove', { x: start.x + share * (end.x - start.x), y: start.y + share * 20 })
    await touch('touchEnd')
    await expect.poll(async () => (await stored(demo)).weekday[1].to).toBe(660)
    expect(await scroll()).toEqual(before)
  })
})

for (const theme of ['light', 'dark'] as const) {
  test(`the schedule passes accessibility, ${theme}`, async ({ page }) => {
    await useTheme(page, theme)
    await page.goto('/v3/controls.html')
    const half = page.locator(`.half[data-theme="${theme}"]`)
    await checkAccess(page)
    await half.getByTestId('schedule-peaks').locator('.sch-block').nth(1).press('Enter')
    await expect(popover(page)).toBeVisible()
    await checkAccess(page)
  })
}
