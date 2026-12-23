// The little of the browser's database that src/storage.ts uses, in memory. Import it before anything that opens one.
type Asked = { result?: unknown; onsuccess?: () => void; onupgradeneeded?: () => void }
const databases = new Map<string, Map<string, Map<string, unknown>>>()

const soon = (request: Asked, after?: () => void) => { queueMicrotask(() => { request.onsuccess?.(); after?.() }); return request }
const databaseOf = (stores: Map<string, Map<string, unknown>>) => ({
  createObjectStore: (name: string) => stores.set(name, new Map()),
  transaction() {
    const transaction = {
      oncomplete: () => {},
      objectStore(name: string) {
        const store = stores.get(name)!
        const done = (result?: unknown) => soon({ result }, () => queueMicrotask(() => transaction.oncomplete()))
        return {
          get: (key: string) => done(store.get(key)), getAll: () => done([...store.values()]), getAllKeys: () => done([...store.keys()]),
          put: (value: unknown, key: string) => { store.set(key, value); return done() }, delete: (key: string) => { store.delete(key); return done() },
        }
      },
    }
    return transaction
  },
})
Object.defineProperty(globalThis, 'indexedDB', { value: {
  open(name: string) {
    const isNew = !databases.has(name)
    if (isNew) databases.set(name, new Map())
    const request: Asked = { result: databaseOf(databases.get(name)!) }
    queueMicrotask(() => { if (isNew) request.onupgradeneeded?.(); request.onsuccess?.() })
    return request
  },
} })
