import { analyze } from './helpers.ts'
// The pair of trip profiles that is linked with the costing tool. That app is not here: its address gives an empty page, and each test
// writes what it would have written.
import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'
import type { CostingLink, LinkChanges, PublishedLink } from '../../src/project/costingRecord.ts'
import { expect, openApp, test } from './helpers.ts'

type Texts = Record<string, string>
type Pair = { id: string; link: CostingLink; published: Omit<PublishedLink, 'existing' | 'proposed'> & Record<'existing' | 'proposed', NonNullable<PublishedLink['existing']> & { feed: Texts }> }
const pair = (): Pair => JSON.parse(readFileSync(new URL('../fixtures/costing-link/pair.json', import.meta.url), 'utf8')) as Pair

/** Writes a pair as the costing tool does, and says so. */
async function publish(page: Page, { id, link, published }: Pair, isFirst = false) {
  const zipped = (feed: Texts) => [...zipSync(Object.fromEntries(Object.entries(feed).map(([name, text]) => [name, strToU8(text)])))]
  const data = { ...published, existing: { ...published.existing, feed: zipped(published.existing.feed) }, proposed: { ...published.proposed, feed: zipped(published.proposed.feed) } }
  await page.evaluate(({ id, link, data, isFirst }) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('mat3:link', 1)
    request.onupgradeneeded = () => { for (const name of ['links', 'published', 'changes']) request.result.createObjectStore(name) }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const database = request.result
      const transaction = database.transaction(['links', 'published'], 'readwrite')
      const bytes = (feed: number[]) => new Uint8Array(feed).buffer
      if (isFirst) transaction.objectStore('links').put(link, id)
      transaction.objectStore('published').put({ ...data, existing: { ...data.existing, feed: bytes(data.existing.feed) }, proposed: { ...data.proposed, feed: bytes(data.proposed.feed) } }, id)
      transaction.oncomplete = () => {
        database.close()
        const channel = new BroadcastChannel('mat3:link')
        channel.postMessage(id)
        channel.close()
        resolve()
      }
    }
  }), { id, link, data, isFirst })
}
const linkIn = (page: Page, id: string) => page.evaluate((key) => new Promise<CostingLink | null>((resolve) => {
  const request = indexedDB.open('mat3:link', 1)
  request.onsuccess = () => {
    const asked = request.result.transaction('links').objectStore('links').get(key)
    asked.onsuccess = () => { request.result.close(); resolve((asked.result as CostingLink | undefined) ?? null) }
  }
}), id)

const sentIn = (page: Page, id: string) => page.evaluate((key) => new Promise<LinkChanges | null>((resolve) => {
  const request = indexedDB.open('mat3:link', 1)
  request.onsuccess = () => {
    const asked = request.result.transaction('changes').objectStore('changes').get(key)
    asked.onsuccess = () => { request.result.close(); resolve((asked.result as LinkChanges | undefined) ?? null) }
  }
}), id)

const flag = (page: Page) => page.getByRole('button', { name: /^Costing link/ })
const drawer = (page: Page) => page.getByRole('complementary').filter({ has: page.getByRole('heading', { name: 'Costing link' }) })
const row = (page: Page, name: string, index = 0) => drawer(page).getByRole('row', { name }).nth(index)
const ask = (page: Page, id: string) => page.evaluate((link) => { location.hash = `costing=${link}` }, id)

/** The pair is open here, with its drawer, which stays because one transit route has no stop locations. */
async function openLinked(page: Page): Promise<Pair> {
  const made = pair()
  await openApp(page)
  await page.context().route('**/transit-costing-tool/**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>Costing</title>' }))
  await publish(page, made, true)
  await ask(page, made.id)
  await expect(row(page, 'Main Street')).toBeVisible()
  return made
}

test('the costing tool’s address opens a new project for the pair, and the same one from then on', async ({ page }) => {
  const { id } = await openLinked(page)
  expect(new URL(page.url()).hash).toBe('')
  expect(await page.evaluate(() => window.name)).toBe('transit-analysis-tool')
  await expect(page.getByRole('button', { name: 'Test Transit · Frequent' })).toBeVisible()
  await expect(row(page, 'Crosstown').getByRole('button', { name: 'No stop locations' })).toBeVisible()
  await expect(drawer(page).getByRole('button', { name: 'Update' })).toBeDisabled()
  const first = await page.evaluate(() => window.session.store.get().id)
  await expect.poll(async () => (await linkIn(page, id))?.analysis?.id).toBe(first)
  expect((await linkIn(page, id))?.taken?.proposed?.['proposed-10']).toMatchObject({ number: '10', name: 'Main Street', every: 30 })

  // From another project, after a reload.
  await page.goto('/v3/?again')
  // The project of the last time has opened.
  await expect(flag(page)).toBeVisible()
  await page.evaluate(() => window.session.openNew({ ...window.session.store.get(), id: 'other', name: 'Other', costing: undefined }))
  await expect(flag(page)).toHaveCount(0)
  await ask(page, id)
  await expect(flag(page)).toBeVisible()
  expect(await page.evaluate(() => window.session.store.get().id)).toBe(first)
})

