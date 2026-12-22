import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FetchError, fetchJson } from '../src/data/fetchJson.ts'
import { parsePlaces, searchPlaces } from '../src/data/placeSearch.ts'

interface Call {
  url: string
  signal: AbortSignal | null | undefined
}

// A response, a network failure, or 'hang' for a request that waits until it is cancelled.
type Step = Response | Error | 'hang'

// Runs `run` with fetch replaced. Each request takes the next step, and every request is recorded.
async function withFetch<T>(steps: Step[], run: (calls: Call[]) => Promise<T>): Promise<T> {
  const original = globalThis.fetch
  const calls: Call[] = []
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const signal = init?.signal
    calls.push({ url: String(input), signal })
    const step = steps.shift()
    if (step === undefined) throw new Error('Unexpected request')
    if (step === 'hang') {
      return new Promise<Response>((_, reject) => {
        signal?.addEventListener('abort', () => reject(signal?.reason))
      })
    }
    if (step instanceof Error) throw step
    return step
  }) as typeof fetch
  try {
    return await run(calls)
  } finally {
    globalThis.fetch = original
  }
}

const URL_UNDER_TEST = 'https://example.test/data'
const reasonOf = (error: unknown) => (error instanceof FetchError ? error.reason : null)

test('fetchJson returns the parsed body from one request', async () => {
  await withFetch([new Response('{"ok":true}', { status: 200 })], async (calls) => {
    assert.deepEqual(await fetchJson(URL_UNDER_TEST), { ok: true })
    assert.equal(calls.length, 1)
  })
})

test('a network failure is retried once, then reported as offline', async () => {
  await withFetch([new TypeError('fetch failed'), new TypeError('fetch failed')], async (calls) => {
    await assert.rejects(fetchJson(URL_UNDER_TEST, { waitMs: 0 }), (error) => reasonOf(error) === 'offline')
    assert.equal(calls.length, 2)
  })
})

test('a retry that succeeds returns the data', async () => {
  await withFetch([new TypeError('fetch failed'), new Response('[1]', { status: 200 })], async (calls) => {
    assert.deepEqual(await fetchJson(URL_UNDER_TEST, { waitMs: 0 }), [1])
    assert.equal(calls.length, 2)
  })
})

test('a timeout is retried once, then reported as timeout', async () => {
  await withFetch(['hang', 'hang'], async (calls) => {
    await assert.rejects(fetchJson(URL_UNDER_TEST, { timeoutMs: 10, waitMs: 0 }), (error) => reasonOf(error) === 'timeout')
    assert.equal(calls.length, 2)
  })
})

test('429 and 5xx are retried once, then reported as busy', async () => {
  await withFetch([new Response('', { status: 429 }), new Response('', { status: 503 })], async (calls) => {
    await assert.rejects(fetchJson(URL_UNDER_TEST, { waitMs: 0 }), (error) => reasonOf(error) === 'busy')
    assert.equal(calls.length, 2)
  })
})

test('another bad status fails at once as refused', async () => {
  await withFetch([new Response('', { status: 404 })], async (calls) => {
    await assert.rejects(fetchJson(URL_UNDER_TEST, { waitMs: 0 }), (error) => reasonOf(error) === 'refused')
    assert.equal(calls.length, 1)
  })
})

test('a body that is not JSON fails at once as badData', async () => {
  await withFetch([new Response('<html>', { status: 200 })], async (calls) => {
    await assert.rejects(fetchJson(URL_UNDER_TEST, { waitMs: 0 }), (error) => reasonOf(error) === 'badData')
    assert.equal(calls.length, 1)
  })
})

test('cancelling a request fails with AbortError and is not retried', async () => {
  const controller = new AbortController()
  await withFetch(['hang'], async (calls) => {
    const pending = fetchJson(URL_UNDER_TEST, { signal: controller.signal, waitMs: 0 })
    setTimeout(() => controller.abort(), 5)
    await assert.rejects(pending, { name: 'AbortError' })
    assert.equal(calls.length, 1)
  })
})

test('cancelling during the retry wait fails at once', async () => {
  const controller = new AbortController()
  await withFetch([new TypeError('fetch failed')], async (calls) => {
    const pending = fetchJson(URL_UNDER_TEST, { signal: controller.signal, waitMs: 5000 })
    setTimeout(() => controller.abort(), 5)
    await assert.rejects(pending, { name: 'AbortError' })
    assert.equal(calls.length, 1)
  })
})

