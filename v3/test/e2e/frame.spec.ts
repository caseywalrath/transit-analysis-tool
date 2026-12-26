import type { Page } from '@playwright/test'
import type * as Session from '../../src/session.ts'
import { sampleProject } from '../fixtures/sample.ts'
import { checkAccess, expect, openApp, stub, test, useTheme } from './helpers.ts'

declare global {
  interface Window { session: typeof Session }
}

const SHOTS = '/tmp/claude-0/s/058436752119/scratchpad/shots'

const openSample = async (page: Page) => {
  await openApp(page)
  await page.evaluate((project) => window.session.openNew(project), sampleProject())
  await expect(item(page, '15 Colfax')).toBeVisible()
}
const item = (page: Page, name: string) => page.getByRole('treeitem', { name, exact: true })
const row = item
const details = (page: Page) => page.getByRole('complementary', { name: 'Details' })
const project = (page: Page) => page.evaluate(() => window.session.store.get())
const names = (page: Page) => page.getByRole('treeitem').evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')))
const selected = (page: Page) => page.locator('[role="treeitem"][aria-selected="true"]').evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')))
const placeResults = {
  json: [
    { name: 'Union Station', lat: '39.7527', lon: '-105.0002', type: 'station', display_name: 'Union Station, Denver', address: { city: 'Denver', state: 'Colorado', country_code: 'us' } },
    { name: 'Union Station', lat: '38.8973', lon: '-77.0063', type: 'station', display_name: 'Union Station, Washington', address: { city: 'Washington', state: 'District of Columbia', country_code: 'us' } },
  ],
}

async function drag(page: Page, from: string, to: string, share: number) {
  const start = (await row(page, from).boundingBox())!
  const end = (await row(page, to).boundingBox())!
  await page.mouse.move(start.x + 80, start.y + start.height / 2)
  await page.mouse.down()
  await page.mouse.move(end.x + 90, end.y + end.height * share, { steps: 5 })
  await page.mouse.up()
}

test('selecting from the list, one and several', async ({ page }) => {
  await openSample(page)
  await expect(details(page)).toHaveCount(0)
  await row(page, '15 Colfax').click()
  await expect(details(page).getByRole('textbox', { name: 'Number' })).toHaveValue('15')
  await row(page, '0 Broadway').click({ modifiers: ['Control'] })
  await expect(details(page).getByRole('heading', { name: '2 selected' })).toBeVisible()
  await row(page, 'Civic Center').click()
  await row(page, 'Union Station').click({ modifiers: ['Shift'] })
  expect(await selected(page)).toEqual(['Civic Center', 'Union Station'])
  await row(page, 'Ideas').click()
  expect(await selected(page)).toEqual(['Ideas', 'Vacant lot', 'Cherry Creek Trail'])
  await page.keyboard.press('Escape')
  await expect(details(page)).toHaveCount(0)
  await page.keyboard.press('Control+a')
  await expect(details(page).getByRole('heading', { name: '7 selected' })).toBeVisible()
})

test('rename in place and undo', async ({ page }) => {
  await openSample(page)
  await row(page, 'Downtown').click()
  await page.keyboard.press('F2')
  const field = page.getByRole('tree').getByRole('textbox', { name: 'Name' })
  await field.fill('Core')
  await field.press('Enter')
  await expect(item(page, 'Core')).toBeFocused()
  await page.getByRole('button', { name: 'Undo rename' }).click()
  await expect(item(page, 'Downtown')).toBeVisible()
  await page.keyboard.press('Control+Shift+z')
  await expect(item(page, 'Core')).toBeVisible()
  // Escape and an empty name keep the old one.
  await item(page, 'Core').focus()
  await page.keyboard.press('F2')
  await field.fill('Nothing')
  await field.press('Escape')
  await expect(item(page, 'Core')).toBeVisible()
  await page.keyboard.press('F2')
  await field.fill('')
  await field.press('Enter')
  await expect(item(page, 'Core')).toBeVisible()
  // A thing that undo removes takes its rename with it.
  await row(page, 'Core').click()
  await page.keyboard.press('F2')
  await page.evaluate(() => window.session.store.edit('Delete', (draft) => {
    delete draft.features.downtown
    draft.order = draft.order.filter((id) => id !== 'downtown')
  }))
  await expect(field).toHaveCount(0)
  await expect(details(page)).toHaveCount(0)
})

