import type { AreaProfileResult } from '../../src/project/types.ts'
import { analyze, checkAccess, expect, openDenver, stub, test, useTheme } from './helpers.ts'

const AREA = 'East Denver study area'
const saved = (page: Parameters<typeof openDenver>[0]) => page.evaluate(() => Object.values(window.session.store.get().results)[0] as unknown) as Promise<AreaProfileResult>

for (const theme of ['light', 'dark'] as const) {
  test(`an area profile over time has a timeline that moves the map, the legend, the panel and the table, in ${theme}`, async ({ page }, info) => {
    await useTheme(page, theme)
    await openDenver(page)
    await page.getByRole('treeitem', { name: AREA }).click()
    await analyze(page, 'Area Profile')
    const panel = page.getByRole('complementary', { name: 'Details' })
    const line = page.getByRole('region', { name: 'Timeline' })
    const legend = page.getByRole('region', { name: 'Legend' })
    const row = (id: string) => panel.locator(`[data-id="${id}"]`)
    const figures = row('residents').locator('.num')
    await expect(figures.first()).toHaveText(/\d/, { timeout: 20000 })
    const now = await figures.first().innerText()
    await expect(line).toBeHidden()

    await panel.getByRole('radio', { name: 'Over time' }).click()
    await expect(line).toContainText('2020–24', { timeout: 30000 })
    const time = line.getByRole('slider')
    await expect(legend).toContainText('Residents per sq mi, 2020–24')
    // The last period is what the profile had without time, and the first is a fifth smaller here.
    await expect(figures.nth(1)).toHaveText(now)
    await expect(figures.nth(2)).toHaveText('+25.0%')
    await expect(row('noVehicle').locator('.num').nth(2)).toHaveText('Unclear')
    await page.screenshot({ path: info.outputPath(`level-${theme}.png`) })
    await checkAccess(page)

    // The keys and the pointer move it.
    await time.focus()
    await page.keyboard.press('ArrowLeft')
    await expect(legend).toContainText('Residents per sq mi, 2015–19')
    await expect(panel).toContainText('2015–19')
    const box = (await line.locator('.timeline-periods').boundingBox())!
    await page.mouse.click(box.x + box.width * 0.1, box.y + box.height / 2)
    await expect(legend).toContainText('Residents per sq mi, 2010–14')
    await page.keyboard.press('ControlOrMeta+z')
    await expect(legend).toContainText('Residents per sq mi, 2015–19')
    await line.getByRole('slider').focus()
    await page.keyboard.press('End')

    // Between two periods the map is of the change.
    await line.getByRole('radio', { name: 'Change' }).click()
    await expect(line).toContainText('2010–14 to 2020–24')
    await expect(line.getByRole('slider')).toHaveCount(2)
    await expect(legend).toContainText('Little or unclear change')
    await page.screenshot({ path: info.outputPath(`change-${theme}.png`) })
    await checkAccess(page)
    await line.getByRole('slider').first().focus()
    await page.keyboard.press('ArrowRight')
    await expect(line).toContainText('2015–19 to 2020–24')

    // A figure of jobs has a year for each bar.
    await row('jobs').click()
    await expect(legend).toContainText('Jobs per sq mi')
    await expect(line).toContainText('2016')
    await line.getByRole('radio', { name: 'Level' }).click()
    await expect(legend).toContainText('Jobs per sq mi, 2023')

    await page.getByRole('button', { name: 'Table', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Table' }).getByRole('columnheader', { name: '2010–14 ±' })).toBeVisible()
    await page.getByRole('radio', { name: 'Jobs by year' }).click()
    await expect(page.getByRole('region', { name: 'Table' }).getByRole('row', { name: /^2010/ })).toBeVisible()
    await page.screenshot({ path: info.outputPath(`table-${theme}.png`) })
    await checkAccess(page)
    await page.getByRole('button', { name: 'Table', exact: true }).click()

    // It gives way to drawing, and stays while presenting.
    await page.getByRole('button', { name: 'Line', exact: true }).click()
    await expect(line).toBeHidden()
    await page.getByRole('button', { name: 'Select', exact: true }).click()
    await page.getByRole('treeitem', { name: 'Area Profile' }).click()
    await page.getByRole('button', { name: 'Present' }).click()
    await expect(line).toBeVisible()
    await page.keyboard.press('Escape')

    // Back at the latest, everything is as before.
    await panel.getByRole('radio', { name: 'Latest' }).click()
    await expect(line).toBeHidden()
    await expect(figures.first()).toHaveText(now, { timeout: 20000 })
  })
}

test('the place of the timeline is kept with the project, and prints', async ({ page }, info) => {
  await openDenver(page)
  await page.getByRole('treeitem', { name: AREA }).click()
  await analyze(page, 'Area Profile')
  const panel = page.getByRole('complementary', { name: 'Details' })
  const line = page.getByRole('region', { name: 'Timeline' })
  await panel.getByRole('radio', { name: 'Over time' }).click()
  await expect(line).toContainText('2020–24', { timeout: 30000 })
  await line.getByRole('radio', { name: 'Change' }).click()
  await line.getByRole('slider').last().focus()
  await page.keyboard.press('ArrowLeft')
  await expect(line).toContainText('2010–14 to 2015–19')
  expect((await saved(page)).period).toEqual({ change: true, to: 2019 })
  await page.waitForFunction(() => window.session.autosave.status() === 'saved')
  await page.reload()
  await page.getByRole('treeitem', { name: 'Area Profile' }).click()
  await expect(line).toContainText('2010–14 to 2015–19', { timeout: 20000 })
  // On paper, a figure that has no first period still has its last one.
  await page.evaluate(() => { window.print = () => { document.body.dataset.printed = 'yes' } })
  await page.keyboard.press('ControlOrMeta+p')
  await expect(page.locator('body[data-printed]')).toBeAttached({ timeout: 20000 })
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.print [data-id="limitedEnglish"]')).toBeVisible()
  await expect(page.locator('.print')).toContainText('Change within the margin of error')
  await page.screenshot({ path: info.outputPath('print.png') })
})

test('without the jobs of earlier years there is a warning, and the rest works', async ({ page }, info) => {
  await openDenver(page)
  await stub(page, '/data/jobs-history/years.json', { status: 404, body: '' })
  await page.getByRole('treeitem', { name: AREA }).click()
  await analyze(page, 'Area Profile')
  const panel = page.getByRole('complementary', { name: 'Details' })
  await panel.getByRole('radio', { name: 'Over time' }).click()
  await expect(page.getByRole('region', { name: 'Timeline' })).toContainText('2020–24', { timeout: 30000 })
  await expect(panel).toContainText('Jobs by year could not be loaded')
  await page.screenshot({ path: info.outputPath('missing.png') })
})
