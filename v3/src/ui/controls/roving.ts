/** Where an arrow, Home or End key moves within a row or column of choices, wrapping; null for other keys. */
export function nextIndex(key: string, index: number, count: number): number | null {
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  if (key === 'ArrowRight' || key === 'ArrowDown') return (index + 1) % count
  if (key === 'ArrowLeft' || key === 'ArrowUp') return index <= 0 ? count - 1 : index - 1
  return null
}
