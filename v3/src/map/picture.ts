// A picture of the part of the map that shows, with its scale and credits.
import type { Map as LibreMap } from 'maplibre-gl'
import { view } from '../view.ts'

/** Drawn only while working. */
const PASSING = /^(glow|preview|draft|handle)/
const SHARPER = 2
/** The longest side most browsers can draw. */
const MOST = 8000

export async function takePicture(map: LibreMap): Promise<Blob | null> {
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
  writeCredits(map, context, height)
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
}

function writeCredits(map: LibreMap, context: CanvasRenderingContext2D, height: number): void {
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
  const text = credits?.textContent?.trim()
  if (text) line(text, context.measureText(text).width + 12)
}
