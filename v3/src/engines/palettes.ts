// Color ramps for analysis layers, sampled to a class count, and the plain color helpers that
// legends and map expressions use. Layer defaults and the per-layer style cascade are not part of
// this engine. Recorded values: test/golden/layer-palettes.json.

export type Family = 'sequential' | 'diverging'

export interface Palette {
  label: string
  family: Family
  /** Five steps running light to dark (sequential) or low end to high end (diverging). */
  colors5: readonly string[]
}

export interface PaletteInfo {
  id: string
  label: string
  family: Family
}

interface Rgb {
  r: number
  g: number
  b: number
}

// Callers reverse a ramp with rampColors' reverse flag, never by editing these steps.
export const PALETTES: Readonly<Record<string, Palette>> = {
  blues: { label: 'Blues', family: 'sequential', colors5: ['#eff3ff', '#bdd7e7', '#6baed6', '#3182bd', '#08519c'] },
  greens: { label: 'Greens', family: 'sequential', colors5: ['#edf8e9', '#bae4b3', '#74c476', '#31a354', '#006d2c'] },
  heat: { label: 'Heat', family: 'sequential', colors5: ['#ffffb2', '#fecc5c', '#fd8d3c', '#f03b20', '#bd0026'] },
  viridis: { label: 'Viridis', family: 'sequential', colors5: ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'] },
  plasma: { label: 'Plasma', family: 'sequential', colors5: ['#0d0887', '#7e03a8', '#cc4778', '#f89441', '#f0f921'] },
  inferno: { label: 'Inferno', family: 'sequential', colors5: ['#000004', '#781c6d', '#bb3754', '#ed6925', '#fcffa4'] },
  magma: { label: 'Magma', family: 'sequential', colors5: ['#000004', '#51127c', '#b73779', '#fb8761', '#fcfdbf'] },
  cividis: { label: 'Cividis', family: 'sequential', colors5: ['#00204d', '#414d6b', '#7c7b78', '#bcaf6f', '#ffea46'] },
  gray: { label: 'Grayscale', family: 'sequential', colors5: ['#f7f7f7', '#cccccc', '#969696', '#636363', '#252525'] },
  gnbu: { label: 'Green–Blue', family: 'sequential', colors5: ['#f0f9e8', '#bae4bc', '#7bccc4', '#43a2ca', '#0868ac'] },
  purples: { label: 'Purples', family: 'sequential', colors5: ['#f2f0f7', '#cbc9e2', '#9e9ac8', '#756bb1', '#54278f'] },
  ylgnbu: { label: 'Yellow–Blue', family: 'sequential', colors5: ['#ffffcc', '#a1dab4', '#41b6c4', '#2c7fb8', '#253494'] },
  rdbu: { label: 'Red–Blue', family: 'diverging', colors5: ['#ca0020', '#f4a582', '#f7f7f7', '#92c5de', '#0571b0'] },
  quality: { label: 'Red–Green', family: 'diverging', colors5: ['#C53030', '#C05621', '#D69E2E', '#68A357', '#276749'] },
}

/** Not in the current app. */
export const NEW_PALETTES: Readonly<Record<string, Palette>> = {
  teal: { label: 'Teal', family: 'sequential', colors5: ['#c8e6e0', '#93cfc4', '#4fada0', '#1f7f73', '#0b4f47'] },
  oranges: { label: 'Oranges', family: 'sequential', colors5: ['#feedde', '#fdc38d', '#f9984a', '#dd6b20', '#8f3b06'] },
  change: { label: 'Blue–Orange', family: 'diverging', colors5: ['#17376f', '#4a90d9', '#b4b4b4', '#ee8a2a', '#8f3305'] },
  indigo: { label: 'Indigo', family: 'sequential', colors5: ['#ebedff','#b9bfe8','#818dcc','#504eab','#282871'] },
  slate: { label: 'Slate', family: 'sequential', colors5: ['#edf2f7','#bdcddd','#849db3','#506981','#243853'] },
  cyan: { label: 'Cyan', family: 'sequential', colors5: ['#e1faff','#9ce5f5','#44b8d4','#007f9e','#034557'] },
  burgundy: { label: 'Burgundy', family: 'sequential', colors5: ['#ffe9ed','#edb4c2','#d87794','#ad365c','#661438'] },
  magenta: { label: 'Magenta', family: 'sequential', colors5: ['#fde7f6','#efb1dc','#d672b9','#b0308f','#63104f'] },
  olive: { label: 'Olive', family: 'sequential', colors5: ['#f1f4d3','#d9e09b','#b3bf58','#828e2b','#4f5913'] },
  gold: { label: 'Gold', family: 'sequential', colors5: ['#fbf0cf','#ecd182','#cfa53a','#8a6500','#4d3700'] },
}
/**
 * The same palettes for a dark base map, from the least to the most like the others. On dark ground the lightest color stands
 * out the most, so there the most is lightest. Every step is light enough to be seen half transparent over that ground.
 */
export const ON_DARK: Readonly<Record<string, readonly string[]>> = {
  blues: ['#004b96', '#1c71ab', '#099ad8', '#5cc4fb', '#addfff'],
  greens: ['#015e25', '#008238', '#49a74f', '#84cd78', '#a7eca8'],
  heat: ['#a30d22', '#c71d00', '#da6c04', '#e6ae0b', '#e2df49'],
  viridis: ['#73378a', '#566fab', '#3ea6a1', '#6ad56d', '#fde725'],
  plasma: ['#2a47c0', '#9c35c8', '#e45d8c', '#ffa35c', '#f0f921'],
  inferno: ['#6a417e', '#be60af', '#f46b82', '#ff986b', '#f3f69b'],
  magma: ['#5d418a', '#975fca', '#ee6aa9', '#feab91', '#f2f3b6'],
  cividis: ['#2b4d7e', '#637090', '#959491', '#cabd7c', '#ffea46'],
  gray: ['#4d4d4d', '#6c6c6c', '#8f8f8f', '#b7b7b7', '#d7d7d7'],
  gnbu: ['#005087', '#00769c', '#01a59b', '#83cc89', '#c2e59f'],
  purples: ['#5d329a', '#6b5bb5', '#8d7bea', '#b5aaff', '#d5d2fe'],
  ylgnbu: ['#2f41a2', '#0272af', '#00a2b1', '#61d28f', '#dfdd7e'],
  rdbu: ['#ff9a93', '#c9604f', '#666d78', '#4a93bb', '#9fd6f5'],
  quality: ['#ff8f86', '#dd7c42', '#8b7a3c', '#5f9e52', '#8fe0ae'],
  teal: ['#195850', '#1a7c70', '#42a195', '#78c9bb', '#a5e7db'],
  oranges: ['#803302', '#ab4c00', '#d57100', '#f8a144', '#ffcca8'],
  change: ['#a8cdfb', '#4f8fd6', '#666d78', '#d97a22', '#ffc48c'],
  indigo: ['#3e438e', '#5e5ebd', '#7785e6', '#a7b0ff', '#ccd5ff'],
  slate: ['#394e6b', '#556f87', '#7493af', '#9ebbd5', '#c2dbf1'],
  cyan: ['#1a5567', '#007895', '#219fba', '#63c8dd', '#97e5fb'],
  burgundy: ['#802d4d', '#b13a5f', '#d96088', '#ff90b0', '#ffc6d4'],
  magenta: ['#7f2f70', '#a03d8c', '#c65db1', '#ec8fd6', '#ffc6ef'],
  olive: ['#485119', '#68721f', '#8b9636', '#b3bf58', '#d9e39a'],
  gold: ['#61480e', '#846419', '#a98527', '#d6b04a', '#f6dc90'],
}
const paletteOf = (id: string): Palette | undefined => PALETTES[id] ?? NEW_PALETTES[id]

// Near-white ramp ends fade to nothing as the outer band of a ring on a light basemap. Colors whose
// channel average is above this are scaled down uniformly, which keeps the hue.
const LIGHTNESS_CEILING = 180

// Pale colors are left alone: darkening a near-white color would only make it grey. A vivid light
// color such as yellow clamps fine.
function isPale(c: Rgb): boolean {
  const max = Math.max(c.r, c.g, c.b)
  return max > 0 && (max - Math.min(c.r, c.g, c.b)) / max < 0.5
}

function average(c: Rgb): number {
  return (c.r + c.g + c.b) / 3
}

function ensureVisible(hex: string): string {
  const c = hexToRgb(hex)
  if (!c) return hex
  const avg = average(c)
  if (avg <= LIGHTNESS_CEILING) return hex
  const factor = LIGHTNESS_CEILING / avg
  return rgbToHex({ r: c.r * factor, g: c.g * factor, b: c.b * factor })
}

function pickRampColors(colors5: readonly string[], n: number): string[] {
  if (n >= colors5.length) return colors5.slice(0, n)
  const last = colors5.length - 1
  const idx = n === 1 ? [Math.floor(last / 2)] : Array.from({ length: n }, (_, i) => Math.round((i * last) / (n - 1)))
  // A near-white end has almost no saturation, so the uniform darkening in ensureVisible would turn
  // it grey. Such an end is stepped one entry inward first, so the darkening starts from a hued
  // color. Skipped when that entry is already another pick, which happens at n = 4.
  if (n > 1) {
    const ends = [
      { slot: 0, inward: idx[0]! + 1 },
      { slot: n - 1, inward: idx[n - 1]! - 1 }
    ]
    for (const { slot, inward } of ends) {
      const c = hexToRgb(colors5[idx[slot]!])
      if (c && average(c) > LIGHTNESS_CEILING && isPale(c) && !idx.includes(inward)) idx[slot] = inward
    }
  }
  return idx.map((k) => ensureVisible(colors5[k]!))
}

// "#rgb" or "#rrggbb" in any case, to channels. Anything else, including a missing value, is null.
function hexToRgb(hex: unknown): Rgb | null {
  if (typeof hex !== 'string') return null
  let h = hex.trim().replace(/^#/, '')
  if (h.length === 3) h = [...h].map((c) => c + c).join('')
  if (h.length !== 6 || !/^[0-9a-fA-F]{6}$/.test(h)) return null
  return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) }
}

