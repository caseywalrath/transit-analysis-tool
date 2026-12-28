import { denver, tractIds } from '../fixtures/denver/servers.ts'
import { flowsFile } from '../fixtures/flows.ts'
import type { FlowsResult } from '../../src/project/types.ts'
import { analyze, checkAccess, expect, openDenver, stub, test, useTheme } from './helpers.ts'

const [CITY, REST, FAR] = ['0820000', '08001', '0816000']
const TRACTS = tractIds()
/** Made up: from every tract to every other, with more to the first ones and a few to a city beyond the map. */
const FLOWS = flowsFile({
  state: '08', year: 2024, places: { [CITY]: 'Denver city, CO', [REST]: 'Rest of Adams County, CO', [FAR]: 'Colorado Springs city, CO' },
  pairs: TRACTS.slice(0, 40).flatMap((home, i) => [
    ...TRACTS.slice(0, 30).map((work, j): [string, string, number, number] => [`${work} ${j % 5 ? CITY : REST}`, `${home} ${i % 5 ? CITY : REST}`, 5 + Math.round(400 / (1 + j)), 2]),
    ['08041000100 ' + FAR, `${home} ${i % 5 ? CITY : REST}`, 1, 0] as [string, string, number, number],
  ]),
})

for (const theme of ['light', 'dark'] as const) {
  test(`Commute Flows shows both directions of a study area, on the map and in the table, in ${theme}`, async ({ page }, info) => {
    await useTheme(page, theme)
    await openDenver(page, denver())
    await stub(page, '/data/flows/years.json', { json: { '08': 2024 } })
    await stub(page, '/data/flows/08.bin.gz', { body: FLOWS })
    await page.waitForFunction(() => window.map?.getLayer('handle') && window.map.loaded() && !window.map.isMoving())
    await analyze(page, 'Commute Flows')
    const panel = page.getByRole('complementary', { name: 'Details' })
    const legend = page.getByRole('region', { name: 'Legend' })
    // It starts with the workers who come in, and what part of all workers of their city they are.
    await expect(panel.getByText('Workers who also live here')).toBeVisible({ timeout: 30000 })
    await expect(panel.getByRole('columnheader', { name: 'Share of its workers' })).toBeVisible()
    await expect(legend).toContainText('Homes of workers, per sq mi')
    await panel.getByRole('radio', { name: 'Out of' }).click()
    await expect(panel.getByText('Residents who also work here')).toBeVisible()
    await expect(panel.getByRole('row', { name: /^Denver [\d,]+ \d+%/ })).toBeVisible()
    await expect(panel.getByText('Beyond the map')).toBeVisible()
    await expect(legend).toContainText('Workplaces of residents, per sq mi')
    await expect(legend).toContainText('Over ')
    // Arrows over the tracts, by all commutes and then by transit trips.
    await expect(legend).toContainText('All commutes')
    await page.screenshot({ path: info.outputPath(`work-${theme}.png`) })
    await checkAccess(page)

    // The other direction and the other pay are in the same answer.
    const kept = () => page.evaluate(() => { const { inputs, inputsHash } = Object.values(window.session.store.get().results).find((one): one is FlowsResult => one.kind === 'flows')!; return { inputs, inputsHash } })
    const { inputsHash } = await kept()
    await panel.getByRole('radio', { name: 'Into' }).click()
    await expect(panel.getByText('Workers who also live here')).toBeVisible()
    await expect(legend).toContainText('Homes of workers')
    await panel.getByRole('radio', { name: 'Up to $1,250' }).click()
    await expect(legend).toContainText('Homes of workers paid up to $1,250 a month, per sq mi')
    expect(await kept()).toMatchObject({ inputs: { show: 'home', pay: 'low' }, inputsHash })

    await page.getByRole('button', { name: 'Table' }).first().click()
    await expect(page.getByRole('columnheader', { name: 'Live in' }).first()).toBeVisible()
    await expect(page.getByRole('gridcell', { name: 'Rest of Adams County' }).or(page.getByRole('cell', { name: 'Rest of Adams County' })).first()).toBeVisible()
    await page.screenshot({ path: info.outputPath(`table-${theme}.png`) })
    await checkAccess(page)
  })
}

