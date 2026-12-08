#!/usr/bin/env node
// test/browser/coord-pin.test.mjs
//
// Behavior test for the Coordinates tool (coord-pin.js + search.js): a plain map
// click does nothing; the tool's panel drops from its toolbar button; a click
// reads lat/lon (6 decimals); a typed pair (decimal/DMS, either order) or a
// coordinate search marks the spot with a labelled ring and joins Recent; the
// label copies / clears; nothing is saved; right-click "Copy coordinates"
// copies without a marker.
//
// USAGE: NODE_PATH=/opt/node-tools/node_modules node test/browser/coord-pin.test.mjs

import { loadPlaywright, launchBrowser, routeVendoredAssets, startStaticServer } from "./harness.mjs";

const { chromium } = loadPlaywright("test/browser/coord-pin.test.mjs");
const results = [];
function check(name, pass, detail) {
  results.push({ name, pass });
  console.log((pass ? "  PASS  " : "  FAIL  ") + name + (!pass && detail !== undefined ? "  — " + JSON.stringify(detail) : ""));
}

(async () => {
  const { port, stop: stopServer } = await startStaticServer();
  let browser;
  try {
    browser = await launchBrowser(chromium);
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await routeVendoredAssets(context, port);
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));
    page.on("dialog", (d) => d.accept());
    await page.goto("http://127.0.0.1:" + port + "/index.html", { waitUntil: "load" });
    await page.waitForFunction("window.App && App.map && App.map.loaded() && App.cache", { timeout: 30000 });
    await page.evaluate(() => App.cache.reset && App.cache.reset());
    await page.evaluate(() => App.map.jumpTo({ center: [-104.79, 38.806], zoom: 14 }));
    await page.evaluate(() => {
      var st = App.cache.collectState("full");
      st.points = [{ type: "Feature", properties: { name: "P", color: "#ff0000", attributes: {} },
        geometry: { type: "Point", coordinates: [-104.79, 38.806] } }];
      App.cache.applyState(st);
      App.refreshFeaturePanel();
    });
    await page.waitForTimeout(500);

    const canvas = await page.locator("#map canvas").boundingBox();
    const toScreen = (lng, lat) => page.evaluate(([a, b]) => { var p = App.map.project([a, b]); return [p.x, p.y]; }, [lng, lat]);
    const near = (a, b) => { var x = String(a).split(", ").map(Number), y = String(b).split(", ").map(Number);
      return Math.abs(x[0] - y[0]) < 1e-4 && Math.abs(x[1] - y[1]) < 1e-4; };
    const state = () => page.evaluate(() => {
      var p = document.getElementById("coord-panel");
      var btn = document.querySelector('.tool-btn[data-mode="coords"]').getBoundingClientRect();
      var pr = p.getBoundingClientRect();
      var ring = document.querySelector(".coord-pin-target");
      var ringC = null;
      if (ring) { var r = ring.getBoundingClientRect(), m = document.getElementById("map").getBoundingClientRect();
        ringC = App.map.unproject([(r.left + r.right) / 2 - m.left, (r.top + r.bottom) / 2 - m.top]); }
      return { open: !p.hidden,
        belowButton: Math.abs(pr.top - btn.bottom - 4) < 2 && Math.abs(pr.left - btn.left) < 2,
        input: p.querySelector(".cp-input").value,
        bad: p.querySelector(".cp-input").classList.contains("cp-input-bad"),
        msg: p.querySelector(".cp-msg").hidden ? "" : p.querySelector(".cp-msg").textContent,
        clicked: p.querySelector(".cp-clicked").hidden ? "" : p.querySelector(".cp-clicked-text").textContent,
        recent: Array.from(p.querySelectorAll(".cp-recent-go")).map((b) => b.textContent),
        dots: document.querySelectorAll(".coord-pin-marker").length,
        rings: document.querySelectorAll(".coord-pin-target").length,
        label: (document.querySelector(".cp-target-text") || {}).textContent || "",
        ringAt: ringC && [ringC.lat, ringC.lng] };
    });
    const tool = page.locator('.tool-btn[data-mode="coords"]');
    const input = page.locator("#coord-panel .cp-input");

    const empty = await toScreen(-104.78, 38.80);
    await page.mouse.click(canvas.x + empty[0], canvas.y + empty[1]);
    await page.waitForTimeout(200);
    let st = await state();
    check("tool off: a plain map click drops no dot, panel closed", !st.open && st.dots === 0, st);

    await tool.click();
    await page.waitForTimeout(100);
    st = await state();
    check("tool on: panel drops down under its button, input focused",
      st.open && st.belowButton && await page.evaluate(() => document.activeElement.classList.contains("cp-input")), st);

    await page.mouse.click(canvas.x + empty[0], canvas.y + empty[1]);
    await page.waitForTimeout(200);
    st = await state();
    const expected = st.clicked;
    check("click shows lat, lon at 6 decimals under Clicked point",
      /^-?\d+\.\d{6}, -?\d+\.\d{6}$/.test(expected) && near(expected, "38.8, -104.78"), st);
    check("a dot marks the clicked spot", st.dots === 1, st);

    await page.locator("#coord-panel .cp-copy-clicked").click();
    await page.waitForTimeout(200);
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    check("Copy copies the clicked point", clip === expected, { clip, expected });

    // Typed DMS → labelled ring at the exact spot, map centred there.
    await input.fill("38°48'0\"N 104°47'24\"W");
    await input.press("Enter");
    await page.waitForTimeout(1200);
    st = await state();
    const center = await page.evaluate(() => { var c = App.map.getCenter(); return [c.lat, c.lng]; });
    check("typed DMS marks the spot with a labelled ring and flies there",
      st.rings === 1 && st.dots === 0 && st.input === "38.800000, -104.790000" && st.label === "38.800000, -104.790000" &&
      Math.abs(center[0] - 38.8) < 1e-4 && Math.abs(center[1] + 104.79) < 1e-4, { st, center });
    check("the ring is centred on the spot (label above it)",
      st.ringAt && Math.abs(st.ringAt[0] - 38.8) < 2e-4 && Math.abs(st.ringAt[1] + 104.79) < 2e-4, st.ringAt);

    await page.locator('#coord-panel .cp-order-btn[data-order="lonlat"]').click();
    await input.fill("-104.8, 38.81");
    await input.press("Enter");
    await page.waitForTimeout(200);
    st = await state();
    check("Lon, Lat order reads the pair swapped", st.input === "38.810000, -104.800000", st);
    check("Recent lists both points, newest first",
      st.recent.length === 2 && st.recent[0] === "38.810000, -104.800000" && st.recent[1] === "38.800000, -104.790000", st.recent);
    await page.locator('#coord-panel .cp-order-btn[data-order="auto"]').click();

    await input.fill("39.7, 45.2");
    await input.press("Enter");
    await page.waitForTimeout(100);
    st = await state();
    check("ambiguous pair says how it was read", /Read as Lat, Lon/.test(st.msg) && !st.bad, st);

    await input.fill("Main Street");
    await input.press("Enter");
    await page.waitForTimeout(100);
    st = await state();
    check("non-coordinate text is flagged, marker kept", st.bad && /Not a coordinate pair/.test(st.msg) && st.rings === 1, st);

    await page.locator("#coord-panel .cp-recent-go").nth(2).click();
    await page.waitForFunction(() => !App.map.isMoving(), null, { timeout: 5000 });
    st = await state();
    check("clicking a Recent row goes back there", st.label === "38.800000, -104.790000" && st.recent[0] === "38.800000, -104.790000", st);

    // Escape puts the tool away: panel and dot go, the labelled ring stays.
    await page.mouse.click(canvas.x + empty[0], canvas.y + empty[1]);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    st = await state();
    check("Escape closes the tool: panel and dot gone, ring stays", !st.open && st.dots === 0 && st.rings === 1, st);

    await page.locator(".cp-target-text").click();
    await page.waitForTimeout(200);
    const clipL = await page.evaluate(() => navigator.clipboard.readText());
    check("clicking the map label copies it", clipL === "38.800000, -104.790000", clipL);
    await page.locator(".cp-target-x").click();
    await page.waitForTimeout(100);
    st = await state();
    check("label × clears the ring", st.rings === 0, st);

    // Main search box: coordinates get their own rows, no address lookup.
    await page.locator("#search-input").fill("38.805, -104.785");
    await page.waitForTimeout(300);
    const rows = await page.evaluate(() => Array.from(document.querySelectorAll("#search-results .search-result-item")).map((r) => r.textContent));
    check("search box offers a Go to coordinates row", rows.length === 1 && /Go to 38\.805000, -104\.785000/.test(rows[0]), rows);
    await page.locator("#search-results .search-result-item").first().click();
    await page.waitForTimeout(200);
    st = await state();
    check("choosing it marks the spot and adds it to Recent", st.rings === 1 && st.label === "38.805000, -104.785000" && st.recent[0] === st.label, st);
    await page.locator("#search-input").fill("39.7, 45.2");
    await page.waitForTimeout(300);
    const amb = await page.evaluate(() => Array.from(document.querySelectorAll("#search-results .search-result-item")).map((r) => r.textContent));
    check("ambiguous pair offers both orders", amb.length === 2 && /Lat, Lon/.test(amb[0]) && /Lon, Lat/.test(amb[1]), amb);
    await page.locator("#search-clear").click();
    await page.waitForTimeout(100);
    st = await state();
    check("clearing the search removes its ring", st.rings === 0, st);

    const saved = await page.evaluate(() => JSON.stringify(App.cache.collectState("full")));
    check("nothing is saved with the session", !/coordPin|cp-target|recentCoords/i.test(saved));

    const expected2 = await page.evaluate(([x, y]) => App.coordPin.format(App.map.unproject([x, y])), empty);
    const menuText = () => page.evaluate(() => { var m = document.getElementById("fp-context-menu"); return m ? m.textContent : ""; });
    await page.mouse.click(canvas.x + empty[0], canvas.y + empty[1], { button: "right" });
    await page.waitForTimeout(200);
    let menu = await menuText();
    check("empty-map right-click offers Copy coordinates", menu.trim() === "Copy coordinates", menu);
    await page.locator("#fp-context-menu").getByText("Copy coordinates").click();
    await page.waitForTimeout(200);
    const clip2 = await page.evaluate(() => navigator.clipboard.readText());
    st = await state();
    check("menu item copies without dropping a marker", near(clip2, expected2) && st.dots === 0 && st.rings === 0, { clip2, expected2, st });

    const pt = await toScreen(-104.79, 38.806);
    await page.mouse.click(canvas.x + pt[0], canvas.y + pt[1], { button: "right" });
    await page.waitForTimeout(200);
    menu = await menuText();
    check("feature right-click menu also has Copy coordinates", /Duplicate/.test(menu) && /Copy coordinates/.test(menu), menu);

    check("no page errors", pageErrors.length === 0, pageErrors);
  } catch (err) {
    console.error(err);
    check("test ran without throwing", false, String(err));
  } finally {
    if (browser) await browser.close();
    stopServer();
  }
  const passed = results.filter((r) => r.pass).length;
  console.log((passed === results.length ? "PASS" : "FAIL") + " — " + passed + "/" + results.length + " checks passed");
  process.exit(passed === results.length ? 0 : 1);
})();
