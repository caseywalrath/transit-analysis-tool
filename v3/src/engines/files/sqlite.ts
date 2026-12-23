// Reads the tables of a SQLite database file, whose layout is at sqlite.org/fileformat2.html. Rows in order, no queries.

export type SqlValue = string | number | Uint8Array | null
export interface SqlColumn { name: string; type: string; isKey: boolean }
export interface SqlTable { name: string; columns: SqlColumn[]; rows: () => Generator<SqlValue[]> }

export class SqliteError extends Error {}
const bad = (what: string): never => { throw new SqliteError(what) }

const MAGIC = 'SQLite format 3\0'
export const isSqlite = (bytes: Uint8Array): boolean => bytes.length >= 512 && [...MAGIC].every((letter, i) => bytes[i] === letter.charCodeAt(0))

const [INNER, LEAF] = [5, 13]

/** Every table by its name in lower case, since names in SQL have no case. */
export function openSqlite(bytes: Uint8Array): Map<string, SqlTable> {
  if (!isSqlite(bytes)) bad('Not a database')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const size = view.getUint16(16) === 1 ? 65536 : view.getUint16(16)
  const usable = size - bytes[20]!
  const text = new TextDecoder(['utf-8', 'utf-16le', 'utf-16be'][view.getUint32(56) - 1] ?? 'utf-8')
  const pages = Math.floor(bytes.length / size)
  /** The most of a row that is kept beside others. The rest is on pages of its own. */
  const most = usable - 35
  const least = Math.floor(((usable - 12) * 32) / 255) - 23

  /** A number of one to nine bytes, and where it ends. */
  const varint = (at: number, data = bytes): [number, number] => {
    let value = 0
    for (let i = 0; i < 7; i++) {
      const byte = data[at + i]!
      value = value * 128 + (byte & 127)
      if (byte < 128) return [value, at + i + 1]
    }
    // Longer than a number holds exactly, and negative when all nine are used.
    let long = BigInt(value)
    const byte = data[at + 7]!
    long = long * 128n + BigInt(byte & 127)
    if (byte < 128) return [Number(long), at + 8]
    return [Number(BigInt.asIntN(64, long * 256n + BigInt(data[at + 8]!))), at + 9]
  }
  function payload(at: number, length: number): Uint8Array {
    if (length <= most) return bytes.subarray(at, at + length)
    if (length > bytes.length) bad('Row is too long')
    const wanted = least + ((length - least) % (usable - 4))
    const here = wanted <= most ? wanted : least
    const all = new Uint8Array(length)
    all.set(bytes.subarray(at, at + here))
    let page = view.getUint32(at + here)
    for (let done = here; done < length; ) {
      if (page < 1 || page > pages) bad('Row is cut off')
      const start = (page - 1) * size
      const part = bytes.subarray(start + 4, start + 4 + Math.min(usable - 4, length - done))
      all.set(part, done)
      done += part.length
      page = view.getUint32(start)
    }
    return all
  }
  function record(data: Uint8Array): SqlValue[] {
    const inside = new DataView(data.buffer, data.byteOffset, data.byteLength)
    const values: SqlValue[] = []
    let [end, head] = varint(0, data)
    let at = end
    while (head < end) {
      const [kind, next] = varint(head, data)
      head = next
      if (kind >= 12) {
        const length = Math.floor((kind - 12) / 2)
        const part = data.subarray(at, at + length)
        values.push(kind % 2 ? text.decode(part) : part)
        at += length
      } else if (kind === 7) { values.push(inside.getFloat64(at)); at += 8 }
      else if (kind === 8 || kind === 9) values.push(kind - 8)
      else if (kind === 6) { values.push(Number(inside.getBigInt64(at))); at += 8 }
      else if (kind >= 1 && kind <= 5) {
        const length = kind === 5 ? 6 : kind
        let value = inside.getInt8(at)
        for (let i = 1; i < length; i++) value = value * 256 + data[at + i]!
        values.push(value)
        at += length
      } else values.push(null)
    }
    return values
  }
  function* rowsAt(page: number, seen: Set<number>): Generator<[number, SqlValue[]]> {
    if (page < 1 || page > pages || seen.has(page)) bad('Pages are mixed up')
    seen.add(page)
    const start = (page - 1) * size
    // The first page starts with the header of the file.
    const head = start + (page === 1 ? 100 : 0)
    const kind = bytes[head]!
    if (kind !== INNER && kind !== LEAF) bad('Not a table')
    const cells = view.getUint16(head + 3)
    for (let i = 0; i < cells; i++) {
      const cell = start + view.getUint16(head + (kind === INNER ? 12 : 8) + 2 * i)
      if (kind === INNER) { yield* rowsAt(view.getUint32(cell), seen); continue }
      const [length, afterLength] = varint(cell)
      const [id, from] = varint(afterLength)
      yield [id, record(payload(from, length))]
    }
    if (kind === INNER) yield* rowsAt(view.getUint32(head + 8), seen)
  }

  const tables = new Map<string, SqlTable>()
  for (const [, [type, name, , root, sql]] of rowsAt(1, new Set())) {
    // Without row ids, rows are kept in another way that no GeoPackage uses.
    if (type !== 'table' || typeof name !== 'string' || typeof root !== 'number' || typeof sql !== 'string' || /\bWITHOUT\s+ROWID\s*$/i.test(sql)) continue
    const columns = columnsIn(sql)
    const key = columns.filter(({ isKey }) => isKey).length === 1 ? columns.findIndex(({ isKey, type: kind }) => isKey && kind.toUpperCase() === 'INTEGER') : -1
    tables.set(name.toLowerCase(), {
      name, columns,
      *rows() {
        for (const [id, values] of rowsAt(root, new Set())) {
          // Columns added later are missing from the rows before them, and a whole number as the key is kept as the row's id only.
          yield columns.map((_, i) => (i === key ? id : values[i] ?? null))
        }
      },
    })
  }
  return tables
}