test('what changes there waits until Update, which is one step to undo', async ({ page }) => {
  const { id, link, published } = await openLinked(page)
  await drawer(page).getByRole('button', { name: 'Close' }).click()
  await expect(flag(page)).toHaveAccessibleName('Costing link')
  const next = structuredClone(published)
  const main = next.proposed.routes.find((route) => route.id === 'proposed-10')!
  Object.assign(main, { every: 15 })
  main.marks.trips = 'later'
  main.marks.cost.estimate = 'later'
  main.figures.estimate!.year.cost = 2_000_000
  await publish(page, { id, link, published: next })
  await expect(flag(page)).toHaveAccessibleName('Costing link, changed')
  await flag(page).click()
  await expect(row(page, 'Main Street', 1)).toContainText('30 → 15 min')
  await expect(row(page, 'Main Street', 1)).toContainText('Changed')

  await drawer(page).getByRole('button', { name: 'Update' }).click()
  await expect(row(page, 'Main Street', 1)).not.toContainText('Changed')
  await expect(flag(page)).toHaveAccessibleName('Costing link')
  await expect.poll(async () => (await linkIn(page, id))?.taken?.proposed?.['proposed-10']?.trips).toBe('later')
  await page.getByRole('button', { name: /^Undo/ }).click()
  await expect(flag(page)).toHaveAccessibleName('Costing link, changed')
})

test('costs are the costing tool’s, and what decides them is changed there', async ({ page, context }) => {
  await openLinked(page)
  const cost = drawer(page).getByLabel('Cost from')
  await expect(cost).toHaveValue('estimate')
  const [tab] = await Promise.all([context.waitForEvent('page'), drawer(page).getByRole('button', { name: 'Not fully blocked' }).click()])
  const place = new URLSearchParams(new URL(tab.url()).hash.slice(1))
  expect(Object.fromEntries(place)).toEqual({ open: 'blocking', project: 'project', scenario: 'proposed', profile: 'proposed-profile' })
  await page.bringToFront()
  await row(page, 'Crosstown').getByRole('button', { name: 'No stop locations' }).click()
  await expect.poll(() => new URLSearchParams(new URL(tab.url()).hash.slice(1)).get('route')).toBe('proposed-20')
  expect(context.pages()).toHaveLength(2)

  await page.bringToFront()
  await analyze(page, 'Operating Cost')
  await page.getByRole('button', { name: 'Analysis settings' }).click()
  const result = page.getByRole('complementary', { name: 'Details' })
  await expect(result).toContainText('$1,300,000')
  await expect(result).toContainText('Costing tool, estimate')
})

test('a changed copy is sent, and the original comes back in its place once the costing tool has taken it', async ({ page, context }) => {
  const { id, link, published } = await openLinked(page)
  await expect(drawer(page).getByRole('button', { name: 'Send' })).toHaveCount(0)
  await row(page, 'Main Street', 1).getByRole('button', { name: 'Main Street' }).click()
  await page.getByRole('button', { name: 'Edit a copy' }).click()
  await expect(page.getByLabel('Replaces')).toBeVisible()
  await page.evaluate(() => window.session.store.edit('Change', (draft) => {
    const stop = Object.values(draft.features).find((one) => one.name === 'Center')!
    stop.name = 'Center Plaza'
  }))
  await expect(flag(page)).toHaveAccessibleName('Costing link, changed')
  await flag(page).click()
  await expect(row(page, 'Main Street', 1)).toContainText('Stops renamed')

  const [tab] = await Promise.all([context.waitForEvent('page'), drawer(page).getByRole('button', { name: 'Send' }).click()])
  await tab.waitForURL(`**/transit-costing-tool/#changes=${id}`)
  const [sent] = (await sentIn(page, id))!.proposed!.routes
  expect(sent).toMatchObject({ id: 'proposed-10', number: '10' })

  // What the costing tool leaves when it has taken it.
  await page.bringToFront()
  await page.evaluate(({ key, applied }) => new Promise<void>((resolve) => {
    const request = indexedDB.open('mat3:link', 1)
    request.onsuccess = () => {
      const transaction = request.result.transaction(['links', 'changes'], 'readwrite')
      const links = transaction.objectStore('links')
      const asked = links.get(key)
      asked.onsuccess = () => { links.put({ ...(asked.result as object), applied: [applied] }, key) }
      transaction.objectStore('changes').delete(key)
      transaction.oncomplete = () => { request.result.close(); resolve() }
    }
  }), { key: id, applied: { route: sent!.id, from: sent!.from, mark: sent!.mark, stops: {} } })
  const next = structuredClone(published)
  next.proposed.routes.find((route) => route.id === 'proposed-10')!.marks.line = 'later'
  await publish(page, { id, link, published: next })
  await drawer(page).getByRole('button', { name: 'Update' }).click()
  await expect(flag(page)).toHaveAccessibleName('Costing link')
  expect(await page.evaluate(() => Object.keys(window.session.store.get().transitRoutes))).toEqual([])
  await expect.poll(async () => (await linkIn(page, id))?.applied ?? []).toEqual([])
  await page.getByRole('button', { name: /^Undo/ }).click()
  expect(await page.evaluate(() => Object.keys(window.session.store.get().transitRoutes))).toHaveLength(1)
})

test('a pair that is not in this browser says so, and leaves the open project alone', async ({ page }) => {
  await openApp(page)
  const before = await page.evaluate(() => window.session.store.get().id)
  await ask(page, 'gone')
  await expect(drawer(page)).toContainText('Not on this computer')
  await drawer(page).getByRole('button', { name: 'Close' }).click()
  await expect(flag(page)).toHaveCount(0)
  expect(await page.evaluate(() => window.session.store.get().id)).toBe(before)
})
