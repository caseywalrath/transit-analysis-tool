// coord-pin.js — the Coordinates tool (App.coordPin). While the toolbar tool is
// on, a panel drops down from its button: type or paste a pair (decimal or DMS,
// either order; window.CoordParse) to mark that exact spot, read the lat/lon of
// map clicks, and revisit this session's recent points. The marked spot carries
// an on-map label (click copies, × clears). The main search box hands coordinate
// pairs here too (search.js → App.coordPin.goTo). Also the right-click
// "Copy coordinates" menu item.
// Temporary like the Measure tool: nothing here is saved with the session.
(function () {
  "use strict";
  var App = window.App;
  var DECIMALS = 6;
  var MODE = "coords";
  var RECENT_MAX = 5;

  var panel = null, els = {};
  var order = "auto";
  var clickMarker = null, target = null; // target: { marker, lat, lon }
  var recent = [];

  function fmt(lngLat) {
    return lngLat.lat.toFixed(DECIMALS) + ", " + lngLat.lng.toFixed(DECIMALS);
  }
  function fmtLL(lat, lon) { return fmt({ lat: lat, lng: lon }); }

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

  function flashCopied(btn) {
    btn.classList.add("cp-copied");
    var old = btn.textContent;
    if (btn.tagName === "BUTTON") btn.textContent = "Copied";
    setTimeout(function () { btn.classList.remove("cp-copied"); if (btn.tagName === "BUTTON") btn.textContent = old; }, 900);
  }

  function toolActive() { return App.drawMode === MODE; }
  function toolBtn() { return document.querySelector('.tool-btn[data-mode="' + MODE + '"]'); }

  // ---- Panel -----------------------------------------------------------------

  function ensurePanel() {
    if (panel) return panel;
    panel = document.createElement("div");
    panel.id = "coord-panel";
    panel.className = "cp-panel";
    panel.hidden = true;
    panel.innerHTML =
      '<div class="add-data-heading">Go to coordinates</div>' +
      '<div class="cp-body">' +
        '<div class="cp-row">' +
          '<input type="text" class="rf-text-input cp-input" spellcheck="false" autocomplete="off" ' +
            'placeholder="39.7392, -104.9903" aria-label="Coordinates to go to">' +
          '<button type="button" class="rf-btn-sm cp-go">Go</button>' +
        '</div>' +
        '<div class="cp-order" role="group" aria-label="Number order when no N/S/E/W is typed">' +
          '<span class="cp-label">Order</span>' +
          '<button type="button" class="cp-order-btn" data-order="auto">Auto</button>' +
          '<button type="button" class="cp-order-btn" data-order="latlon">Lat, Lon</button>' +
          '<button type="button" class="cp-order-btn" data-order="lonlat">Lon, Lat</button>' +
        '</div>' +
        '<div class="cp-hint">Decimal degrees or 39°44\'21"N 104°59\'4"W</div>' +
        '<div class="cp-msg" hidden></div>' +
      '</div>' +
      '<div class="add-data-heading">Clicked point</div>' +
      '<div class="cp-body">' +
        '<div class="cp-row cp-clicked" hidden>' +
          '<span class="cp-coords cp-clicked-text"></span>' +
          '<button type="button" class="rf-btn-sm cp-copy-clicked">Copy</button>' +
        '</div>' +
        '<div class="cp-hint cp-clicked-hint">Click the map to read a location</div>' +
      '</div>' +
      '<div class="cp-recent-wrap" hidden>' +
        '<div class="add-data-heading">Recent</div>' +
        '<div class="cp-recent"></div>' +
      '</div>';
    els.input = panel.querySelector(".cp-input");
    els.msg = panel.querySelector(".cp-msg");
    els.clickedRow = panel.querySelector(".cp-clicked");
    els.clickedText = panel.querySelector(".cp-clicked-text");
    els.clickedHint = panel.querySelector(".cp-clicked-hint");
    els.recentWrap = panel.querySelector(".cp-recent-wrap");
    els.recent = panel.querySelector(".cp-recent");

    els.input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); submit(); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); els.input.blur(); }
    });
    els.input.addEventListener("input", function () { setMsg(""); });
    panel.querySelector(".cp-go").addEventListener("click", submit);
    panel.querySelectorAll(".cp-order-btn").forEach(function (b) {
      b.addEventListener("click", function () {
        order = b.getAttribute("data-order");
        syncOrder();
        if (els.input.value.trim()) submit();
      });
    });
    var copyClicked = panel.querySelector(".cp-copy-clicked");
    copyClicked.addEventListener("click", function () {
      copyText(els.clickedText.textContent).then(function () { flashCopied(copyClicked); });
    });
    syncOrder();
    document.body.appendChild(panel);
    window.addEventListener("resize", position);
    return panel;
  }

  function syncOrder() {
    panel.querySelectorAll(".cp-order-btn").forEach(function (b) {
      var on = b.getAttribute("data-order") === order;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  // Drop down from the toolbar button, kept inside the window.
  function position() {
    if (!panel || panel.hidden) return;
    var btn = toolBtn();
    if (!btn) return;
    var r = btn.getBoundingClientRect();
    var w = panel.offsetWidth || 300;
    panel.style.top = (r.bottom + 4) + "px";
    panel.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + "px";
  }

  function setMsg(text, bad) {
    if (!panel) return;
    els.msg.textContent = text || "";
    els.msg.hidden = !text;
    els.msg.classList.toggle("cp-msg-bad", !!bad);
    els.input.classList.toggle("cp-input-bad", !!bad);
  }

  function renderRecent() {
    if (!panel) return;
    els.recentWrap.hidden = recent.length === 0;
    els.recent.innerHTML = "";
    recent.forEach(function (p, i) {
      var row = document.createElement("div");
      row.className = "cp-recent-row";
      var isCurrent = target && target.lat === p.lat && target.lon === p.lon;
      row.classList.toggle("cp-current", !!isCurrent);
      var go = document.createElement("button");
      go.type = "button";
      go.className = "cp-recent-go cp-coords";
      go.textContent = fmtLL(p.lat, p.lon);
      go.title = "Go here";
      go.addEventListener("click", function () { goTo(p.lat, p.lon); });
      var del = document.createElement("button");
      del.type = "button";
      del.className = "cp-recent-del";
      del.textContent = "×";
      del.title = isCurrent ? "Remove from list and clear its marker" : "Remove from list";
      del.setAttribute("aria-label", del.title);
      del.addEventListener("click", function () {
        recent.splice(i, 1);
        if (isCurrent) clearTarget(); else renderRecent();
      });
      row.appendChild(go);
      row.appendChild(del);
      els.recent.appendChild(row);
    });
  }

  function remember(lat, lon) {
    recent = recent.filter(function (p) { return !(p.lat === lat && p.lon === lon); });
    recent.unshift({ lat: lat, lon: lon });
    if (recent.length > RECENT_MAX) recent.length = RECENT_MAX;
  }

  // ---- Markers ---------------------------------------------------------------

  // A map click while the tool is on: small dot, readout in the panel.
  function pin(lngLat) {
    ensurePanel();
    els.clickedText.textContent = fmt(lngLat);
    els.clickedRow.hidden = false;
    els.clickedHint.hidden = true;
    if (!clickMarker) {
      var el = document.createElement("div");
      el.className = "coord-pin-marker";
      clickMarker = new maplibregl.Marker({ element: el });
    }
    clickMarker.setLngLat(lngLat).addTo(App.map);
  }

  function buildTargetEl(text) {
    var el = document.createElement("div");
    el.className = "cp-target";
    el.innerHTML =
      '<div class="cp-target-label">' +
        '<button type="button" class="cp-target-text" title="Copy coordinates"></button>' +
        '<button type="button" class="cp-target-x" title="Clear marker" aria-label="Clear marker">×</button>' +
      '</div>' +
      '<div class="coord-pin-target"></div>';
    var t = el.querySelector(".cp-target-text");
    t.textContent = text;
    ["mousedown", "click", "dblclick", "contextmenu"].forEach(function (ev) {
      el.querySelector(".cp-target-label").addEventListener(ev, function (e) { e.stopPropagation(); });
    });
    t.addEventListener("click", function () { copyText(t.textContent).then(function () { flashCopied(t); }); });
    el.querySelector(".cp-target-x").addEventListener("click", clearTarget);
    return el;
  }

  // Mark a typed or searched location and fly there.
  function goTo(lat, lon) {
    if (!App.map) return;
    ensurePanel();
    var text = fmtLL(lat, lon);
    if (target) target.marker.remove();
    // The ring is centred on the spot; the label sits above it inside the same element.
    var marker = new maplibregl.Marker({ element: buildTargetEl(text), anchor: "bottom", offset: [0, 12] })
      .setLngLat([lon, lat]).addTo(App.map);
    target = { marker: marker, lat: lat, lon: lon };
    if (clickMarker) clickMarker.remove();
    els.input.value = text;
    setMsg("");
    remember(lat, lon);
    renderRecent();
    App.map.flyTo({ center: [lon, lat], zoom: Math.max(App.map.getZoom(), 15), duration: 800 });
  }

  function submit() {
    ensurePanel();
    var text = els.input.value.trim();
    if (!text) return;
    var r = window.CoordParse && window.CoordParse.parse(text, order);
    if (!r) { setMsg("Not a coordinate pair", true); return; }
    goTo(r.lat, r.lon);
    if (r.ambiguous) setMsg("Read as Lat, Lon. Choose Lon, Lat above if that's wrong.");
  }

  function clearTarget() {
    if (target) { target.marker.remove(); target = null; }
    renderRecent();
  }

  // Called by app.js whenever the toolbar mode changes.
  function onModeChange() {
    ensurePanel();
    var on = toolActive();
    if (!on && clickMarker) clickMarker.remove();
    if (!on) {
      els.clickedRow.hidden = true;
      els.clickedHint.hidden = false;
      setMsg("");
    }
    panel.hidden = !on;
    if (on) {
      position();
      if (!els.input.value) els.input.focus();
    }
  }

  function init() {
    var map = App.map;
    if (!map) return;
    ensurePanel();
    map.on("click", function (e) {
      if (!toolActive()) return;
      pin(e.lngLat);
    });
    // Escape puts the tool away (like Measure); the marked spot stays until its ×.
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape" || !toolActive()) return;
      var t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (typeof App.exitDrawMode === "function") App.exitDrawMode();
      if (typeof App.setStatus === "function") App.setStatus("Ready");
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
    pin: pin, goTo: goTo, clearTarget: clearTarget, hasTarget: function () { return !!target; },
    format: fmt, copy: copyText, menuItem: menuItem, onModeChange: onModeChange
  };

  init();
})();
