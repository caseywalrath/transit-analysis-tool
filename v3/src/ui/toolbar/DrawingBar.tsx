import { Circle, Hexagon, MousePointer2, Pentagon, RectangleHorizontal, Square, SquareDashedMousePointer, Undo2, X } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'
import { setDrawSettings, type PolygonShape } from '../../drawSettings.ts'
import { streets } from '../../streets.ts'
import { mapCommands, view } from '../../view.ts'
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

const PICKS: { value: 'pointer' | 'box'; label: string; icon: typeof Circle; iconOnly: true }[] = [
  { value: 'pointer', label: 'Pointer', icon: MousePointer2, iconOnly: true },
  { value: 'box', label: 'Box', icon: SquareDashedMousePointer, iconOnly: true },
]
const SHAPES: { value: PolygonShape; label: string; icon: typeof Circle; iconOnly: true }[] = [
  { value: 'free', label: 'Freeform', icon: Pentagon, iconOnly: true },
  { value: 'rectangle', label: 'Rectangle', icon: RectangleHorizontal, iconOnly: true },
  { value: 'square', label: 'Square', icon: Square, iconOnly: true },
  { value: 'hexagon', label: 'Hexagon', icon: Hexagon, iconOnly: true },
  { value: 'circle', label: 'Circle', icon: Circle, iconOnly: true },
]

/** What the tool makes next, then what is being drawn with what can be done to it, and any trouble following streets. */
export function DrawingBar() {
  const tool = useView((current) => current.tool)
  const drawing = useView((current) => current.drawing)
  const status = useView((current) => current.streets)
  const next = useDrawSettings()
  const bar = useRef<HTMLDivElement>(null)
  // What the tool makes sits right under its button. It stays there while the rest of the bar comes and goes beside it.
  useLayoutEffect(() => {
    const choice = bar.current?.querySelector('.c-segmented')?.getBoundingClientRect()
    const button = document.querySelector('.toolbar [aria-pressed="true"]')?.getBoundingClientRect()
    if (!choice || !button) return
    const shift = button.left + button.width / 2 - choice.left - choice.width / 2
    bar.current!.style.marginInlineStart = `${Math.max(0, shift)}px`
    return () => { bar.current?.style.removeProperty('margin-inline-start') }
  }, [tool])
  const boxing = useView((current) => current.boxing)
  return (
    <>
      {tool === 'select' && (
        <div ref={bar} className="drawing-bar" role="group" aria-label="Selection">
          <Segmented label="Select with" options={PICKS} value={boxing ? 'box' : 'pointer'} onChange={(pick) => view.set({ boxing: pick === 'box' })} />
        </div>
      )}
      {(drawing || tool === 'line' || tool === 'point' || tool === 'polygon') && (
        <div ref={bar} className="drawing-bar" role="group" aria-label="Drawing">
          {tool === 'point' && <Segmented label="Type" options={POINT_KINDS} value={next.point} onChange={(point) => setDrawSettings({ point })} />}
          {tool === 'polygon' && <Segmented label="Shape" options={SHAPES} value={next.shape} onChange={(shape) => setDrawSettings({ shape })} />}
          {tool === 'line' && (
            <>
              <Switch label="Follow streets" shortcut="R" checked={next.streets} onChange={(on) => setDrawSettings({ streets: on })} />
              <Switch label="Transit route" checked={next.transit} onChange={(transit) => setDrawSettings({ transit })} />
            </>
          )}
          {drawing && (
            <>
              {drawing.radius === null ? <span className="num">{miles(drawing.miles)}</span> : <span className="num">Radius {miles(drawing.radius)}</span>}
              {drawing.squareMiles !== null && <span className="num">{squareMiles(drawing.squareMiles)}</span>}
              {!drawing.isPulled && <IconButton icon={Undo2} label="Undo point" onClick={() => mapCommands.send({ do: 'undoPoint' })} />}
              {drawing.isPulled ? null : drawing.tool === 'measure' ? (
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
