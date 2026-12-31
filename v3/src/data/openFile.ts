// Recognizes files by what is in them, whatever they are called. Runs in the worker.
import { unzipSync } from 'fflate'
import proj4 from 'proj4'
import { areaTable } from '../engines/files/areaTable.ts'
import { placeColumns, readTable, shapesFrom, type Places, type Table } from '../engines/files/csv.ts'
import { shapesFromGeoJson } from '../engines/files/geojson.ts'
import { layersOf, type Converter } from '../engines/files/geopackage.ts'
import { shapesFromKml } from '../engines/files/kml.ts'
import { shapesFromShapefile } from '../engines/files/shapefile.ts'
import { FileError, type FileProblem, type FileShape, type FileShapes } from '../engines/files/shapes.ts'
import { isSqlite } from '../engines/files/sqlite.ts'
import { OpenError, type OpenProblem } from '../project/open.ts'
import { unpackProject, type PackedFile } from '../project/projectFile.ts'
import { isSession, readSession } from '../project/readSession.ts'
import type { LngLat, Project } from '../project/types.ts'
import { countTable, type CountProblem, type CountRow, type CountTable } from '../engines/riderCounts.ts'
import { shapesOf } from './census.ts'
import { timesIn } from './feeds.ts'
import { FetchError } from './fetchJson.ts'

export interface GivenFile { name: string; data: Blob }
/** The shapes of one file, or of one file in a ZIP. */
export interface ShapeSet {
  /** Tells apart files of the same name, and stays the same when they are read again. */
  key: string
  name: string
  shapes: FileShape[]
  skipped: number
  /** Set for a CSV: its columns, and which of them place the rows, if that is known. */
  table?: { columns: string[]; places: Places | null }
  /** Boardings, in a CSV that has them. */
  counts?: CountRow[]
  countSource?: CountTable
  countProblem?: CountProblem
  /** What a table without places holds, until they are found. */
  unplaced?: Table
}
/** A transit feed, still packed. Its tables are read once it is in the browser's files. */
export interface FeedFile { name: string; data: Blob }
export interface Unread { name: string; problem: FileProblem | OpenProblem | CountProblem['problem'] | 'noMatch' | 'noAreas'; /** The rows it is about. */ rows?: string[] }
export interface Found {
  /** A project, or a session of the current app. Whatever came with it is left out. */
  project?: { project: Project; files: PackedFile[] }
  sets: ShapeSet[]
  feeds: FeedFile[]
  unread: Unread[]
}

interface Entry { key: string; name: string; bytes: Uint8Array }

/** Reads everything it can. `places` gives the place columns of a CSV by its key. */
export async function openFiles({ files, places = {} }: { files: GivenFile[]; places?: Record<string, Places> }): Promise<Found> {
  const loose: Entry[] = []
  const found: Found = { sets: [], feeds: [], unread: [] }
  /** The dropped file each entry came from, for naming what could not be read. */
  const read = async (from: string, work: () => Found | Promise<Found>) => {
    try {
      const { project, sets, feeds, unread } = await work()
      if (project) found.project ??= project
      found.sets.push(...sets)
      found.feeds.push(...feeds)
      found.unread.push(...unread)
    } catch (error) {
      if (!(error instanceof FileError || error instanceof OpenError)) throw error
      found.unread.push({ name: from, problem: error.problem })
    }
  }
  for (const [i, { name, data }] of files.entries()) {
    const entry: Entry = { key: String(i), name, bytes: new Uint8Array(await data.arrayBuffer()) }
    if (isZip(entry.bytes)) await read(name, () => readZip(entry, places, data))
    else loose.push(entry)
  }
  // Dropped together, so that the parts of a shapefile find each other.
  for (const group of together(loose)) await read(group[0]!.name, () => readEntries(group, places))
  for (const set of found.sets) await placeAreas(set, found.unread)
  // A table packed with layers is most often about them, and has nothing to be placed by.
  const kept = found.sets.filter((set) => set.shapes.length || set.table)
  if (!kept.length && !found.unread.length) found.unread.push(...found.sets.map(({ name }) => ({ name, problem: 'empty' as const })))
  return { ...found, sets: kept }
}
/** A table by census area has the shapes of those. */
async function placeAreas(set: ShapeSet, unread: Unread[]): Promise<void> {
  const { unplaced } = set
  delete set.unplaced
  const table = unplaced && !set.counts && !set.countSource && areaTable(unplaced)
  if (!table) return
  try {
    const shapes = await shapesOf([...table.rows.keys()], table.level)
    if (!shapes.size) return
    set.shapes = [...table.rows].flatMap(([geoid, fields]) => { const parts = shapes.get(geoid); return parts ? [{ geometry: { type: 'polygon' as const, parts }, fields }] : [] })
    set.skipped = table.skipped + table.rows.size - set.shapes.length
    delete set.table
  } catch (error) {
    if (!(error instanceof FetchError)) throw error
    unread.push({ name: set.name, problem: 'noAreas' })
  }
}

