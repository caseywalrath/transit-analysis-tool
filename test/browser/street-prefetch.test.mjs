#!/usr/bin/env node
// test/browser/street-prefetch.test.mjs
//
// Behavior test for the background street prefetch (App.streetPrefetch in
// js/core/street-prefetch.js) with the Local FeatureServer source
// (js/core/featureserver-source.js), against the real local server
// tools/featureserver/gpkg_featureserver.py serving the GeoPackage that
// test/fixtures/make-featureserver-fixture.py builds. Nothing is stubbed for
// the FeatureServer: every page request goes to a Python process on 127.0.0.1.
// Each check group runs in its own browser context, because the prefetch and
// source switches are kept per browser and would otherwise leak between groups.
// Asserts:
//
//   - the prefetch switch is off by default and adding a point downloads nothing
//   - with the switch on, a placed point fills the grid squares around it
//   - a Calculate-style fetch is answered from the stored squares, with no request
//   - with the switch off, the same fetch goes straight to the server
//   - a failed background download pauses the prefetch and stores nothing
//   - the per-minute start limit holds
//   - changing the server address aborts the download in flight
//   - a hidden tab downloads nothing until it is visible again
//   - moving a point replaces the queue with squares for the new place
//   - the dialog's prefetch checkbox turns the prefetch on and shows its status
//   - no uncaught page errors
//
// USAGE
//   NODE_PATH=/opt/node-tools/node_modules node test/browser/street-prefetch.test.mjs
//
// Exits 0 when every check passes, 1 otherwise (same contract as run-golden.mjs).

import { spawn, spawnSync } from "node:child_process";
import http from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  loadPlaywright, launchBrowser, routeVendoredAssets, startStaticServer,
  findFreePort, REPO_ROOT, sleep
} from "./harness.mjs";

const { chromium } = loadPlaywright("test/browser/street-prefetch.test.mjs");

const FIXTURE_SCRIPT = join(REPO_ROOT, "test", "fixtures", "make-featureserver-fixture.py");
const SERVER_SCRIPT = join(REPO_ROOT, "tools", "featureserver", "gpkg_featureserver.py");
// Same box and point as featureserver-source.test.mjs. The point's reach box
// holds every grid square BOX touches, so a warm store covers BOX.
const BOX = [-105.0011, 39.9989, -104.9939, 40.0031];
const POINT = [-104.999, 40.001];
// The fixture's far-away edge (fid 17 in the grid's extra edges) lies near here.
const MOVED = [-108.5, 39.06];
const EXPECTED_FEATURES = 17;

const results = [];
function check(name, pass, detail) {
  results.push({ name, pass, detail });
  console.log((pass ? "  PASS  " : "  FAIL  ") + name + (detail ? "  — " + detail : ""));
}

let BASE = "";
let STATIC_PORT = 0;

// Every server this run starts, so the finally block can stop them all.
const servers = [];
// Ports of the FeatureServer processes as strings; requests to them are let through
// and recorded.
const fsPorts = new Set();
// Uncaught page errors from every context.
const pageErrors = [];

// Resolves the HTTP status of a GET, or 0 when nothing answers.
function getStatus(url) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: 1000 }, (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on("error", () => resolve(0));
    req.on("timeout", () => { req.destroy(); resolve(0); });
  });
}

