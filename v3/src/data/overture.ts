// Streets from Overture Maps: a free monthly copy of OpenStreetMap, in one large file of map tiles. Only the parts needed are read.
import { PMTiles, ResolvedValueCache, type Source } from 'pmtiles'
import type { Box } from '../engines/prefetchGrid.ts'
import { keep, readKept } from './cache.ts'
import { FetchError, fetchBytes, fetchText } from './fetchJson.ts'
import { piecesIn, TILE_ZOOM, tilesIn, type Piece } from './streetTiles.ts'

const HOST = 'https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/'

const partsOf = (url: string): Source => ({
  getKey: () => url,
  getBytes: async (at, length, signal) => ({ data: (await fetchBytes(url, { signal, timeoutMs: 30_000, retries: 0, bytes: [at, at + length - 1] })).buffer as ArrayBuffer }),
})

let opening: Promise<PMTiles> | null = null
/** Where the newest file was found, kept for a day. */
const FOLDER = 'overture:folder'
async function fileIn(folder: string): Promise<PMTiles> {
  // The library's other cache holds on to failures.
  const file = new PMTiles(partsOf(`${HOST}${folder}transportation.pmtiles`), new ResolvedValueCache())
  await file.getHeader()
  return file
}
/** The newest file. They are deleted after two months, so no address can be written down here. */
async function open(): Promise<PMTiles> {
  const kept = await readKept<string>(FOLDER)
  if (kept && Date.now() - kept.at < 86_400_000) {
    // If it is gone, the list says what there is instead.
    const file = await fileIn(kept.value).catch(() => null)
    if (file) return file
  }
  const listed = await fetchText(`${HOST}?list-type=2&prefix=tiles/&delimiter=/`)
  let failure: unknown = new FetchError('badData', 'No street file is listed')
  for (const [, folder] of [...listed.matchAll(/<Prefix>(tiles\/[\d.-]+\/)<\/Prefix>/g)].sort(([, a], [, b]) => (a! < b! ? 1 : -1))) {
    try {
      const file = await fileIn(folder!)
      void keep(FOLDER, folder)
      return file
    } catch (error) {
      // The newest may still be on its way.
      failure = error
    }
  }
  throw failure
}

/** Tiles held in memory: neighboring squares share them. */
const HELD = 24
const held = new Map<string, Promise<Piece[]>>()
function tile(col: number, row: number): Promise<Piece[]> {
  const key = `${col},${row}`
  let reading = held.get(key)
  if (!reading) {
    held.set(key, reading = read(col, row))
    reading.catch(() => held.delete(key))
    for (const old of [...held.keys()].slice(0, Math.max(0, held.size - HELD))) held.delete(old)
  }
  return reading
}
async function read(col: number, row: number): Promise<Piece[]> {
  if (!opening) {
    opening = open()
    opening.catch(() => { opening = null })
  }
  const found = await (await opening).getZxy(TILE_ZOOM, col, row)
  return found ? piecesIn(new Uint8Array(found.data), col, row) : []
}

/** After a failure the next asks fail at once for a while, since each would wait as long as the last. */
const REST_MS = 5 * 60_000
let resting: { until: number; error: FetchError } | null = null
export const askOvertureAgain = (): void => { resting = null }

/** The pieces of street in the tiles a box touches. */
export async function overtureStreets(box: Box): Promise<Piece[]> {
  if (resting && Date.now() < resting.until) throw resting.error
  try {
    return (await Promise.all(tilesIn(box).map(({ col, row }) => tile(col, row)))).flat()
  } catch (error) {
    // Anything else is a file laid out in some new way.
    const known = error instanceof FetchError ? error : new FetchError('badData', String(error))
    resting = { until: Date.now() + REST_MS, error: known }
    throw known
  }
}
