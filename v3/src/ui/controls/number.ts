export interface NumberRules {
  min?: number
  max?: number
  decimals?: number
  optional?: boolean
}

// Commas only as thousands separators, so a decimal comma is refused rather than read as a much larger number.
const NUMBER = /^[+-]?((\d{1,3}(,\d{3})+|\d+)(\.\d*)?|\.\d+)$/

const round = (value: number, decimals?: number) => (decimals === undefined ? value : Number(value.toFixed(decimals)))

/** Reads typed text: a number inside the rules, null for an allowed blank, or undefined when it is not valid. */
export function readNumber(text: string, { min = -Infinity, max = Infinity, decimals, optional }: NumberRules = {}): number | null | undefined {
  const trimmed = text.trim()
  if (!trimmed) return optional ? null : undefined
  if (!NUMBER.test(trimmed)) return undefined
  const value = round(Number(trimmed.replaceAll(',', '')), decimals)
  return value >= min && value <= max ? value : undefined
}

/** What typed text counts as so far. A number above the most is the most: left at what was valid before, 120 with 90 at most would be 12. */
export const typedNumber = (text: string, rules: NumberRules = {}): number | null | undefined => {
  const { max = Infinity } = rules
  const value = readNumber(text, { ...rules, max: Infinity })
  return typeof value === 'number' && value > max ? max : value
}

/** "1,234.5". Without `decimals`, as many places as the number has. */
export const showNumber = (value: number, decimals?: number): string =>
  value.toLocaleString('en-US', { minimumFractionDigits: decimals ?? 0, maximumFractionDigits: decimals ?? 20 })

const places = (value: number) => String(value).split('.')[1]?.length ?? 0

/** One arrow-key step from a value, kept inside the range and free of binary rounding tails. */
export function stepNumber(value: number | null, direction: 1 | -1, step = 1, { min = -Infinity, max = Infinity, decimals }: NumberRules = {}): number {
  const from = value ?? (Number.isFinite(min) ? min : 0)
  const next = value === null ? from : Number((from + direction * step).toFixed(Math.min(20, Math.max(places(from), places(step)))))
  return Math.min(max, Math.max(min, round(next, decimals)))
}
