// Light or dark. Colors come from tokens in styles.css, so this only picks the scheme.
import { readValue, writeValue } from './storage.ts'

export type Theme = 'light' | 'dark'

export const savedTheme = (): Theme => (readValue('theme') === 'dark' ? 'dark' : 'light')

/** Applies a theme to the page and remembers it. */
export function setTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme
  writeValue('theme', theme)
}
