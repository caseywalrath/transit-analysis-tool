// Which networks transit routes are in, and whether they carry ADA paratransit, wherever that is set.
import { useEffect, useRef } from 'react'
import type { AdaStatus, Membership, NetworkName } from '../../project/types.ts'
import { MIXED } from '../controls/mixed.ts'
import { Row } from '../controls/Row.tsx'
import { Switch } from '../controls/Switch.tsx'

const NAMES: { name: NetworkName; label: string }[] = [{ name: 'existing', label: 'Existing' }, { name: 'proposed', label: 'Proposed' }]
const isIn = (one: Membership | null, name: NetworkName) => one === 'both' || one === name
/** With one of the two turned on or off. The last one stays on, since a transit route in neither would count nowhere, unless `canBeNone` says that it may. */
export function withNetwork(was: Membership, name: NetworkName, on: boolean): Membership
export function withNetwork(was: Membership | null, name: NetworkName, on: boolean, canBeNone: true): Membership | null
export function withNetwork(was: Membership | null, name: NetworkName, on: boolean, canBeNone?: boolean): Membership | null {
  if (on) return !was ? name : isIn(was, name) ? was : 'both'
  return was === 'both' ? (name === 'existing' ? 'proposed' : 'existing') : canBeNone && was === name ? null : was
}

function Box({ label, on, disabled, onChange }: { label: string; on: boolean | null; disabled: boolean; onChange: (on: boolean) => void }) {
  const box = useRef<HTMLInputElement>(null)
  // The page has no attribute for a box that is neither.
  useEffect(() => { box.current!.indeterminate = on === null }, [on])
  return <label><input ref={box} type="checkbox" checked={on === true} disabled={disabled} onChange={() => onChange(on !== true)} />{label}</label>
}

/** `values` are those of everything it is about. */
type NetworkFieldProps = { values: readonly Membership[]; canBeNone?: false; onChange: (change: (was: Membership) => Membership) => void } | { values: readonly (Membership | null)[]; canBeNone: true; onChange: (change: (was: Membership | null) => Membership | null) => void }
export function NetworkField({ values, ...props }: NetworkFieldProps) {
  const change = (name: NetworkName, on: boolean) => (props.canBeNone ? props.onChange((was) => withNetwork(was, name, on, true)) : props.onChange((was) => withNetwork(was, name, on)))

  return (
    <Row label="Network">
      <div role="group" aria-label="Network" className="networks">
        {NAMES.map(({ name, label }) => {
          const count = values.filter((one) => isIn(one, name)).length
          return <Box key={name} label={label} on={count === values.length ? true : count ? null : false} disabled={!props.canBeNone && values.every((one) => one === name)} onChange={(on) => change(name, on)} />
        })}
      </div>
    </Row>
  )
}

export function AdaSwitch({ values, onChange }: { values: readonly AdaStatus[]; onChange: (status: AdaStatus) => void }) {
  return <Switch label="ADA paratransit" checked={values.every((one) => one === values[0]) ? values[0] === 'required' : MIXED} onChange={(on) => onChange(on ? 'required' : 'exempt')} />
}