test('Commute Flows takes a city by name, and its arrows show who has a transit trip', async ({ page }) => {
  await openDenver(page, { ...denver(), features: Object.fromEntries(Object.entries(denver().features).filter(([, one]) => one.type !== 'polygon')) as never, order: denver().order.filter((id) => denver().features[id]?.type !== 'polygon'), study: { ...denver().study, areaId: null } as never })
  await stub(page, '/data/flows/years.json', { json: { '08': 2024 } })
  await stub(page, '/data/flows/08.bin.gz', { body: FLOWS })
  const { parts } = Object.values(denver().features).find((one) => one.type === 'polygon') as { parts: number[][][][] }
  await stub(page, 'nominatim', { json: [{ lat: '39.74', lon: '-104.98', name: 'Denver', display_name: 'Denver, Colorado, United States', type: 'city', class: 'place', addresstype: 'city', address: { city: 'Denver', state: 'Colorado', country_code: 'us' }, boundingbox: ['39.6', '39.9', '-105.1', '-104.6'] }] })
  await page.context().route((url) => url.href.includes('Places_CouSub'), (route) => route.fulfill({ json: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { BASENAME: 'Denver', NAME: 'Denver city' }, geometry: { type: 'MultiPolygon', coordinates: parts } }] } }))
  await page.waitForFunction(() => window.map?.getLayer('handle') && window.map.loaded() && !window.map.isMoving())
  const panel = page.getByRole('complementary', { name: 'Details' })
  await page.locator('header').getByRole('button', { name: 'Analyze' }).click()
  await page.getByRole('menuitem', { name: 'Commute Flows' }).click()
  await panel.getByRole('combobox', { name: 'Location' }).selectOption('City or county')
  await panel.getByRole('textbox', { name: 'City or county' }).fill('Denver')
  await page.keyboard.press('Enter')
  await panel.getByRole('button', { name: /^Denver, / }).click()
  await expect(panel.getByRole('combobox', { name: 'Location' }).locator('option:checked')).toHaveText('Denver')
  await panel.getByRole('radio', { name: 'Without a transit trip' }).click()
  await panel.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(panel.getByText('Commutes within 60 min by transit')).toBeVisible({ timeout: 60000 })
  await expect(page.getByRole('region', { name: 'Legend' })).toContainText('Commutes without a trip')
  await expect(panel.getByRole('button', { name: /^Denver to / }).first()).toBeVisible()
  // The other kind is in the same answer.
  await panel.getByRole('radio', { name: 'With a transit trip' }).click()
  await expect(panel.getByText('Largest gaps')).toHaveCount(0)
  await expect(panel.getByRole('button', { name: 'Run', exact: true })).toHaveCount(0)
})

test('Commute Flows says that the commutes could not be loaded, and works again', async ({ page }) => {
  await openDenver(page, denver())
  let isDown = true
  await page.context().route((url) => url.href.includes('/data/flows/years.json'), (route) => (isDown ? route.abort() : route.fulfill({ json: { '08': 2024 } })))
  await stub(page, '/data/flows/08.bin.gz', { body: FLOWS })
  await analyze(page, 'Commute Flows')
  const panel = page.getByRole('complementary', { name: 'Details' })
  const retry = panel.getByRole('button', { name: 'Retry' })
  await expect(retry).toBeVisible({ timeout: 30000 })
  isDown = false
  await retry.click()
  await expect(panel.getByText('Workers who also live here')).toBeVisible({ timeout: 30000 })
})

