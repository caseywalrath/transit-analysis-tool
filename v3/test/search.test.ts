// Finding the app's own things: how names are matched, what planners' words lead to, the values of settings, and what was used before.
import './fixtures/fakeDb.ts'
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { HEADINGS } from '../src/analyses/index.ts'
import { find } from '../src/engines/find.ts'
import { assume, GROUPS } from '../src/project/assumptions.ts'
import { newProject } from '../src/project/create.ts'
import type { Project } from '../src/project/types.ts'
import { appEntries, findApp } from '../src/ui/search/entries.ts'
import { settingsNow } from '../src/ui/search/settings.ts'
import { noteUse, usedLately } from '../src/ui/search/used.ts'
import { WORDS } from '../src/ui/search/words.ts'
import { denver } from './fixtures/denver/servers.ts'

const saved = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => { saved.set(key, value) } } })
beforeEach(() => saved.clear())
const KEY = 'mat3:search.used'
const DAY = 86_400_000

const project = denver()
const entries = appEntries(project)
const namesOf = (text: string) => find(entries, text).map(({ name }) => name)

test('names and planners’ words are found from the start of a word', () => {
  assert.deepEqual(namesOf('fleet').sort(), ['Operating Cost', 'Spare ratio'])
  assert.ok(namesOf('head').includes('Service Levels'))
  assert.equal(namesOf('par dem')[0], 'Paratransit demand')
  assert.equal(namesOf('Title VI')[0], 'Service Equity')
  assert.equal(namesOf('title 6')[0], 'Service Equity')
  assert.equal(namesOf('3/4 mile')[0], 'Paratransit')
  assert.equal(namesOf('o&m')[0], 'Operating Cost')
  assert.equal(namesOf('pullout')[0], 'Deadhead')
  assert.equal(namesOf('per 1,000')[0], 'Trips per 1,000 residents and jobs')
  assert.deepEqual(namesOf('SPARE  RÁTIO'), ['Spare ratio'])
})

test('nothing is found inside a word, by one letter or by signs alone', () => {
  for (const text of ['', ' ', 'c', 'enver', '(', '*', '\\', '[a', '.*', 'fleet denver']) assert.deepEqual(namesOf(text), [], text)
})

test('the exact name comes first, then names, other words and what a thing is part of', () => {
  const list = [{ id: 'a', name: 'Rate', part: 'Cost' }, { id: 'b', name: 'Budget', words: ['cost'] }, { id: 'c', name: 'Operating Cost' }, { id: 'd', name: 'Cost per rider' }, { id: 'e', name: 'Cost' }, { id: 'f', name: 'Total cost' }]
  assert.deepEqual(find(list, 'cost').map(({ id }) => id), ['e', 'd', 'c', 'f', 'b', 'a'])
  const all = namesOf('Cost')
  assert.ok(all.indexOf('Cost') === 0 && all.indexOf('Operating Cost') > 0)
})

test('every word leads to something, and every analysis has some', () => {
  const linkless = new Set(entries.map(({ id }) => id))
  for (const [id, words] of Object.entries(WORDS)) {
    assert.ok(linkless.has(id), id)
    assert.equal(new Set(words.map((word) => word.toLowerCase())).size, words.length, id)
  }
  for (const { kinds } of HEADINGS) for (const kind of kinds) assert.ok((WORDS[`analysis.${kind}`]?.length ?? 0) >= 2, kind)
  assert.equal(new Set(entries.map(({ id }) => id)).size, entries.length)
})

test('one place of every kind finds the kind', () => {
  for (const [one, name] of [['station', 'Stations'], ['clinic', 'Clinics'], ['pharmacy', 'Pharmacies'], ['school', 'Schools'], ['university', 'Colleges and universities'], ['library', 'Libraries'], ['supermarket', 'Supermarkets'], ['church', 'Places of worship'], ['post office', 'Post offices'], ['park', 'Parks']]) assert.ok(namesOf(one!).includes(name!), one)
})

