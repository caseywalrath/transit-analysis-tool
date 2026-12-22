import { Undo2, X } from 'lucide-react'
import { streets } from '../../streets.ts'
import { mapCommands } from '../../view.ts'
import { Button } from '../controls/Button.tsx'
import { IconButton } from '../controls/IconButton.tsx'
import { Notice } from '../controls/Notice.tsx'
import { Progress } from '../controls/Progress.tsx'
import { Switch } from '../controls/Switch.tsx'
import { miles, squareMiles } from '../../format.ts'
import { useView } from '../hooks.ts'
import { warnings } from '../warnings.ts'

/** What is being drawn, with what can be done to it, and any trouble following streets. */
export function DrawingBar() {
  const drawing = useView((current) => current.drawing)
  const status = useView((current) => current.streets)
  return (
    <>
      {drawing && (
        <div className="drawing-bar" role="group" aria-label="Drawing">
          <span className="num">{miles(drawing.miles)}</span>
          {drawing.squareMiles !== null && <span className="num">{squareMiles(drawing.squareMiles)}</span>}
          <IconButton icon={Undo2} label="Undo point" onClick={() => mapCommands.send({ do: 'undoPoint' })} />
          {drawing.tool === 'route' && <Switch label="Follow streets" checked={!drawing.straight} onChange={(follow) => mapCommands.send({ do: 'straight', on: !follow })} />}
          {drawing.transit !== null && <Switch label="Transit route" checked={drawing.transit} onChange={(on) => mapCommands.send({ do: 'transit', on })} />}
          {drawing.tool === 'measure' ? (
            <IconButton icon={X} label="Close measure" onClick={() => mapCommands.send({ do: 'cancel' })} />
          ) : (
            <Button kind="main" disabled={!drawing.canFinish} onClick={() => mapCommands.send({ do: 'finish' })}>
              Finish
            </Button>
          )}
          {status === 'waiting' && <Progress label="Following streets" share={null} />}
        </div>
      )}
      {status === 'failed' && (
        <div className="streets-failed">
          <Notice kind="error" text={warnings.streetsFailed} action={{ label: 'Retry', onClick: streets.retry }} onDismiss={streets.dismiss} />
        </div>
      )}
    </>
  )
}
