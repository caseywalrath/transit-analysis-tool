// Finds a city or county by name and brings its boundary.
import { useEffect, useRef, useState } from 'react'
import { boundaryAt } from '../data/boundaries.ts'
import { searchPlaces, type Place } from '../data/placeSearch.ts'
import type { Parts } from '../project/types.ts'
import { view } from '../view.ts'
import { Button } from './controls/Button.tsx'

export interface FoundArea { name: string; parts: Parts }
export function PlaceSearch({ onFound, focus = false }: { onFound: (area: FoundArea) => void; focus?: boolean }) {
  const [query, setQuery] = useState('')
  const [places, setPlaces] = useState<Place[]>([])
  const [message, setMessage] = useState('')
  const task = useRef<AbortController | null>(null)
  useEffect(() => () => task.current?.abort(), [])
  const start = () => {
    task.current?.abort()
    task.current = new AbortController()
    setMessage('Loading…')
    return task.current.signal
  }
  const search = async () => {
    const signal = start()
    setPlaces([])
    try {
      const found = (await searchPlaces(query, view.get().center, signal)).filter(({ boundary }) => boundary)
      if (signal.aborted) return
      setPlaces(found)
      setMessage(found.length ? '' : 'No city or county found')
    } catch { if (!signal.aborted) setMessage('Search unavailable') }
  }
  const take = async (place: Place) => {
    const signal = start()
    const shape = await boundaryAt(place.boundary!, place.name, place.at).catch(() => null)
    if (signal.aborted) return
    if (shape) onFound(shape)
    else setMessage('Boundary unavailable')
  }
  return (
    <>
      <div className="area-search">
        <input className="c-input" aria-label="City or county" autoFocus={focus} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && query.trim()) void search() }} />
        <Button disabled={!query.trim()} onClick={() => void search()}>Search</Button>
      </div>
      {places.map((place, i) => <Button key={i} kind="quiet" onClick={() => void take(place)}>{[place.name, place.context].filter(Boolean).join(', ')}</Button>)}
      {message && <div role="status">{message}</div>}
    </>
  )
}
