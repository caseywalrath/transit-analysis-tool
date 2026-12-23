// Every request to an outside service goes through here, so timeouts, the single retry and the typed
// failures behave the same everywhere.

/** Why a request failed: the network is down, it timed out, the service is busy or refusing, or the body is not JSON. */
export type FetchReason = 'offline' | 'timeout' | 'busy' | 'refused' | 'badData'

export class FetchError extends Error {
  readonly reason: FetchReason

  constructor(reason: FetchReason, message: string) {
    super(message)
    this.name = 'FetchError'
    this.reason = reason
  }
}

export interface FetchOptions {
  signal?: AbortSignal
  timeoutMs?: number
  retries?: number
  /** The wait before a retry. Tests pass 0 so they do not sit through the second. */
  waitMs?: number
  /** The first and last byte wanted, for a part of a file. Without a first, how many of the last. */
  bytes?: readonly [number | '', number]
}

const RETRY_REASONS: ReadonlySet<FetchReason> = new Set(['offline', 'timeout', 'busy'])

const abortError = () => new DOMException('The request was canceled.', 'AbortError')

const reasonForStatus = (status: number): FetchReason => (status === 429 || status >= 500 ? 'busy' : 'refused')

// The timeout covers reading the body too, so a slow body fails the same way a slow response does.
async function attempt<T>(url: string, read: (response: Response) => Promise<T>, { signal, timeoutMs, bytes }: FetchOptions): Promise<T> {
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  const cancel = () => controller.abort()
  signal?.addEventListener('abort', cancel)

  try {
    // Chrome on Windows can mix up the parts of one file it has cached.
    const response = await fetch(url, { signal: controller.signal, ...(bytes ? { headers: { Range: `bytes=${bytes.join('-')}` }, cache: 'no-store' } : { headers: { Accept: 'application/json' } }) })
    // A server that knows nothing of parts would send the whole file.
    if (!response.ok || (bytes && response.status !== 206)) throw new FetchError(reasonForStatus(response.status), `Request failed with status ${response.status}`)
    return await read(response)
  } catch (error) {
    if (error instanceof FetchError) throw error
    // The caller's cancel reaches fetch as this same error, so it is checked before the timeout.
    if (signal?.aborted) throw abortError()
    throw timedOut ? new FetchError('timeout', 'Request timed out') : new FetchError('offline', 'Network request failed')
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}

// Waits before a retry, and gives up at once if the caller cancels during the wait.
function pause(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError())
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(abortError())
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/** Retries network failures, timeouts, 429 and 5xx; a canceled request is never retried. */
async function request<T>(url: string, read: (response: Response) => Promise<T>, { signal, timeoutMs = 15000, retries = 1, waitMs = 1000, bytes }: FetchOptions): Promise<T> {
  for (let tries = 0; ; tries++) {
    if (signal?.aborted) throw abortError()
    try {
      return await attempt(url, read, { signal, timeoutMs, bytes })
    } catch (error) {
      const retryable = error instanceof FetchError && RETRY_REASONS.has(error.reason)
      if (!retryable || tries >= retries) throw error
      await pause(waitMs, signal)
    }
  }
}

export const fetchText = (url: string, options: FetchOptions = {}): Promise<string> => request(url, (response) => response.text(), options)

/** Fetches a URL and returns its parsed JSON. */
export async function fetchJson(url: string, options: FetchOptions = {}): Promise<unknown> {
  const body = await fetchText(url, options)
  try {
    return JSON.parse(body)
  } catch {
    throw new FetchError('badData', 'Response was not JSON')
  }
}

export const fetchBytes = async (url: string, options: FetchOptions = {}): Promise<Uint8Array> => new Uint8Array(await request(url, (response) => response.arrayBuffer(), options))