const isZip = (bytes: Uint8Array) => bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 3 || bytes[2] === 5)
const isShp = ({ bytes }: Entry) => bytes.length >= 100 && new DataView(bytes.buffer, bytes.byteOffset).getInt32(0) === 9994
const stem = (name: string) => name.replace(/^.*[/\\]/, '').replace(/\.[^.]*$/, '')
const ending = (name: string) => /\.([^./\\]*)$/.exec(name)?.[1]?.toLowerCase() ?? ''
/** The parts of a shapefile share everything but the ending. */
const whole = (name: string) => name.replace(/(\.shp)?\.[^.]*$/i, '').toLowerCase()
const PARTS = new Set(['shx', 'dbf', 'prj', 'cpg', 'sbn', 'sbx', 'xml', 'qpj', 'qix', 'qmd', 'fbn', 'fbx', 'ain', 'aih', 'atx', 'ixs', 'mxs', 'lyr'])

/** Each shapefile with its parts, and every other file by itself. */
function together(entries: Entry[]): Entry[][] {
  const shapefiles = entries.filter((entry) => isShp(entry) && !PARTS.has(ending(entry.name))).map((shp) => [shp, ...entries.filter((entry) => entry !== shp && PARTS.has(ending(entry.name)) && whole(entry.name) === whole(shp.name))])
  const taken = new Set(shapefiles.flat())
  return [...shapefiles, ...entries.filter((entry) => !taken.has(entry)).map((entry) => [entry])]
}

function readZip({ key, name, bytes }: Entry, places: Record<string, Places>, data?: Blob): Found {
  let entries: Entry[]
  try {
    // Unpacking a feed takes long, and its names are enough to know it by.
    let isFeed = false
    unzipSync(bytes, { filter: (file) => { isFeed ||= timesIn(file.name) !== null; return false } })
    if (isFeed) return { sets: [], feeds: [{ name: stem(name), data: data ?? new Blob([bytes as BlobPart]) }], unread: [] }
    entries = Object.entries(unzipSync(bytes, { filter: (file) => !/(^|\/)(__MACOSX\/|\.)|\/$/.test(file.name) })).map(([path, data]) => ({ key: `${key}/${path}`, name: path, bytes: data }))
  } catch {
    throw new FileError('unreadable')
  }
  const packed = unpackProject(entries)
  if (packed) return { project: packed, sets: [], feeds: [], unread: [] }
  const found: Found = { sets: [], feeds: [], unread: [] }
  let problem: FileProblem | OpenProblem = 'unreadable'
  // Some agencies pack one feed for buses and one for trains together.
  for (const entry of entries.filter((one) => isZip(one.bytes))) {
    try {
      found.feeds.push(...readZip(entry, places).feeds)
    } catch (error) {
      if (!(error instanceof FileError)) throw error
    }
  }
  for (const group of together(entries.filter((one) => !isZip(one.bytes)))) {
    try {
      const one = readEntries(group, places)
      if (one.project) return one
      // A KMZ holds one file, always called doc.kml.
      found.sets.push(...one.sets.map((set) => (set.name === 'doc' ? { ...set, name: stem(name) } : set)))
    } catch (error) {
      // Pictures, notes and the like.
      if (!(error instanceof FileError || error instanceof OpenError)) throw error
      if (error.problem !== 'unreadable') problem = error.problem
    }
  }
  if (!found.sets.length && !found.feeds.length) throw new FileError(problem as FileProblem)
  return found
}

