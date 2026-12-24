// Keys for outside services. Everything here is public: the site is static, so its code is readable by anyone.
// Only keys that are read-only, rate-limited and safe to show belong in this file.

/** For CARTO's base maps, registered to this site's address. Free up to 1 million requests a month, or 5 million for non-commercial use; attribution must stay visible. Empty means Esri instead. */
export const CARTO_KEY = 'cb1_2916_1_c306e086b30dd31ae0a6ade6'
/** Lifts the Census API's limit of about 500 requests a day. */
export const CENSUS_KEY = '84dd46873ff2d6d2d41d42c6e9cebfa41214fd14'
