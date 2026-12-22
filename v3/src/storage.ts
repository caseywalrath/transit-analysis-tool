// Browser storage. The published site shares one origin with the current app (keys and
// databases starting `mat-`, `mat.` and `attrDock.`) and with every other project on the same
// github.io account. Everything version 3 saves goes through this file so it carries its own
// prefix and can never overwrite a current-app session.
export const PREFIX = 'mat3:'

/** The full name for a version 3 IndexedDB database. */
export const databaseName = (name: string) => PREFIX + name

/** Reads a saved value, or null when it is missing or storage is unavailable. */
export function readValue(name: string): string | null {
  try {
    return localStorage.getItem(PREFIX + name)
  } catch {
    return null
  }
}

/** Saves a value. Returns false when storage is full or unavailable. */
export function writeValue(name: string, value: string): boolean {
  try {
    localStorage.setItem(PREFIX + name, value)
    return true
  } catch {
    return false
  }
}
