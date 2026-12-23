// Reads a few files out of a ZIP on a server without downloading the rest of it.
import { inflateSync } from 'fflate'
import { FetchError, fetchBytes } from './fetchJson.ts'

/** Enough for the list of files at the end of a ZIP. */
const TAIL = 64 * 1024
const [END, ENTRY, FILE] = [0x06054b50, 0x02014b50, 0x04034b50]
/** Room for what comes before the data of a file: its name again, and extras. */
const HEAD = 30 + 1024

/** Those of `names` that are there and are no larger than `most` bytes, by name. Folders do not matter. */
export async function readZipParts(url: string, names: readonly string[], most: number, signal?: AbortSignal): Promise<Record<string, Uint8Array>> {
  const get = (bytes: readonly [number | '', number]) => fetchBytes(url, { signal, timeoutMs: 20_000, bytes })
  const tail = await get(['', TAIL])
  const view = new DataView(tail.buffer, tail.byteOffset, tail.length)
  let end = tail.length - 22
  while (end >= 0 && view.getUint32(end, true) !== END) end--
  if (end < 0) throw new FetchError('badData', 'Not a ZIP')
  let at = end - view.getUint32(end + 12, true)
  const found: Record<string, Uint8Array> = {}
  const wanted: { name: string; method: number; size: number; from: number }[] = []
  while (at >= 0 && at < end && view.getUint32(at, true) === ENTRY) {
    const [nameSize, extra, comment] = [28, 30, 32].map((offset) => view.getUint16(at + offset, true)) as [number, number, number]
    const name = new TextDecoder().decode(tail.subarray(at + 46, at + 46 + nameSize)).split('/').at(-1)!
    const size = view.getUint32(at + 20, true)
    if (names.includes(name) && size <= most) wanted.push({ name, method: view.getUint16(at + 10, true), size, from: view.getUint32(at + 42, true) })
    at += 46 + nameSize + extra + comment
  }
  await Promise.all(wanted.map(async ({ name, method, size, from }) => {
    const part = await get([from, from + HEAD + size])
    const head = new DataView(part.buffer, part.byteOffset, part.length)
    if (head.getUint32(0, true) !== FILE) throw new FetchError('badData', 'Not a ZIP')
    const start = 30 + head.getUint16(26, true) + head.getUint16(28, true)
    const data = part.subarray(start, start + size)
    found[name] = method ? inflateSync(data) : data
  }))
  return found
}
