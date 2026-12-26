// What stays open in the worker so that the next calculation does not read it again: feeds, jobs by state, tables of the
// survey. Everything on it is also in the browser's storage. Together they may take a certain size, and what was used
// longest ago goes first.

const MB = 1024 * 1024
/** For the memory of a device in GB, which only some browsers tell. They say 8 for anything above. */
export const roomFor = (gigabytes: number | undefined): number => (gigabytes === undefined ? 300 : gigabytes >= 8 ? 500 : gigabytes >= 4 ? 250 : 120) * MB
let room = roomFor((globalThis.navigator as { deviceMemory?: number } | undefined)?.deviceMemory)

interface Held { value: Promise<unknown>; /** Null while it is being read. */ bytes: number | null }
/** The one used last at the end. */
const held = new Map<string, Held>()

export interface Shelf<T> {
  /** What is there, or else what `read` brings. A failure or null is not kept, so the next to ask reads again. */
  take: (key: string, read: () => Promise<T>) => Promise<T>
  /** Lets go of all but those named. */
  keepOnly: (keys: ReadonlySet<string>) => void
}
export function createShelf<T>(name: string, bytesOf: (value: NonNullable<T>) => number): Shelf<T> {
  const start = `${name}:`
  return {
    take(key, read) {
      const id = start + key
      const before = held.get(id)
      const one: Held = before ?? { value: read(), bytes: null }
      held.delete(id)
      held.set(id, one)
      if (!before) {
        const drop = () => { if (held.get(id) === one) held.delete(id) }
        one.value.then((value) => {
          if (value === null || value === undefined) return drop()
          one.bytes = bytesOf(value as NonNullable<T>)
          makeRoom()
        }, drop)
      }
      return one.value as Promise<T>
    },
    keepOnly(keys) {
      for (const [id, { bytes }] of held) if (id.startsWith(start) && bytes !== null && !keys.has(id.slice(start.length))) held.delete(id)
    },
  }
}
/** The one used last stays, however large it is. */
function makeRoom(): void {
  let used = 0
  for (const { bytes } of held.values()) used += bytes ?? 0
  const last = [...held.keys()].at(-1)
  for (const [id, { bytes }] of held) {
    if (used <= room) return
    if (bytes === null || id === last) continue
    held.delete(id)
    used -= bytes
  }
}
/** For tests. */
export const setRoom = (bytes: number): void => { room = bytes }
export const onShelf = (): string[] => [...held.keys()]
