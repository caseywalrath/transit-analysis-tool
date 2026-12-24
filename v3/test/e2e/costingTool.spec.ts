import type { Page } from '@playwright/test'
import { strFromU8, unzipSync } from 'fflate'
import { sampleProject } from '../fixtures/sample.ts'
import { expect, openApp, test } from './helpers.ts'

async function openStudy(page: Page) {
  const project = sampleProject()
  await openApp(page)
  // Stands in for the other app, which is published beside this one.
  await page.context().route('**/transit-costing-tool/**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>Costing</title>' }))
  await page.evaluate((opened) => window.session.openNew(opened), project)
  return project
}
const send = async (page: Page) => {
  await page.getByRole('button', { name: 'Export' }).click()
  await page.getByRole('menuitem', { name: 'Costing tool' }).click()
}
/** Everything waiting for the costing tool, by id. */
const waiting = (page: Page) => page.evaluate(() => new Promise<Record<string, { version: number; name: string; annualDays: object; feed: number[]; routes: { from: string }[] }>>((resolve, reject) => {
  const request = indexedDB.open('mat3:costing')
  request.onerror = () => reject(request.error)
  request.onsuccess = () => {
    const store = request.result.transaction('sent').objectStore('sent')
    const [keys, values] = [store.getAllKeys(), store.getAll()]
    values.onsuccess = () => {
      request.result.close()
      resolve(Object.fromEntries(values.result.map((value, i) => [String(keys.result[i]), { ...value, feed: [...new Uint8Array(value.feed)] }])))
    }
  }
}))

test('transit routes go to the costing tool, in the tab of the last time', async ({ page, context }) => {
  await openStudy(page)
  const [tab] = await Promise.all([context.waitForEvent('page'), send(page)])
  await tab.waitForURL(/\/transit-costing-tool\/#analysis=.+/)
  const first = await waiting(page)
  const id = decodeURIComponent(new URL(tab.url()).hash.split('=')[1]!)
  expect(Object.keys(first)).toEqual([id])
  const { feed, routes, ...said } = first[id]!
  // For the link that the costing tool makes of it.
  const { id: project, transitRoutes } = await page.evaluate(() => window.session.store.get())
  expect(said).toEqual({ version: 1, name: 'Colfax study', annualDays: { weekday: 255, saturday: 52, sunday: 58 }, analysis: { id: project, name: 'Colfax study' } })
  expect(routes.map(({ from }) => from).sort()).toEqual(Object.keys(transitRoutes).sort())
  const files = unzipSync(new Uint8Array(feed))
  expect(strFromU8(files['routes.txt']!).trim().split('\n').length).toBeGreaterThan(1)

  await send(page)
  await expect.poll(async () => Object.keys(await waiting(page))).not.toEqual([id])
  const second = Object.keys(await waiting(page))
  expect(second).toHaveLength(1)
  await expect.poll(() => tab.url()).toContain(second[0]!)
  expect(context.pages()).toHaveLength(2)
})

test('a browser that opens no tab says so', async ({ page }) => {
  await openStudy(page)
  await page.evaluate(() => { window.open = () => null })
  await send(page)
  await expect(page.getByRole('status').filter({ hasText: 'New tab blocked by the browser' })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: 'Export failed' })).toHaveCount(0)
})

test('without trips between stops there is nothing to send', async ({ page }) => {
  await openApp(page)
  await page.getByRole('button', { name: 'Export' }).click()
  await expect(page.getByRole('menuitem', { name: 'Project file' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Costing tool' })).toHaveCount(0)
})
