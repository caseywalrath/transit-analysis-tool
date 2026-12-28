// The page's side: runs a job in the worker and returns its output as a promise.
import type { JobList, Port, Reply, Request } from './host.ts'

export interface RunOptions {
  signal?: AbortSignal
  onProgress?: (share: number) => void
  /** Names what this is for, such as a result's id. A newer run with the same name cancels this one. */
  slot?: string
}
interface Waiting {
  request: Request
  resolve: (output: never) => void
  reject: (error: unknown) => void
  onProgress?: (share: number) => void
  done: () => void
}
export interface JobClient<Jobs extends JobList> {
  run: <Name extends keyof Jobs & string>(job: Name, input: Parameters<Jobs[Name]>[0], options?: RunOptions) => Promise<Awaited<ReturnType<Jobs[Name]>>>
  /** Starts the worker before there is anything to do, so that the first job does not wait for it. */
  warmUp: () => void
  /** Lets go of the worker if it has nothing to do, and says whether it had not. The next job starts a fresh one. */
  rest: () => boolean
  /** Rejects everything in progress and starts a fresh worker for the next job. */
  reset: (error: Error) => void
}

/** A worker that has not heard a cancel after this long is stuck in one long step, which can fill the memory. It is ended. */
const DEAF_MS = 2000

const canceled = () => new DOMException('Canceled', 'AbortError')
export const isCanceled = (error: unknown): boolean => error instanceof DOMException && error.name === 'AbortError'

export function createClient<Jobs extends JobList>(open: () => Port): JobClient<Jobs> {
  let port: Port | null = null
  let lastId = 0
  const waiting = new Map<number, Waiting>()
  const slots = new Map<string, () => void>()
  let deaf: ReturnType<typeof setTimeout> | undefined

  function connect(): Port {
    const opened = open()
    opened.addEventListener('message', ({ data }: MessageEvent<Reply>) => {
      if (opened !== port) return
      if ('heard' in data) { clearTimeout(deaf); deaf = undefined; return }
      // Nothing waits for a canceled job, so an answer already on its way is dropped here.
      const job = waiting.get(data.id)
      if (!job) return
      if ('progress' in data) return job.onProgress?.(data.progress)
      job.done()
      if ('output' in data) job.resolve(data.output as never)
      else job.reject(Object.assign(new Error(data.error.message), { name: data.error.name }))
    })
    return opened
  }
  function end(): void {
    clearTimeout(deaf)
    deaf = undefined
    port?.terminate?.()
    port = null
  }
  /** Whatever else waits is asked of a fresh worker, from the start. */
  function startOver(): void {
    end()
    for (const { request } of waiting.values()) send(request)
  }
  const send = (message: Request) => { port ??= connect(); port.postMessage(message) }

  return {
    run(name, input, { signal, onProgress, slot } = {}) {
      return new Promise((resolve, reject) => {
        if (signal?.aborted) return reject(canceled())
        const id = ++lastId
        const cancel = () => {
          job.done()
          deaf ??= setTimeout(startOver, DEAF_MS)
          send({ cancel: id })
          reject(canceled())
        }
        const job: Waiting = {
          request: { id, job: name, input }, resolve, reject, onProgress,
          done() {
            waiting.delete(id)
            signal?.removeEventListener('abort', cancel)
            if (slot !== undefined && slots.get(slot) === cancel) slots.delete(slot)
          },
        }
        if (slot !== undefined) {
          slots.get(slot)?.()
          slots.set(slot, cancel)
        }
        signal?.addEventListener('abort', cancel)
        waiting.set(id, job)
        send(job.request)
      })
    },
    warmUp() { port ??= connect() },
    rest() {
      if (waiting.size) return false
      end()
      return true
    },
    reset(error) {
      end()
      for (const job of [...waiting.values()]) {
        job.done()
        job.reject(error)
      }
    },
  }
}
