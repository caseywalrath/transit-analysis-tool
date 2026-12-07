#!/usr/bin/env node
// test/browser/osm-transit-layers.test.mjs
//
// Behavior test for the OpenStreetMap bus stop and transit route reference
// layers (js/core/osm.js). Every Overpass request is answered with a tiny fake
// response; nothing reaches the real server. Asserts:
//
//   - turning on Bus Stops then Transit Routes keeps both layers on the map
//   - the route lines sit below the stops (stops stay clickable)
//   - the Add Data menu marks both items active
//   - turning one off leaves the other in place
//   - a map move refreshes every active category
//   - no uncaught page errors
//
// USAGE
//   NODE_PATH=/opt/node-tools/node_modules node test/browser/osm-transit-layers.test.mjs
//
// Exits 0 when every check passes, 1 otherwise (same contract as run-golden.mjs).

import { loadPlaywright, launchBrowser, routeVendoredAssets, startStaticServer, sleep } from "./harness.mjs";

const { chromium } = loadPlaywright("test/browser/osm-transit-layers.test.mjs");

const STOPS = { elements: [{ type: "node", id: 1, lat: 39.7475, lon: -105.005, tags: { highway: "bus_stop", name: "Stop A" } }] };
const ROUTES = { elements: [{ type: "relation", id: 2, tags: { route: "bus", ref: "15" }, members: [
  { type: "way", geometry: [{ lat: 39.747, lon: -105.006 }, { lat: 39.748, lon: -105.004 }] }] }] };

const results = [];
function check(name, pass, detail) {
  results.push({ name, pass, detail });
  console.log((pass ? "  PASS  " : "  FAIL  ") + name + (detail ? "  — " + detail : ""));
}
const pageErrors = [];

async function until(fn, timeout = 15000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await fn()) return true;
    await sleep(100);
  }
  return false;
}

(async () => {
  const staticSrv = await startStaticServer();
  let browser;
  try {
    browser = await launchBrowser(chromium);
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const reqs = [];
    await routeVendoredAssets(context, staticSrv.port, (route, url) => {
      if (!url.startsWith("https://overpass-api.de/")) return false;
      const body = decodeURIComponent((route.request().postData() || "").replace(/^data=/, ""));
      const kind = /relation\["route"/.test(body) ? "routes" : "stops";
      reqs.push(kind);
      route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" },
        body: JSON.stringify(kind === "routes" ? ROUTES : STOPS) });
      return true;
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => pageErrors.push(e.message));
    await page.goto("http://127.0.0.1:" + staticSrv.port + "/index.html", { waitUntil: "load" });
    await page.waitForFunction("window.App && window.App.map && window.App.map.loaded()", { timeout: 30000 });
    await page.evaluate(() => App.map.jumpTo({ center: [-105.005, 39.7475], zoom: 15 }));
    await sleep(300);

    const layers = () => page.evaluate(() => {
      const ids = App.map.getStyle().layers.map((l) => l.id);
      return { pts: ids.indexOf("osm-points-layer"), lns: ids.indexOf("osm-lines-layer") };
    });
    const count = (src) => page.evaluate((s) => {
      const so = App.map.getSource(s);
      return so && so._data && so._data.features ? so._data.features.length : -1;
    }, src);

    await page.click("#add-data-btn");
    await page.click('button[data-osm="bus_stops"]');
    await until(async () => (await count("osm-points")) === 1);
    await page.click("#add-data-btn");
    await page.click('button[data-osm="transit_routes"]');
    await until(async () => (await count("osm-lines")) === 1);

    const both = await layers();
    check("both layers on together", both.pts >= 0 && both.lns >= 0, JSON.stringify(both));
    check("stop count kept after routes load", (await count("osm-points")) === 1);
    check("routes drawn below stops", both.lns >= 0 && both.lns < both.pts, JSON.stringify(both));

    await page.click("#add-data-btn");
    const active = await page.evaluate(() => Array.from(document.querySelectorAll("button[data-osm].add-data-active"))
      .map((b) => b.getAttribute("data-osm")).sort().join(","));
    check("menu marks both active", active === "bus_stops,transit_routes", active);
    await page.click("#add-data-btn");

    const mark = reqs.length;
    await page.evaluate(() => App.map.panBy([40, 0], { duration: 0 }));
    await until(async () => reqs.length - mark >= 2, 8000);
    const moved = reqs.slice(mark).sort().join(",");
    check("map move refreshes both", moved === "routes,stops", moved);

    await page.evaluate(() => App.osmToggleCategory("bus_stops"));
    const after = await layers();
    check("turning stops off keeps routes", after.pts === -1 && after.lns >= 0, JSON.stringify(after));
    check("state reports routes only", await page.evaluate(() =>
      !App.osmIsCategoryActive("bus_stops") && App.osmIsCategoryActive("transit_routes")));

    await page.evaluate(() => App.osmClearLayers());
    const cleared = await layers();
    check("clear removes everything", cleared.pts === -1 && cleared.lns === -1, JSON.stringify(cleared));

    check("no uncaught page errors", pageErrors.length === 0, pageErrors.join(" | "));
  } catch (e) {
    check("test ran to completion", false, e && e.stack || String(e));
  } finally {
    if (browser) await browser.close();
    staticSrv.stop();
  }
  const passed = results.filter((r) => r.pass).length;
  const ok = passed === results.length;
  console.log("\n" + (ok ? "PASS" : "FAIL") + " — " + passed + "/" + results.length + " checks passed");
  process.exit(ok ? 0 : 1);
})();