for (const theme of ['light', 'dark'] as const) {
  test(`Connections shows the trips that commutes have, as lines, in ${theme}`, async ({ page }, info) => {
    await useTheme(page, theme)
    await openDenver(page, denver())
    await stub(page, '/data/flows/years.json', { json: { '08': 2024 } })
    await stub(page, '/data/flows/08.bin.gz', { body: FLOWS })
    await page.waitForFunction(() => window.map?.getLayer('handle') && window.map.loaded() && !window.map.isMoving())
    await analyze(page, 'Commute Flows')
    const panel = page.getByRole('complementary', { name: 'Details' })
    const choose = (name: string) => panel.getByRole('radio', { name, exact: true }).click()
    await expect(panel.getByText('Workers who also live here')).toBeVisible({ timeout: 30000 })
    // The location goes along, and alone it stands for the cities in it.
    await choose('Between')
    await expect(panel.getByRole('button', { name: /^Each city in / })).toHaveAttribute('aria-pressed', 'true')
    // All commutes need no transit, and the city shows only its own.
    const all = page.getByRole('region', { name: 'Legend' })
    await expect(panel.getByText('Most commutes')).toBeVisible({ timeout: 30000 })
    await expect(all).toContainText('Commutes, sized by workers')
    // A click on a city on the map or in the list shows only its own.
    await page.evaluate(() => { const [one] = window.map.queryRenderedFeatures({ layers: ['result-place'] }).filter(({ properties }) => properties.name === 'Denver'); window.map.panTo((one!.geometry as GeoJSON.Point).coordinates as [number, number], { animate: false }) })
    await page.waitForFunction(() => !window.map.isMoving())
    const spot = await page.evaluate(() => { const [one] = window.map.queryRenderedFeatures({ layers: ['result-place'] }).filter(({ properties }) => properties.name === 'Denver'); const { x, y } = window.map.project((one!.geometry as GeoJSON.Point).coordinates as [number, number]); const { left, top } = window.map.getContainer().getBoundingClientRect(); return [x + left, y + top] as const })
    await page.mouse.click(...spot)
    await panel.getByRole('button', { name: 'Only this one' }).click()
    await expect(all).toContainText('From Denver')
    await expect(all).toContainText('To Denver')
    await expect(panel.getByRole('row', { name: /^Live and work here/ })).toBeVisible()
    await panel.getByRole('button', { name: 'Show all' }).click()
    // The transit trips wait, since a region takes a while.
    await choose('Without a transit trip')
    await panel.getByRole('button', { name: 'Run', exact: true }).click()
    await expect(panel.getByText('Commutes within 60 min by transit')).toBeVisible({ timeout: 60000 })
    await expect(panel.getByRole('row', { name: /^No stop near home/ })).toBeVisible()
    const legend = page.getByRole('region', { name: 'Legend' })
    await expect(legend).toContainText('sized by workers without a trip')
    await expect.poll(() => page.evaluate(() => window.map.queryRenderedFeatures({ layers: ['result-line'] }).length)).toBeGreaterThan(0)
    await panel.getByRole('button', { name: /^Denver to / }).first().click()
    await expect(panel.getByRole('heading', { name: /^Denver to / }).or(panel.getByRole('button', { name: /^Denver to /, expanded: true })).first()).toBeVisible()
    // The other lines step back. Nothing moves for people who ask for less motion.
    const [others, moving] = [() => page.evaluate(() => window.map.queryRenderedFeatures({ layers: ['result-line'] }).filter(({ state }) => state.back).length), () => page.evaluate(() => window.map.querySourceFeatures('flow').filter(({ geometry }) => geometry.type !== 'Point').length)]
    await expect.poll(others).toBeGreaterThan(0)
    expect(await moving()).toBe(0)
    await page.screenshot({ path: info.outputPath(`connections-${theme}.png`) })
    await checkAccess(page)
    await page.getByRole('button', { name: 'Table' }).first().click()
    await expect(page.getByRole('columnheader', { name: 'Workers without a trip' })).toBeVisible()
    await checkAccess(page)

    // Without a location, then back to a map of tracts, which has other colors.
    await panel.getByRole('button', { name: /^Remove / }).click()
    await expect(panel.getByText('No location chosen')).toBeVisible()
    await page.keyboard.press('Control+z')
    await choose('Out of')
    await expect(legend).toContainText('Workplaces of residents, per sq mi', { timeout: 30000 })
    await expect(legend).toContainText('All commutes')
  })
}

test.describe('with motion on', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } })
  test('dashes run along a chosen line of Connections, and not in a picture', async ({ page }) => {
    await openDenver(page, denver())
    await stub(page, '/data/flows/years.json', { json: { '08': 2024 } })
    await stub(page, '/data/flows/08.bin.gz', { body: FLOWS })
    await page.waitForFunction(() => window.map?.getLayer('handle') && window.map.loaded() && !window.map.isMoving())
    await analyze(page, 'Commute Flows')
    const panel = page.getByRole('complementary', { name: 'Details' })
    await panel.getByRole('radio', { name: 'Between' }).click()
    await panel.getByRole('radio', { name: 'Without a transit trip' }).click()
    await panel.getByRole('button', { name: 'Run', exact: true }).click()
    await panel.getByRole('button', { name: /^Denver to / }).first().click({ timeout: 60000 })
    const state = () => page.evaluate(() => ({ lines: window.map.querySourceFeatures('flow').length, dashes: JSON.stringify(window.map.getPaintProperty('flow', 'line-gradient')), back: window.map.queryRenderedFeatures({ layers: ['result-line'] }).filter((one) => one.state.back).length }))
    await expect.poll(async () => (await state()).lines).toBeGreaterThan(0)
    const { dashes, back } = await state()
    expect(back).toBeGreaterThan(0)
    await expect.poll(async () => (await state()).dashes).not.toBe(dashes)

    // The picture has every line as it is without a choice, and then they move again.
    await page.evaluate(() => { const map = window.map; const seen: number[] = []; Object.assign(window, { seen }); map.on('idle', () => seen.push(map.querySourceFeatures('flow').length + map.queryRenderedFeatures({ layers: ['result-line'] }).filter((one) => one.state.back).length)) })
    const saved = page.waitForEvent('download')
    await page.locator('header').getByRole('button', { name: 'Export', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Map image' }).click()
    await saved
    expect(await page.evaluate(() => (window as unknown as { seen: number[] }).seen)).toContain(0)
    await expect.poll(async () => (await state()).lines).toBeGreaterThan(0)

    await page.keyboard.press('Escape')
    await expect.poll(async () => { const { lines, back: left } = await state(); return lines + left }).toBe(0)
  })
})
