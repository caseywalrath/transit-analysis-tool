#!/usr/bin/env node
// test/browser/coord-pin.test.mjs
//
// Behavior test for the Coordinates tool (coord-pin.js + search.js): a plain map
// click does nothing; with the tool on, a click reads lat/lon (6 decimals) on the
// scale bar's row; a typed pair (decimal/DMS, either order) or a coordinate
// search marks the spot with a ring; × / search clear removes it; nothing is
// saved; right-click "Copy coordinates" copies without a marker.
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
    const boxState = () => page.evaluate(() => {
      var b = document.querySelector("#map .coord-pin");
      var s = document.querySelector("#map .maplibregl-ctrl-scale");
      if (!b) return { exists: false, hidden: true, dots: document.querySelectorAll(".coord-pin-marker").length, rings: document.querySelectorAll(".coord-pin-target").length };
      var br = b.getBoundingClientRect(), sr = s.getBoundingClientRect();
      return { hidden: b.hidden, text: b.querySelector(".coord-pin-input").value,
        bad: b.querySelector(".coord-pin-input").classList.contains("coord-pin-bad"),
        sameRow: Math.abs((br.top + br.bottom) / 2 - (sr.top + sr.bottom) / 2) < 6, rightOfScale: br.left >= sr.right,
        dots: document.querySelectorAll(".coord-pin-marker").length,
        rings: document.querySelectorAll(".coord-pin-target").length };
    });
    const tool = page.locator('.tool-btn[data-mode="coords"]');

    const empty = await toScreen(-104.78, 38.80);
    await page.mouse.click(canvas.x + empty[0], canvas.y + empty[1]);
    await page.waitForTimeout(200);
    let st = await boxState();
    check("tool off: a plain map click drops no dot and shows no box", st.hidden && st.dots === 0, st);

    await tool.click();
    await page.waitForTimeout(100);
    await page.mouse.click(canvas.x + empty[0], canvas.y + empty[1]);
    await page.waitForTimeout(200);
    st = await boxState();
    const expected = st && st.text;
    const [eLat, eLng] = (expected || "0, 0").split(", ").map(Number);
    check("tool on: click shows lat, lon at 6 decimals",
      !st.hidden && /^-?\d+\.\d{6}, -?\d+\.\d{6}$/.test(st.text) && Math.abs(eLat - 38.80) < 1e-4 && Math.abs(eLng + 104.78) < 1e-4, st);
    check("box sits on the scale bar's row, to its right", st.sameRow && st.rightOfScale, st);
    check("a dot marks the clicked spot", st.dots === 1, st);

    await page.locator("#map .coord-pin .coord-pin-copy").click();
    await page.waitForTimeout(200);
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    check("copy button copies the text", clip === expected, { clip, expected });

    // Typed DMS → ring marker at the exact spot, map centred there.
    await page.locator("#map .coord-pin-input").fill("38°48'0\"N 104°47'24\"W");
    await page.locator("#map .coord-pin-input").press("Enter");
    await page.waitForTimeout(1200);
    st = await boxState();
    const center = await page.evaluate(() => { var c = App.map.getCenter(); return [c.lat, c.lng]; });
    check("typed DMS marks the spot with a ring and flies there",
      st.rings === 1 && st.dots === 0 && st.text === "38.800000, -104.790000" &&
      Math.abs(center[0] - 38.8) < 1e-4 && Math.abs(center[1] + 104.79) < 1e-4, { st, center });

    await page.locator("#map .coord-pin-order").selectOption("lonlat");
    await page.locator("#map .coord-pin-input").fill("-104.8, 38.81");
    await page.locator("#map .coord-pin-input").press("Enter");
    await page.waitForTimeout(200);
    st = await boxState();
    check("Lon, Lat order reads the pair swapped", st.text === "38.810000, -104.800000", st);
    await page.locator("#map .coord-pin-order").selectOption("auto");

    await page.locator("#map .coord-pin-input").fill("Main Street");
    await page.locator("#map .coord-pin-input").press("Enter");
    await page.waitForTimeout(100);
    st = await boxState();
    check("non-coordinate text is flagged, marker kept", st.bad && st.rings === 1, st);

    // Leaving the tool keeps the ring (and its box) but drops the click dot.
    await page.mouse.click(canvas.x + empty[0], canvas.y + empty[1]);
    await tool.click();
    await page.waitForTimeout(150);
    st = await boxState();
    check("tool off: dot goes, typed ring and box stay", st.dots === 0 && st.rings === 1 && !st.hidden, st);

    await page.locator("#map .coord-pin .coord-pin-close").click();
    await page.waitForTimeout(100);
    st = await boxState();
    check("× clears the ring and hides the box", st.hidden && st.rings === 0, st);

    // Main search box: coordinates get their own rows, no address lookup.
    await page.locator("#search-input").fill("38.805, -104.785");
    await page.waitForTimeout(300);
    const rows = await page.evaluate(() => Array.from(document.querySelectorAll("#search-results .search-result-item")).map((r) => r.textContent));
    check("search box offers a Go to coordinates row", rows.length === 1 && /Go to 38\.805000, -104\.785000/.test(rows[0]), rows);
    await page.locator("#search-results .search-result-item").first().click();
    await page.waitForTimeout(200);
    st = await boxState();
    check("choosing it marks the spot with a ring", st.rings === 1 && !st.hidden && st.text === "38.805000, -104.785000", st);
    await page.locator("#search-input").fill("39.7, 45.2");
    await page.waitForTimeout(300);
    const amb = await page.evaluate(() => Array.from(document.querySelectorAll("#search-results .search-result-item")).map((r) => r.textContent));
    check("ambiguous pair offers both orders", amb.length === 2 && /Lat, Lon/.test(amb[0]) && /Lon, Lat/.test(amb[1]), amb);
    await page.locator("#search-clear").click();
    await page.waitForTimeout(100);
    st = await boxState();
    check("clearing the search removes its ring", st.rings === 0 && st.hidden, st);

    const saved = await page.evaluate(() => JSON.stringify(App.cache.collectState("full")));
    check("markers are not saved with the session", !/coordPin|coord-pin|coord-pin-target/i.test(saved));

    // Mouse clicks land on whole pixels, so compare against the click spot loosely.
    const near = (a, b) => { var x = String(a).split(", ").map(Number), y = String(b).split(", ").map(Number);
      return Math.abs(x[0] - y[0]) < 1e-4 && Math.abs(x[1] - y[1]) < 1e-4; };
    const expected2 = await page.evaluate(([x, y]) => App.coordPin.format(App.map.unproject([x, y])), empty);
    const menuText = () => page.evaluate(() => { var m = document.getElementById("fp-context-menu"); return m ? m.textContent : ""; });
    await page.mouse.click(canvas.x + empty[0], canvas.y + empty[1], { button: "right" });
    await page.waitForTimeout(200);
    let menu = await menuText();
    check("empty-map right-click offers Copy coordinates", menu.trim() === "Copy coordinates", menu);
    await page.locator("#fp-context-menu").getByText("Copy coordinates").click();
    await page.waitForTimeout(200);
    const clip2 = await page.evaluate(() => navigator.clipboard.readText());
    st = await boxState();
    check("menu item copies without dropping a marker", near(clip2, expected2) && st.hidden && st.dots === 0, { clip2, expected2, st });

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
