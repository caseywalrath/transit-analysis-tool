import { checkAccess, expect, openApp, test, useTheme } from './helpers.ts'

test('the app opens with its header', async ({ page }) => {
  await openApp(page)
  await expect(page.locator('main')).toBeVisible()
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
