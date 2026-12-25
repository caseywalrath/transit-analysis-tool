export function save(data: Blob, name: string): void {
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(data), download: name.replace(/[\\/:*?"<>|]+/g, '-') })
  link.click()
  // The browser may still be reading it.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}
export function saveCsv(name: string, csv: string) {
  save(new Blob(['\uFEFF', csv], { type: 'text/csv' }), name + '.csv')
}
