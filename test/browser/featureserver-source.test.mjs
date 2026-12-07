#!/usr/bin/env node
// test/browser/featureserver-source.test.mjs
//
// Behavior test for the Local FeatureServer street source
// (js/core/featureserver-source.js and the FeatureServer branch of
// js/core/road-network.js) against the real local server,
// tools/featureserver/gpkg_featureserver.py, serving the GeoPackage that
// test/fixtures/make-featureserver-fixture.py builds. Nothing is stubbed for
// the FeatureServer: every page request goes to a Python process on
// 127.0.0.1. Overpass is answered with an empty result and counted, as in
// cdot-source.test.mjs. Asserts:
//
//   - the dialog opens from the Add Data menu and rejects a non-layer address
//   - a saved layer address is remembered per browser across a reload
//   - one Calculate press downloads the layer (no Overpass request) and runs
//   - the load status carries the OpenStreetMap attribution
//   - the same network comes back with a server that sends short pages
//   - a failed page (error, HTTP 500, malformed body) keeps the loaded network
//   - a slow server times out, and a too-large area stops at the page cap
//   - CDOT and the Local FeatureServer switch each other off
//   - a stored FeatureServer network is restored on the next page load
//   - no uncaught page errors
//
// USAGE
//   NODE_PATH=/opt/node-tools/node_modules node test/browser/featureserver-source.test.mjs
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

const { chromium } = loadPlaywright("test/browser/featureserver-source.test.mjs");

const FIXTURE_SCRIPT = join(REPO_ROOT, "test", "fixtures", "make-featureserver-fixture.py");
const SERVER_SCRIPT = join(REPO_ROOT, "tools", "featureserver", "gpkg_featureserver.py");
// Inside the walkshed box (5 min walk plus the 0.5 km snap distance) at the grid
// centre. The fixture's far-away edge is outside it, so 17 of 18 edges are expected.
const POINT = { lng: -104.999, lat: 40.001 };
const EXPECTED_FEATURES = 17;
const FAILED = "Local FeatureServer download failed";
const STOPPED = "Local FeatureServer download stopped";

const results = [];
function check(name, pass, detail) {
  results.push({ name, pass, detail });
  console.log((pass ? "  PASS  " : "  FAIL  ") + name + (detail ? "  — " + detail : ""));
}

async function waitStatus(page, substr, timeout = 20000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const hit = await page.evaluate((s) => (window.__statusLog || []).find((t) => t.includes(s)) || null, substr);
    if (hit) return hit;
    await sleep(100);
  }
  return null;
}

async function waitFor(page, expr, timeout = 20000) {
  try {
    await page.waitForFunction(expr, { timeout });
    return true;
  } catch (e) {
    return false;
  }
}

async function storedRecords(page) {
  return page.evaluate(() => new Promise((resolve) => {
    const req = indexedDB.open("mat-network-cache");
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("networks")) { db.close(); return resolve([]); }
      const r = db.transaction("networks", "readonly").objectStore("networks").getAll();
      r.onsuccess = () => {
        const out = r.result.map((x) => ({ id: x.id, source: x.source, label: x.label }));
        db.close();
        resolve(out);
      };
      r.onerror = () => { db.close(); resolve([]); };
    };
    req.onerror = () => resolve([]);
  }));
}

async function setInput(page, id, value) {
  await page.evaluate(({ id, value }) => {
    const el = document.getElementById(id);
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }, { id, value });
}

async function openFsDialog(page) {
  await page.click("#add-data-btn");
  await page.evaluate(() => App.openStreetNetwork("fs"));
}

const finishedExpr = "/Calculated|No walksheds produced|could not|failed/i.test(document.getElementById('wsStatusText').textContent)";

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

// Every server this run starts, so the finally block can stop them all.
const servers = [];
// Ports of the FeatureServer processes; requests to them are let through.
const fsPorts = new Set();