test('a typed coordinate pair is one place, with no request', async () => {
  await withFetch([], async (calls) => {
    const places = await searchPlaces('39.7392, -104.9903', [-105, 40])
    assert.deepEqual(places, [{ name: '39.73920, -104.99030', context: '', at: [-104.9903, 39.7392], zoom: 16 }])
    assert.equal(calls.length, 0)
  })
})

test('a place name asks for five results in a two-degree view around the map', async () => {
  await withFetch([new Response('[]', { status: 200 })], async (calls) => {
    assert.deepEqual(await searchPlaces('  Union Station ', [-105, 40]), [])
    assert.equal(
      calls[0]?.url,
      'https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=5&q=Union%20Station&viewbox=-107,42,-103,38&bounded=0',
    )
  })
})

test('an empty search returns nothing and makes no request', async () => {
  await withFetch([], async (calls) => {
    assert.deepEqual(await searchPlaces('   ', [0, 0]), [])
    assert.equal(calls.length, 0)
  })
})

const SAMPLE = [
  {
    name: 'Union Station',
    display_name: 'Union Station, Wynkoop Street, Denver, Denver County, Colorado, 80202, United States',
    lat: '39.7528',
    lon: '-104.9995',
    type: 'railway',
    addresstype: 'railway',
    boundingbox: ['39.7520', '39.7536', '-105.0002', '-104.9988'],
    address: { railway: 'Union Station', city: 'Denver', county: 'Denver County', state: 'Colorado', country: 'United States', country_code: 'us' },
  },
  {
    name: '',
    display_name: 'Colfax Avenue, Denver, Denver County, Colorado, United States',
    lat: '39.7403',
    lon: '-104.9737',
    type: 'residential',
    addresstype: 'road',
    boundingbox: ['39.7380', '39.7426', '-104.9800', '-104.9650'],
    address: { road: 'Colfax Avenue', city: 'Denver', county: 'Denver County', state: 'Colorado' },
  },
  {
    name: 'Boulder',
    display_name: 'Boulder, Boulder County, Colorado, United States',
    lat: '40.0150',
    lon: '-105.2705',
    type: 'administrative',
    addresstype: 'city',
    address: { city: 'Boulder', state: 'Colorado' },
  },
]

test('parsePlaces reads name, context, coordinates, bounds and zoom from a sample of three results', () => {
  assert.deepEqual(parsePlaces(SAMPLE), [
    {
      name: 'Union Station',
      context: 'Denver, Denver County, Colorado',
      at: [-104.9995, 39.7528],
      bounds: [[-105.0002, 39.752], [-104.9988, 39.7536]],
      zoom: 13,
    },
    {
      name: 'Colfax Avenue',
      context: 'Denver, Denver County, Colorado',
      at: [-104.9737, 39.7403],
      bounds: [[-104.98, 39.738], [-104.965, 39.7426]],
      zoom: 15,
    },
    { name: 'Boulder', context: 'Colorado', at: [-105.2705, 40.015], zoom: 12 },
  ])
})

test('parsePlaces drops results without coordinates and keeps the first of two with the same name and context', () => {
  const boulderAgain = { ...SAMPLE[2], lat: '40.5000' }
  const noCoordinates = { name: 'Nowhere', display_name: 'Nowhere', lat: '', lon: '' }
  const places = parsePlaces([null, noCoordinates, SAMPLE[2], boulderAgain])
  assert.deepEqual(places, [{ name: 'Boulder', context: 'Colorado', at: [-105.2705, 40.015], zoom: 12 }])
})

test('parsePlaces uses the zoom for a listed kind and the default for an unlisted one', () => {
  // Each sample has its own name, so the duplicate rule does not merge them.
  const at = (name: string, extra: Record<string, string>) => ({ name, display_name: name, lat: '39', lon: '-105', ...extra })
  const zooms = parsePlaces([
    at('House', { type: 'house' }),
    at('Colorado', { type: 'administrative', addresstype: 'state' }),
    at('Mystery', { type: 'mystery' }),
  ]).map((place) => place.zoom)
  assert.deepEqual(zooms, [17, 7, 13])
})

test('parsePlaces fails with badData when the data is not a list', () => {
  assert.throws(() => parsePlaces({ error: 'rate limited' }), (error) => reasonOf(error) === 'badData')
})
