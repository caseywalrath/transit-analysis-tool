import type { LucideIcon } from 'lucide-react'
import type { Mixed } from './mixed.ts'
import { Row } from './Row.tsx'
import { Segmented, type SegmentedProps } from './Segmented.tsx'
import { useTooltip } from './Tooltip.tsx'

/** A few choices that never change, as joined buttons in a row of their own. */
export function ChoiceField<T extends string>({ unit, ...choice }: SegmentedProps<T> & { value: T | Mixed; /** Of all of them. */ unit?: string }) {
  return (
    <Row label={choice.label} isWide={choice.look === 'strip'}>
      {unit ? <div className="c-choice"><Segmented {...choice} /><span className="c-unit">{unit}</span></div> : <Segmented {...choice} />}
    </Row>
  )
}

interface TogglesProps<T extends string> {
  label: string
  options: readonly { value: T; label: string; icon: LucideIcon }[]
  value: readonly T[]
  onChange: (value: T[]) => void
}
/** Choices that can be on together. The last one stays on. */
export function TogglesField<T extends string>({ label, options, value, onChange }: TogglesProps<T>) {
  const toggle = (one: T) => {
    const next = options.flatMap((option) => ((option.value === one) !== value.includes(option.value) ? [option.value] : []))
    if (next.length) onChange(next)
  }
  return (
    <Row label={label}>
      <div role="group" aria-label={label} className="c-segmented">
        {options.map((option) => <Toggle key={option.value} {...option} isOn={value.includes(option.value)} onClick={() => toggle(option.value)} />)}
      </div>
    </Row>
  )
}
function Toggle({ label, icon: Icon, isOn, onClick }: { label: string; icon: LucideIcon; isOn: boolean; onClick: () => void }) {
  const tooltip = useTooltip(label)
  return <button {...tooltip} type="button" aria-pressed={isOn} aria-label={label} onClick={onClick}><Icon size={18} strokeWidth={1.75} aria-hidden /></button>
}
