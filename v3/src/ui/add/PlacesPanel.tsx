import { Check } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { PLACES } from '../../project/places.ts'
import { Button } from '../controls/Button.tsx'
import { Notice } from '../controls/Notice.tsx'
import { Progress } from '../controls/Progress.tsx'
import { Section } from '../controls/Section.tsx'
import { useView } from '../hooks.ts'
import { SOURCES } from '../../sources.ts'
import { warnings } from '../warnings.ts'
import { addPlaces, isTooLarge, places, togglePlace } from './places.ts'
import { SourceLink } from './SourceLink.tsx'

const GROUPS = [...new Set(PLACES.map(({ group }) => group))]

/** Kinds of places to bring in for what the map shows. */
export function PlacesPanel() {
  const { chosen, state, missed } = useSyncExternalStore(places.subscribe, places.get)
  const tooLarge = useView(({ box }) => isTooLarge(box))
  return (
    <>
      {state === 'finding' && <Progress label="Finding" share={null} />}
      {GROUPS.map((group) => (
        <Section key={group} title={group}>
          <div className="picks">
            {PLACES.filter((one) => one.group === group).map(({ id, name }) => {
              const checked = chosen.includes(id)
              return (
                <button key={id} type="button" role="checkbox" aria-checked={checked} className="c-pick" onClick={() => togglePlace(id)}>
                  <span className="c-pick-box" aria-hidden>{checked && <Check size={12} strokeWidth={3} />}</span>
                  <span className="c-pick-label">{name}</span>
                </button>
              )
            })}
          </div>
        </Section>
      ))}
      <div className="c-section add-last">
        {tooLarge && <Notice kind="warn" text={warnings.tooLarge} />}
        {state === 'failed' && <Notice kind="error" text={warnings.placesFailed} />}
        {missed.length > 0 && <Notice kind="warn" text={warnings.noneHere(missed)} />}
        <div className="add-actions">
          <SourceLink {...SOURCES.openStreetMap} />
          <Button kind="main" disabled={!chosen.length || tooLarge || state === 'finding'} onClick={() => void addPlaces()}>{state === 'failed' ? 'Retry' : 'Add'}</Button>
        </div>
      </div>
    </>
  )
}
