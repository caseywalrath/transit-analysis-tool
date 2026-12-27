// How a result is colored.
import { colorsOf, isBetweenPeriods, resultLook, shownResult } from '../../analyses/looks.ts'
import { USUAL_CLASSES } from '../../engines/classBreaks.ts'
import { classColors, listAll } from '../../engines/palettes.ts'
import { colorsIn } from '../../project/looks.ts'
import type { Classing, Result, ResultLook } from '../../project/types.ts'
import { store } from '../../session.ts'
import { Button } from '../controls/Button.tsx'
import { ColorButton } from '../controls/ColorField.tsx'
import { NumberField } from '../controls/NumberField.tsx'
import { RampField } from '../controls/RampField.tsx'
import { Row } from '../controls/Row.tsx'
import { Section } from '../controls/Section.tsx'
import { Segmented } from '../controls/Segmented.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { Slider } from '../controls/Slider.tsx'
import { Switch } from '../controls/Switch.tsx'
import { useDark } from '../Legend.tsx'
import { useField } from '../details/useField.ts'

interface PaletteRowsProps {
  classes: readonly { label: string; color: string }[]
  /** None when the classes have no order. */
  ramp?: string
  reverse: boolean
  onRamp: (ramp: string) => void
  onReverse: (reverse: boolean) => void
  onColor: (at: number, color: string) => void
}
const spell = (label: string) => ({ onStart: () => store.beginGesture(label), onEnd: store.endGesture, onCancel: store.cancelGesture })
/** A palette, and each of its colors. */
export function PaletteRows({ classes, ramp, reverse, onRamp, onReverse, onColor }: PaletteRowsProps) {
  const dark = useDark()
  const ramps = listAll().map(({ id: value, label }) => ({ value, label, colors: classColors(value, 5, reverse, dark)! }))
  return (
    <>
      {ramp !== undefined && <RampField label="Palette" ramps={ramps} value={ramp} onChange={onRamp} />}
      {ramp !== undefined && <Switch label="Invert" checked={reverse} onChange={onReverse} />}
      {classes.length > 0 && (
        <Row label="Colors">
          <div className="c-swatches c-swatches-apart">
            {classes.map(({ label, color }, i) => <ColorButton key={i} label={label} value={color} used={() => colorsIn(store.get())} onChange={(value) => onColor(i, value)} {...spell('Color')} />)}
          </div>
        </Row>
      )}
    </>
  )
}

type Method = NonNullable<Classing['method']>
const METHODS: { value: Method; label: string }[] = [{ value: 'natural', label: 'Natural breaks' }, { value: 'quantile', label: 'Quantile' }, { value: 'equal', label: 'Equal interval' }, { value: 'geometric', label: 'Geometric' }, { value: 'manual', label: 'Manual' }]
const COUNTS = ['3', '4', '5', '6', '7'].map((value) => ({ value, label: value }))
interface ClassRowsProps extends Classing {
  /** Where they end, from the least. */
  ends: readonly number[]
  decimals: number
  unit?: string
  onMethod: (method: Method) => void
  onCount: (count: number) => void
  onEnds: (ends: number[]) => void
}
/** How values are put into classes. */
export function ClassRows({ method = 'natural', count, ends, decimals, unit, onMethod, onCount, onEnds }: ClassRowsProps) {
  const step = 10 ** -decimals
  return (
    <>
      <SelectField label="Method" options={METHODS} value={method} onChange={onMethod} />
      <Row label="Classes"><Segmented label="Classes" options={COUNTS} value={String(method === 'manual' ? ends.length + 1 : count ?? USUAL_CLASSES)} onChange={(value) => onCount(Number(value))} /></Row>
      {ends.length > 0 && (
        <Row label="Breaks">
          <div className="times times-two">
            {ends.map((end, i) => (
              <NumberField
                key={i} hideLabel label={`Break ${i + 1}`} decimals={decimals} value={end} {...(unit && { unit })}
                {...(i > 0 && { min: ends[i - 1]! + step })} {...(i < ends.length - 1 && { max: ends[i + 1]! - step })}
                onChange={(value) => { if (value !== null) onEnds(ends.map((one, at) => (at === i ? value : one))) }} {...spell('Set breaks')}
              />
            ))}
          </div>
        </Row>
      )}
    </>
  )
}

export function ResultLookSection({ result }: { result: Result }) {
  const { id } = result
  const dark = useDark()
  const { classes, breaks } = shownResult(result, dark)
  const { ramp, reverse, method } = resultLook(result)
  const set = (label: string, change: ResultLook) => store.edit(label, (draft) => { draft.results[id]!.look = { ...draft.results[id]!.look, ...change } })
  const opacity = useField<number>('Opacity', [id], (project, one) => Math.round(resultLook(project.results[one]!).opacity * 100), (draft, one, value) => { draft.results[one]!.look = { ...draft.results[one]!.look, opacity: value / 100 } })
  const setColor = (at: number, color: string) => store.edit('Color', (draft) => {
    const own = draft.results[id]!
    own.look = { ...own.look, colors: colorsOf(own, classes.length, dark).map((one, i) => (i === at ? color : one)) }
  })
  return (
    <Section
      title="Appearance" collapsed
      actions={result.look && <Button kind="quiet" onClick={() => store.edit('Reset look', (draft) => { delete draft.results[id]!.look })}>Reset</Button>}
    >
      {breaks && (
        <ClassRows
          {...result.look} {...breaks} method={method}
          onMethod={(method) => set('Set method', { method, breaks: method === 'manual' ? breaks.ends : undefined })}
          onCount={(count) => set('Set classes', { count, colors: undefined, ...(result.look?.method === 'manual' && { breaks: shownResult({ ...result, look: { count } }).breaks!.ends }) })}
          onEnds={(ends) => set('Set breaks', { method: 'manual', breaks: ends })}
        />
      )}
      {!isBetweenPeriods(result) && <PaletteRows
        classes={classes} ramp={ramp} reverse={reverse}
        onRamp={(value) => set('Palette', { ramp: value, colors: undefined })} onReverse={(value) => set('Invert', { reverse: value, colors: undefined })} onColor={setColor}
      />}
      <Slider label="Opacity" min={10} max={100} step={5} format={(value) => `${value}%`} {...opacity} />
    </Section>
  )
}
