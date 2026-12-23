/** Where an arrow, Home or End key moves within a row or column of choices, wrapping; null for other keys. */
export function nextIndex(key: string, index: number, count: number): number | null {
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  if (key === 'ArrowRight' || key === 'ArrowDown') return (index + 1) % count
  if (key === 'ArrowLeft' || key === 'ArrowUp') return index <= 0 ? count - 1 : index - 1
  return null
}

/** In lines of choices: left and right step through all of them; up and down go to the nearest one in the next line. */
export function stepGrid(buttons: readonly HTMLButtonElement[], from: number, key: string): HTMLButtonElement | undefined {
  if (key === 'ArrowLeft') return buttons[from - 1]
  if (key === 'ArrowRight') return buttons[from + 1]
  const here = buttons[from]!
  const down = key === 'ArrowDown' ? 1 : -1
  const beyond = buttons.filter((button) => (button.offsetTop - here.offsetTop) * down > 0)
  const line = beyond.map((button) => button.offsetTop).sort((a, b) => (a - b) * down)[0]
  return beyond.filter((button) => button.offsetTop === line).sort((a, b) => Math.abs(a.offsetLeft - here.offsetLeft) - Math.abs(b.offsetLeft - here.offsetLeft))[0]
}
