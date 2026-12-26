import { createClient, type RunOptions } from './client.ts'
import { OTHER_BUILD } from './host.ts'
import type { Jobs } from './jobs.ts'

// Browsers keep files for a while, so after an update they may pair this page with the worker of another build. The build in the
// address avoids that, and the build in the name lets the worker tell when it happens all the same.
const client = createClient<Jobs>(() => {
  const worker = new Worker(`dist/worker.js?${BUILD}`, { name: BUILD })
  // A crash (usually out of memory) sends no reply. Without this, whatever was running would wait forever.
  worker.addEventListener('error', () => {
    worker.terminate()
    client.reset(new Error('The calculation stopped unexpectedly'))
  })
  return worker
})

/** Whether the app was updated since this page was loaded, so that nothing can be worked out until it is loaded again. */
export const updated = {
  get: () => isUpdated,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
}
let isUpdated = false
const listeners = new Set<() => void>()
export const isOtherBuild = (error: unknown): boolean => error instanceof Error && error.name === OTHER_BUILD

export const { warmUp, rest } = client

/** Runs a job in the background worker. Rejects with an AbortError when canceled; see isCanceled(). */
export const run: typeof client.run = (job, input, options?: RunOptions) => client.run(job, input, options).catch((error: unknown) => {
  if (isOtherBuild(error) && !isUpdated) {
    isUpdated = true
    for (const listener of [...listeners]) listener()
  }
  throw error
})

/** Loads the published app. Each file is asked for again first, since loading the page again would take those that the browser kept. */
export async function reloadApp(): Promise<void> {
  await Promise.allSettled(['./', 'dist/app.js', 'dist/styles.css'].map((file) => fetch(file, { cache: 'reload' })))
  location.reload()
}
