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

export function removeValue(name: string): void {
  try {
    localStorage.removeItem(PREFIX + name)
  } catch {
    // Nothing was saved there either.
  }
}

/** The names of saved values that start with `start`. */
export function valueNames(start: string): string[] {
  try {
    return Object.keys(localStorage).filter((key) => key.startsWith(PREFIX + start)).map((key) => key.slice(PREFIX.length))
  } catch {
    return []
  }
}

/** Values kept by this tab alone, through reloads. */
export function readTabValue(name: string): string | null {
  try {
    return sessionStorage.getItem(PREFIX + name)
  } catch {
    return null
  }
}
export function removeTabValue(name: string): void {
  try {
    sessionStorage.removeItem(PREFIX + name)
  } catch {
    // Nothing was kept there either.
  }
}
export function writeTabValue(name: string, value: string): void {
  try {
    sessionStorage.setItem(PREFIX + name, value)
  } catch {
    // Without it, a reload opens the most recent project instead.
  }
}

/** Takes a name no other tab holds and returns a function that gives it back, or null if another tab keeps it for `waitMs`. */
export function claim(name: string, waitMs = 0): Promise<(() => void) | null> {
  if (!navigator.locks) return Promise.resolve(() => {})
  return new Promise((resolve) => {
    const hold = (lock: Lock | null) => new Promise<void>((release) => {
      resolve(lock ? release : null)
      if (!lock) release()
    })
    const asked = waitMs ? navigator.locks.request(PREFIX + name, { signal: AbortSignal.timeout(waitMs) }, hold) : navigator.locks.request(PREFIX + name, { ifAvailable: true }, hold)
    asked.catch(() => resolve(null))
  })
}

export type Write = { store: string; key: string; value: unknown } | { store: string; key: string; remove: true }

export interface Database {
  get: <T>(store: string, key: string) => Promise<T | undefined>
  all: <T>(store: string) => Promise<T[]>
  keys: (store: string) => Promise<string[]>
  /** Makes all the writes or none of them. */
  write: (writes: Write[]) => Promise<void>
  /** Reads one value and makes the writes `decide` returns, with no other tab able to change it in between. */
  change: <T>(store: string, key: string, decide: (current: T | undefined) => Write[]) => Promise<void>
}

/** Holds only downloads, which can be fetched again, so it is emptied when anything needs the room. */
export const CACHE = 'cache'
const emptyCache = () => new Promise<void>((resolve) => {
  const request = indexedDB.deleteDatabase(databaseName(CACHE))
  request.onsuccess = request.onerror = () => resolve()
})

/** A version 3 database. Opens on first use, and again after the browser closes it. */
export function openDatabase(name: string, stores: readonly string[]): Database {
  let opening: Promise<IDBDatabase> | null = null

  const connect = () => opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName(name), 1)
    request.onupgradeneeded = () => { for (const store of stores) request.result.createObjectStore(store) }
    request.onsuccess = () => {
      const database = request.result
      const forget = () => { opening = null }
      database.onclose = forget
      database.onversionchange = () => { database.close(); forget() }
      resolve(database)
    }
    request.onerror = () => { opening = null; reject(request.error) }
  })

  // The transaction ends as soon as it has no request waiting, so `work` must queue its requests
  // without awaiting anything. The result is handed over only once the data is safely stored.
  async function transact<T>(store: string | readonly string[], mode: IDBTransactionMode, work: (transaction: IDBTransaction, answer: (value: T) => void) => void): Promise<T> {
    const database = await connect()
    return new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(store, mode)
      let result: T
      transaction.oncomplete = () => resolve(result)
      transaction.onabort = () => reject(transaction.error ?? new Error('Storage was interrupted'))
      // A value that cannot be stored throws here, after earlier writes were queued. Aborting drops those too.
      try {
        work(transaction, (value) => { result = value })
      } catch (error) {
        transaction.abort()
        reject(error)
      }
    })
  }
  function apply(transaction: IDBTransaction, writes: Write[]): void {
    for (const write of writes) {
      const store = transaction.objectStore(write.store)
      if ('remove' in write) store.delete(write.key)
      else store.put(write.value, write.key)
    }
  }
  const change = async (work: (transaction: IDBTransaction) => void): Promise<void> => {
    try {
      await transact<void>(stores, 'readwrite', work)
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'QuotaExceededError') throw error
      await emptyCache()
      await transact<void>(stores, 'readwrite', work)
    }
  }
  const read = <T>(store: string, ask: (from: IDBObjectStore) => IDBRequest) => transact<T>(store, 'readonly', (transaction, answer) => {
    const request = ask(transaction.objectStore(store))
    request.onsuccess = () => answer(request.result as T)
  })

  return {
    get: (store, key) => read(store, (from) => from.get(key)),
    all: (store) => read(store, (from) => from.getAll()),
    keys: (store) => read(store, (from) => from.getAllKeys()),
    write: (writes) => change((transaction) => apply(transaction, writes)),
    change: <T>(store: string, key: string, decide: (current: T | undefined) => Write[]) => change((transaction) => {
      const request = transaction.objectStore(store).get(key)
      request.onsuccess = () => apply(transaction, decide(request.result as T | undefined))
    }),
  }
}