test('drag into a group and out, and move by keyboard', async ({ page }) => {
  await openSample(page)
  await drag(page, 'Union Station', 'Ideas', 0.5)
  await expect.poll(async () => (await project(page)).features.site!.groupId).toBe('ideas')
  await expect(page.getByRole('button', { name: 'Undo move' })).toBeEnabled()
  await drag(page, 'Union Station', 'Civic Center', 0.2)
  await expect.poll(async () => (await project(page)).features.site!.groupId).toBeUndefined()
  expect((await names(page)).slice(2, 4)).toEqual(['Union Station', 'Civic Center'])

  await item(page, 'Union Station').focus()
  await page.keyboard.press('Alt+ArrowDown')
  await expect.poll(async () => (await names(page)).slice(2, 4)).toEqual(['Civic Center', 'Union Station'])
  await expect(item(page, 'Union Station')).toBeFocused()

  // Escape cancels a drag.
  const start = (await row(page, 'Downtown').boundingBox())!
  await page.mouse.move(start.x + 80, start.y + 15)
  await page.mouse.down()
  await page.mouse.move(start.x + 80, start.y - 120, { steps: 5 })
  await expect(page.locator('.drop-line')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(page.locator('.drop-line')).toHaveCount(0)
  expect((await names(page)).at(-1)).toBe('Downtown')
})

test('the tree works by keyboard, and folding is remembered', async ({ page }) => {
  await openSample(page)
  await item(page, '15 Colfax').focus()
  await page.keyboard.press('ArrowDown')
  await expect(item(page, '0 Broadway')).toBeFocused()
  await page.keyboard.press('Space')
  await expect(item(page, '0 Broadway')).toHaveAttribute('aria-selected', 'true')
  await item(page, 'Ideas').focus()
  await page.keyboard.press('ArrowLeft')
  await expect(item(page, 'Ideas')).toHaveAttribute('aria-expanded', 'false')
  await expect(item(page, 'Vacant lot')).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem(`mat3:folded:${window.session.store.get().id}`))).toBe('["ideas"]')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(item(page, 'Vacant lot')).toBeFocused()
  await page.keyboard.press('Enter')
  expect(await selected(page)).toEqual(['Vacant lot'])
  await expect(page.locator('[role="treeitem"][tabindex="0"]')).toHaveCount(1)
})

test('hide, group, delete and undo', async ({ page }) => {
  await openSample(page)
  await row(page, 'Union Station').click()
  await page.keyboard.press('h')
  await expect.poll(async () => (await project(page)).features.site!.hidden).toBe(true)
  await page.getByRole('button', { name: 'Show Union Station' }).click()
  await expect.poll(async () => (await project(page)).features.site!.hidden).toBeUndefined()

  await row(page, 'Downtown').click({ modifiers: ['Control'] })
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Group' }).click()
  const field = page.getByRole('tree').getByRole('textbox', { name: 'Name' })
  await field.fill('Center')
  await field.press('Enter')
  await expect(item(page, 'Center')).toHaveAttribute('aria-expanded', 'true')
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Ungroup' }).click()
  await expect(item(page, 'Center')).toHaveCount(0)

  await row(page, 'Union Station').click()
  await page.keyboard.press('Delete')
  await expect(item(page, 'Union Station')).toHaveCount(0)
  await expect(details(page)).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(item(page, 'Union Station')).toBeVisible()
})

