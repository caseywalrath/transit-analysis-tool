import { useEffect, useMemo, useSyncExternalStore } from 'react'
import type { ShapeSet } from '../../data/openFile.ts'
import { boundsOf } from '../../engines/paths.ts'
import { mapCommands } from '../../view.ts'
import { Button } from '../controls/Button.tsx'
import { PanelHead } from '../PanelHead.tsx'
import { Notice } from '../controls/Notice.tsx'
import { Progress } from '../controls/Progress.tsx'
import { Row } from '../controls/Row.tsx'
import { Section } from '../controls/Section.tsx'
import { Segmented } from '../controls/Segmented.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { Switch } from '../controls/Switch.tsx'
import { unreadText, warnings } from '../warnings.ts'
import { PlacesPanel } from './PlacesPanel.tsx'
import { TimetablesPanel } from './TimetablesPanel.tsx'
import { adding, chooseSet, choosePlace, chooseCount, chosenOf, columnsOf, countOf, finishAdding, MOST_FEATURES, nameColumnOf, stopAdding, type Adding } from './adding.ts'

export const useAdding = <T,>(pick: (state: Adding) => T): T => useSyncExternalStore(adding.subscribe, () => pick(adding.get()))

const TITLES: Partial<Record<Adding['step'], string>> = { places: 'OpenStreetMap data', timetables: 'GTFS feeds' }
const KINDS: Record<Adding['as'], string> = { features: 'Features', layer: 'Layer', riders: 'Riders' }

const option = (column: string) => ({ value: column, label: column })

/** `canLeave` is while there are others. */
function FileSet({ set, canLeave, riders }: { set: ShapeSet; canLeave: boolean; riders: boolean }) {
  const review = useAdding((state) => state.reviews[set.key])
  const names = useAdding((state) => state.names)
  const places = useAdding((state) => state.places[set.key])
  const isLeft = useAdding((state) => !!state.left[set.key])
  const columns = useMemo(() => columnsOf(set.shapes), [set])
  // Once asked for, they stay to be corrected.
  const isAsking = !riders && !!set.table && (!set.table.places || !!places)
  const place = (axis: 'lat' | 'lng', label: string) => (
    <SelectField label={label} value={places?.[axis] ?? ''} options={[...(places?.[axis] ? [] : [{ value: '', label: '' }]), ...set.table!.columns.map(option)]} onChange={(column) => choosePlace(set.key, axis, column)} />
  )
  return (
    <Section title={set.name} actions={canLeave && <Switch hideLabel label={set.name} checked={!isLeft} onChange={(isChosen) => chooseSet(set.key, isChosen)} />}>
      {isAsking && place('lat', 'Latitude')}
      {isAsking && place('lng', 'Longitude')}
      {riders && !isLeft && review?.questions.map(({ label, options, value }) => (
        <SelectField key={label} label={label} value={value === undefined ? '' : String(options.indexOf(value))}
          options={[{ value: '', label: '', disabled: true }, ...options.map((name, index) => ({ value: String(index), label: name || '(blank)' }))]}
          onChange={(index) => chooseCount(set, label, options[Number(index)]!)} />
      ))}
      {riders && !isLeft && review?.problem && <Notice kind="error" text={unreadText({ name: set.name, ...review.problem })} />}
      {!riders && columns.length > 0 && !isLeft && (
        <SelectField label="Names" value={nameColumnOf(set, names) ?? ''} options={[{ value: '', label: 'None' }, ...columns.map(option)]} onChange={(column) => adding.set({ names: { ...names, [set.key]: column } })} />
      )}
      {!riders && set.skipped > 0 && <Notice kind="warn" text={warnings.noPlace(set.skipped, set.table ? 'row' : 'shape')} />}
    </Section>
  )
}

/** What was read from some files, before it is added. The map shows it meanwhile. */
export function AddPanel() {
  const { step, share, sets, pending, reviews, unread, as, noRoom, failed, missed, left } = useAdding((state) => state)
  const count = countOf(sets)
  const riders = !!pending.length || as === 'riders'
  const shown = pending.length ? pending.filter(({ key }) => reviews[key]?.questions.length) : sets
  const selected = pending.length ? pending : chosenOf({ sets, left })
  const chosen = countOf(selected)
  const ready = riders ? selected.length && selected.every(({ key }) => reviews[key]?.rows.length) : chosen
  const kinds: Adding['as'][] = [...(chosen <= MOST_FEATURES ? ['features' as const] : []), 'layer', ...(sets.every(({ key }) => reviews[key]) ? ['riders' as const] : [])]
  const full = noRoom && <Notice kind="error" text={warnings.noRoom} />
  useEffect(() => {
    const bounds = boundsOf(sets.flatMap(({ shapes }) => shapes.flatMap(({ geometry }) => (geometry.type === 'point' ? [geometry.at] : geometry.type === 'line' ? geometry.path : geometry.parts.flat(2)))))
    if (bounds) mapCommands.send({ do: 'goTo', at: bounds[0], bounds })
  }, [sets])
  return (
    <>
      <PanelHead title={TITLES[step] ?? 'Add'} onClose={stopAdding} />
      <div className="details-body">
        {failed && <div className="c-section"><Notice kind="error" text={warnings.downloadFailed} /></div>}
        {step === 'places' && <PlacesPanel />}
        {step === 'timetables' && <TimetablesPanel />}
        {step === 'downloading' && <Progress label="Downloading" share={null} />}
        {step === 'reading' && <Progress label="Reading" share={share} />}
        {(unread.length > 0 || missed.length > 0 || (noRoom && !count)) && (
          <div className="c-section">
            {unread.map((one, i) => <Notice key={i} kind="error" text={unreadText(one)} />)}
            {missed.length > 0 && <Notice kind="warn" text={warnings.noMatch(missed)} />}
            {!count && full}
          </div>
        )}
        {shown.map((set) => <FileSet key={set.key} set={set} riders={riders} canLeave={!pending.length && sets.length > 1} />)}
        {(count > 0 || pending.length > 0) && (
          <div className="c-section">
            {!pending.length && kinds.length > 1 && (
              <Row label="Add as">
                <Segmented label="Add as" options={kinds.map((value) => ({ value, label: KINDS[value] }))} value={as} onChange={(value) => adding.set({ as: value })} />
              </Row>
            )}
            {full}
            <div className="add-actions">
              <Button onClick={stopAdding}>Cancel</Button>
              <Button kind="main" disabled={step !== 'ready' || !ready} onClick={() => void finishAdding()}>Add</Button>
            </div>
          </div>
        )}
      </div>
    </>
  )
}
