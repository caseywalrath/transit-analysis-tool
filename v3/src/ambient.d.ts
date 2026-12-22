/** Set by build.mjs from package.json. */
declare const APP_VERSION: string
/** True only in the build the browser tests use. */
declare const TESTING: boolean
interface Window {
  /** Set by browser tests only. */
  mapPixelRatio?: number
}