/** One file, or a shapefile with its parts. */
function readEntries([entry, ...parts]: Entry[], places: Record<string, Places>): Found {
  const { key, name, bytes } = entry!
  const as = (shapes: FileShapes): Found => {
    if (!shapes.shapes.length) throw new FileError('empty')
    return { sets: [{ key, name: stem(name), ...shapes }], feeds: [], unread: [] }
  }
  if (isShp(entry!)) {
    const part = (kind: string) => parts.find((one) => ending(one.name) === kind)?.bytes
    const [prj, cpg] = [part('prj'), part('cpg')]
    return as(shapesFromShapefile(bytes, part('dbf'), { encoding: cpg && textOf(cpg).trim(), toLngLat: prj && fromProjection(textOf(prj)) }))
  }
  if (isSqlite(bytes)) return readPackage(entry!, places)
  if (PARTS.has(ending(name)) && ending(name) !== 'xml') throw new FileError('unreadable')
  const text = textOf(bytes)
  const start = text.trimStart()[0]
  if (start === '{' || start === '[') {
    let data: unknown
    try {
      data = JSON.parse(text)
    } catch {
      throw new FileError('unreadable')
    }
    if (isSession(data)) return { project: { project: sessionFrom(data, stem(name)), files: [] }, sets: [], feeds: [], unread: [] }
    return as(shapesFromGeoJson(data))
  }
  if (start === '<') return as(shapesFromKml(text))
  const table = readTable(text)
  if (table.columns.length < 2 || !table.rows.length) throw new FileError('unreadable')
  return { sets: [{ key, name: stem(name), ...placeRows(table, places[key]) }], feeds: [], unread: [] }
}

function readPackage({ key, name, bytes }: Entry, places: Record<string, Places>): Found {
  const found: Found = { sets: [], feeds: [], unread: [] }
  for (const [i, layer] of layersOf(bytes, fromDefinition).entries()) {
    const own = `${key}/${i}`
    if ('problem' in layer) found.unread.push({ name: layer.name, problem: layer.problem })
    else if ('shapes' in layer) found.sets.push({ key: own, ...layer })
    else {
      const { table, ...placed } = placeRows(layer.table, places[own])
      found.sets.push({ key: own, name: layer.name, ...placed, ...((table?.places || placed.counts || placed.countSource || placed.countProblem) && { table }) })
    }
  }
  if (!found.sets.length && !found.unread.length) throw new FileError('empty')
  // One layer is what the file is about, whatever it is called inside.
  if (found.sets.length === 1 && !found.unread.length) found.sets[0]!.name = stem(name)
  return found
}

/** Anything can be wrong in a file someone has edited. */
function sessionFrom(data: Parameters<typeof readSession>[0], name: string): Project {
  try {
    return readSession(data, name)
  } catch (error) {
    throw error instanceof OpenError ? error : new OpenError('damaged')
  }
}

/** Without places, a table is still to be asked about: its columns come back with no shapes. */
function placeRows(table: Table, byHand: Places | undefined): FileShapes & Pick<ShapeSet, 'table' | 'counts' | 'countSource' | 'countProblem' | 'unplaced'> {
  const chosen = byHand ?? placeColumns(table)
  const { columns } = table
  const source = countTable(table)
  const boardings = !source ? {} : 'problem' in source ? { countProblem: source }
    : source.fields.length ? { countSource: source } : { counts: source.rows }
  if (!chosen) return { shapes: [], skipped: 0, ...boardings, unplaced: table, table: { columns, places: null } }
  try {
    const found = shapesFrom(table, chosen)
    return { ...found, ...boardings, table: { columns, places: byHand ?? (found.shapes.length ? chosen : null) } }
  } catch (error) {
    // Columns chosen by hand that hold something else can be chosen again.
    if (!byHand || !(error instanceof FileError)) throw error
    return { shapes: [], skipped: table.rows.length, table: { columns, places: byHand } }
  }
}

/** UTF-8, else what Excel and older Windows programs write. */
function textOf(bytes: Uint8Array): string {
  const mark = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : null
  // No text holds a zero, so this is some other kind of file.
  if (!mark && bytes.subarray(0, 4096).includes(0)) throw new FileError('unreadable')
  try {
    return new TextDecoder(mark ?? 'utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

/** Converts from the projection a .prj file describes. */
function fromProjection(text: string): ((place: LngLat) => LngLat) | undefined {
  // Already in degrees. The difference between the common datums is a few meters at most.
  return /^\s*GEOGCS/i.test(text) ? undefined : fromDefinition({ def: text })
}
function fromDefinition({ def }: Pick<Parameters<Converter>[0], 'def'>): (place: LngLat) => LngLat {
  try {
    const { forward } = proj4(def.trim(), 'EPSG:4326')
    return (place) => {
      const [lng, lat] = forward(place)
      return [lng, lat]
    }
  } catch {
    throw new FileError('projection')
  }
}
