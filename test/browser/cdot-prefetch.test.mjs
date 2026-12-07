#!/usr/bin/env node
// test/browser/cdot-prefetch.test.mjs
//
// Behavior test for the CDOT street source's background prefetch
// (js/core/cdot-source.js plugged into js/core/street-prefetch.js). Every
// request to the CDOT host is answered from the trimmed real responses in
// test/fixtures/cdot/, chosen by layer id and resultOffset; nothing reaches the
// real server. Each check group runs in its own browser context, because the
// prefetch and source switches are kept per browser. Asserts:
//
//   - the prefetch switch is off by default and adding a point downloads nothing
//   - with the switch on, a placed point fills the grid squares around it
//   - a Calculate-style fetch is answered from the stored squares, with no request
//   - with the switch off, the same fetch goes to the server and finds as many roads
//   - a failed background download pauses the prefetch
//   - squares are kept per layer set
//   - the dialog's prefetch checkbox turns the prefetch on and shows its status
//   - no uncaught page errors
//
// USAGE
//   NODE_PATH=/opt/node-tools/node_modules node test/browser/cdot-prefetch.test.mjs
//
// Exits 0 when every check passes, 1 otherwise (same contract as run-golden.mjs).

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadPlaywright, launchBrowser, routeVendoredAssets, startStaticServer, sleep } from "./harness.mjs";

const { chromium } = loadPlaywright("test/browser/cdot-prefetch.test.mjs");

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "cdot");
const fixture = (name) => readFileSync(join(FIXTURES, name), "utf8");
const PAGES = {
  "14:0": fixture("page14-1.json"),
  "14:3": fixture("page14-2.json"),
  "17:0": fixture("page17-1.json"),
  "7:0": fixture("page7-1.json"),
};
const POINT = [-105.005, 39.7475];
const BOX = [-105.006, 39.747, -105.004, 39.748];

const results = [];
function check(name, pass, detail) {
  results.push({ name, pass, detail });
  console.log((pass ? "  PASS  " : "  FAIL  ") + name + (detail ? "  — " + detail : ""));
}

const pageErrors = [];

async function until(fn, timeout = 20000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await fn()) return true;
    await sleep(100);
  }
  return false;
}

async function cdotStats(page) {
  return page.evaluate(() => App.streetPrefetch.stats().perSource.cdot || null);
}

async function idle(page) {
  return until(async () => {
    const s = await cdotStats(page);
    return !!s && s.queued === 0 && s.inFlight === 0;
  });
}

// A fresh context with the app loaded and CDOT active. `state.fail14` answers
// layer 14's first page with HTTP 503. Every CDOT request is counted in `reqs`.
async function newApp(browser, port, opts = {}) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const reqs = [];
  const state = { fail14: opts.fail14 === true };
  await routeVendoredAssets(context, port, (route, url) => {
    if (url.startsWith("https://dtdapps.codot.gov/")) {
      const u = new URL(url);
      const layer = (u.pathname.match(/FeatureServer\/(\d+)\/query/) || [])[1];
      const offset = u.searchParams.get("resultOffset");
      reqs.push({ layer, offset });
      if (state.fail14 && layer === "14" && offset === "0") {
        route.fulfill({ status: 503, contentType: "text/plain", body: "Service Unavailable" });
        return true;
      }
      route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: PAGES[layer + ":" + offset] || JSON.stringify({ type: "FeatureCollection", features: [] }),
      });
      return true;
    }
    return false;
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => pageErrors.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.goto("http://127.0.0.1:" + port + "/index.html", { waitUntil: "load" });
  await page.waitForFunction("window.App && window.App.map && window.App.map.loaded()", { timeout: 30000 });
  await page.evaluate((prefetch) => {
    App.streetPrefetch._limits.debounceMs = 100;
    App.cdotSource.setActive(true);
    if (prefetch) App.cdotSource.setPrefetch(true);
  }, opts.prefetch === true);
  return { context, page, reqs, state };
}

async function addPoint(page, xy = POINT) {
  await page.evaluate((c) => {
    App.points.push({ type: "Feature", geometry: { type: "Point", coordinates: c }, properties: {} });
    App.streetPrefetch.onFeaturesChanged();
  }, xy);
}

