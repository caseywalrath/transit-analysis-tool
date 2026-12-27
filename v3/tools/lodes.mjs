// The Census Bureau's server of jobs and commutes (LODES), for jobs.mjs, jobs-history.mjs and flows.mjs.
export const SERVER = 'https://lehd.ces.census.gov/data/lodes/LODES8'

export const STATES = {
  al: '01', ak: '02', az: '04', ar: '05', ca: '06', co: '08', ct: '09', de: '10', dc: '11', fl: '12', ga: '13', hi: '15', id: '16', il: '17', in: '18', ia: '19', ks: '20',
  ky: '21', la: '22', me: '23', md: '24', ma: '25', mi: '26', mn: '27', ms: '28', mo: '29', mt: '30', ne: '31', nv: '32', nh: '33', nj: '34', nm: '35', ny: '36', nc: '37',
  nd: '38', oh: '39', ok: '40', or: '41', pa: '42', ri: '44', sc: '45', sd: '46', tn: '47', tx: '48', ut: '49', vt: '50', va: '51', wa: '53', wv: '54', wi: '55', wy: '56', pr: '72',
}

/** A file, or null when there is none. */
export async function get(url) {
  for (let tries = 1; ; tries++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(120_000) })
      if (response.status === 404) return null
      if (!response.ok) throw new Error(`${response.status}`)
      return Buffer.from(await response.arrayBuffer())
    } catch (error) {
      if (tries === 4) throw new Error(`${url}: ${error.message}`)
      await new Promise((resolve) => setTimeout(resolve, tries * 5000))
    }
  }
}

/** The years of a state's files whose names start this way, from the first. */
export async function yearsOf(state, part, name) {
  const listing = await get(`${SERVER}/${state}/${part}/`)
  const years = [...String(listing ?? '').matchAll(new RegExp(`${state}_${name}_(\\d{4})\\.csv\\.gz`, 'g'))].map(([, year]) => Number(year))
  return [...new Set(years)].sort((a, b) => a - b)
}
/** The newest of them, or null when none is published. */
export const newestYear = async (state, part, name) => (await yearsOf(state, part, name)).at(-1) ?? null
