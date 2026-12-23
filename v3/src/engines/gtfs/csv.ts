// Reading GTFS text: a streaming CSV reader and the field formats. Dates are "YYYYMMDD" strings. Times are whole seconds
// after the service day's midnight, so 25:10:00 is 90600 and a trip past midnight belongs to the day its service runs.
// -1 means a missing time.

/** One record of a CSV table, keyed by column name. */
export type Row = Record<string, string>
export interface Table {
  headers: string[]
  rows: Row[]
}

const digits = (s: string, from: number, to: number) => {
  let n = 0
  for (let i = from; i < to; i++) {
    const c = s.charCodeAt(i) - 48
    if (c < 0 || c > 9) return -1
    n = n * 10 + c
  }
  return n
}

/** "H:MM:SS" (any number of hour digits) as seconds, or -1. */
export const parseTime = (s: string): number => {
  const len = s.length
  if (len === 0) return -1
  let h: number, m: number, sec: number
  // Fast path for the two standard shapes; stop_times has millions of these.
  if (len === 8 && s.charCodeAt(2) === 58 && s.charCodeAt(5) === 58) {
    // Some agencies fill in the hour with a space, " 4:15:00".
    h = digits(s, s.charCodeAt(0) === 32 ? 1 : 0, 2)
    m = digits(s, 3, 5)
    sec = digits(s, 6, 8)
  } else if (len === 7 && s.charCodeAt(1) === 58 && s.charCodeAt(4) === 58) {
    h = digits(s, 0, 1)
    m = digits(s, 2, 4)
    sec = digits(s, 5, 7)
  } else {
    const t = s.trim()
    if (t !== s && t.length > 0) return parseTime(t)
    const match = /^(\d+):(\d{2}):(\d{2})$/.exec(t)
    if (!match) return -1
    h = Number(match[1])
    m = Number(match[2])
    sec = Number(match[3])
  }
  if (h < 0 || m < 0 || sec < 0 || m > 59 || sec > 59) return -1
  return h * 3600 + m * 60 + sec
}

export const pad2 = (n: number) => (n < 10 ? `0${n}` : `${n}`)

/** Seconds as "HH:MM:SS", or "" for a missing time. */
export const formatTime = (sec: number) => {
  if (!Number.isFinite(sec) || sec < 0) return ''
  const s = Math.round(sec)
  return `${pad2(Math.floor(s / 3600))}:${pad2(Math.floor((s % 3600) / 60))}:${pad2(s % 60)}`
}

/** A trimmed value of a row; "" when the column is absent. */
export const field = (row: Row, key: string) => row[key]?.trim() ?? ''

/** Streaming RFC 4180 reader. A chunk may end anywhere, including inside a quote or between a CR and its LF. */
export class CsvStream {
  private onHeader: (header: string[]) => void
  private onRow: (values: string[]) => void
  private header: string[] | null = null
  private record: string[] = []
  private value = ''
  private inQuotes = false
  // A closing quote was just read; a second quote makes it an escaped one.
  private afterQuote = false
  private atFieldStart = true
  // The last character was CR, so an LF next belongs to the same line end.
  private pendingCR = false
  private first = true

  constructor(onHeader: (header: string[]) => void, onRow: (values: string[]) => void) {
    this.onHeader = onHeader
    this.onRow = onRow
  }

  private endField() {
    this.record.push(this.value)
    this.value = ''
    this.atFieldStart = true
    this.afterQuote = false
  }

  private endRecord() {
    const rec = this.record
    this.record = []
    if (rec.every((v) => v === '')) return
    if (this.header === null) {
      this.header = rec.map((v) => v.trim())
      this.onHeader([...this.header])
      return
    }
    const width = this.header.length
    while (rec.length < width) rec.push('')
    if (rec.length > width) rec.length = width
    this.onRow(rec)
  }

  write(chunk: string) {
    if (chunk.length === 0) return
    let text = chunk
    if (this.first) {
      this.first = false
      if (text.charCodeAt(0) === 0xfeff) text = text.substring(1)
    }
    const n = text.length
    let seg = 0
    for (let i = 0; i < n; i++) {
      const c = text.charCodeAt(i)
      if (this.pendingCR) {
        this.pendingCR = false
        if (c === 10) {
          seg = i + 1
          continue
        }
      }
      if (this.inQuotes) {
        if (c === 34) {
          this.value += text.substring(seg, i)
          this.inQuotes = false
          this.afterQuote = true
          seg = i + 1
        }
        continue
      }
      if (this.afterQuote) {
        this.afterQuote = false
        if (c === 34) {
          this.value += '"'
          this.inQuotes = true
          seg = i + 1
          continue
        }
      }
      if (c === 44) {
        this.value += text.substring(seg, i)
        this.endField()
        seg = i + 1
      } else if (c === 10 || c === 13) {
        this.value += text.substring(seg, i)
        this.endField()
        this.endRecord()
        seg = i + 1
        if (c === 13) this.pendingCR = true
      } else if (c === 34 && this.atFieldStart) {
        this.inQuotes = true
        this.atFieldStart = false
        seg = i + 1
      } else {
        this.atFieldStart = false
      }
    }
    this.value += text.substring(seg, n)
  }

  end() {
    if (this.record.length > 0 || this.value.length > 0) {
      this.endField()
      this.endRecord()
    }
    this.inQuotes = false
    this.afterQuote = false
    this.pendingCR = false
  }
}

/** A reader that collects rows into the table it returns; write the text to `stream`, then end it. */
export const tableReader = () => {
  const table: Table = { headers: [], rows: [] }
  const stream = new CsvStream(
    (header) => {
      table.headers = header
    },
    (values) => {
      const row: Row = {}
      for (let i = 0; i < table.headers.length; i++) row[table.headers[i]!] = values[i]!
      table.rows.push(row)
    },
  )
  return { table, stream }
}

export const parseCSV = (text: string): Table => {
  const { table, stream } = tableReader()
  stream.write(text)
  stream.end()
  return table
}