const QUOTES: Record<string, string> = { '"': '"', '`': '`', '[': ']', "'": "'" }
/** A name, quoted or not, a mark, or a group in parentheses as one piece. */
function piecesOf(sql: string): string[] {
  const pieces: string[] = []
  for (let i = 0; i < sql.length; ) {
    const char = sql[i]!
    const start = i
    if (/\s/.test(char)) { i++; continue }
    if (sql.startsWith('--', i)) { const end = sql.indexOf('\n', i); i = end < 0 ? sql.length : end + 1; continue }
    if (sql.startsWith('/*', i)) { const end = sql.indexOf('*/', i); i = end < 0 ? sql.length : end + 2; continue }
    if (char in QUOTES) i = endOfQuote(sql, i)
    else if (char === '(') {
      let depth = 0
      do {
        if (sql[i]! in QUOTES) { i = endOfQuote(sql, i); continue }
        if (sql[i] === '(') depth++
        else if (sql[i] === ')') depth--
        i++
      } while (depth && i < sql.length)
    } else if (/[\w$\u0080-\uffff]/.test(char)) while (i < sql.length && /[\w$\u0080-\uffff]/.test(sql[i]!)) i++
    else i++
    pieces.push(sql.slice(start, i))
  }
  return pieces
}
function endOfQuote(sql: string, start: number): number {
  const close = QUOTES[sql[start]!]!
  for (let i = start + 1; i < sql.length; i++) if (sql[i] === close) { if (close !== ']' && sql[i + 1] === close) i++; else return i + 1 }
  return sql.length
}
const nameOf = (piece: string): string => { const close = QUOTES[piece[0]!]; return close ? piece.slice(1, -1).replaceAll(close + close, close) : piece }

/** The columns that a CREATE TABLE makes. */
export function columnsIn(sql: string): SqlColumn[] {
  const body = piecesOf(sql).find((piece) => piece.startsWith('('))
  if (!body) return []
  const parts: string[][] = [[]]
  for (const piece of piecesOf(body.slice(1, -1))) if (piece === ',') parts.push([]); else parts.at(-1)!.push(piece)
  const columns: SqlColumn[] = []
  const keys: string[] = []
  for (const [first, ...rest] of parts) {
    if (!first) continue
    if (/^(constraint|primary|unique|check|foreign)$/i.test(first)) {
      const at = rest.findIndex((piece) => /^key$/i.test(piece))
      if (/^primary$/i.test(first) || rest.some((piece, i) => /^primary$/i.test(piece) && i === at - 1)) keys.push(...piecesOf(rest[at + 1]?.slice(1, -1) ?? '').filter((piece) => piece !== ',').map((piece) => nameOf(piece).toLowerCase()))
      continue
    }
    const end = rest.findIndex((piece) => /^(constraint|primary|not|null|unique|check|default|collate|references|generated|as)$/i.test(piece))
    columns.push({ name: nameOf(first), type: (end < 0 ? rest : rest.slice(0, end)).map(nameOf).join(' ').replace(' (', '('), isKey: rest.some((piece, i) => /^primary$/i.test(piece) && /^key$/i.test(rest[i + 1] ?? '')) })
  }
  for (const column of columns) column.isKey ||= keys.includes(column.name.toLowerCase())
  return columns
}
