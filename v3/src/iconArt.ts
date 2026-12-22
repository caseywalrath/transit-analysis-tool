// Paints point icons, for the map and for pickers and lists.
import { get, glyphColorFor, GLYPHS, hex6, SHAPES, type ShapeId } from './engines/pointIcons.ts'

function outline(shape: ShapeId): Path2D {
  const path = new Path2D()
  switch (shape) {
    case 'dot': path.arc(8, 8, 6, 0, Math.PI * 2); break
    case 'ring':
      // The inner edge runs the other way round, which leaves the gap empty.
      for (const [radius, back] of [[9.5, false], [7.5, true], [5, false]] as const) {
        path.moveTo(11 + radius, 11)
        path.arc(11, 11, radius, 0, Math.PI * 2, back)
      }
      break
    case 'badge': path.arc(13, 13, 11, 0, Math.PI * 2); break
    case 'square': path.roundRect(2.5, 2.5, 21, 21, 4); break
    case 'diamond': path.moveTo(14, 2.5); path.lineTo(25.5, 14); path.lineTo(14, 25.5); path.lineTo(2.5, 14); path.closePath(); break
    case 'star':
      for (let i = 0; i < 10; i++) {
        const angle = -Math.PI / 2 + (i * Math.PI) / 5
        const radius = i % 2 ? 5 : 12
        path.lineTo(14 + radius * Math.cos(angle), 15 + radius * Math.sin(angle))
      }
      path.closePath()
      break
    case 'pin': {
      // Straight sides from the tip, touching a round head.
      const [cx, cy, head, tip] = [13, 12, 10, 30.5]
      const angle = Math.acos(head / (tip - cy))
      path.moveTo(cx, tip)
      path.lineTo(cx + head * Math.sin(angle), cy + head * Math.cos(angle))
      path.arc(cx, cy, head, Math.PI / 2 - angle, Math.PI / 2 + angle, true)
      path.closePath()
    }
  }
  return path
}

/** An icon filled with a color, at `ratio` canvas pixels per screen pixel. The white edge sits outside the shape. */
export function iconCanvas(id: string, color: string, ratio: number): HTMLCanvasElement {
  const { shape, glyph } = get(id)
  const { w, h, glyph: box } = SHAPES[shape]
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(w * ratio)
  canvas.height = Math.ceil(h * ratio)
  const context = canvas.getContext('2d')!
  context.scale(ratio, ratio)
  context.lineJoin = 'round'
  context.lineCap = 'round'
  const path = outline(shape)
  context.lineWidth = 3
  context.strokeStyle = '#ffffff'
  context.stroke(path)
  context.fillStyle = `#${hex6(color)}`
  context.fill(path)
  context.fillStyle = glyphColorFor(color)
  if (box && glyph) {
    context.translate(box.cx - box.size / 2, box.cy - box.size / 2)
    context.scale(box.size / 15, box.size / 15)
    context.fill(new Path2D(GLYPHS[glyph]))
  } else if (box) {
    context.beginPath()
    context.arc(box.cx, box.cy, 3.6, 0, Math.PI * 2)
    context.fill()
  }
  return canvas
}
