// Downloads kept in the browser. Nothing here is ever the only copy, so failing to keep or read one is not an error.
import { CACHE, openDatabase } from '../storage.ts'

const database = openDatabase(CACHE, ['kept'])

export interface Kept<T> { at: number; value: T }
export const readKept = <T>(key: string): Promise<Kept<T> | undefined> => database.get<Kept<T>>('kept', key).catch(() => undefined)
export const keep = (key: string, value: unknown): Promise<void> => database.write([{ store: 'kept', key, value: { at: Date.now(), value } }]).catch(() => {})
