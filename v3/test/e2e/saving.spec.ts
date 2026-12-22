import type { Page } from '@playwright/test'
import type * as Session from '../../src/session.ts'
import { expect, openApp, test } from './helpers.ts'

declare global {
  interface Window { session: typeof Session }
}

const rename = async (page: Page, name: string) => {
  await page.evaluate((next) => window.session.store.edit('Rename', (draft) => { draft.name = next }), name)
  await page.waitForFunction(() => window.session.autosave.status() === 'saved')
}
const title = (page: Page) => page.getByRole('heading', { level: 1 })

test('a change is still there after a reload', async ({ page }) => {
  await openApp(page)
  await rename(page, 'Colfax study')
  await page.reload()
  await expect(title(page)).toHaveText('Colfax study')
})

test('a change made just before leaving is saved', async ({ page }) => {
  await openApp(page)
  await rename(page, 'First')
  await page.evaluate(() => window.session.store.edit('Rename', (draft) => { draft.name = 'Last second' }))
  await page.reload()
  await expect(title(page)).toHaveText('Last second')
})

test('a new project changed just before leaving is there next time', async ({ page, context }) => {
  await openApp(page)
  await page.evaluate(() => window.session.store.edit('Rename', (draft) => { draft.name = 'Barely started' }))
  await page.goto('about:blank')
  const next = await context.newPage()
  await openApp(next)
  await expect(title(next)).toHaveText('Barely started')
  expect(await next.evaluate(() => Object.keys(localStorage).filter((key) => key.includes('left:')))).toEqual([])
})

test('a second tab gets its own project and cannot overwrite the first', async ({ page, context }) => {
  await openApp(page)
  await rename(page, 'Tab one')
  const second = await context.newPage()
  await openApp(second)
  await expect(title(second)).toHaveText('Untitled')
  await rename(second, 'Tab two')
  await rename(page, 'Tab one again')
  await second.reload()
  await expect(title(second)).toHaveText('Tab two')
  await page.reload()
  await expect(title(page)).toHaveText('Tab one again')
  expect(await page.evaluate(async () => (await window.session.library.cards()).map(({ name }) => name))).toEqual(['Tab one again', 'Tab two'])
  const taken = await page.evaluate(async () => {
    const [, other] = await window.session.library.cards()
    return window.session.openSaved(other!.id)
  })
  expect(taken).toBe(false)
  await second.close()
  await expect.poll(() => page.evaluate(async () => {
    const { library, openSaved } = window.session
    return openSaved((await library.cards()).find(({ name }) => name === 'Tab two')!.id)
  })).toBe(true)
  await expect(title(page)).toHaveText('Tab two')
})