test('details edit one thing or several', async ({ page }) => {
  await openSample(page)
  await row(page, '15 Colfax').click()
  const number = details(page).getByRole('textbox', { name: 'Number' })
  await number.fill('')
  await number.pressSequentially('15L')
  await number.press('Enter')
  await expect.poll(async () => (await project(page)).transitRoutes.r15!.number).toBe('15L')
  await page.getByRole('button', { name: 'Undo set number' }).click()
  await expect(number).toHaveValue('15')

  await details(page).getByRole('combobox', { name: 'Mode' }).selectOption('brt')
  await row(page, '0 Broadway').click({ modifiers: ['Control'] })
  const mode = details(page).getByRole('combobox', { name: 'Mode' })
  await expect(mode).toHaveValue('')
  await expect(details(page).getByText('Mixed').first()).toBeAttached()
  await mode.selectOption('ferry')
  await details(page).getByRole('radio', { name: 'Green' }).click()
  const routes = (await project(page)).transitRoutes
  expect([routes.r15!.mode, routes.r0!.mode, routes.r15!.color, routes.r0!.color]).toEqual(['ferry', 'ferry', '#008766', '#008766'])

  await row(page, 'Vacant lot').click()
  await details(page).getByRole('radio', { name: 'Stop' }).click()
  await details(page).getByRole('textbox', { name: 'Stop code' }).fill('901')
  await expect.poll(async () => (await project(page)).features['note-point']).toMatchObject({ role: 'stop', stopCode: '901' })

  await details(page).getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Add notes' }).click()
  const notes = details(page).getByRole('textbox', { name: 'Notes' })
  await expect(notes).toBeFocused()
  await notes.fill('Ask the owner')
  await expect.poll(async () => (await project(page)).features['note-point']!.notes).toBe('Ask the owner')

  // A stop of a transit route has no row, so it is reached by search; its routes lead back.
  await page.getByRole('textbox', { name: 'Search' }).fill('York')
  await page.getByRole('button', { name: /Colfax & York/ }).click()
  await details(page).getByRole('button', { name: /Colfax$/ }).click()
  await expect(details(page).getByRole('textbox', { name: 'Number' })).toHaveValue('15')
})

