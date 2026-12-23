// Where the figures come from, under the names their publishers give them.
export interface Source { name: string; link: string }

export const SOURCES = {
  residents: { name: 'American Community Survey', link: 'https://www.census.gov/programs-surveys/acs' },
  jobs: { name: 'LODES', link: 'https://lehd.ces.census.gov/data/#lodes' },
  census: { name: 'U.S. Census Bureau', link: 'https://www.census.gov/data.html' },
  openStreetMap: { name: 'OpenStreetMap', link: 'https://www.openstreetmap.org/copyright' },
  overture: { name: 'Overture Maps', link: 'https://docs.overturemaps.org/attribution/' },
  mobilityDatabase: { name: 'Mobility Database', link: 'https://mobilitydatabase.org' },
} as const satisfies Record<string, Source>

/** As the credits on the map show one. */
export const creditOf = ({ name, link }: Source): string => `&copy; <a href="${link}">${name}</a>`
