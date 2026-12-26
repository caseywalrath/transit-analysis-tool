// The frame around the selected label. Its sides set how wide it is, and with that its lines; its corners set its size.
import type { Point } from 'maplibre-gl'
import { featureLook, textScale } from '../../project/looks.ts'
import type { TextFeature } from '../../project/types.ts'
import { textBox } from '../../textBox.ts'
import { view } from '../../view.ts'
import { DRAFT } from '../layers.ts'
import type { Press } from '../press.ts'
import type { MapTools } from './edit.ts'

/** Between the letters and the frame. */
const PAD = 6
const TEXT_SIZES = { least: 6, most: 96 }
const WIDEST = 1200

/** Which way from the middle. Sides have no `y`. */
export interface Grip { x: -1 | 1; y: -1 | 0 | 1 }
const GRIPS: Grip[] = ([-1, 0, 1] as const).flatMap((y) => ([-1, 1] as const).map((x) => ({ x, y })))

export function textFrame({ map, store, scene }: MapTools, reach: number) {
  const frame = document.createElement('div')
  frame.className = 'text-frame'
  frame.style.color = DRAFT
  frame.append(...GRIPS.map(({ x, y }) => {
    const grip = document.createElement('i')
    grip.style.cssText = `left:${x < 0 ? 0 : 100}%;top:${(y + 1) * 50}%`
    return grip
  }))

  const chosen = (): TextFeature | null => {
    const { tool, selected } = view.get()
    const feature = tool === 'select' && selected.length === 1 ? store.get().features[selected[0]!] : undefined
    return feature?.type === 'text' && scene().of.has(feature.id) ? feature : null
  }
  const rectOf = (feature: TextFeature) => {
    const { x, y } = map.project(feature.at)
    const look = featureLook(feature)
    const { width, height } = textBox(feature, look.size)
    const scale = textScale(look, map.getZoom())
    return { x, y, scale, across: (width * scale) / 2 + PAD, down: (height * scale) / 2 + PAD }
  }
  const show = () => {
    const feature = chosen()
    if (!feature) return frame.remove()
    const { x, y, across, down } = rectOf(feature)
    frame.style.width = `${across * 2}px`
    frame.style.height = `${down * 2}px`
    frame.style.transform = `translate(${x - across}px,${y - down}px)`
    if (!frame.isConnected) map.getContainer().append(frame)
  }
  const gripAt = ({ x, y }: Pick<Point, 'x' | 'y'>): Grip | null => {
    const feature = chosen()
    if (!feature) return null
    const rect = rectOf(feature)
    // The letters are for moving it, however short it is.
    if (Math.abs(x - rect.x) < rect.across - PAD && Math.abs(y - rect.y) < rect.down - PAD) return null
    let [best, nearest]: [Grip | null, number] = [null, reach]
    for (const grip of GRIPS) {
      const away = Math.hypot(rect.x + grip.x * rect.across - x, rect.y + grip.y * rect.down - y)
      if (away <= nearest) [best, nearest] = [grip, away]
    }
    return best
  }
  return {
    show,
    gripAt,
    cursorOf: ({ x, y }: Grip) => (y === 0 ? 'ew-resize' : x === y ? 'nwse-resize' : 'nesw-resize'),
    /** What to do on every move of a drag that began here. The label stays centered on its spot. */
    pull(grip: Grip, press: Press): (now: Press) => void {
      const feature = chosen()!
      const { size } = featureLook(feature)
      const { x, y, across, scale: larger } = rectOf(feature)
      const from = { x: press.point.x - x, y: press.point.y - y }
      return ({ point }) => {
        const to = { x: point.x - x, y: point.y - y }
        store.edit('Resize text', ({ features }) => {
          const text = features[feature.id]
          if (text?.type !== 'text') return
          if (grip.y === 0) {
            const half = (across - PAD + grip.x * (to.x - from.x)) / larger
            text.width = Math.round(Math.min(WIDEST, Math.max(size * 2, half * 2)))
            return
          }
          const scale = (to.x * from.x + to.y * from.y) / (from.x ** 2 + from.y ** 2)
          const next = Math.round(Math.min(TEXT_SIZES.most, Math.max(TEXT_SIZES.least, size * scale)))
          text.look = { ...text.look, size: next }
          if (feature.width !== undefined) text.width = Math.round((feature.width * next) / size)
        })
      }
    },
  }
}