(async () => {
  const staticSrv = await startStaticServer();
  const port = staticSrv.port;
  let browser;
  try {
    browser = await launchBrowser(chromium);

    // ---- 1. Off by default ----
    {
      const a = await newApp(browser, port);
      const enabled = await a.page.evaluate(() => App.cdotSource.prefetchEnabled());
      const mark = a.reqs.length;
      await addPoint(a.page);
      await sleep(1500);
      const n = a.reqs.length - mark;
      check("off-by-default", enabled === false && n === 0, "prefetchEnabled=" + enabled + "; CDOT requests=" + n);
      await a.context.close();
    }

    // ---- 2-4. Fill, use the store, compare with the off path ----
    const b = await newApp(browser, port, { prefetch: true });
    const mark2 = b.reqs.length;
    await addPoint(b.page);
    const started = await until(() => b.reqs.length > mark2, 5000);
    const idle2 = await idle(b.page);
    const s2 = await cdotStats(b.page);
    check("prefetch-fills", started && idle2 && s2.ready >= 1 && s2.bgErrors === 0,
      "started=" + started + " ready=" + (s2 && s2.ready) + " queued=" + (s2 && s2.queued) +
      " inFlight=" + (s2 && s2.inFlight) + " bgErrors=" + (s2 && s2.bgErrors));

    // Squares in the store when the next checks begin; check 6 reuses them.
    const mark3 = b.reqs.length;
    const r3 = await b.page.evaluate(async (box) => {
      const r = await App.cdotSource.fetchExtent([box]);
      return {
        ok: r.ok, features: r.geojson ? r.geojson.features.length : 0,
        squaresReady: r.squaresReady, squaresTotal: r.squaresTotal, error: r.error || null
      };
    }, BOX);
    await sleep(300);
    const q3 = b.reqs.length - mark3;
    check("calculate-uses-store",
      r3.ok === true && r3.squaresReady === r3.squaresTotal && q3 === 0 && r3.features > 0,
      JSON.stringify(r3) + " CDOT requests during the call=" + q3);

    // ---- 6. Squares belong to one layer set (checked while the store is full) ----
    const s6 = await b.page.evaluate(() => {
      const before = App.streetPrefetch.stats().perSource.cdot.ready;
      App.cdotSource.setLayers([14]);
      return { before, after: App.streetPrefetch.stats().perSource.cdot.ready };
    });
    check("layers-key", s6.before >= 1 && s6.after === 0, JSON.stringify(s6));
    await b.page.evaluate(() => App.cdotSource.setLayers([14, 17]));

    await b.page.evaluate(() => App.cdotSource.setPrefetch(false));
    const r4 = await b.page.evaluate(async (box) => {
      const r = await App.cdotSource.fetchExtent([box]);
      return {
        ok: r.ok, features: r.geojson ? r.geojson.features.length : 0, error: r.error || null,
        hasSquaresTotal: Object.prototype.hasOwnProperty.call(r, "squaresTotal")
      };
    }, BOX);
    check("same-count-as-off",
      r4.ok === true && r4.features === r3.features && r4.hasSquaresTotal === false,
      JSON.stringify(r4) + " prefetch-path features=" + r3.features);
    await b.context.close();

    // ---- 5. A failed background download pauses ----
    const c = await newApp(browser, port, { prefetch: true, fail14: true });
    await addPoint(c.page);
    const erred = await until(async () => {
      const s = await cdotStats(c.page);
      return !!s && s.bgErrors >= 1;
    }, 10000);
    const line = await c.page.evaluate(() => App.streetPrefetch.statusLine("cdot"));
    const mark5 = c.reqs.length;
    await sleep(2000);
    const q5 = c.reqs.length - mark5;
    check("error-pauses", erred && line.indexOf("Paused after an error") !== -1 && q5 === 0,
      "erred=" + erred + " requests during pause=" + q5 + " line=\"" + line + "\"");
    await c.context.close();

    // ---- 7. Dialog switch and status line ----
    const d = await newApp(browser, port);
    await d.page.click("#add-data-btn");
    await d.page.evaluate(() => App.openStreetNetwork("cdot"));
    const before7 = await d.page.evaluate(() => App.cdotSource.prefetchEnabled());
    await d.page.check("#cdotPrefetch");
    const after7 = await d.page.evaluate(() => ({
      enabled: App.cdotSource.prefetchEnabled(),
      info: document.getElementById("cdotPrefetchInfo").textContent
    }));
    check("dialog-line", before7 === false && after7.enabled === true && after7.info.indexOf("Background:") === 0,
      "before=" + before7 + " after=" + after7.enabled + " info=\"" + after7.info + "\"");
    await d.context.close();

    // ---- 8. No uncaught page errors ----
    check("no-page-errors", pageErrors.length === 0, pageErrors.join(" | ").slice(0, 300));
  } finally {
    if (browser) await browser.close().catch(() => {});
    staticSrv.stop();
  }

  const failedChecks = results.filter((r) => !r.pass);
  console.log("\n" + (failedChecks.length
    ? "FAIL — " + failedChecks.length + "/" + results.length + " checks failed"
    : "PASS — " + results.length + "/" + results.length + " checks passed"));
  process.exit(failedChecks.length ? 1 : 0);
})();
