// The worker's side: runs jobs by name and answers over a message port.
export interface JobTools {
  /** Call often in long loops. Lets other messages in, and stops the job if it was canceled. */
  pause: () => Promise<void>
  /** Share done, 0 to 1. */
  progress: (share: number) => void
}
// Inputs differ per job; client.ts restores the exact types from the job list.
export type JobList = Record<string, (input: never, tools: JobTools) => unknown>
export type Request = { id: number; job: string; input: unknown } | { cancel: number }
/** `heard` answers a cancel at once, whatever the job does next. A worker that is stuck in one long step does not say it. */
export type Reply = { id: number; heard: true } | { id: number; progress: number } | { id: number; output: unknown } | { id: number; error: { name: string; message: string } }

/** The parts of Worker, a worker's global scope and MessagePort that both sides use. */
export interface Port {
  postMessage: (message: unknown) => void
  addEventListener: (type: 'message', listener: (event: MessageEvent) => void) => void
  /** Only on the page's side: ends the worker. */
  terminate?: () => void
}

const SLICE_MS = 40
/** The name of the error when the page and the worker are not from the same build. */
export const OTHER_BUILD = 'OtherBuild'

/** Between two builds a job may be missing, or go by other rules without anyone noticing. So a worker that is not `ours` does none. */
export function serve(port: Port, jobs: JobList, ours = true): void {
  const running = new Map<number, { canceled: boolean }>()
  const reply = (message: Reply) => port.postMessage(message)

  async function start(id: number, name: string, input: unknown): Promise<void> {
    const state = { canceled: false }
    running.set(id, state)
    let resumed = performance.now()
    const stopIfCanceled = () => { if (state.canceled) throw new DOMException('Canceled', 'AbortError') }
    const tools: JobTools = {
      async pause() {
        stopIfCanceled()
        if (performance.now() - resumed < SLICE_MS) return
        await new Promise((resolve) => setTimeout(resolve))
        resumed = performance.now()
        stopIfCanceled()
      },
      progress(share) { if (!state.canceled) reply({ id, progress: share }) },
    }
    try {
      if (!ours) throw Object.assign(new Error('The page is from another build'), { name: OTHER_BUILD })
      const job = jobs[name]
      if (!job) throw new Error(`Unknown job ${name}`)
      const output = await job(input as never, tools)
      if (!state.canceled) reply({ id, output })
    } catch (error) {
      if (!state.canceled) reply({ id, error: { name: error instanceof Error ? error.name : 'Error', message: error instanceof Error ? error.message : String(error) } })
    } finally {
      running.delete(id)
    }
  }

  port.addEventListener('message', ({ data }: MessageEvent<Request>) => {
    if ('cancel' in data) {
      const job = running.get(data.cancel)
      if (job) job.canceled = true
      reply({ id: data.cancel, heard: true })
    } else void start(data.id, data.job, data.input)
  })
}
