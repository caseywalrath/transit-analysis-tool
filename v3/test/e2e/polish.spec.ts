// What the other tests do not see, since they ask for less motion.
import { analyze, expect, openApp, openDenver, plainLines, test, useTheme } from './helpers.ts'

test.use({ contextOptions: { reducedMotion: 'no-preference' } })

test('with motion on, a result comes in, changes and folds in the legend', async ({ page }) => {
  await openDenver(page)
  await analyze(page, 'Transit Coverage')
  const details = page.getByRole('complementary', { name: 'Details' })
  await expect(details.locator('.answer')).toBeVisible({ timeout: 20_000 })
  await analyze(page, 'Service Levels')
  await expect(details.locator('.answer')).toBeVisible({ timeout: 20_000 })
  const legend = page.getByRole('region', { name: 'Legend' })
  const folds = legend.locator('.legend-fold')
  if (await folds.count() > 1) {
    await expect(legend.locator('.legend-fold[aria-expanded="true"]')).toHaveCount(1)
    await legend.locator('.legend-fold[aria-expanded="false"]').first().click()
    await expect(legend.locator('.legend-fold[aria-expanded="true"]')).toHaveCount(2)
  }
  // Nothing is left half seen.
  await expect.poll(() => page.evaluate(() => window.map.queryRenderedFeatures({ layers: ['result-line', 'result-fill'] }).filter(({ state }) => 'seen' in state).length)).toBe(0)
})

test('the map has the dark palettes on a dark base map only', async ({ page }) => {
  await useTheme(page, 'dark')
  await openDenver(page)
  await analyze(page, 'Transit Coverage')
  await expect(page.locator('.answer')).toBeVisible({ timeout: 20_000 })
  const color = () => page.evaluate(() => {
    const [first] = window.map.queryRenderedFeatures({ layers: ['result-fill'] }).toSorted((a, b) => Number(a.properties.at) - Number(b.properties.at))
    return first?.properties.color as string
  })
  const dark = await color()
  await page.getByRole('button', { name: 'Base map' }).click()
  await page.getByRole('menuitemcheckbox', { name: 'Light', exact: true }).click()
  await expect.poll(color).not.toBe(dark)
})

test('the page has its frame and theme before the app is there, and says when the app does not come', async ({ page }) => {
  await useTheme(page, 'dark')
  await page.route('**/dist/app.js', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }))
  await page.goto('/v3/')
  await expect(page.locator('.opening .side')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark')
  await expect(page.getByText('did not load')).toBeHidden()
  await page.evaluate(() => (window as unknown as { notLoaded: () => void }).notLoaded())
  await expect(page.getByText('did not load')).toBeVisible()
})

test('a long name wraps, stays one line of text, and ends with Enter', async ({ page }) => {
  await plainLines(page)
  await openApp(page)
  await page.getByRole('button', { name: 'Point', exact: true }).click()
  await page.locator('.map canvas').click({ position: { x: 300, y: 300 } })
  const name = page.getByRole('complementary', { name: 'Details' }).getByRole('textbox', { name: 'Name' })
  const before = (await name.boundingBox())!.height
  await name.fill('Transfer center at the corner of Broadway\nand Colfax Avenue')
  await name.press('Enter')
  await expect(name).toHaveValue('Transfer center at the corner of Broadway and Colfax Avenue')
  expect((await name.boundingBox())!.height).toBeGreaterThan(before * 1.4)
})
