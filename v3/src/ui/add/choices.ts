// What can be added from outside, for the Add menu and the headings of the list.
import { BusFront, FileUp, MapPin } from 'lucide-react'
import type { MenuItem } from '../controls/Menu.tsx'
import { chooseFiles, openPanel } from './adding.ts'

export const LAYER_CHOICES: MenuItem[] = [
  { label: 'Data file', icon: FileUp, onSelect: () => chooseFiles() },
  { label: 'GTFS feed', icon: BusFront, about: 'From transit agencies here', onSelect: () => openPanel('timetables') },
  { label: 'OpenStreetMap data', icon: MapPin, about: 'Places, routes and areas nearby', onSelect: () => openPanel('places') },
]