test('one spell of typing is one undo step, and there is one study area', async ({ page }) => {
  await openSample(page)
  await row(page, 'Civic Center').click()
  const name = details(page).getByRole('textbox', { name: 'Name' })
  await name.fill('')
  await name.pressSequentially('City hall')
  await name.press('Enter')
  await expect(item(page, 'City hall')).toBeVisible()
  await page.getByRole('button', { name: 'Undo rename' }).click()
  await expect(item(page, 'Civic Center')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled()

  // Its census figures are fetched ahead.
  await stub(page, '/acs/acs5', { json: [[]] })
  await row(page, 'Downtown').click()
  const study = details(page).getByRole('switch', { name: 'Study area' })
  await study.click()
  await expect(study).toBeChecked()
  expect((await project(page)).study.areaId).toBe('downtown')
  await study.click()
  expect((await project(page)).study.areaId).toBeNull()
})

test('switching, making and deleting projects', async ({ page }) => {
  await openSample(page)
  await row(page, 'Ideas').locator('[data-fold]').click()
  await page.getByRole('button', { name: 'Colfax study' }).click()
  const menu = page.getByRole('dialog', { name: 'Project' })
  await menu.getByRole('textbox', { name: 'Name' }).fill('Colfax plan')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Untitled')
  await expect(page.getByRole('treeitem')).toHaveCount(0)
  await expect(menu).toHaveCount(0)
  await page.getByRole('button', { name: 'Untitled' }).click()
  await menu.getByRole('button', { name: 'Colfax plan', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Colfax plan')
  await expect(item(page, 'Ideas')).toHaveAttribute('aria-expanded', 'false')

  await page.evaluate(() => window.session.store.edit('Rename', (draft) => { draft.name = 'Kept' }))
  await page.evaluate(async () => {
    await window.session.autosave.flush()
    await window.session.openNew()
    window.session.store.edit('Rename', (draft) => { draft.name = 'Spare' })
    await window.session.autosave.flush()
  })
  await expect(menu).toHaveCount(0)
  await page.getByRole('button', { name: 'Spare' }).click()
  await menu.getByRole('button', { name: 'More for Kept' }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByRole('dialog', { name: 'Delete Kept?' }).getByRole('button', { name: 'Delete' }).click()
  await expect(menu.getByRole('button', { name: 'Kept', exact: true })).toHaveCount(0)
  await expect(menu).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
})

test('search finds things, places and coordinates', async ({ page }) => {
  await stub(page, 'nominatim.openstreetmap.org', placeResults)
  await openSample(page)
  const search = page.getByRole('textbox', { name: 'Search' })
  await page.keyboard.press('/')
  await expect(search).toBeFocused()
  await search.fill('union')
  await search.press('Control+Enter')
  await expect(page.getByRole('heading', { name: 'Places' })).toBeVisible()
  await expect(page.locator('.place')).toHaveCount(2)
  await search.press('ArrowDown')
  await expect(page.locator('.found').first()).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(details(page).getByRole('textbox', { name: 'Name' })).toHaveValue('Union Station')
  await search.press('Escape')
  await expect(search).toHaveValue('')
  await expect(page.getByRole('tree').first()).toBeVisible()
  await search.fill('39.7392, -104.9903')
  await search.press('Enter')
  await expect(page.locator('.place')).toHaveText('39.73920, -104.99030')
})

test('a failed and an empty place search say so', async ({ page }) => {
  await openSample(page)
  await stub(page, 'nominatim.openstreetmap.org', { body: 'not a list' })
  const search = page.getByRole('textbox', { name: 'Search' })
  await search.fill('nowhere')
  await search.press('Enter')
  await expect(page.getByRole('alert')).toContainText('Search failed')
  await stub(page, 'nominatim.openstreetmap.org', { json: [] })
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByRole('alert')).toHaveText('No places found')
})

test('the table follows the selection and edits reach the list', async ({ page }) => {
  await openSample(page)
  await page.getByRole('button', { name: 'Table' }).click()
  const grid = page.getByRole('grid')
  await expect(page.getByRole('tab')).toHaveText(['Transit routes', 'Stops', 'Features'])
  await grid.getByRole('gridcell', { name: 'Broadway', exact: true }).dblclick()
  await grid.getByRole('textbox', { name: 'Name' }).fill('Lincoln')
  await grid.getByRole('textbox', { name: 'Name' }).press('Enter')
  await expect(item(page, '0 Lincoln')).toBeVisible()
  expect(await selected(page)).toEqual(['0 Lincoln'])
  await row(page, 'Downtown').click()
  await expect(page.getByRole('tab', { name: 'Features' })).toHaveAttribute('aria-selected', 'true')
  await expect(grid.locator('[aria-selected="true"]')).toContainText('Downtown')

  const handle = page.getByRole('separator', { name: 'Table height' })
  await handle.focus()
  await page.keyboard.press('ArrowUp')
  await expect(handle).toHaveAttribute('aria-valuenow', '280')
  expect(await page.evaluate(() => localStorage.getItem('mat3:tableHeight'))).toBe('280')
})

test('panels lie over the map and never resize it', async ({ page }) => {
  await openSample(page)
  const map = page.locator('.map')
  const before = await map.boundingBox()
  await row(page, '15 Colfax').click()
  await page.getByRole('button', { name: 'Table' }).click()
  await expect(details(page)).toBeVisible()
  expect(await map.boundingBox()).toEqual(before)
  await page.getByRole('button', { name: 'Hide list' }).click()
  await expect(page.getByRole('textbox', { name: 'Search' })).toBeHidden()
  expect((await map.boundingBox())!.width).toBe(1280)
  await page.getByRole('button', { name: 'Show list' }).click()
  await page.getByRole('button', { name: 'Base map' }).click()
  await page.getByRole('menuitemcheckbox', { name: 'Satellite' }).click()
  await page.getByRole('button', { name: 'Base map' }).click()
  await expect(page.getByRole('menuitemcheckbox', { name: 'Satellite' })).toHaveAttribute('aria-checked', 'true')
})

test('a long list selects quickly', async ({ page }) => {
  await openApp(page)
  const many = sampleProject()
  for (let i = 0; i < 1000; i++) {
    many.features[`p${i}`] = { type: 'point', id: `p${i}`, name: i ? `Point ${i}` : 'A'.repeat(200), at: [-105, 39.7], role: null }
    many.order.push(`p${i}`)
  }
  await page.evaluate((next) => window.session.openNew(next), many)
  await expect(page.getByRole('treeitem')).toHaveCount(1008)
  expect((await row(page, 'A'.repeat(200)).boundingBox())!.height).toBe(30)
  await row(page, 'Point 1').click()
  await row(page, 'Point 499').click({ modifiers: ['Shift'] })
  await page.keyboard.press('Escape')
  const took = await page.evaluate(async () => {
    const start = performance.now()
    dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true }))
    while (!document.querySelector('.details h2')) await new Promise(requestAnimationFrame)
    return performance.now() - start
  })
  console.log(`select all of ${1007} things: ${Math.round(took)} ms`)
  await row(page, 'Point 999').scrollIntoViewIfNeeded()
  await row(page, 'Point 999').click()
  await expect(details(page).getByRole('textbox', { name: 'Name' })).toHaveValue('Point 999')
})

