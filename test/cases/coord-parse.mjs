// Golden cases for the typed-coordinate reader (window.CoordParse).
// No deps — coord-parse.js is App/DOM-free.
const P = "CoordParse.parse";
export default {
  scripts: ["js/core/coord-parse.js"],
  cases: [
    // Decimal, comma and space separated; auto order falls back to Lat, Lon and flags it.
    { id: "dec-comma", call: P, args: ["39.7392, -104.9903"] },
    { id: "dec-space", call: P, args: ["39.7392 -104.9903"] },
    // |first| > 90 can only be a longitude → Lon, Lat read, not ambiguous.
    { id: "dec-lonlat-auto", call: P, args: ["-104.9903, 39.7392"] },
    // Both fit a latitude: auto is ambiguous with a swapped alternative.
    { id: "dec-ambiguous", call: P, args: ["39.7, 45.2"] },
    { id: "dec-forced-lonlat", call: P, args: ["39.7, 45.2", "lonlat"] },
    { id: "dec-forced-latlon", call: P, args: ["-104.99, 39.74", "latlon"] },   // lat -104.99 invalid → null
    // Hemisphere letters fix the axes, whatever the order.
    { id: "dec-hemi", call: P, args: ["39.7392N 104.9903W"] },
    { id: "dec-hemi-reversed", call: P, args: ["104.9903 W, 39.7392 N"] },
    // DMS: 39°44'21"N = 39 + 44/60 + 21/3600 = 39.73916667.
    { id: "dms-symbols", call: P, args: ["39°44'21\"N 104°59'4\"W"] },
    { id: "dms-leading-hemi", call: P, args: ["N 39 44 21, W 104 59 4"] },
    { id: "dms-plain-six", call: P, args: ["39 44 21 -104 59 4"] },
    { id: "dm-decimal-minutes", call: P, args: ["39°44.35' -104°59.07'"] },
    { id: "dms-unicode-primes", call: P, args: ["39º44′21″ N, 104º59′4″ W"] },
    // Rejections.
    { id: "rej-address", call: P, args: ["1600 Main St"] },
    { id: "rej-one-number", call: P, args: ["39.7"] },
    { id: "rej-minutes-60", call: P, args: ["39 60 0 N 104 0 0 W"] },
    { id: "rej-same-axis", call: P, args: ["39 N 40 S"] },
    { id: "rej-sign-and-hemi", call: P, args: ["-39 N, 104 W"] },
    { id: "rej-out-of-range", call: P, args: ["95, 200"] },
  ],
};
