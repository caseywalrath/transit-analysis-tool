/** Set by build.mjs from package.json. */
declare const APP_VERSION: string
/** Set by build.mjs. Another one after any change to the source. */
declare const BUILD: string
/** True only in the build the browser tests use. */
declare const TESTING: boolean
interface Window {
  /** Set by browser tests only. */
  mapPixelRatio?: number
}
