/** Colors offered for transit routes and drawings, in the order they are handed out. All reach 3:1 on white and stay apart for color-blind readers. */
export const ROUTE_COLORS = [
  { value: '#d55e00', label: 'Orange' },
  { value: '#0097a7', label: 'Teal' },
  { value: '#8e24aa', label: 'Purple' },
  { value: '#008766', label: 'Green' },
  { value: '#c62828', label: 'Red' },
  { value: '#7b61d1', label: 'Violet' },
  { value: '#6e1423', label: 'Maroon' },
  { value: '#222222', label: 'Black' },
] as const

const WHITE = '#ffffff'
// Black itself: on middling colors, such as the current app's red, anything lighter falls short of 4.5:1, as white does.
const DARK = '#000000'

const luminance = (hex: string): number => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)

/** White or dark, whichever reads better on a #rrggbb color. */
export function inkOn(color: string): string {
  const on = luminance(color)
  return contrast(on, luminance(WHITE)) >= contrast(on, luminance(DARK)) ? WHITE : DARK
}
