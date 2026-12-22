import type { Page } from '@playwright/test'
import { checkAccess, expect, test } from './helpers.ts'

const shots = '/tmp/claude-0/s/058436752119/scratchpad/shots'

const open = async (page: Page) => {
  await page.goto('/v3/controls.html')
  const half = page.locator('.half[data-theme="light"]')
  const table = half.getByRole('grid', { name: 'Transit routes' })
  const rows = table.locator('.c-table-body [role="row"]')
  return {
    half,
    table,
    rows,
    calls: half.getByTestId('calls'),
    active: table.locator('[data-active]'),
    cell: (row: number, column: number) => rows.nth(row).getByRole('gridcell').nth(column),
    header: (name: string) => table.getByRole('columnheader', { name }),
    names: () => table.locator('.c-table-body [role="gridcell"][aria-colindex="1"]').allTextContents(),
  }
}

test('the keyboard moves, edits, commits and cancels', async ({ page }) => {
  const { table, active, cell, calls, rows } = await open(page)
  await table.focus()
  await expect(active).toHaveText('Route 2')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(active).toHaveText('13.5')
  await page.keyboard.press('Home')
  await expect(active).toHaveText('Route 10')
  await page.keyboard.press('End')
  await expect(active).toHaveText('2,469.00')
  await page.keyboard.press('Control+End')
  await expect(active).toHaveText('6,172.50')
  await page.keyboard.press('Control+Home')
  await expect(active).toHaveText('Route 2')
  await page.keyboard.press('PageDown')
  await expect(active).toHaveText('Route 15L')
  await page.keyboard.press('PageUp')

  await page.keyboard.press('Space')
  await expect(rows.nth(0)).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Space')
  await expect(rows.nth(0)).toHaveAttribute('aria-selected', 'false')

  await page.keyboard.type('Ten')
  await page.keyboard.press('Enter')
  await expect(cell(0, 0)).toHaveText('Ten')
  await expect(active).toHaveText('Route 10')
  await page.keyboard.press('F2')
  await page.keyboard.type('x')
  await page.keyboard.press('Escape')
  await expect(active).toHaveText('Route 10')
  await expect(table).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(active).toHaveText('Bus')
  await expect(calls).toHaveText('name:r0')

  await page.keyboard.press('ArrowRight')
  await page.keyboard.type('99')
  await page.keyboard.press('Enter')
  const editor = table.getByRole('textbox', { name: 'Speed' })
  await expect(editor).toHaveAttribute('aria-invalid', 'true')
  await editor.fill('22')
  await page.keyboard.press('Tab')
  await expect(cell(1, 2)).toHaveText('22.0')
  await expect(active).toHaveText('2,469.00')
  await expect(table).toBeFocused()
  // One tab stop: the next Tab leaves the grid.
  await page.keyboard.press('Tab')
  await expect(table).not.toBeFocused()
})

test('Escape reaches the page only when not editing', async ({ page }) => {
  const { table } = await open(page)
  await page.evaluate(() => addEventListener('keydown', (event) => event.key === 'Escape' && document.body.setAttribute('data-escaped', '')))
  await table.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(page.locator('body')).not.toHaveAttribute('data-escaped', '')
  await page.keyboard.press('Escape')
  await expect(page.locator('body')).toHaveAttribute('data-escaped', '')
})

test('one edit covers every selected row', async ({ page }) => {
  const { cell, calls, table, rows } = await open(page)
  await cell(0, 0).click()
  await cell(2, 0).click({ modifiers: ['Shift'] })
  await expect(table.locator('[aria-selected="true"]')).toHaveCount(3)
  await cell(1, 0).click({ modifiers: ['ControlOrMeta'] })
  await expect(rows.nth(1)).toHaveAttribute('aria-selected', 'false')
  await cell(2, 2).dblclick()
  await table.getByRole('textbox', { name: 'Speed' }).fill('33')
  await cell(3, 3).click()
  await expect(calls).toHaveText('speed:r0,r2')
  await expect(cell(0, 2)).toHaveText('33.0')
  await expect(cell(2, 2)).toHaveText('33.0')
  await expect(cell(1, 2)).toHaveText('13.5')
})

test('a choice is edited from a list', async ({ page }) => {
  const { cell, calls, table } = await open(page)
  await cell(0, 1).dblclick()
  await table.getByRole('combobox', { name: 'Mode' }).selectOption('rail')
  await page.keyboard.press('Enter')
  await expect(cell(0, 1)).toHaveText('Rail')
  await expect(calls).toHaveText('mode:r0')
})

