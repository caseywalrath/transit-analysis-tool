// Which networks transit routes are in, and whether they carry ADA paratransit, wherever that is set.
import { useEffect, useRef } from 'react'
import type { AdaStatus, Membership, NetworkName } from '../../project/types.ts'
import { MIXED } from '../controls/mixed.ts'
import { Row } from '../controls/Row.tsx'
import { Switch } from '../controls/Switch.tsx'

const NAMES: { name: NetworkName; label: string }[] = [{ name: 'existing', label: 'Existing' }, { name: 'proposed', label: 'Proposed' }]
const isIn = (one: Membership, name: NetworkName) => one === 'both' || one === name
/** With one of the two turned on or off. The last one stays on, since a transit route in neither would count nowhere. */
export const withNetwork = (was: Membership, name: NetworkName, on: boolean): Membership =>
  on ? (isIn(was, name) ? was : 'both') : was === 'both' ? (name === 'existing' ? 'proposed' : 'existing') : was

function Box({ label, on, disabled, onChange }: { label: string; on: boolean | null; disabled: boolean; onChange: (on: boolean) => void }) {
  const box = useRef<HTMLInputElement>(null)
  // The page has no attribute for a box that is neither.
  useEffect(() => { box.current!.indeterminate = on === null }, [on])
  return <label><input ref={box} type="checkbox" checked={on === true} disabled={disabled} onChange={() => onChange(on !== true)} />{label}</label>
}

/** `values` are those of everything it is about. */
export function NetworkField({ values, onChange }: { values: readonly Membership[]; onChange: (change: (was: Membership) => Membership) => void }) {
  return (
    <Row label="Network">
      <div role="group" aria-label="Network" className="networks">
        {NAMES.map(({ name, label }) => {
          const count = values.filter((one) => isIn(one, name)).length
          return <Box key={name} label={label} on={count === values.length ? true : count ? null : false} disabled={values.every((one) => one === name)} onChange={(on) => onChange((was) => withNetwork(was, name, on))} />
        })}
      </div>
    </Row>
  )
}

export function AdaSwitch({ values, onChange }: { values: readonly AdaStatus[]; onChange: (status: AdaStatus) => void }) {
  return <Switch label="ADA paratransit" checked={values.every((one) => one === values[0]) ? values[0] === 'required' : MIXED} onChange={(on) => onChange(on ? 'required' : 'exempt')} />
}
