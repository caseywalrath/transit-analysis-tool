// Finds the app's own things by their names and by other words for them. Every typed word has to begin a word there.

export interface Entry {
  id: string
  name: string
  /** Other words for it, which are never shown. */
  words?: readonly string[] | undefined
  /** What it is a part of. It counts least. */
  part?: string | undefined
}

/** Without accents, capitals and what stands inside a word, so that "O&M" is "om" and "1,000" is "1000". */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[&'’.,]/g, '')
const split = (text: string) => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
/** The words of a text. One with a hyphen or a slash also counts as a single word. */
const wordsOf = (text: string): string[] => plain(text).split(/\s+/).flatMap((chunk) => { const parts = split(chunk); return parts.length > 1 ? [...parts, parts.join('')] : parts })

/** The entries that a text finds, best first: the exact name, names that start with it, other names, other words, then what they are part of. Ties keep their order. */
export function find<T extends Entry>(entries: readonly T[], text: string): T[] {
  const typed = split(plain(text))
  const wanted = typed.join(' ')
  // One letter begins a word of nearly everything.
  if (wanted.length < 2) return []
  const rankOf = ({ name, words = [], part = '' }: Entry): number | null => {
    const full = split(plain(name)).join(' ')
    if (full === wanted) return 0
    if (full.startsWith(wanted)) return 1
    const has = (all: readonly string[]) => typed.every((one) => all.some((word) => word.startsWith(one)))
    const own = wordsOf(name)
    if (has(own)) return 2
    const others = [...own, ...words.flatMap(wordsOf)]
    if (has(others)) return 3
    return has([...others, ...wordsOf(part)]) ? 4 : null
  }
  return entries.flatMap((entry) => { const rank = rankOf(entry); return rank === null ? [] : [{ entry, rank }] }).sort((a, b) => a.rank - b.rank).map(({ entry }) => entry)
}
