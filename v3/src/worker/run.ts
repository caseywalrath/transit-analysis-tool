import { createClient } from './client.ts'
import type { Jobs } from './jobs.ts'

const client = createClient<Jobs>(() => {
  const worker = new Worker('dist/worker.js')
  // A crash (usually out of memory) sends no reply. Without this, whatever was running would wait forever.
  worker.addEventListener('error', () => {
    worker.terminate()
    client.reset(new Error('The calculation stopped unexpectedly'))
  })
  return worker
})

/** Runs a job in the background worker. Rejects with an AbortError when canceled; see isCanceled(). */
export const run = client.run
