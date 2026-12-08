// coord-parse.js — window.CoordParse: reads a typed coordinate pair in decimal
// degrees or degrees-minutes-seconds, in either order (pure; no App, no DOM).
//
//   CoordParse.parse(text, order) → { lat, lon, ambiguous, alt } or null
//     order: "auto" (default) | "latlon" | "lonlat"
//     ambiguous: true when nothing in the text fixed the order (no N/S/E/W and
//       both numbers fit a latitude), so "auto" fell back to Lat, Lon.
//     alt: the swapped reading { lat, lon } when ambiguous and it is valid too.
//
// Null for anything that is not clearly a coordinate pair, so ordinary address
// text ("39th St 104") still goes to the address search.
(function () {
  "use strict";

  // Tokens: signed numbers, hemisphere letters, pair separators. Unit marks
  // (° ' ") are recorded on the number they follow; anything else rejects.
  function tokenize(text) {
    var s = String(text || "")
      .replace(/[′’´`]/g, "'")
      .replace(/[″”“]|''/g, '"')
      .replace(/[º˚]/g, "°")
      .replace(/−/g, "-")
      .toUpperCase()
      .trim();
    if (!s) return null;
    var toks = [];
    var i = 0;
    while (i < s.length) {
      var c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      var m = /^[-+]?\d+(?:\.\d+)?|^[-+]?\.\d+/.exec(s.slice(i));
      if (m) {
        toks.push({ t: "num", v: parseFloat(m[0]), raw: m[0], unit: null });
        i += m[0].length;
        continue;
      }
      if (c === "°" || c === "'" || c === '"') {
        var last = toks[toks.length - 1];
        if (!last || last.t !== "num" || last.unit) return null;
        last.unit = c === "°" ? "d" : c === "'" ? "m" : "s";
        i++;
        continue;
      }
      if (/[NSEW]/.test(c) && !/[A-Z]/.test(s[i + 1] || "")) {
        toks.push({ t: "hemi", v: c });
        i++;
        continue;
      }
      if (c === "," || c === ";" || c === "/") { toks.push({ t: "sep" }); i++; continue; }
      return null;
    }
    return toks;
  }

  // Split the tokens into the two halves of the pair.
  function group(toks) {
    var seps = toks.filter(function (t) { return t.t === "sep"; }).length;
    if (seps > 1) return null;
    if (seps === 1) {
      var k = toks.findIndex(function (t) { return t.t === "sep"; });
      return [toks.slice(0, k), toks.slice(k + 1)];
    }
    // Hemisphere letters: a letter after numbers closes its half; a letter
    // before any number opens one.
    var groups = [], cur = [], curLead = false;
    toks.forEach(function (t) {
      if (t.t === "hemi") {
        var hasNum = cur.some(function (x) { return x.t === "num"; });
        if (!hasNum) { cur.push(t); curLead = true; return; }
        if (curLead) { groups.push(cur); cur = [t]; curLead = true; return; }
        cur.push(t); groups.push(cur); cur = []; curLead = false;
        return;
      }
      cur.push(t);
    });
    if (cur.length) groups.push(cur);
    if (groups.length === 2) return groups;
    if (groups.length !== 1) return null;
    var nums = groups[0];
    if (nums.some(function (t) { return t.t !== "num"; })) return null;
    // Degree marks start a half: "39°44' 104.99".
    var degAt = [];
    nums.forEach(function (t, j) { if (t.unit === "d") degAt.push(j); });
    if (degAt.length === 2 && degAt[0] === 0) return [nums.slice(0, degAt[1]), nums.slice(degAt[1])];
    if (nums.length === 2 || nums.length === 4 || nums.length === 6) {
      var h = nums.length / 2;
      return [nums.slice(0, h), nums.slice(h)];
    }
    return null;
  }

  // One half → { value, axis: "lat" | "lon" | null } or null.
  function component(toks) {
    var hemis = toks.filter(function (t) { return t.t === "hemi"; });
    var nums = toks.filter(function (t) { return t.t === "num"; });
    if (hemis.length > 1 || !nums.length || nums.length > 3) return null;
    var neg = /^-/.test(nums[0].raw);
    for (var j = 1; j < nums.length; j++) if (/^[-+]/.test(nums[j].raw)) return null;
    var deg = Math.abs(nums[0].v);
    var value = deg;
    if (nums.length > 1) {
      if (deg % 1 !== 0) return null;
      var min = nums[1].v;
      if (min >= 60 || (nums.length === 3 && min % 1 !== 0)) return null;
      var sec = nums.length === 3 ? nums[2].v : 0;
      if (sec >= 60) return null;
      value = deg + min / 60 + sec / 3600;
    }
    var axis = null;
    if (hemis.length) {
      if (neg) return null; // "-39 N" contradicts itself
      var h = hemis[0].v;
      axis = h === "N" || h === "S" ? "lat" : "lon";
      if (h === "S" || h === "W") neg = true;
    }
    return { value: neg ? -value : value, axis: axis };
  }

  function valid(lat, lon) {
    return isFinite(lat) && isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  }

  function round(v) { return Math.round(v * 1e8) / 1e8; }

  function parse(text, order) {
    var toks = tokenize(text);
    if (!toks) return null;
    var halves = group(toks);
    if (!halves) return null;
    var a = component(halves[0]), b = component(halves[1]);
    if (!a || !b) return null;
    var lat, lon, ambiguous = false;
    if (a.axis || b.axis) {
      if (a.axis && b.axis && a.axis === b.axis) return null;
      var aIsLat = a.axis ? a.axis === "lat" : b.axis === "lon";
      lat = aIsLat ? a.value : b.value;
      lon = aIsLat ? b.value : a.value;
    } else if (order === "latlon") {
      lat = a.value; lon = b.value;
    } else if (order === "lonlat") {
      lat = b.value; lon = a.value;
    } else if (Math.abs(a.value) > 90 && Math.abs(b.value) <= 90) {
      lat = b.value; lon = a.value;
    } else {
      lat = a.value; lon = b.value;
      ambiguous = Math.abs(b.value) <= 90;
    }
    if (!valid(lat, lon)) return null;
    var out = { lat: round(lat), lon: round(lon), ambiguous: ambiguous, alt: null };
    if (ambiguous && valid(lon, lat)) out.alt = { lat: round(lon), lon: round(lat) };
    return out;
  }

  window.CoordParse = { parse: parse };
})();
