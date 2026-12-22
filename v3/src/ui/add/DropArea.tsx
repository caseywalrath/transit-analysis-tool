import { useEffect, useState } from 'react'
import { receiveFiles } from './adding.ts'

/** Takes files dropped anywhere on the page. Draws only while some are over it. */
export function DropArea() {
  const [over, setOver] = useState(false)
  useEffect(() => {
    const abort = new AbortController()
    const holdsFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files')
    const listen = (type: 'dragover' | 'dragleave' | 'drop', handle: (event: DragEvent) => void) => addEventListener(type, (event) => {
      if (!holdsFiles(event)) return
      // Otherwise the browser would leave the page and open the file.
      event.preventDefault()
      handle(event)
    }, { signal: abort.signal })
    listen('dragover', () => setOver(true))
    // Leaving one element for another inside the page names the other.
    listen('dragleave', ({ relatedTarget }) => { if (!relatedTarget) setOver(false) })
    listen('drop', ({ dataTransfer }) => {
      setOver(false)
      receiveFiles([...dataTransfer!.files])
    })
    return () => abort.abort()
  }, [])
  return over ? <div className="drop-area" /> : null
}
