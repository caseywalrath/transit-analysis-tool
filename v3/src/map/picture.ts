// A picture of the part of the map that shows, with its legend, scale, north and credits.
import type { Map as LibreMap } from 'maplibre-gl'
import type { LegendPart } from '../legend.ts'
import { view } from '../view.ts'

/** Drawn only while working. */
const PASSING = /^(glow|flow|preview|draft|handle)/
const SHARPER = 2
/** The longest side most browsers can draw. */
const MOST = 8000

/** Base map tiles that never come do not hold up the rest. */
const PATIENCE = 12_000
export const settled = (map: LibreMap): Promise<unknown> => Promise.race([map.once('idle'), new Promise((resolve) => setTimeout(resolve, PATIENCE))])

export interface PictureOptions {
  legend?: readonly LegendPart[]
  /** Those of the figures, with their years. */
  sources?: string
  /** How large it will be shown. What is written on it is made larger by as much as it shrinks. */
  place?: { width: number; height: number } | undefined
  /** Where its colors come from. */
  look?: Element
}
export async function takePicture(map: LibreMap, { legend = [], sources = '', place, look = document.body }: PictureOptions): Promise<Blob | null> {
  const { clientWidth, clientHeight } = map.getContainer()
  const { covered } = map.getContainer().closest('.stage') ? view.get() : { covered: { right: 0, bottom: 0 } }
  const [width, height] = [clientWidth - covered.right, clientHeight - covered.bottom]
  const before = map.getPixelRatio()
  const ratio = Math.min(before * SHARPER, MOST / Math.max(clientWidth, clientHeight))
  const passing = map.getLayersOrder().filter((name) => PASSING.test(name))
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(width * ratio), height: Math.round(height * ratio) })
  const context = canvas.getContext('2d')!
  try {
    for (const name of passing) map.setLayoutProperty(name, 'visibility', 'none')
    map.setPixelRatio(ratio)
    await settled(map)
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
  const shrunk = place ? Math.max(1, width / place.width, height / place.height) : 1
  context.scale(ratio * shrunk, ratio * shrunk)
  writeLegend(context, legend, writeCredits(map, context, width / shrunk, height / shrunk, sources, shrunk, look))
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
}

/** In small print along the bottom, with the scale and north above it where they would meet. Returns how far down is still free. */
function writeCredits(map: LibreMap, context: CanvasRenderingContext2D, width: number, height: number, sources: string, shrunk: number, look: Element): number {
  const find = (part: string) => map.getContainer().querySelector<HTMLElement>(`.maplibregl-ctrl-${part}`)
  const [scale, credits] = [find('scale'), find('attrib-inner')]
  const style = getComputedStyle(scale ?? map.getContainer())
  const [ink, paper] = [style.color, getComputedStyle(look).backgroundColor]
  const paperUnder = (left: number, top: number, across: number, down: number) => {
    context.globalAlpha = 0.8
    context.fillStyle = paper
    context.fillRect(left, top, across, down)
    context.globalAlpha = 1
    context.fillStyle = ink
  }
  context.textBaseline = 'middle'

  context.font = `9px ${style.fontFamily}`
  const lines: string[] = []
  for (const word of [credits?.textContent?.trim(), sources].filter(Boolean).join(' · ').split(/\s+/)) {
    const longer = lines.length ? `${lines.at(-1)} ${word}` : word
    if (lines.length && context.measureText(longer).width <= width - 8) lines[lines.length - 1] = longer
    else lines.push(word)
  }
  const across = Math.max(...lines.map((line) => context.measureText(line).width)) + 8
  const top = height - lines.length * SMALL
  if (lines[0]) {
    paperUnder(width - across, top, across, height - top)
    context.textAlign = 'right'
    lines.forEach((line, i) => context.fillText(line, width - 4, top + SMALL * (i + 0.5) + 0.5))
    context.textAlign = 'left'
  }

  // A tilted map has no one scale.
  const long = scale && map.getPitch() < 1 ? scale.offsetWidth / shrunk : 0
  const bottom = width - across > 8 + long + 40 ? height - 8 : top - 6
  if (long) {
    context.font = `11px ${style.fontFamily}`
    paperUnder(8, bottom - 18, long, 18)
    context.fillText(scale!.textContent!, 14, bottom - 8.5)
    context.strokeStyle = ink
    context.lineWidth = 2
    context.beginPath()
    context.moveTo(9, bottom - 18)
    context.lineTo(9, bottom - 1)
    context.lineTo(7 + long, bottom - 1)
    context.lineTo(7 + long, bottom - 18)
    context.stroke()
  }
  drawNorth(context, [long ? long + 24 : 20, bottom - 16], (-map.getBearing() * Math.PI) / 180, ink, paper, style.fontFamily)
  return bottom - 34
}
const SMALL = 12

function drawNorth(context: CanvasRenderingContext2D, [x, y]: [number, number], turn: number, ink: string, paper: string, font: string): void {
  context.save()
  context.translate(x, y)
  context.rotate(turn)
  context.beginPath()
  context.moveTo(0, -5)
  context.lineTo(6, 14)
  context.lineTo(0, 10)
  context.lineTo(-6, 14)
  context.closePath()
  context.lineJoin = 'round'
  context.strokeStyle = paper
  context.lineWidth = 4
  context.stroke()
  context.fillStyle = ink
  context.fill()
  context.font = `600 11px ${font}`
  context.textAlign = 'center'
  context.lineWidth = 3
  context.strokeText('N', 0, -11)
  context.fillText('N', 0, -11)
  context.restore()
}

const [PAD, ROW, SWATCH] = [10, 18, 14]
/** The same legend as on the map, above the scale. */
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
