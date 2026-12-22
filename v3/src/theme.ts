// Light or dark. Colors come from tokens in styles.css, so this only picks the scheme.
import { readValue, writeValue } from './storage.ts'
import { createStore } from './view.ts'

export type Theme = 'light' | 'dark'

export const savedTheme = (): Theme => (readValue('theme') === 'dark' ? 'dark' : 'light')

export const theme = createStore<{ theme: Theme }>({ theme: savedTheme() })

/** Applies a theme to the page and remembers it. */
export function setTheme(next: Theme): void {
  document.documentElement.dataset.theme = next
  writeValue('theme', next)
  theme.set({ theme: next })
}
