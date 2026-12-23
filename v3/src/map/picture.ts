// A picture of the part of the map that shows, with its legend, scale and credits.
import type { Map as LibreMap } from 'maplibre-gl'
import type { LegendPart } from '../legend.ts'
import { view } from '../view.ts'

/** Drawn only while working. */
const PASSING = /^(glow|preview|draft|handle)/
const SHARPER = 2
/** The longest side most browsers can draw. */
const MOST = 8000

/** `sources` are those of the figures, with their years. */
export async function takePicture(map: LibreMap, legend: readonly LegendPart[], sources: string): Promise<Blob | null> {
  const { clientWidth, clientHeight } = map.getContainer()
  const { covered } = view.get()
  const [width, height] = [clientWidth - covered.right, clientHeight - covered.bottom]
  const before = map.getPixelRatio()
  const ratio = Math.min(before * SHARPER, MOST / Math.max(clientWidth, clientHeight))
  const passing = map.getLayersOrder().filter((name) => PASSING.test(name))
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(width * ratio), height: Math.round(height * ratio) })
  const context = canvas.getContext('2d')!
  try {
    for (const name of passing) map.setLayoutProperty(name, 'visibility', 'none')
    map.setPixelRatio(ratio)
    await map.once('idle')
    // The map's canvas can only be read while it is being drawn.
    await new Promise<void>((resolve) => {
      map.once('render', () => {
        context.drawImage(map.getCanvas(), 0, 0)
        resolve()
      })
      map.triggerRepaint()
    })
  } finally {
    map.setPixelRatio(before)
    for (const name of passing) map.setLayoutProperty(name, 'visibility', 'visible')
  }
  context.scale(ratio, ratio)
  writeLegend(context, legend, writeCredits(map, context, height, sources))
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
}

/** Returns how far down is still free. */
function writeCredits(map: LibreMap, context: CanvasRenderingContext2D, height: number, sources: string): number {
  const find = (part: string) => map.getContainer().querySelector<HTMLElement>(`.maplibregl-ctrl-${part}`)
  const [scale, credits] = [find('scale'), find('attrib-inner')]
  const style = getComputedStyle(scale ?? map.getContainer())
  const [ink, paper] = [style.color, getComputedStyle(document.body).backgroundColor]
  context.font = `11px ${style.fontFamily}`
  context.textBaseline = 'middle'
  let bottom = height - 8
  const line = (text: string, width: number, paint: (top: number) => void = () => {}) => {
    const top = bottom - 18
    context.globalAlpha = 0.85
    context.fillStyle = paper
    context.fillRect(8, top, width, 18)
    context.globalAlpha = 1
    context.fillStyle = ink
    context.fillText(text, 14, top + 9.5)
    paint(top)
    bottom = top - 4
  }
  if (scale) {
    const width = scale.offsetWidth
    line(scale.textContent!, width, (top) => {
      context.strokeStyle = ink
      context.lineWidth = 2
      context.beginPath()
      context.moveTo(9, top)
      context.lineTo(9, top + 17)
      context.lineTo(8 + width - 1, top + 17)
      context.lineTo(8 + width - 1, top)
      context.stroke()
    })
  }
  for (const text of [credits?.textContent?.trim(), sources]) if (text) line(text, context.measureText(text).width + 12)
  return bottom
}

const [PAD, ROW, SWATCH] = [10, 18, 14]
/** The same legend as on the map, above the scale and credits. */
function writeLegend(context: CanvasRenderingContext2D, legend: readonly LegendPart[], bottom: number): void {
  if (!legend.length) return
  const look = getComputedStyle(document.body)
  const font = (weight: number) => `${weight} 12px ${look.fontFamily}`
  interface Line { text: string; weight: number; swatch?: string[]; gap?: number }
  const lines = legend.flatMap(({ title, unit, rows }, i): Line[] => {
    const part: Line[] = [
      ...(title ? [{ text: title, weight: 600 }] : []),
      ...(unit ? [{ text: unit, weight: 400 }] : []),
      ...rows.map(({ label, color, colors = [color] }) => ({ text: label, weight: 400, swatch: colors })),
    ]
    return i ? [{ ...part[0]!, gap: 8 }, ...part.slice(1)] : part
  })
  const widthOf = ({ text, weight, swatch }: Line) => {
    context.font = font(weight)
    return context.measureText(text).width + (swatch ? SWATCH + 8 : 0)
  }
  const [width, height] = [Math.max(...lines.map(widthOf)) + PAD * 2, lines.reduce((sum, { gap = 0 }) => sum + ROW + gap, 0) + PAD * 2]
  let top = bottom - 4 - height
  context.globalAlpha = 0.92
  context.fillStyle = look.backgroundColor
  context.fillRect(8, top, width, height)
  context.globalAlpha = 1
  top += PAD
  for (const { text, weight, swatch, gap = 0 } of lines) {
    top += gap
    swatch?.forEach((color, i) => {
      context.fillStyle = color
      context.fillRect(8 + PAD + (i * SWATCH) / swatch.length, top + 2, SWATCH / swatch.length, SWATCH)
    })
    context.font = font(weight)
    context.fillStyle = look.color
    context.fillText(text, 8 + PAD + (swatch ? SWATCH + 8 : 0), top + ROW / 2)
    top += ROW
  }
}
