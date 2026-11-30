// Golden cases for the prefetch grid engine (window.PrefetchGrid,
// js/core/prefetch-grid.js). No deps: the engine is plain arithmetic, so it loads in the
// vm sandbox alone. Boxes are [w, s, e, n]. Refused calls go through the _test.error
// hook because the harness records return values, not thrown errors.

const SIZE = 0.04;
const FORT_BOX = [-105.10, 40.56, -105.06, 40.60];
const EDGE_BOX = [-105.04, 40.56, -105.00, 40.60];
const POINT_BOX = [-105.05, 40.57, -105.05, 40.57];
const SPANS_BOX = [-105.01, 39.99, -104.99, 40.01];

// The four squares of SPANS_BOX, in the row-major order squaresForBox returns them.
const SPANS_SQUARES = [
  { col: 1874, row: 3249, key: "1874_3249" },
  { col: 1875, row: 3249, key: "1875_3249" },
  { col: 1874, row: 3250, key: "1874_3250" },
  { col: 1875, row: 3250, key: "1875_3250" },
];

const FIVE_SQUARES = [
  { col: 1, row: 1, key: "1_1" },
  { col: 2, row: 1, key: "2_1" },
  { col: 3, row: 1, key: "3_1" },
  { col: 4, row: 1, key: "4_1" },
  { col: 5, row: 1, key: "5_1" },
];

// Two horizontal neighbours at size 0.5 that share the edge at lon -99.5. Sizes and
// centres are exact binary fractions, so the two squared distances from a point on that
// edge are exactly equal and the key order decides. Passed east first so the sort has
// to move it.
const TIE_WEST = { col: 160, row: 180, key: "160_180" };
const TIE_EAST = { col: 161, row: 180, key: "161_180" };

export default {
  scripts: ["js/core/prefetch-grid.js"],
  cases: [
    // ---- squareKey / squaresForBox -----------------------------------------
    { id: "key-basic", call: "PrefetchGrid.squareKey", args: [1866, 3247] },
    { id: "box-fort-collins", call: "PrefetchGrid.squaresForBox", args: [FORT_BOX, SIZE] },
    { id: "box-edge-on-line", call: "PrefetchGrid.squaresForBox", args: [EDGE_BOX, SIZE] },
    { id: "box-zero-width", call: "PrefetchGrid.squaresForBox", args: [POINT_BOX, SIZE] },
    { id: "box-spans-four", call: "PrefetchGrid.squaresForBox", args: [SPANS_BOX, SIZE] },
    { id: "box-invalid-order", call: "PrefetchGrid.squaresForBox", args: [[-105.00, 40.56, -105.04, 40.60], SIZE] },
    { id: "box-out-of-range", call: "PrefetchGrid.squaresForBox", args: [[-105.04, 40.56, 181, 40.60], SIZE] },
    { id: "box-nan", call: "PrefetchGrid.squaresForBox", args: [[NaN, 40.56, -105.00, 40.60], SIZE] },
    { id: "box-size-zero-throws", call: "PrefetchGrid._test.error", args: ["squaresForBox", [FORT_BOX, 0]] },
    { id: "box-size-negative-throws", call: "PrefetchGrid._test.error", args: ["squaresForBox", [FORT_BOX, -0.04]] },
    { id: "rect-size-nan-throws", call: "PrefetchGrid._test.error", args: ["squareRect", [1872, 3264, NaN]] },

    // ---- squaresForBoxes ---------------------------------------------------
    {
      // Second box overlaps the first in square 1873_3264; the union keeps it once.
      id: "boxes-union-dedupe",
      call: "PrefetchGrid.squaresForBoxes",
      args: [[FORT_BOX, [-105.08, 40.58, -105.02, 40.62]], SIZE],
    },
    { id: "boxes-not-array", call: "PrefetchGrid.squaresForBoxes", args: [null, SIZE] },

    // ---- squareRect and the round trip -------------------------------------
    { id: "rect-basic", call: "PrefetchGrid.squareRect", args: [1872, 3264, SIZE] },
    {
      // The rect of square 1872_3264 (rect-basic), written out. The harness calls one
      // function per case, so the round trip is this rect fed back into squaresForBox.
      id: "rect-roundtrip",
      call: "PrefetchGrid.squaresForBox",
      args: [[-105.12, 40.56, -105.08, 40.60], SIZE],
    },

    // ---- reachBox ----------------------------------------------------------
    { id: "reach-fort-collins", call: "PrefetchGrid.reachBox", args: [-105.0763, 40.5872, 1.7] },
    { id: "reach-equator", call: "PrefetchGrid.reachBox", args: [0, 0, 1] },
    { id: "reach-pole", call: "PrefetchGrid.reachBox", args: [0, 90, 1] },
    { id: "reach-negative-km", call: "PrefetchGrid.reachBox", args: [-105.0763, 40.5872, -1] },
    { id: "reach-nan", call: "PrefetchGrid.reachBox", args: [NaN, 40.5872, 1] },

    // ---- orderByDistance ---------------------------------------------------
    { id: "order-by-distance", call: "PrefetchGrid.orderByDistance", args: [SPANS_SQUARES, -105.005, 40.005, SIZE] },
    { id: "order-ties", call: "PrefetchGrid.orderByDistance", args: [[TIE_EAST, TIE_WEST], -99.5, 0.25, 0.5] },

    // ---- squaresToFetch ----------------------------------------------------
    { id: "to-fetch-filters", call: "PrefetchGrid.squaresToFetch", args: [FIVE_SQUARES, { "1_1": true }, { "2_1": true }, 2] },
    { id: "to-fetch-no-sets", call: "PrefetchGrid.squaresToFetch", args: [FIVE_SQUARES, null, null, 0] },
    { id: "cover-rect-spans-four", call: "PrefetchGrid.coverRect", args: [[-105.01, 39.99, -104.99, 40.01], 0.04] },
    { id: "cover-rect-one-square", call: "PrefetchGrid.coverRect", args: [[-105.05, 40.57, -105.05, 40.57], 0.04] },
    { id: "cover-rect-edge-on-line", call: "PrefetchGrid.coverRect", args: [[-105.04, 40.56, -105.00, 40.60], 0.04] },
    { id: "cover-rect-invalid", call: "PrefetchGrid.coverRect", args: [[1, 2, 0, 3], 0.04] },
  ],
};
