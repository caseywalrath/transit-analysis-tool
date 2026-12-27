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