function rgbToHex(c: Rgb): string {
  const two = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')
  return `#${two(c.r)}${two(c.g)}${two(c.b)}`
}

/** The palettes in one or more families, or all of them when allow is empty or absent. */
export function list(allow?: readonly Family[] | null): PaletteInfo[] {
  return Object.entries(PALETTES)
    .filter(([, pal]) => !allow?.length || allow.includes(pal.family))
    .map(([id, pal]) => ({ id, label: pal.label, family: pal.family }))
}

/** The same with those that the current app does not have, which come first. */
export const listAll = (): PaletteInfo[] => [...Object.entries(NEW_PALETTES).map(([id, { label, family }]) => ({ id, label, family })), ...list()]

/** n colors sampled evenly from a palette, reversed when asked. Null for an unknown palette; [] for n below 1. */
export function rampColors(paletteId: string, n: number, reverse = false): string[] | null {
  const pal = paletteOf(paletteId)
  if (!pal) return null
  if (n < 1) return []
  const colors = pickRampColors(pal.colors5, n)
  return reverse ? colors.reverse() : colors
}

/** The same for any number of classes: past the colors a palette has, with others between them. `dark` is for a dark base map. */
export function classColors(paletteId: string, n: number, reverse = false, dark = false): string[] | null {
  const own = dark ? ON_DARK[paletteId] : paletteOf(paletteId)?.colors5
  if (!own || (n <= own.length && !dark)) return rampColors(paletteId, n, reverse)
  const colors = Array.from({ length: Math.max(0, n) }, (_, i) => {
    const at = n === 1 ? (own.length - 1) / 2 : (i * (own.length - 1)) / (n - 1)
    const [from, to] = [own[Math.floor(at)]!, own[Math.ceil(at)]!].map((hex) => hexToRgb(hex)!)
    const part = (channel: keyof Rgb) => from![channel] + (to![channel] - from![channel]) * (at % 1)
    return rgbToHex({ r: part('r'), g: part('g'), b: part('b') })
  })
  return reverse ? colors.reverse() : colors
}

