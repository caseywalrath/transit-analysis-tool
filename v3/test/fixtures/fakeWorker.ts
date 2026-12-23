// The worker's jobs, answered on this page. Import it before anything that asks for one.
import { jobs } from '../../src/worker/jobs.ts'
import { serve, type Port } from '../../src/worker/host.ts'

type Listener = (event: MessageEvent) => void
Object.assign(globalThis, { BUILD: 'test' })
Object.defineProperty(globalThis, 'Worker', { value: class {
  private listeners: Listener[] = []
  private asked: Listener[] = []
  constructor() {
    const send = (all: Listener[], data: unknown) => { const copy = structuredClone(data); queueMicrotask(() => { for (const each of all) each({ data: copy } as MessageEvent) }) }
    this.postMessage = (message) => send(this.asked, message)
    serve({ postMessage: (message) => send(this.listeners, message), addEventListener: (_, listener) => this.asked.push(listener) }, jobs)
  }
  postMessage: Port['postMessage']
  addEventListener(type: string, listener: Listener) { if (type === 'message') this.listeners.push(listener) }
} })
