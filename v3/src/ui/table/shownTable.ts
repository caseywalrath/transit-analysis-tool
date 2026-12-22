/** The table on screen as a CSV, for the Export menu. Null while there is none. */
export const shownTable: { current: (() => { name: string; csv: string }) | null } = { current: null }
