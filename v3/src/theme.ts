// Light or dark. Colors come from tokens in styles.css, so this only picks the scheme.
import { readValue, writeValue } from './storage.ts'
import { createStore } from './view.ts'

export type Theme = 'light' | 'dark'

export const savedTheme = (): Theme => (readValue('theme') === 'dark' ? 'dark' : 'light')

export const theme = createStore<{ theme: Theme }>({ theme: savedTheme() })

let turning: ReturnType<typeof setTimeout> | undefined
/** Applies a theme to the page and remembers it. */
export function setTheme(next: Theme): void {
  const page = document.documentElement
  if (page.dataset.theme && page.dataset.theme !== next) {
    // The rules for this are in styles.css. Any other time, colors change at once.
    page.dataset.turning = ''
    clearTimeout(turning)
    turning = setTimeout(() => { delete page.dataset.turning }, 250)
  }
  page.dataset.theme = next
  writeValue('theme', next)
  theme.set({ theme: next })
}
