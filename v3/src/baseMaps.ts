// The background maps to choose from. All are image tiles.
import { CARTO_KEY } from './config.ts'
import { creditOf, SOURCES } from './sources.ts'
import type { Theme } from './theme.ts'

export interface BaseMap {
  id: string
  name: string
  tiles: string[]
  attribution: string
  maxZoom: number
}

const OSM = creditOf(SOURCES.openStreetMap)
const carto = (id: string, name: string, style: string): BaseMap => ({
  id,
  name,
  // {ratio} becomes @2x on sharp screens.
  tiles: ['a', 'b', 'c', 'd'].map((host) => `https://${host}.basemaps.cartocdn.com/${style}/{z}/{x}/{y}{ratio}.png?key=${CARTO_KEY}`),
  attribution: `${OSM} &copy; <a href="https://carto.com/attributions">CARTO</a>`,
  maxZoom: 20,
})
const esri = (id: string, name: string, service: string, credit: string, maxZoom: number): BaseMap => ({
  id,
  name,
  tiles: [`https://server.arcgisonline.com/ArcGIS/rest/services/${service}/MapServer/tile/{z}/{y}/{x}`],
  attribution: `&copy; Esri, ${credit}`,
  maxZoom,
})

const CARTO = [carto('light', 'Light', 'light_all'), carto('dark', 'Dark', 'dark_all'), carto('streets', 'Streets', 'rastertiles/voyager')]
const GRAYS = [
  esri('light', 'Light', 'Canvas/World_Light_Gray_Base', `HERE, Garmin, ${OSM}`, 16),
  esri('dark', 'Dark', 'Canvas/World_Dark_Gray_Base', `HERE, Garmin, ${OSM}`, 16),
]
const OTHERS: BaseMap[] = [
  { id: 'osm', name: 'OpenStreetMap', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], attribution: OSM, maxZoom: 19 },
  esri('satellite', 'Satellite', 'World_Imagery', 'Maxar, Earthstar Geographics', 19),
]
let maps = [...(CARTO_KEY ? CARTO : GRAYS), ...OTHERS]

export const baseMaps = (): readonly BaseMap[] => maps
/** The chosen one, or the one that suits the theme. */
export const baseMapFor = (id: string, theme: Theme): BaseMap => maps.find((map) => map.id === id) ?? maps.find((map) => map.id === theme)!

/** Whether the palettes for dark ground suit one. */
export const isDark = ({ id }: Pick<BaseMap, 'id'>): boolean => id === 'dark'
const DARK_PAPER = '#23262a'
/** The same, from what paperOf() gave. */
export const isDarkPaper = (paper: string): boolean => paper === DARK_PAPER
/** About the color of the land on one, for showing what lies half transparent over it. */
export const paperOf = ({ id }: Pick<BaseMap, 'id'>): string => (id === 'dark' ? DARK_PAPER : '#f3f3f0')

/** Uses Esri's grays from now on if this address, which was refused, was CARTO's. True if that changed anything. */
export function refuseCarto(address: string): boolean {
  if (!address.includes('cartocdn.com') || !maps.includes(CARTO[0]!)) return false
  maps = [...GRAYS, ...OTHERS]
  return true
}
