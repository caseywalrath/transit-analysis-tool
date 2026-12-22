import { Undo2, X } from 'lucide-react'
import { setDrawSettings } from '../../drawSettings.ts'
import { streets } from '../../streets.ts'
import { mapCommands } from '../../view.ts'
import { Button } from '../controls/Button.tsx'
import { IconButton } from '../controls/IconButton.tsx'
import { Notice } from '../controls/Notice.tsx'
import { Progress } from '../controls/Progress.tsx'
import { Segmented } from '../controls/Segmented.tsx'
import { Switch } from '../controls/Switch.tsx'
import { miles, squareMiles } from '../../format.ts'
import { useDrawSettings, useView } from '../hooks.ts'
import { POINT_KINDS } from '../pointKinds.ts'
import { warnings } from '../warnings.ts'

/** What the tool makes next, then what is being drawn with what can be done to it, and any trouble following streets. */
export function DrawingBar() {
  const tool = useView((current) => current.tool)
  const drawing = useView((current) => current.drawing)
  const status = useView((current) => current.streets)
  const next = useDrawSettings()
  return (
    <>
      {(drawing || tool === 'line' || tool === 'point') && (
        <div className="drawing-bar" role="group" aria-label="Drawing">
          {tool === 'point' && <Segmented label="Type" options={POINT_KINDS} value={next.point} onChange={(point) => setDrawSettings({ point })} />}
          {tool === 'line' && (
            <>
              <Switch label="Follow streets" shortcut="R" checked={next.streets} onChange={(on) => setDrawSettings({ streets: on })} />
              <Switch label="Transit route" checked={next.transit} onChange={(transit) => setDrawSettings({ transit })} />
            </>
          )}
          {drawing && (
            <>
              <span className="num">{miles(drawing.miles)}</span>
              {drawing.squareMiles !== null && <span className="num">{squareMiles(drawing.squareMiles)}</span>}
              <IconButton icon={Undo2} label="Undo point" onClick={() => mapCommands.send({ do: 'undoPoint' })} />
              {drawing.tool === 'measure' ? (
                <IconButton icon={X} label="Close measure" onClick={() => mapCommands.send({ do: 'cancel' })} />
              ) : (
                <Button kind="main" disabled={!drawing.canFinish} onClick={() => mapCommands.send({ do: 'finish' })}>
                  Finish
                </Button>
              )}
              {status === 'waiting' && <Progress label="Following streets" share={null} />}
            </>
          )}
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