test('an analysis that a project has nothing for says what it needs', () => {
  const [cost] = findApp(appEntries(newProject()), 'operating cost').analyses
  assert.equal(cost!.disabled, true)
  assert.equal(cost!.about, 'Needs a transit route')
  assert.equal(findApp(entries, 'operating cost').analyses[0]!.disabled, false)
})

const valueOf = (of: Project, id: string) => settingsNow(of).find((one) => one.id === id)
test('settings have their values', () => {
  const own = newProject()
  assert.equal(valueOf(own, 'setting.cost.Layover')!.value, '13%')
  assert.equal(valueOf(own, 'setting.cost.Rate per hour')!.value, '$200')
  assert.equal(valueOf(own, 'setting.near.Bus stops')!.value, '0.25 mi straight')
  assert.equal(valueOf(own, 'setting.dayParts.AM peak')!.value, 'From 6:00 AM')
  assert.equal(valueOf(own, 'setting.supported.Every 15 min')!.value, '12 households, 13 jobs')
  // Both of these stand for the median of the whole country until they are typed.
  assert.equal(valueOf(own, 'setting.paratransit.Rate per hour')!.value, null)
  own.study.paratransit = { perHour: 90 }
  assert.equal(valueOf(own, 'setting.paratransit.Rate per hour')!.value, '$90')
  assume(own, 'transferTime', 7)
  assert.equal(valueOf(own, 'setting.riding.Transfer time')!.value, '7 min')
  const rows = Object.values(GROUPS).reduce((sum, group) => sum + group.rows.length, 0)
  assert.equal(settingsNow(own).filter(({ section, field }) => section in GROUPS && field !== null).length, rows + 2)
})

test('deadhead leads to what the rate covers until its field shows', () => {
  const own = newProject()
  assert.deepEqual([valueOf(own, 'setting.cost.Deadhead')!.value, valueOf(own, 'setting.cost.Deadhead')!.leadsTo], [null, 'Rate covers'])
  own.study.cost.hours = 'platform'
  assert.deepEqual([valueOf(own, 'setting.cost.Deadhead')!.value, valueOf(own, 'setting.cost.Deadhead')!.leadsTo], ['12%', undefined])
})

test('the name of a class of transit routes is not in its id', () => {
  const own = newProject()
  own.study.standards = [{ id: 'x1', name: 'Secret line', every: 15, from: 360, to: 1320, perHour: null }]
  assert.equal(valueOf(own, 'setting.standards.x1')!.name, 'Secret line')
  assert.ok(settingsNow(own).every(({ id }) => !id.includes('Secret')))
})

test('what was used within four weeks is recent, and the rest was used before', () => {
  const now = 1_000 * DAY
  noteUse('old', now - 60 * DAY)
  noteUse('often', now - 40 * DAY)
  noteUse('often', now - 29 * DAY)
  noteUse('month', now - 27 * DAY)
  noteUse('today', now)
  assert.deepEqual(usedLately(now), { recent: ['today', 'month'], before: ['often', 'old'] })
})

test('the history holds the 100 latest and survives damage', () => {
  for (const text of ['{', '[]', 'null', '7', '{"a":3,"b":["x",1]}']) {
    saved.set(KEY, text)
    assert.deepEqual(usedLately(0), { recent: [], before: [] }, text)
  }
  for (let i = 0; i < 120; i++) noteUse(`id${i}`, i)
  assert.equal(Object.keys(JSON.parse(saved.get(KEY)!) as object).length, 100)
  assert.equal(usedLately(119).recent[0], 'id119')
})

test('storage that is blocked or full changes nothing else', () => {
  const blocked = () => { throw new Error('blocked') }
  const own = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')!
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: blocked, setItem: blocked } })
  noteUse('a')
  assert.deepEqual(usedLately(), { recent: [], before: [] })
  Object.defineProperty(globalThis, 'localStorage', own)
})
