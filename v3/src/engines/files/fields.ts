// What the readers and writers of every format agree on: names, colors, places and rings.
import type { LngLat } from '../paths.ts'
import { FileError } from './shapes.ts'
import type { FieldValue, FileShape, FileShapes, Geometry } from './shapes.ts'

const NAMES = ['name', 'stop_name', 'route_long_name', 'route_name', 'label', 'title']

/** The column that names things. */
export function nameField(names: readonly string[]): string | undefined {
  const lower = names.map((name) => name.toLowerCase())
  const exact = NAMES.map((name) => lower.indexOf(name)).find((index) => index >= 0)
  return names[exact ?? lower.findIndex((name) => name.endsWith('name') || name.startsWith('name'))]
}

/** Every column that any of some rows has, in the order of the file. A row leaves out the ones it has no value for. */
export function columnsOf(rows: Iterable<Readonly<Record<string, unknown>> | null>): string[] {
  const all: string[] = []
  const seen = new Set<string>()
  for (const row of rows) {
    let before: string | undefined
    for (const key of Object.keys(row ?? {})) {
      if (!seen.has(key)) {
        seen.add(key)
        all.splice(before === undefined ? 0 : all.indexOf(before) + 1, 0, key)
      }
      before = key
    }
  }
  return all
}

/** A hex color as #rrggbb, or nothing when the value is not one. */
export function toHex(color: unknown): string | undefined {
  if (typeof color !== 'string') return undefined
  const [, short, long] = /^(?:#([0-9a-f]{3})|#?([0-9a-f]{6}))$/i.exec(color.trim()) ?? []
  const hex = long ?? (short && [...short].map((digit) => digit + digit).join(''))
  return hex ? `#${hex.toLowerCase()}` : undefined
}

/** Removes a usable "color" column from the fields and returns its color. */
export function takeColor(fields: Record<string, FieldValue>): string | undefined {
  const key = Object.keys(fields).find((name) => name.toLowerCase() === 'color')
  const color = key === undefined ? undefined : toHex(fields[key])
  if (color) delete fields[key!]
  return color
}

export const NUMBER = /^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i
/** A number where the text plainly is one. Leading zeros and very long runs of digits are codes, which a number would damage. */
export function valueOf(text: string): FieldValue {
  const plain = text.trim()
  const mantissa = plain.split(/e/i)[0]!
  const isNumber = NUMBER.test(plain) && !plain.startsWith('+') && !plain.endsWith('.') && !/^-?0\d/.test(plain) && mantissa.replace(/\D/g, '').length <= 15
  return isNumber && Number.isFinite(Number(plain)) ? Number(plain) : text
}

/** Whether a place can be a longitude and latitude. False for anything that is not a number. */
export const inRange = (lng: number, lat: number): boolean => Math.abs(lng) <= 180 && Math.abs(lat) <= 90

/** The ring, ending where it starts. */
export function closeRing(ring: LngLat[]): LngLat[] {
  const first = ring[0]
  const last = ring.at(-1)
  return !first || !last || (first[0] === last[0] && first[1] === last[1]) ? ring : [...ring, [first[0], first[1]]]
}

/** Positive when the ring runs counterclockwise. Measured from its first place, so large coordinates keep their precision. */
export function signedArea(ring: readonly LngLat[]): number {
  const [x0, y0] = ring[0] ?? [0, 0]
  let sum = 0
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1]!
    const [bx, by] = ring[i]!
    sum += (ax - x0) * (by - y0) - (bx - x0) * (ay - y0)
  }
  return sum / 2
}

/**
 * Reads the rows or shapes of a file one by one. A place out of range is a mistake in its row, which is skipped. When most
 * are, the file is in another projection.
 */
export function gather<T>(records: Iterable<T>, read: (record: T) => FileShapes): FileShapes {
  const shapes: FileShape[] = []
  let skipped = 0
  let elsewhere = 0
  for (const record of records) {
    try {
      const one = read(record)
      shapes.push(...one.shapes)
      skipped += one.skipped
    } catch (error) {
      if (!(error instanceof FileError && error.problem === 'projection')) throw error
      elsewhere++
    }
  }
  if (elsewhere > shapes.length) throw new FileError('projection')
  return { shapes, skipped: skipped + elsewhere }
}

/** One shape per geometry; names after the first are numbered so the parts can be told apart. */
export function partShapes(geometries: readonly Geometry[], name: string | undefined, color: string | undefined, fields: Record<string, FieldValue>): FileShape[] {
  return geometries.map((geometry, i) => ({
    geometry,
    ...(name !== undefined && { name: i ? `${name} ${i + 1}` : name }),
    ...(color && { color }),
    fields: { ...fields },
  }))
}
