// coord-pin.js — the Coordinates tool (App.coordPin): while the toolbar tool is
// on, a map click pins its lat/lon; typing or pasting a coordinate pair (decimal
// or DMS, either order; window.CoordParse) marks that exact spot. The main
// search box hands coordinate pairs here too (search.js → App.coordPin.goTo).
// Also the right-click "Copy coordinates" menu item.
// Temporary like the Measure tool: neither marker is saved with the session.
(function () {
  "use strict";
  var App = window.App;
  var DECIMALS = 6;
  var MODE = "coords";

  var INPUT_TITLE = "Decimal degrees or degrees-minutes-seconds (39°44'21\"N 104°59'4\"W), either order. Enter to go there.";

  var box = null, inputEl = null, orderEl = null, noteEl = null;
  var clickMarker = null, targetMarker = null;

  function fmt(lngLat) {
    return lngLat.lat.toFixed(DECIMALS) + ", " + lngLat.lng.toFixed(DECIMALS);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () { legacyCopy(text); });
    }
    legacyCopy(text);
    return Promise.resolve();
  }

  // Fallback for file:// pages, where the async clipboard API may be blocked.
  function legacyCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (e) { /* nothing more to try */ }
    document.body.removeChild(ta);
  }

  function toolActive() { return App.drawMode === MODE; }

  function ensureBox() {
    if (box) return box;
    var scale = document.querySelector("#map .maplibregl-ctrl-scale");
    if (!scale) return null;
    box = document.createElement("div");
    box.className = "maplibregl-ctrl coord-pin";
    box.hidden = true;
    box.innerHTML =
      '<select class="coord-pin-order" title="Order of the two numbers when no N/S/E/W is typed" aria-label="Coordinate order">' +
        '<option value="auto">Auto</option><option value="latlon">Lat, Lon</option><option value="lonlat">Lon, Lat</option>' +
      '</select>' +
      '<input type="text" class="coord-pin-input" spellcheck="false" autocomplete="off" ' +
        'placeholder="Click the map, or type 39.7392, -104.9903" aria-label="Coordinates">' +
      '<span class="coord-pin-note" hidden></span>' +
      '<button type="button" class="coord-pin-btn coord-pin-go" title="Go to coordinates (Enter)" aria-label="Go to coordinates">' +
        '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>' +
      '</button>' +
      '<button type="button" class="coord-pin-btn coord-pin-copy" title="Copy coordinates" aria-label="Copy coordinates">' +
        '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
        '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>' +
      '</button>' +
      '<button type="button" class="coord-pin-btn coord-pin-close" title="Clear markers (Esc)" aria-label="Clear coordinates">×</button>';
    inputEl = box.querySelector(".coord-pin-input");
    orderEl = box.querySelector(".coord-pin-order");
    noteEl = box.querySelector(".coord-pin-note");
    inputEl.title = INPUT_TITLE;
    // Keep clicks, drags and keys inside the box from reaching the map / shortcuts.
    ["mousedown", "click", "dblclick", "contextmenu", "wheel"].forEach(function (ev) {
      box.addEventListener(ev, function (e) { e.stopPropagation(); });
    });
    inputEl.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); submit(); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); inputEl.blur(); }
    });
    inputEl.addEventListener("input", function () { setNote(""); });
    orderEl.addEventListener("change", function () { if (inputEl.value.trim()) submit(); });
    box.querySelector(".coord-pin-go").addEventListener("click", submit);
    var copyBtn = box.querySelector(".coord-pin-copy");
    copyBtn.addEventListener("click", function () {
      var t = inputEl.value.trim();
      if (!t) return;
      copyText(t).then(function () {
        copyBtn.classList.add("copied");
        setTimeout(function () { copyBtn.classList.remove("copied"); }, 900);
      });
    });
    box.querySelector(".coord-pin-close").addEventListener("click", clear);
    // Sit on the scale bar's row (see .coord-pin in style.css).
    scale.parentNode.insertBefore(box, scale.nextSibling);
    return box;
  }

  // The box shows while the tool is on or a typed/searched spot is marked.
  function syncBox() {
    if (!ensureBox()) return;
    box.hidden = !(toolActive() || targetMarker);
  }

  function makeMarker(cls) {
    var el = document.createElement("div");
    el.className = cls;
    return new maplibregl.Marker({ element: el });
  }

  // A map click while the tool is on: small dot, readout in the box.
  function pin(lngLat) {
    if (!ensureBox()) return;
    inputEl.value = fmt(lngLat);
    setNote("");
    if (!clickMarker) clickMarker = makeMarker("coord-pin-marker");
    clickMarker.setLngLat(lngLat).addTo(App.map);
    syncBox();
  }

  // Mark a typed or searched location and fly there.
  function goTo(lat, lon) {
    if (!App.map || !ensureBox()) return;
    var ll = { lng: lon, lat: lat };
    if (!targetMarker) targetMarker = makeMarker("coord-pin-target");
    targetMarker.setLngLat(ll).addTo(App.map);
    if (clickMarker) clickMarker.remove();
    inputEl.value = fmt(ll);
    App.map.flyTo({ center: [lon, lat], zoom: Math.max(App.map.getZoom(), 15), duration: 800 });
    syncBox();
    setNote("");
  }

  // Messages go on the box itself: the status bar sits over the scale-bar row
  // and would hide the box while it shows.
  function setNote(text, bad) {
    inputEl.classList.toggle("coord-pin-bad", !!bad);
    inputEl.title = text || INPUT_TITLE;
    noteEl.textContent = text || "";
    noteEl.hidden = !text;
  }

  function submit() {
    if (!ensureBox()) return;
    var text = inputEl.value.trim();
    if (!text) return;
    var r = window.CoordParse && window.CoordParse.parse(text, orderEl.value);
    if (!r) { setNote("Not a coordinate pair", true); return; }
    goTo(r.lat, r.lon);
    if (r.ambiguous) setNote("Read as Lat, Lon");
  }

  function clearTarget() {
    if (targetMarker) { targetMarker.remove(); targetMarker = null; }
    syncBox();
  }

  function clear() {
    if (clickMarker) clickMarker.remove();
    if (targetMarker) { targetMarker.remove(); targetMarker = null; }
    if (inputEl) { inputEl.value = ""; setNote(""); }
    syncBox();
  }

  // Called by app.js whenever the toolbar mode changes.
  function onModeChange() {
    if (!toolActive() && clickMarker) clickMarker.remove();
    if (!toolActive() && !targetMarker && inputEl) inputEl.value = "";
    syncBox();
    if (toolActive() && inputEl && !inputEl.value) inputEl.focus();
  }

  function isPinned() { return !!(box && !box.hidden); }

  function init() {
    var map = App.map;
    if (!map) return;
    map.on("click", function (e) {
      if (!toolActive()) return;
      pin(e.lngLat);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape" || !isPinned()) return;
      var t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (!toolActive() && !targetMarker) return;
      clear();
      // Like Measure: Escape also puts the tool away.
      if (toolActive() && typeof App.exitDrawMode === "function") {
        App.exitDrawMode();
        if (typeof App.setStatus === "function") App.setStatus("Ready");
      }
    });
  }

  // Menu item shared by the empty-map and feature right-click menus (editing.js).
  // Copies only: no marker, so a quick copy leaves the map clean.
  function menuItem(lngLat) {
    return { label: "Copy coordinates", action: function () {
      var t = fmt(lngLat);
      copyText(t);
      if (typeof App.setStatus === "function") App.setStatus("Copied " + t);
    } };
  }

  App.coordPin = {
    pin: pin, goTo: goTo, clear: clear, clearTarget: clearTarget, isPinned: isPinned,
    format: fmt, copy: copyText, menuItem: menuItem, onModeChange: onModeChange
  };

  init();
})();
