import { checkAccess, expect, openApp, test, useTheme } from './helpers.ts'

test('the app opens with its header, list and map area', async ({ page }) => {
  await openApp(page)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Untitled')
  await expect(page.getByRole('textbox', { name: 'Search' })).toBeVisible()
  await expect(page.locator('main .map')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Table' })).toHaveCount(0)
  // Fonts and the icon load after the header; the outside-request guard has to see them.
  await page.waitForLoadState('networkidle')
})

for (const theme of ['light', 'dark'] as const) {
  test(`accessibility, ${theme}`, async ({ page }) => {
    await useTheme(page, theme)
    await openApp(page)
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    await checkAccess(page)
  })
}