// Starts tools/featureserver on a free port and waits until its service root
// answers. Returns { layer, port, stop() } where layer is the Layer 0 address
// and port is a string.
async function startServer(gpkg, extraArgs = []) {
  const port = await findFreePort();
  const child = spawn("python3", ["-I", SERVER_SCRIPT, gpkg, "--port", String(port), "--quiet", ...extraArgs],
    { stdio: ["ignore", "ignore", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (d) => { stderr += d; });
  fsPorts.add(String(port));
  const root = "http://127.0.0.1:" + port + "/arcgis/rest/services/edges_net/FeatureServer";
  const server = { layer: root + "/0", port: String(port), stop: () => child.kill() };
  servers.push(server);
  const deadline = Date.now() + 10000;
  let ready = false;
  while (!ready && Date.now() < deadline && child.exitCode === null) {
    ready = (await getStatus(root + "?f=json")) === 200;
    if (!ready) await sleep(100);
  }
  if (!ready) {
    server.stop();
    throw new Error("FeatureServer did not answer on port " + port + ": " + stderr.trim());
  }
  return server;
}

function portOf(url) {
  try {
    const u = new URL(url);
    return u.hostname === "127.0.0.1" ? u.port : "";
  } catch (e) {
    return "";
  }
}

// A square download's query, as opposed to the layer-information request ("?f=json").
function isQuery(r) { return r.url.includes("/query"); }
function queriesSince(reqs, mark) { return reqs.slice(mark).filter(isQuery); }
function geometryOf(url) { return new URL(url).searchParams.get("geometry") || ""; }
function westOf(url) { return Number(geometryOf(url).split(",")[0]); }
function isFirstPage(url) { return new URL(url).searchParams.get("resultOffset") === "0"; }

// Polls fn (sync or async) until it returns truthy or the timeout passes.
async function until(fn, timeout = 20000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await fn()) return true;
    await sleep(100);
  }
  return false;
}

async function fsStats(page) {
  return page.evaluate(() => App.streetPrefetch.stats().perSource.featureserver || null);
}

// A fresh browser context with the app loaded, the layer address set and the
// source active. The prefetch switch is set here when asked, before any point is
// placed. Requests to the FeatureServer ports are recorded in `reqs`.
async function newApp(browser, layer, opts = {}) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await routeVendoredAssets(context, STATIC_PORT, (route, url) => {
    const p = portOf(url);
    if (p && fsPorts.has(p)) {
      route.continue();
      return true;
    }
    return false;
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => pageErrors.push(e.message));
  page.on("dialog", (d) => d.accept());
  const reqs = [];
  page.on("request", (r) => {
    const p = portOf(r.url());
    if (p && fsPorts.has(p)) reqs.push({ url: r.url() });
  });
  await page.goto(BASE + "/index.html", { waitUntil: "load" });
  await page.waitForFunction("window.App && window.App.map && window.App.map.loaded()", { timeout: 30000 });
  await page.evaluate(({ layer, limits, prefetch }) => {
    App.streetPrefetch._limits.debounceMs = 100;
    Object.assign(App.streetPrefetch._limits, limits);
    // The source's own limits win over the shared ones, so a check that
    // tightens a limit must tighten it there too.
    if (limits.perMinute) App.featureServerSource.PREFETCH_LIMITS.perMinute = limits.perMinute;
    if (limits.maxSquaresPerPoint) App.featureServerSource.PREFETCH_LIMITS.maxSquaresPerPoint = limits.maxSquaresPerPoint;
    App.featureServerSource.setUrl(layer);
    App.featureServerSource.setActive(true);
    if (prefetch) App.featureServerSource.setPrefetch(true);
  }, { layer, limits: opts.limits || {}, prefetch: opts.prefetch === true });
  return { context, page, reqs };
}

// Adds a point the way a click would leave it for the prefetch, then tells the engine.
async function addPoint(page, xy = POINT) {
  await page.evaluate((c) => {
    App.points.push({ type: "Feature", geometry: { type: "Point", coordinates: c }, properties: {} });
    App.streetPrefetch.onFeaturesChanged();
  }, xy);
}

async function openFsDialog(page) {
  await page.click("#add-data-btn");
  await page.evaluate(() => App.openStreetNetwork("fs"));
}