test('a header sorts up, down, then back, and a row holds still while edited', async ({ page }) => {
  const { header, names, cell, table, active } = await open(page)
  const before = await names()
  await header('Name').click()
  await expect(header('Name')).toHaveAttribute('aria-sort', 'ascending')
  expect((await names()).slice(1)).toEqual(['Route 1', 'Route 2', 'Route 10', 'Route 15L'])
  await header('Name').click()
  await expect(header('Name')).toHaveAttribute('aria-sort', 'descending')
  expect((await names()).slice(0, 4)).toEqual(['Route 15L', 'Route 10', 'Route 2', 'Route 1'])
  await header('Name').click()
  await expect(header('Name')).toHaveAttribute('aria-sort', 'none')
  expect(await names()).toEqual(before)

  await table.focus()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect(header('Name')).toHaveAttribute('aria-sort', 'ascending')
  const sorted = await names()
  await cell(1, 0).dblclick()
  await table.getByRole('textbox', { name: 'Name' }).fill('Zed')
  await expect(cell(2, 0)).toHaveText(sorted[2]!)
  await expect(table.getByRole('textbox', { name: 'Name' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(active).toHaveText(sorted[2]!)
  expect((await names()).at(-1)).toBe('Zed')
})

test('rows copy with a header and paste back', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const { cell, calls, table } = await open(page)
  const read = () => page.evaluate(() => navigator.clipboard.readText())

  await cell(0, 0).click()
  await cell(1, 0).click({ modifiers: ['Shift'] })
  await page.keyboard.press('ControlOrMeta+c')
  expect(await read()).toBe('Name\tMode\tSpeed\tCost\nRoute 2\tbus\t12.5\t1234.5\nRoute 10\tbus\t13.5\t2469')
  await cell(3, 0).click()
  await page.keyboard.press('ControlOrMeta+v')
  await expect(cell(3, 0)).toHaveText('Route 2')
  await expect(cell(4, 0)).toHaveText('Route 10')
  await expect(cell(3, 1)).toHaveText('Bus')
  await expect(cell(3, 2)).toHaveText('12.5')
  await expect(calls).toHaveText('paste:5')

  await cell(0, 2).click()
  await page.keyboard.press('Space')
  await page.keyboard.press('ControlOrMeta+c')
  expect(await read()).toBe('12.5')
  await cell(1, 2).click()
  await cell(2, 2).click({ modifiers: ['Shift'] })
  await page.keyboard.press('ControlOrMeta+v')
  await expect(cell(1, 2)).toHaveText('12.5')
  await expect(cell(2, 2)).toHaveText('12.5')
  await expect(table).toBeFocused()
})

test('a right-click selects the row and opens its menu', async ({ page }) => {
  const { cell, rows, half } = await open(page)
  await cell(1, 0).click({ button: 'right' })
  await expect(rows.nth(1)).toHaveAttribute('aria-selected', 'true')
  await expect(half.getByRole('menu', { name: 'Row' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Shift+F10')
  await expect(half.getByRole('menu', { name: 'Row' })).toBeVisible()
})

test('a column resizes by its edge and fits on double-click', async ({ page }) => {
  const { header } = await open(page)
  const column = header('Name')
  await column.scrollIntoViewIfNeeded()
  const width = async () => (await column.boundingBox())!.width
  const edge = column.locator('.c-table-resize')
  const box = (await edge.boundingBox())!
  await page.mouse.move(box.x + 3, box.y + 10)
  await page.mouse.down()
  await page.mouse.move(box.x - 37, box.y + 10)
  await page.mouse.up()
  await expect.poll(width).toBe(100)
  await edge.dblclick()
  await expect.poll(width).toBeGreaterThan(300)
  await expect(column).toHaveAttribute('aria-sort', 'none')
})

test('50,000 rows keep only those in view in the page', async ({ page }) => {
  const { half, table, rows, active } = await open(page)
  await half.getByRole('switch', { name: '50,000 rows' }).click()
  await expect(table).toHaveAttribute('aria-rowcount', '50001')
  expect(await rows.count()).toBeLessThan(100)
  await table.evaluate((element) => (element.scrollTop = 700_000))
  await expect(table.getByText('Route 25001', { exact: true })).toBeVisible()
  expect(await rows.count()).toBeLessThan(100)
  await table.focus()
  await page.keyboard.press('Control+End')
  await expect(active).toHaveText('49,999.00')
  await expect(active).toBeInViewport()
  await expect(table.locator('[aria-rowindex="50001"]')).toHaveCount(1)
  await page.keyboard.press('Control+Home')
  await expect(active).toHaveText('Route 1')
  await expect(active).toBeInViewport()

  // An open editor stays in the page when scrolled far away.
  await page.keyboard.type('Kept')
  await table.evaluate((element) => (element.scrollTop = 700_000))
  await expect(table.getByText('Route 25001', { exact: true })).toBeVisible()
  await expect(table.getByRole('textbox', { name: 'Name' })).toHaveValue('Kept')
})

test('an edit is dropped when its row goes', async ({ page }) => {
  const { half, cell, calls, table } = await open(page)
  await cell(0, 0).dblclick()
  await page.keyboard.type('Gone')
  // Clicked from script, so focus stays in the editor while the rows are replaced.
  await half.getByRole('switch', { name: '50,000 rows' }).evaluate((element: HTMLElement) => element.click())
  await expect(table).toHaveAttribute('aria-rowcount', '50001')
  await expect(table.getByRole('textbox')).toHaveCount(0)
  await expect(table).toBeFocused()
  await expect(calls).toHaveText('')
})

test('the table passes accessibility, and screenshots', async ({ page }) => {
  await open(page)
  for (const theme of ['light', 'dark']) {
    const half = page.locator(`.half[data-theme="${theme}"]`)
    const table = half.getByRole('grid')
    const rows = table.locator('.c-table-body [role="row"]')
    await table.getByRole('columnheader', { name: 'Name' }).click()
    await rows.nth(1).getByRole('gridcell').nth(2).click()
    await rows.nth(3).getByRole('gridcell').nth(1).hover()
    const section = half.locator('.column', { has: page.getByRole('grid') })
    await section.screenshot({ path: `${shots}/table-${theme}.png` })
    await rows.nth(2).getByRole('gridcell').nth(2).dblclick()
    await section.screenshot({ path: `${shots}/table-${theme}-editing.png` })
    await checkAccess(page)
    await page.keyboard.press('Escape')
    await table.evaluate((element) => (element.scrollLeft = element.scrollWidth))
    await section.screenshot({ path: `${shots}/table-${theme}-scrolled.png` })
  }
})
