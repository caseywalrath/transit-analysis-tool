// The arrow on a line that has a direction, in the color of the line. The map asks for its picture by name.
const START = 'arrow-'
/** In display pixels. A size of 1 is this. */
export const ARROW_PX = 24
export const arrowId = (color: string): string => START + color
/** Null for the name of something else. It points north. */
export function arrowImage(name: string, ratio: number): ImageData | null {
  if (!name.startsWith(START)) return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = ARROW_PX * ratio
  const context = canvas.getContext('2d')!
  context.scale(ratio, ratio)
  context.beginPath()
  context.moveTo(ARROW_PX / 2, 2.5)
  context.lineTo(ARROW_PX - 2, ARROW_PX - 3)
  context.lineTo(ARROW_PX / 2, ARROW_PX - 7)
  context.lineTo(2, ARROW_PX - 3)
  context.closePath()
  context.lineJoin = 'round'
  context.strokeStyle = '#ffffff'
  context.lineWidth = 3
  context.stroke()
  context.fillStyle = name.slice(START.length)
  context.fill()
  return context.getImageData(0, 0, canvas.width, canvas.height)
}

/** The handle that moves all of a polygon: a white disk with an arrow to each side. */
export const MOVE_IMAGE = 'move-handle'
const MOVE_PX = 24
export function moveImage(color: string, ratio: number): ImageData {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = MOVE_PX * ratio
  const context = canvas.getContext('2d')!
  context.scale(ratio, ratio)
  context.translate(MOVE_PX / 2, MOVE_PX / 2)
  context.beginPath()
  context.arc(0, 0, 10.5, 0, Math.PI * 2)
  context.fillStyle = '#ffffff'
  context.fill()
  context.strokeStyle = color
  context.lineWidth = 1.5
  context.stroke()
  context.lineCap = context.lineJoin = 'round'
  for (let turn = 0; turn < 4; turn++) {
    context.beginPath()
    context.moveTo(0, 0)
    context.lineTo(0, -6.5)
    context.moveTo(-2, -4.5)
    context.lineTo(0, -6.5)
    context.lineTo(2, -4.5)
    context.stroke()
    context.rotate(Math.PI / 2)
  }
  return context.getImageData(0, 0, canvas.width, canvas.height)
}
