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
  expect(taken).toBe('elsewhere')
  await second.close()
  await expect.poll(() => page.evaluate(async () => {
    const { library, openSaved } = window.session
    return openSaved((await library.cards()).find(({ name }) => name === 'Tab two')!.id)
  })).toBe('opened')
  await expect(title(page)).toHaveText('Tab two')
})

/** What a page leaves behind when it closes in the middle of saving. */
const leaveBehind = (page: Page, change: { revision: number; writer: string }) => page.evaluate(async ({ revision, writer }) => {
  const { store, library } = window.session
  const project = { ...store.get(), id: 'left', name: 'Written' }
  await library.save(project, 0, 'closed page')
  localStorage.setItem('mat3:left:left', JSON.stringify({ project: { ...project, name: 'Last change' }, revision, writer }))
}, change)
const saved = (page: Page) => page.evaluate(async () => (await window.session.library.cards()).map(({ name }) => name).sort())

test('the last change survives closing during a save', async ({ page }) => {
  await openApp(page)
  await leaveBehind(page, { revision: 0, writer: 'closed page' })
  await page.reload()
  await expect.poll(() => saved(page)).toEqual(['Last change'])
})

test('a change left behind never replaces what another tab saved', async ({ page }) => {
  await openApp(page)
  await leaveBehind(page, { revision: 0, writer: 'other page' })
  await page.reload()
  await expect.poll(() => saved(page)).toEqual(['Last change', 'Written'])
})

test('changes that cannot be saved are not lost by opening something else', async ({ page }) => {
  await openApp(page)
  await rename(page, 'Colfax study')
  await page.evaluate(() => {
    window.session.library.save = () => Promise.reject(new DOMException('Full', 'QuotaExceededError'))
    window.session.store.edit('Rename', (draft) => { draft.name = 'Colfax plan' })
  })
  await page.getByRole('button', { name: 'Colfax plan' }).click()
  await page.getByRole('button', { name: 'New', exact: true }).click()
  const asked = page.getByRole('dialog', { name: 'Colfax plan is not saved' })
  await asked.getByRole('button', { name: 'Cancel' }).click()
  await expect(title(page)).toHaveText('Colfax plan')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await asked.getByRole('button', { name: 'Discard' }).click()
  await expect(title(page)).toHaveText('Untitled')
})

test('a project open in another tab cannot be deleted', async ({ page, context }) => {
  await openApp(page)
  await rename(page, 'Tab one')
  const second = await context.newPage()
  await openApp(second)
  await second.getByRole('button', { name: 'Untitled' }).click()
  await second.getByRole('button', { name: 'More for Tab one' }).click()
  await second.getByRole('menuitem', { name: 'Delete' }).click()
  await second.getByRole('dialog', { name: 'Delete Tab one?' }).getByRole('button', { name: 'Delete' }).click()
  await expect(second.getByRole('button', { name: 'Tab one Open in another tab' })).toBeVisible()
  expect(await saved(page)).toEqual(['Tab one'])
})