// Starts tools/featureserver on a free port and waits until its service root
// answers. Returns { layer, stop() } where layer is the Layer 0 address.
async function startServer(gpkg, extraArgs = []) {
  const port = await findFreePort();
  const child = spawn("python3", ["-I", SERVER_SCRIPT, gpkg, "--port", String(port), "--quiet", ...extraArgs],
    { stdio: ["ignore", "ignore", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (d) => { stderr += d; });
  fsPorts.add(String(port));
  const root = "http://127.0.0.1:" + port + "/arcgis/rest/services/edges_net/FeatureServer";
  const server = { layer: root + "/0", stop: () => child.kill() };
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

(async () => {
  const tmp = mkdtempSync(join(tmpdir(), "fs test "));
  const { port, stop: stopStatic } = await startStaticServer();
  const base = "http://127.0.0.1:" + port;

  let browser;
  try {
    const gpkg = join(tmp, "edges net.gpkg");
    const built = spawnSync("python3", ["-I", FIXTURE_SCRIPT, gpkg], { encoding: "utf8" });
    if (built.status !== 0) throw new Error("fixture build failed: " + (built.stderr || built.stdout));

    const main = await startServer(gpkg);

    browser = await launchBrowser(chromium);
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    await context.addInitScript(() => {
      window.__statusLog = [];
      document.addEventListener("DOMContentLoaded", () => {
        const el = document.getElementById("status");
        if (!el) return;
        new MutationObserver(() => {
          const t = el.textContent;
          if (t) window.__statusLog.push(t);
        }).observe(el, { childList: true, characterData: true, subtree: true });
      });
    });

    let overpassHits = 0;
    await routeVendoredAssets(context, port, (route, url) => {
      if (url.includes("overpass-api.de")) {
        overpassHits++;
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ elements: [] }) });
        return true;
      }
      const p = portOf(url);
      if (p && fsPorts.has(p)) {
        route.continue();
        return true;
      }
      return false;
    });

    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));
    page.on("dialog", (d) => d.accept());

    await page.goto(base + "/index.html", { waitUntil: "load" });
    await page.waitForFunction("window.App && window.App.map && window.App.map.loaded()", { timeout: 30000 });
    const defaults = await page.evaluate(() => ({
      timeoutMs: App.featureServerSource._timeoutMs,
      maxPages: App.featureServerSource._maxPages
    }));

    // ---- 1. Dialog opens from Add Data ----
    await openFsDialog(page);
    check("dialog-opens",
      await page.evaluate(() => document.getElementById("featureserver-popup").style.display !== "none"));

    // ---- 2. A non-layer address is refused ----
    await page.fill("#fsUrl", "http://example.com/foo");
    await page.click("#fsUrlSave");
    const badMsg = await page.evaluate(() => {
      const el = document.getElementById("fsUrlMsg");
      return { shown: el.style.display !== "none", text: el.textContent };
    });
    check("save-invalid-url",
      badMsg.shown && badMsg.text.includes("/FeatureServer/"), JSON.stringify(badMsg));

    // ---- 3. Use it, and it is remembered after a reload ----
    await page.fill("#fsUrl", main.layer);
    await page.click("#fsUrlSave");
    await page.click("#fsUse");
    const beforeReload = await page.evaluate(() => App.featureServerSource.isActive());
    await page.reload({ waitUntil: "load" });
    await page.waitForFunction("window.App && window.App.map && window.App.map.loaded()", { timeout: 30000 });
    const remembered = await page.evaluate(() => ({
      active: App.featureServerSource.isActive(),
      url: App.featureServerSource.url()
    }));
    check("use-and-remember",
      beforeReload && remembered.active && remembered.url === main.layer,
      "before reload active=" + beforeReload + "; after reload " + JSON.stringify(remembered));

    // ---- 4. One Calculate press downloads from the layer and runs ----
    await page.evaluate(({ lat, lng }) => App.addPoint(lng, lat), POINT);
    await page.evaluate(() => App.openModulePopup("walkshed"));
    await page.waitForSelector("#wsComputeBtn", { timeout: 10000 });
    await setInput(page, "wsMinutes", "5");
    await setInput(page, "wsMinutes2", "");
    await setInput(page, "wsSpeed", "3.1");
    await page.evaluate(() => { window.__statusLog.length = 0; });
    await page.evaluate(() => document.getElementById("wsComputeBtn").click());
    const loadedStatus = await waitStatus(page, "Local FeatureServer street segments loaded");
    const walkDone = await waitFor(page, finishedExpr, 30000);
    const wsStatus = await page.evaluate(() => document.getElementById("wsStatusText").textContent);
    const stats4 = await page.evaluate(() => App.featureServerLastStats());
    const walkshedFeatures = stats4 ? stats4.features : 0;
    const source4 = await page.evaluate(() => App.roadNetworkSource());
    check("walkshed-loads",
      source4 === "featureserver" && overpassHits === 0 && walkshedFeatures > 0 && walkDone &&
      wsStatus.includes("Calculated") && wsStatus.includes("Streets: Local FeatureServer"),
      "source=" + source4 + " overpass=" + overpassHits + " features=" + walkshedFeatures +
      " (expected " + EXPECTED_FEATURES + ") walkshed=\"" + wsStatus.slice(0, 120) + "\"");

    // ---- 5. Attribution in the load status ----
    check("status-attribution",
      !!loadedStatus && loadedStatus.includes("OpenStreetMap contributors") && !!stats4 && stats4.requests >= 2,
      String(loadedStatus) + " | requests=" + (stats4 && stats4.requests));

    // ---- 6. Short pages give the same network ----
    const short = await startServer(gpkg, ["--short-pages", "3"]);
    const r6 = await page.evaluate(async (url) => {
      App.featureServerSource.setUrl(url);
      const ext = App.getRoadDownloadExtent();
      App.unloadRoadNetwork();
      const ok = await App.fetchRoadNetworkForExtent(ext);
      const st = App.featureServerLastStats();
      return {
        ok,
        source: App.roadNetworkSource(),
        features: st ? st.features : null,
        pages: st ? st.pages : null,
        err: App.featureServerLastError()
      };
    }, short.layer);
    check("short-pages-same-network",
      r6.ok === true && r6.source === "featureserver" && r6.features === walkshedFeatures && r6.pages > 1,
      JSON.stringify(r6) + " (check 4 features=" + walkshedFeatures + ")");
    short.stop();

    // ---- 7. A failed page keeps the loaded network ----
    for (const mode of ["error", "http500", "malformed"]) {
      const srv = await startServer(gpkg, ["--max-record-count", "2", "--fail-on-request", "2", "--fail-mode", mode]);
      const r7 = await page.evaluate(async (url) => {
        App.featureServerSource.setUrl(url);
        const ok = await App.fetchRoadNetworkForExtent(App.getRoadDownloadExtent());
        const st = App.featureServerLastStats();
        return {
          ok,
          err: App.featureServerLastError(),
          source: App.roadNetworkSource(),
          loaded: App.roadNetworkLoaded(),
          features: st ? st.features : null
        };
      }, srv.layer);
      const expectText = { error: "server error", http500: "returned HTTP 500", malformed: "not JSON" }[mode];
      check("failure-keeps-network (" + mode + ")",
        r7.ok === false && typeof r7.err === "string" && r7.err.startsWith(FAILED) && r7.err.includes(expectText) &&
        r7.source === "featureserver" && r7.loaded === true && r7.features === walkshedFeatures,
        JSON.stringify(r7));
      srv.stop();
    }

    // ---- 8. A server that never answers times out ----
    const slow = await startServer(gpkg, ["--fail-on-request", "1", "--fail-mode", "timeout", "--timeout-sleep", "5"]);
    const r8 = await page.evaluate(async ({ url, restoreMs }) => {
      App.featureServerSource.setUrl(url);
      App.featureServerSource._timeoutMs = 1500;
      try {
        const ok = await App.fetchRoadNetworkForExtent(App.getRoadDownloadExtent());
        return { ok, err: App.featureServerLastError() };
      } finally {
        App.featureServerSource._timeoutMs = restoreMs;
      }
    }, { url: slow.layer, restoreMs: defaults.timeoutMs });
    check("timeout",
      r8.ok === false && typeof r8.err === "string" && r8.err.includes("timed out"), JSON.stringify(r8));
    slow.stop();

    // ---- 9. An area needing more pages than the cap stops ----
    const capSrv = await startServer(gpkg, ["--max-record-count", "2"]);
    const r9 = await page.evaluate(async ({ url, restoreMax }) => {
      App.featureServerSource.setUrl(url);
      App.featureServerSource._maxPages = 2;
      try {
        const ok = await App.fetchRoadNetworkForExtent(App.getRoadDownloadExtent());
        return { ok, err: App.featureServerLastError() };
      } finally {
        App.featureServerSource._maxPages = restoreMax;
      }
    }, { url: capSrv.layer, restoreMax: defaults.maxPages });
    check("page-cap",
      r9.ok === false && typeof r9.err === "string" && r9.err.startsWith(STOPPED), JSON.stringify(r9));
    capSrv.stop();

    // ---- 10. CDOT and the Local FeatureServer switch each other off ----
    const r10 = await page.evaluate(() => {
      App.cdotSource.setActive(true);
      const a = { fs: App.featureServerSource.isActive(), cdot: App.cdotSource.isActive() };
      App.featureServerSource.setActive(true);
      const b = { fs: App.featureServerSource.isActive(), cdot: App.cdotSource.isActive() };
      return { a, b };
    });
    check("cdot-exclusive",
      r10.a.fs === false && r10.a.cdot === true && r10.b.fs === true && r10.b.cdot === false,
      JSON.stringify(r10));

    // ---- 11. The stored network is restored on the next page load ----
    const fsRecord = (await storedRecords(page)).find((x) => x.source === "featureserver") || null;
    await page.reload({ waitUntil: "load" });
    await page.waitForFunction("window.App && window.App.map && window.App.map.loaded()", { timeout: 30000 });
    const restored = await waitFor(page, "App.roadNetworkSource() === 'featureserver'", 10000);
    const after = await page.evaluate(() => ({
      source: App.roadNetworkSource(),
      active: App.featureServerSource.isActive(),
      loaded: App.roadNetworkLoaded()
    }));
    check("cache-restore",
      !!fsRecord && restored && after.active && after.loaded,
      "record=" + (fsRecord ? fsRecord.id : "none") + " " + JSON.stringify(after));

    // ---- 12. No uncaught page errors ----
    check("no-page-errors", pageErrors.length === 0, pageErrors.join(" | ").slice(0, 300));
  } finally {
    if (browser) await browser.close().catch(() => {});
    for (const s of servers) s.stop();
    stopStatic();
    rmSync(tmp, { recursive: true, force: true });
  }

  const failedChecks = results.filter((r) => !r.pass);
  console.log("\n" + (failedChecks.length
    ? "FAIL — " + failedChecks.length + "/" + results.length + " checks failed"
    : "PASS — " + results.length + "/" + results.length + " checks passed"));
  process.exit(failedChecks.length ? 1 : 0);
})();