(async () => {
  const tmp = mkdtempSync(join(tmpdir(), "prefetch test "));
  const staticSrv = await startStaticServer();
  STATIC_PORT = staticSrv.port;
  BASE = "http://127.0.0.1:" + STATIC_PORT;

  let browser;
  try {
    const gpkg = join(tmp, "edges net.gpkg");
    const built = spawnSync("python3", ["-I", FIXTURE_SCRIPT, gpkg], { encoding: "utf8" });
    if (built.status !== 0) throw new Error("fixture build failed: " + (built.stderr || built.stdout));

    const main = await startServer(gpkg);
    browser = await launchBrowser(chromium);

    // ---- 1. Off by default: adding a point downloads nothing ----
    {
      const a = await newApp(browser, main.layer);
      const enabled = await a.page.evaluate(() => App.featureServerSource.prefetchEnabled());
      const mark = a.reqs.length;
      await addPoint(a.page);
      await sleep(1500);
      const n = a.reqs.length - mark;
      check("off-by-default", enabled === false && n === 0,
        "prefetchEnabled=" + enabled + "; server requests after adding the point=" + n);
      await a.context.close();
    }

    // ---- 2. Switch on: a placed point fills its squares ----
    // ---- 3. Calculate-style fetch is answered from the store ----
    // ---- 4. Switch off: the same fetch goes to the server ----
    const b = await newApp(browser, main.layer, { prefetch: true });
    const mark2 = b.reqs.length;
    await addPoint(b.page);
    const sawQuery = await until(() => queriesSince(b.reqs, mark2).length >= 1, 5000);
    const idle2 = await until(async () => {
      const s = await fsStats(b.page);
      return !!s && s.queued === 0 && s.inFlight === 0;
    });
    const s2 = await fsStats(b.page);
    check("prefetch-fills", sawQuery && idle2 && s2.ready >= 1 && s2.bgErrors === 0,
      "queries seen=" + queriesSince(b.reqs, mark2).length + " ready=" + (s2 && s2.ready) +
      " queued=" + (s2 && s2.queued) + " inFlight=" + (s2 && s2.inFlight) + " bgErrors=" + (s2 && s2.bgErrors));

    const mark3 = b.reqs.length;
    const r3 = await b.page.evaluate(async (box) => {
      const r = await App.featureServerSource.fetchExtent([box]);
      return { ok: r.ok, features: r.features, squaresReady: r.squaresReady, squaresTotal: r.squaresTotal, error: r.error || null };
    }, BOX);
    await sleep(300);
    const q3 = queriesSince(b.reqs, mark3).length;
    check("calculate-uses-store",
      r3.ok === true && r3.features === EXPECTED_FEATURES && r3.squaresReady === r3.squaresTotal && q3 === 0,
      JSON.stringify(r3) + " server queries during the call=" + q3);

    await b.page.evaluate(() => App.featureServerSource.setPrefetch(false));
    const r4 = await b.page.evaluate(async (box) => {
      const r = await App.featureServerSource.fetchExtent([box]);
      return {
        ok: r.ok, features: r.features, error: r.error || null,
        hasSquaresTotal: Object.prototype.hasOwnProperty.call(r, "squaresTotal")
      };
    }, BOX);
    check("same-network-as-off",
      r4.ok === true && r4.features === EXPECTED_FEATURES && r4.hasSquaresTotal === false,
      JSON.stringify(r4));
    await b.context.close();

    // ---- 5. A failed background download pauses and stores nothing ----
    const failSrv = await startServer(gpkg, ["--max-record-count", "2", "--fail-on-request", "3", "--fail-mode", "error"]);
    const c = await newApp(browser, failSrv.layer, { prefetch: true });
    await addPoint(c.page);
    const erred = await until(async () => {
      const s = await fsStats(c.page);
      return !!s && s.bgErrors >= 1;
    });
    const paused = await c.page.evaluate(() => {
      const st = App.streetPrefetch.stats().perSource.featureserver;
      return {
        until: st.pausedUntil, now: Date.now(), lastError: st.lastError,
        line: App.streetPrefetch.statusLine("featureserver")
      };
    });
    const mark5 = c.reqs.length;
    await sleep(2000);
    const q5 = queriesSince(c.reqs, mark5).length;
    const r5 = await c.page.evaluate(async (box) => {
      const r = await App.featureServerSource.fetchExtent([box]);
      return { ok: r.ok, features: r.features, error: r.error || null };
    }, BOX);
    const pausedOk = erred && paused.until > paused.now && paused.line.indexOf("Paused after an error") !== -1;
    check("failure-stores-nothing",
      pausedOk && q5 === 0 && r5.ok === true && r5.features === EXPECTED_FEATURES,
      "paused=" + pausedOk + " lastError=\"" + paused.lastError + "\" queries during pause=" + q5 +
      " foreground=" + JSON.stringify(r5) + " line=\"" + paused.line + "\"");
    await c.context.close();
    failSrv.stop();

    // ---- 6. Per-minute start limit ----
    const slowSrv = await startServer(gpkg, ["--delay-ms", "50"]);
    const d = await newApp(browser, slowSrv.layer, { prefetch: true, limits: { perMinute: 2 } });
    await addPoint(d.page);
    await sleep(3000);
    const starts = queriesSince(d.reqs, 0).filter((r) => isFirstPage(r.url));
    const distinct = new Set(starts.map((r) => geometryOf(r.url))).size;
    const s6 = await fsStats(d.page);
    check("rate-limit", starts.length >= 1 && starts.length <= 2 && s6 && s6.queued >= 1,
      "square starts=" + starts.length + " distinct=" + distinct + " queued=" + (s6 && s6.queued));
    await d.context.close();
    slowSrv.stop();

    // ---- 7. A changed server address aborts the download in flight ----
    const holdSrv = await startServer(gpkg, ["--delay-ms", "3000"]);
    const e = await newApp(browser, holdSrv.layer, { prefetch: true });
    await addPoint(e.page);
    const busy = await until(async () => {
      const s = await fsStats(e.page);
      return !!s && s.inFlight === 1;
    }, 10000);
    // Lets the request that is in flight reach the request log before the mark.
    await sleep(300);
    const mark7 = e.reqs.length;
    await e.page.evaluate((url) => App.featureServerSource.setUrl(url), main.layer);
    const sawSecond = await until(() => e.reqs.slice(mark7).some((r) => portOf(r.url) === main.port), 5000);
    const idle7 = await until(async () => {
      const s = await fsStats(e.page);
      return !!s && s.queued === 0 && s.inFlight === 0;
    });
    const toFirstAfter = e.reqs.slice(mark7).filter((r) => portOf(r.url) === holdSrv.port).length;
    const s7 = await fsStats(e.page);
    const mark7b = e.reqs.length;
    const r7 = await e.page.evaluate(async (box) => {
      const r = await App.featureServerSource.fetchExtent([box]);
      return { ok: r.ok, features: r.features, error: r.error || null };
    }, BOX);
    await sleep(300);
    const toFirstFg = e.reqs.slice(mark7b).filter((r) => portOf(r.url) === holdSrv.port).length;
    check("key-change-aborts",
      busy && sawSecond && idle7 && toFirstAfter === 0 && s7 && s7.bgErrors === 0 &&
        toFirstFg === 0 && r7.ok === true && r7.features === EXPECTED_FEATURES,
      "in flight before change=" + busy + " new server used=" + sawSecond +
      " idle=" + idle7 + " requests to first server after change=" + toFirstAfter +
      " bgErrors=" + (s7 && s7.bgErrors) + " fetch after idle=" + JSON.stringify(r7) +
      " requests to first server in that fetch=" + toFirstFg);
    await e.context.close();
    holdSrv.stop();

    // ---- 8. A hidden tab downloads nothing until it is visible ----
    const f = await newApp(browser, main.layer, { prefetch: true });
    await f.page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    const mark8 = f.reqs.length;
    await addPoint(f.page);
    await sleep(1500);
    const hiddenQ = queriesSince(f.reqs, mark8).length;
    const hiddenLine = await f.page.evaluate(() => App.streetPrefetch.statusLine("featureserver"));
    await f.page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    const resumed = await until(() => queriesSince(f.reqs, mark8).length >= 1, 3000);
    check("hidden-tab", hiddenQ === 0 && resumed,
      "queries while hidden=" + hiddenQ + " resumed=" + resumed + " line while hidden=\"" + hiddenLine + "\"");
    await f.context.close();

    // ---- 9. Moving a point replaces the queue with the new place's squares ----
    const g = await newApp(browser, main.layer, { prefetch: true, limits: { perMinute: 1 } });
    await addPoint(g.page);
    // The first square of the old place is allowed to start before the move.
    await sleep(300);
    const mark9 = g.reqs.length;
    await g.page.evaluate((c) => {
      const pt = App.points[App.points.length - 1];
      pt.geometry.coordinates = c;
      App.streetPrefetch.onFeaturesChanged();
    }, MOVED);
    await sleep(2000);
    const expected9 = await g.page.evaluate(() => {
      const pt = App.points[App.points.length - 1];
      const c = pt.geometry.coordinates;
      let km = App.walkshedReachKm ? App.walkshedReachKm(pt) : null;
      if (!(typeof km === "number" && isFinite(km) && km > 0)) {
        km = 3 * 1.609344 * 0.25 + (App.ROAD_SNAP_MAX_KM || 0.5);
      }
      const size = App.featureServerSource.SQUARE_DEG;
      const box = PrefetchGrid.reachBox(c[0], c[1], km);
      const squares = PrefetchGrid.orderByDistance(PrefetchGrid.squaresForBox(box, size), c[0], c[1], size);
      return PrefetchGrid.squaresToFetch(squares, Object.create(null), Object.create(null), App.featureServerSource.PREFETCH_LIMITS.maxSquaresPerPoint).length;
    });
    const s9 = await fsStats(g.page);
    const post9 = queriesSince(g.reqs, mark9);
    const oldAfter = post9.filter((r) => !(westOf(r.url) < -108)).length;
    const newStarts = new Set(post9.filter((r) => isFirstPage(r.url)).map((r) => geometryOf(r.url))).size;
    check("move-replaces-queue",
      expected9 > 0 && oldAfter === 0 && s9 && s9.queued === expected9 - newStarts,
      "expected squares for new place=" + expected9 + " new-place starts=" + newStarts +
      " queued=" + (s9 && s9.queued) + " queries after move=" + post9.length +
      " from old place=" + oldAfter);
    await g.context.close();

    // ---- 10. Dialog switch and status line ----
    const h = await newApp(browser, main.layer);
    await openFsDialog(h.page);
    const before10 = await h.page.evaluate(() => App.featureServerSource.prefetchEnabled());
    await h.page.check("#fsPrefetch");
    const after10 = await h.page.evaluate(() => ({
      enabled: App.featureServerSource.prefetchEnabled(),
      info: document.getElementById("fsPrefetchInfo").textContent
    }));
    check("dialog-line", before10 === false && after10.enabled === true && after10.info.indexOf("Background:") === 0,
      "before=" + before10 + " after=" + after10.enabled + " info=\"" + after10.info + "\"");
    await h.context.close();

    // ---- 11. No uncaught page errors ----
    check("no-page-errors", pageErrors.length === 0, pageErrors.join(" | ").slice(0, 300));
  } finally {
    if (browser) await browser.close().catch(() => {});
    for (const s of servers) s.stop();
    staticSrv.stop();
    rmSync(tmp, { recursive: true, force: true });
  }

  const failedChecks = results.filter((r) => !r.pass);
  console.log("\n" + (failedChecks.length
    ? "FAIL — " + failedChecks.length + "/" + results.length + " checks failed"
    : "PASS — " + results.length + "/" + results.length + " checks passed"));
  process.exit(failedChecks.length ? 1 : 0);
})();
