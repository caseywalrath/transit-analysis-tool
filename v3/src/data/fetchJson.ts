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
}

const RETRY_REASONS: ReadonlySet<FetchReason> = new Set(['offline', 'timeout', 'busy'])

const abortError = () => new DOMException('The request was canceled.', 'AbortError')

const reasonForStatus = (status: number): FetchReason => (status === 429 || status >= 500 ? 'busy' : 'refused')

// The timeout covers reading the body too, so a slow body fails the same way a slow response does.
async function attempt(url: string, signal: AbortSignal | undefined, timeoutMs: number): Promise<unknown> {
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  const cancel = () => controller.abort()
  signal?.addEventListener('abort', cancel)

  let body: string
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } })
    if (!response.ok) throw new FetchError(reasonForStatus(response.status), `Request failed with status ${response.status}`)
    body = await response.text()
  } catch (error) {
    if (error instanceof FetchError) throw error
    // The caller's cancel reaches fetch as this same error, so it is checked before the timeout.
    if (signal?.aborted) throw abortError()
    throw timedOut ? new FetchError('timeout', 'Request timed out') : new FetchError('offline', 'Network request failed')
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }

  try {
    return JSON.parse(body)
  } catch {
    throw new FetchError('badData', 'Response was not JSON')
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

/** Fetches a URL and returns its parsed JSON. Retries network failures, timeouts, 429 and 5xx; a canceled request is never retried. */
export async function fetchJson(url: string, { signal, timeoutMs = 15000, retries = 1, waitMs = 1000 }: FetchOptions = {}): Promise<unknown> {
  for (let tries = 0; ; tries++) {
    if (signal?.aborted) throw abortError()
    try {
      return await attempt(url, signal, timeoutMs)
    } catch (error) {
      const retryable = error instanceof FetchError && RETRY_REASONS.has(error.reason)
      if (!retryable || tries >= retries) throw error
      await pause(waitMs, signal)
    }
  }
}
