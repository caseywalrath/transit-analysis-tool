import { useState } from 'react'
import { converted } from '../session.ts'
import { Button } from './controls/Button.tsx'
import { Dialog } from './controls/Dialog.tsx'
import { Notice } from './controls/Notice.tsx'
import { saveProject } from './ExportMenu.tsx'
import { useStore } from './hooks.ts'
import { warnings } from './warnings.ts'

/** For a project from an older version: its first change here saves it in a format that the older version cannot read. */
export function BackupOffer() {
  const { older } = useStore(converted)
  const [failed, setFailed] = useState(false)
  if (!older) return null
  const close = () => { setFailed(false); converted.set({ older: null }) }
  return (
    <Dialog
      title={`Save a backup of ${older.name}?`}
      onClose={close}
      actions={
        <>
          <Button onClick={close}>Not now</Button>
          <Button kind="main" onClick={() => void saveProject(older, `${older.name} backup`).then(close, () => setFailed(true))}>Save backup</Button>
        </>
      }
    >
      <Notice kind="warn" text={warnings.noWayBack} />
      {failed && <Notice kind="error" text={warnings.exportFailed} />}
    </Dialog>
  )
}
