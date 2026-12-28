import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { createClient, isCanceled } from '../src/worker/client.ts'
import { OTHER_BUILD, serve, type JobTools, type Port } from '../src/worker/host.ts'

let finished: string[] = []
const jobs = {
  double: (n: number) => n * 2,
  async count({ name, ms }: { name: string; ms: number }, { pause, progress }: JobTools) {
    const end = performance.now() + ms
    while (performance.now() < end) await pause()
    progress(1)
    finished.push(name)
    return name
  },
  // Ignores cancellation, like a job stuck in one long step.
  stubborn: () => new Promise<string>((resolve) => setTimeout(resolve, 30, 'late')),
  fail(message: string): never { throw new RangeError(message) },
}

const open: MessagePort[] = []
afterEach(() => { for (const port of open.splice(0)) port.close(); finished = [] })
function client(ours = true) {
  return createClient<typeof jobs>(() => {
    const { port1, port2 } = new MessageChannel()
    port1.start()
    port2.start()
    open.push(port1, port2)
    serve(port2 as unknown as Port, jobs, ours)
    return port1 as unknown as Port
  })
}
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

test('answers go to the call that asked', async () => {
  const { run } = client()
  assert.deepEqual(await Promise.all([run('double', 2), run('double', 5), run('double', 0)]), [4, 10, 0])
})

test('progress arrives before the answer', async () => {
  const seen: number[] = []
  assert.equal(await client().run('count', { name: 'a', ms: 1 }, { onProgress: (share) => seen.push(share) }), 'a')
  assert.deepEqual(seen, [1])
})

test('a failure keeps its name and message', async () => {
  await assert.rejects(client().run('fail', 'too big'), { name: 'RangeError', message: 'too big' })
})

test('a worker of another build does nothing, even what it could', async () => {
  const { run } = client(false)
  await assert.rejects(run('double', 2), { name: OTHER_BUILD })
  await assert.rejects(run('count', { name: 'a', ms: 1 }), { name: OTHER_BUILD })
  assert.deepEqual(finished, [])
})

test('a canceled job stops and never answers', async () => {
  const { run } = client()
  const control = new AbortController()
  const answers: unknown[] = []
  const job = run('count', { name: 'long', ms: 400 }, { signal: control.signal, onProgress: () => answers.push('progress') })
  await wait(60)
  control.abort()
  await assert.rejects(job, isCanceled)
  await wait(450)
  assert.deepEqual([answers, finished], [[], []])
})

test('an answer that arrives after canceling is dropped', async () => {
  const control = new AbortController()
  const job = client().run('stubborn', undefined as never, { signal: control.signal })
  await wait(5)
  control.abort()
  await assert.rejects(job, isCanceled)
  await wait(60)
})

test('a job canceled before it starts is never sent', async () => {
  await assert.rejects(client().run('count', { name: 'never', ms: 1 }, { signal: AbortSignal.abort() }), isCanceled)
  await wait(20)
  assert.deepEqual(finished, [])
})

test('a newer run for the same thing cancels the older one, and only that one', async () => {
  const { run } = client()
  const old = run('count', { name: 'old', ms: 300 }, { slot: 'result-1' })
  const other = run('count', { name: 'other', ms: 20 }, { slot: 'result-2' })
  await wait(5)
  const fresh = run('count', { name: 'fresh', ms: 20 }, { slot: 'result-1' })
  await assert.rejects(old, isCanceled)
  assert.deepEqual(await Promise.all([other, fresh]), ['other', 'fresh'])
})

test('after a crash, waiting jobs fail and the next one gets a new worker', async () => {
  const { run, reset } = client()
  const lost = run('count', { name: 'lost', ms: 200 })
  await wait(5)
  reset(new Error('crashed'))
  await assert.rejects(lost, /crashed/)
  assert.equal(await run('double', 4), 8)
})

test('a worker with nothing to do can be let go, and the next job starts another', async () => {
  const { run, rest } = client()
  const counting = run('count', { name: 'a', ms: 20 })
  assert.equal(rest(), false)
  await counting
  assert.equal(rest(), true)
  assert.equal(await run('double', 4), 8)
  assert.equal(open.length, 4)
})

test('a worker stuck in one long step is ended, and whatever else waits is asked of a fresh one', async () => {
  const [ended, sent]: [number[], unknown[][]] = [[], []]
  const { run } = createClient<typeof jobs>(() => {
    const at = sent.push([]) - 1
    let answer: (event: MessageEvent) => void = () => {}
    return {
      // The first never says a word.
      postMessage(message) { sent[at]!.push(message); if (at && 'job' in (message as object)) queueMicrotask(() => answer({ data: { id: (message as { id: number }).id, output: 8 } } as MessageEvent)) },
      addEventListener(_, listener) { answer = listener },
      terminate() { ended.push(at) },
    }
  })
  const control = new AbortController()
  const stuck = run('double', 1, { signal: control.signal })
  control.abort()
  await assert.rejects(stuck, isCanceled)
  const behind = run('double', 4)
  await wait(500)
  assert.deepEqual([ended, sent.length], [[], 1])
  assert.equal(await behind, 8)
  assert.deepEqual([ended, sent[1]], [[0], [{ id: 2, job: 'double', input: 4 }]])
})

test('a worker that hears a cancel stays, however long the job takes to stop', async () => {
  const { run } = client()
  const control = new AbortController()
  const job = run('stubborn', undefined as never, { signal: control.signal })
  await wait(5)
  control.abort()
  await assert.rejects(job, isCanceled)
  await wait(2200)
  assert.equal(await run('double', 4), 8)
  assert.equal(open.length, 2)
})
