// Reads a typed coordinate pair in decimal degrees or degrees-minutes-seconds, in either order.
// Returns null for anything that is not clearly a pair, so address text still reaches the address search.
// Port of js/core/coord-parse.js; test/coordParse.test.ts checks it against the recorded values.

export type Order = 'auto' | 'latlon' | 'lonlat'

export interface LatLon {
  lat: number
  lon: number
}

/** A parsed pair. `ambiguous` means nothing in the text fixed the order; `alt` is the swapped reading when it is also valid. */
export interface CoordPair extends LatLon {
  ambiguous: boolean
  alt: LatLon | null
}

type Unit = 'd' | 'm' | 's'
interface NumToken {
  kind: 'num'
  v: number
  raw: string
  unit: Unit | null
}
interface HemiToken {
  kind: 'hemi'
  v: string
}
interface SepToken {
  kind: 'sep'
}
type Token = NumToken | HemiToken | SepToken

interface Half {
  value: number
  axis: 'lat' | 'lon' | null
}

const isNum = (t: Token): t is NumToken => t.kind === 'num'
const isHemi = (t: Token): t is HemiToken => t.kind === 'hemi'

// Curly and prime marks are folded to the ASCII forms before tokenizing, so pasted text reads the same.
function normalize(text: string): string {
  return text
    .replace(/[′’´`]/g, "'")
    .replace(/[″”“]|''/g, '"')
    .replace(/[º˚]/g, '°')
    .replace(/−/g, '-')
    .toUpperCase()
    .trim()
}

// Unit marks attach to the number before them; any other character rejects the whole text.
function tokenize(text: string): Token[] | null {
  const s = normalize(text)
  if (!s) return null
  const toks: Token[] = []
  let i = 0
  while (i < s.length) {
    const c = s.charAt(i)
    if (/\s/.test(c)) {
      i++
      continue
    }
    const num = /^[-+]?(?:\d+(?:\.\d+)?|\.\d+)/.exec(s.slice(i))
    if (num) {
      toks.push({ kind: 'num', v: parseFloat(num[0]), raw: num[0], unit: null })
      i += num[0].length
      continue
    }
    if (c === '°' || c === "'" || c === '"') {
      const last = toks.at(-1)
      if (last?.kind !== 'num' || last.unit) return null
      last.unit = c === '°' ? 'd' : c === "'" ? 'm' : 's'
      i++
      continue
    }
    // A letter followed by another letter is a word ("NORTH"), not a hemisphere.
    if (/[NSEW]/.test(c) && !/[A-Z]/.test(s.charAt(i + 1))) {
      toks.push({ kind: 'hemi', v: c })
      i++
      continue
    }
    if (c === ',' || c === ';' || c === '/') {
      toks.push({ kind: 'sep' })
      i++
      continue
    }
    return null
  }
  return toks
}

// Splits the tokens into the two halves of the pair.
function group(toks: Token[]): [Token[], Token[]] | null {
  const seps = toks.filter((t) => t.kind === 'sep').length
  if (seps > 1) return null
  if (seps === 1) {
    const k = toks.findIndex((t) => t.kind === 'sep')
    return [toks.slice(0, k), toks.slice(k + 1)]
  }
  // A letter after numbers closes its half; a letter before any number opens one.
  const groups: Token[][] = []
  let cur: Token[] = []
  let curLead = false
  for (const t of toks) {
    if (!isHemi(t)) {
      cur.push(t)
      continue
    }
    if (!cur.some(isNum)) {
      cur.push(t)
      curLead = true
    } else if (curLead) {
      groups.push(cur)
      cur = [t]
      curLead = true
    } else {
      cur.push(t)
      groups.push(cur)
      cur = []
      curLead = false
    }
  }
  if (cur.length) groups.push(cur)

  const [first, second, third] = groups
  if (first && second && !third) return [first, second]
  if (!first || second) return null
  const nums = first.filter(isNum)
  if (nums.length !== first.length) return null
  // Degree marks start a half: "39°44' 104.99".
  const degAt = nums.flatMap((t, j) => (t.unit === 'd' ? [j] : []))
  const [firstDeg, secondDeg] = degAt
  if (degAt.length === 2 && firstDeg === 0 && secondDeg !== undefined) return [nums.slice(0, secondDeg), nums.slice(secondDeg)]
  if (nums.length === 2 || nums.length === 4 || nums.length === 6) {
    const h = nums.length / 2
    return [nums.slice(0, h), nums.slice(h)]
  }
  return null
}

// Reads one half of the pair: up to three numbers, with an optional sign or hemisphere letter.
function component(toks: Token[]): Half | null {
  const hemis = toks.filter(isHemi)
  const [first, ...rest] = toks.filter(isNum)
  if (!first || hemis.length > 1 || rest.length > 2) return null
  if (rest.some((t) => /^[-+]/.test(t.raw))) return null

  const neg = first.raw.startsWith('-')
  const deg = Math.abs(first.v)
  const [minute, second] = rest.map((t) => t.v)
  let value = deg
  if (minute !== undefined) {
    if (deg % 1 !== 0) return null
    if (minute >= 60 || (second !== undefined && minute % 1 !== 0)) return null
    const sec = second ?? 0
    if (sec >= 60) return null
    value = deg + minute / 60 + sec / 3600
  }

  const hemi = hemis[0]
  if (!hemi) return { value: neg ? -value : value, axis: null }
  if (neg) return null // "-39 N" contradicts itself
  const axis = hemi.v === 'N' || hemi.v === 'S' ? 'lat' : 'lon'
  const south = hemi.v === 'S' || hemi.v === 'W'
  return { value: south ? -value : value, axis }
}

function valid(lat: number, lon: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
}

// Eight decimals, about a millimetre: enough for any typed coordinate.
const round = (v: number): number => Math.round(v * 1e8) / 1e8

// Works out which half is the latitude: hemisphere letters first, then the order the caller asked for,
// then the magnitudes (only a longitude can exceed 90).
function orient(a: Half, b: Half, order: Order): { lat: number; lon: number; ambiguous: boolean } | null {
  if (a.axis || b.axis) {
    if (a.axis && b.axis && a.axis === b.axis) return null
    const aIsLat = a.axis ? a.axis === 'lat' : b.axis === 'lon'
    return aIsLat ? { lat: a.value, lon: b.value, ambiguous: false } : { lat: b.value, lon: a.value, ambiguous: false }
  }
  if (order === 'latlon') return { lat: a.value, lon: b.value, ambiguous: false }
  if (order === 'lonlat') return { lat: b.value, lon: a.value, ambiguous: false }
  if (Math.abs(a.value) > 90 && Math.abs(b.value) <= 90) return { lat: b.value, lon: a.value, ambiguous: false }
  return { lat: a.value, lon: b.value, ambiguous: Math.abs(b.value) <= 90 }
}

/** Parses a typed pair, or returns null when the text is not clearly a coordinate. */
export function parse(text: string, order: Order = 'auto'): CoordPair | null {
  const toks = tokenize(text)
  if (!toks) return null
  const halves = group(toks)
  if (!halves) return null
  const a = component(halves[0])
  const b = component(halves[1])
  if (!a || !b) return null
  const pair = orient(a, b, order)
  if (!pair || !valid(pair.lat, pair.lon)) return null
  const { lat, lon, ambiguous } = pair
  const alt = ambiguous && valid(lon, lat) ? { lat: round(lon), lon: round(lat) } : null
  return { lat: round(lat), lon: round(lon), ambiguous, alt }
}
