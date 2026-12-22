import { checkAccess, expect, test } from './helpers.ts'

test('the controls page passes accessibility', async ({ page }) => {
  await page.goto('/v3/controls.html')
  await expect(page.getByRole('button').first()).toBeVisible()
  await checkAccess(page)
})