for (const theme of ['light', 'dark'] as const) {
  for (const width of [1280, 1000]) {
    test(`accessibility with the sample project selected, ${theme}, ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })
      await useTheme(page, theme)
      await openApp(page)
      await page.evaluate((next) => window.session.openNew(next), sampleProject())
      if (width < 1100) await page.getByRole('button', { name: 'Show list' }).click()
      await row(page, '15 Colfax').click()
      await page.getByRole('button', { name: 'Table' }).click()
      await expect(page.getByRole('grid')).toBeVisible()
      await page.mouse.move(600, 200)
      await checkAccess(page)
    })
  }

  test(`screenshots, ${theme}`, async ({ page }) => {
    await useTheme(page, theme)
    await stub(page, 'nominatim.openstreetmap.org', placeResults)
    await openSample(page)
    const shot = async (name: string) => {
      await page.mouse.move(600, 300)
      await page.screenshot({ path: `${SHOTS}/frame-${theme}-${name}.png` })
    }
    const clear = () => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await shot('1-nothing')
    await row(page, '15 Colfax').click()
    await clear()
    await shot('2-route')
    await page.getByRole('textbox', { name: 'Search' }).fill('York')
    await page.getByRole('button', { name: /Colfax & York/ }).click()
    await shot('3-stop')
    await page.getByRole('textbox', { name: 'Search' }).fill('')
    await row(page, '15 Colfax').click()
    await row(page, 'Union Station').click({ modifiers: ['Shift'] })
    await clear()
    await shot('4-four')
    await page.keyboard.press('Escape')
    await page.evaluate(async () => {
      const { openNew, openSaved, store, autosave } = window.session
      const first = store.get().id
      // Only a project that was changed is saved.
      store.edit('Rename', (draft) => { draft.name = 'Colfax corridor' })
      await autosave.flush()
      await openNew()
      store.edit('Rename', (draft) => { draft.name = 'Broadway study' })
      await autosave.flush()
      await openSaved(first)
    })
    await page.getByRole('button', { name: 'Colfax corridor' }).click()
    await expect(page.getByText('Broadway study')).toBeVisible()
    await shot('5-project')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Settings' }).click()
    await shot('5-settings')
    await details(page).getByRole('button', { name: 'Close' }).click()
    await page.getByRole('button', { name: 'Table' }).click()
    await row(page, '15 Colfax').click()
    await clear()
    await shot('6-table')
    await page.getByRole('button', { name: 'Table' }).click()
    await page.keyboard.press('Escape')
    const search = page.getByRole('textbox', { name: 'Search' })
    await search.fill('union')
    await search.press('Control+Enter')
    await expect(page.locator('.place')).toHaveCount(2)
    await shot('7-places')
    await search.fill('')
    await row(page, 'Downtown').click()
    await row(page, 'Downtown').click({ button: 'right' })
    await shot('8-menu')
    await page.keyboard.press('Escape')
    await drag(page, 'Union Station', 'Ideas', 0.5)
    await page.keyboard.press('h')
    await row(page, 'Downtown').click({ modifiers: ['Control'] })
    await page.getByRole('button', { name: 'Hide list' }).click()
    await clear()
    await shot('9-folded')
    await page.getByRole('button', { name: 'Show list' }).click()
    await shot('10-hidden')
    await page.setViewportSize({ width: 800, height: 800 })
    await shot('11-narrow')
  })
}
