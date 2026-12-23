// How a result is colored.
import { colorsOf, resultLook, shownResult } from '../../analyses/looks.ts'
import { listAll, rampColors } from '../../engines/palettes.ts'
import { colorsIn } from '../../project/looks.ts'
import type { Result, ResultLook } from '../../project/types.ts'
import { store } from '../../session.ts'
import { Button } from '../controls/Button.tsx'
import { ColorButton } from '../controls/ColorField.tsx'
import { RampField } from '../controls/RampField.tsx'
import { Row } from '../controls/Row.tsx'
import { Section } from '../controls/Section.tsx'
import { Slider } from '../controls/Slider.tsx'
import { Switch } from '../controls/Switch.tsx'
import { useField } from '../details/useField.ts'

export function ResultLookSection({ result }: { result: Result }) {
  const { id } = result
  const { classes } = shownResult(result)
  const { ramp, reverse } = resultLook(result)
  const set = (label: string, change: ResultLook) => store.edit(label, (draft) => { draft.results[id]!.look = { ...draft.results[id]!.look, ...change } })
  const opacity = useField<number>('Opacity', [id], (project, one) => Math.round(resultLook(project.results[one]!).opacity * 100), (draft, one, value) => { draft.results[one]!.look = { ...draft.results[one]!.look, opacity: value / 100 } })
  const spell = (label: string) => ({ onStart: () => store.beginGesture(label), onEnd: store.endGesture, onCancel: store.cancelGesture })
  const setColor = (at: number, color: string) => store.edit('Color', (draft) => {
    const own = draft.results[id]!
    own.look = { ...own.look, colors: colorsOf(own, classes.length).map((one, i) => (i === at ? color : one)) }
  })
  const ramps = listAll().map(({ id: value, label }) => ({ value, label, colors: rampColors(value, 5, reverse)! }))
  return (
    <Section
      title="Look"
      actions={result.look && <Button kind="quiet" onClick={() => store.edit('Reset look', (draft) => { delete draft.results[id]!.look })}>Reset</Button>}
    >
      <RampField label="Palette" ramps={ramps} value={ramp} onChange={(value) => set('Palette', { ramp: value, colors: undefined })} />
      <Switch label="Reverse" checked={reverse} onChange={(value) => set('Reverse', { reverse: value, colors: undefined })} />
      {classes.length > 0 && (
        <Row label="Colors">
          <div className="c-swatches c-swatches-apart">
            {classes.map(({ label, color }, i) => <ColorButton key={i} label={label} value={color} used={() => colorsIn(store.get())} onChange={(value) => setColor(i, value)} {...spell('Color')} />)}
          </div>
        </Row>
      )}
      <Slider label="Opacity" min={10} max={100} step={5} format={(value) => `${value}%`} {...opacity} />
    </Section>
  )
}