/**
 * A map "match" expression over class indexes. The last color is the fallback, so any value
 * past the last index takes it. A single color comes back as a plain string.
 */
export function matchExpr(prop: string, colors: readonly string[]): unknown[] | string {
  if (colors.length < 1) return '#888888'
  const last = colors.length - 1
  const pairs = colors.slice(0, last).flatMap((color, i) => [i, color])
  return ['match', ['get', prop], ...pairs, colors[last]]
}

/** n colors from one endpoint to the other, inclusive. Null when an endpoint is not a color; the midpoint for n = 1. */
export function gradientColors(from: string | null, to: string | null, n: number): string[] | null {
  const a = hexToRgb(from)
  const b = hexToRgb(to)
  if (!a || !b) return null
  if (n < 1) return []
  if (n === 1) return [rgbToHex({ r: (a.r + b.r) / 2, g: (a.g + b.g) / 2, b: (a.b + b.b) / 2 })]
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1)
    return rgbToHex({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t })
  })
}

/** An "rgba(r, g, b, alpha)" string, or null for a value that is not a color. Alpha defaults to 1. */
export function rgba(hex: string, alpha?: number): string | null {
  const c = hexToRgb(hex)
  if (!c) return null
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${Number.isFinite(alpha) ? alpha : 1})`
}

/** The color with an alpha, as "rgba(r,g,b,a)" with no spaces. Anything that is not a hex color is returned unchanged. */
export function withAlpha(hex: string, a: number): string {
  const c = hexToRgb(hex)
  if (!c) return hex
  return `rgba(${c.r},${c.g},${c.b},${a})`
}

/** The color mixed toward black by amount, from 0 (unchanged) to 1 (black). Anything that is not a hex color is returned unchanged. */
export function shade(hex: string, amount: number): string {
  const c = hexToRgb(hex)
  if (!c) return hex
  const k = 1 - Math.max(0, Math.min(1, amount))
  return rgbToHex({ r: c.r * k, g: c.g * k, b: c.b * k })
}

/** The family of a palette, or null for an unknown one. */
export function familyOf(paletteId: string): Family | null {
  return paletteOf(paletteId)?.family ?? null
}

/** Whether a palette may be used where spec allows only some families. No restriction means every palette is allowed. */
export function allows(spec: { allow?: readonly Family[] }, paletteId: string): boolean {
  if (!spec.allow?.length) return true
  const family = familyOf(paletteId)
  return family !== null && spec.allow.includes(family)
}
