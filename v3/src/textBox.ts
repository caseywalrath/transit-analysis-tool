// How a label on the map is broken into lines, and how large it gets. The map draws these lines as they are.
import type { TextFeature } from './project/types.ts'

/** What the letters are measured at, and how far lines are apart. The map does the same. */
const EM = 24
const LINE = 1.2
/** Without a width of its own, a label is at most this many times its size wide. */
const USUAL = 10

let pen: CanvasRenderingContext2D | null | undefined
/** In ems. */
function widthOf(text: string): number {
  if (pen === undefined) {
    pen = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
    if (pen) pen.font = `${EM}px Inter`
  }
  return pen ? pen.measureText(text).width / EM : text.length * 0.55
}

export interface TextBox {
  lines: string[]
  /** In pixels. */
  width: number
  height: number
}

/** `measure` gives a text's width in ems. */
export function textBox({ text, width }: Pick<TextFeature, 'text' | 'width'>, size: number, measure = widthOf): TextBox {
  const most = width === undefined ? USUAL : width / size
  const lines = text.split('\n').flatMap((paragraph) => {
    const broken: string[] = []
    let line = ''
    for (const word of paragraph.split(/\s+/)) {
      const longer = line ? `${line} ${word}` : word
      if (line && measure(longer) > most) {
        broken.push(line)
        line = word
      } else line = longer
    }
    return [...broken, line]
  })
  const [natural, longest] = [measure(text.replace(/\n/g, ' ')), Math.max(...lines.map((line) => measure(line)))]
  // A box that breaks nothing hugs its text.
  const isBroken = lines.length > text.split('\n').length
  return { lines, width: Math.max(longest, isBroken ? Math.min(most, natural) : 0) * size, height: lines.length * LINE * size }
}
