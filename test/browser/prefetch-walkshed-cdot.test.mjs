#!/usr/bin/env node
// test/browser/prefetch-walkshed-cdot.test.mjs
//
// A Walkshed run with CDOT and background prefetch on, answered from the saved
// CDOT responses (no request reaches the real server). Guards the bug where a
// prefetch-mode load recorded one loaded rectangle per grid square, so a walk
// box spanning several squares never counted as covered and no walkshed was
// drawn. Setup and step 1 are those of cdot-source.test.mjs.
//
// USAGE
//   NODE_PATH=/opt/node-tools/node_modules node test/browser/prefetch-walkshed-cdot.test.mjs
//
// Exits 0 when every check passes, 1 otherwise (same contract as run-golden.mjs).

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadPlaywright, launchBrowser, routeVendoredAssets, startStaticServer } from "./harness.mjs";

const { chromium } = loadPlaywright("test/browser/prefetch-walkshed-cdot.test.mjs");

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "cdot");
const fixture = (name) => readFileSync(join(FIXTURES, name), "utf8");
const PAGES = {
  "14:0": fixture("page14-1.json"),
  "14:3": fixture("page14-2.json"), // page14-1 holds 3 features
  "17:0": fixture("page17-1.json"),
  "7:0": fixture("page7-1.json"),
};
const TILE_FIXTURE_PATH = "/test/fixtures/walk-tiles/fixture-release";
// On WEWATTA ST, the first layer-14 fixture feature.
const POINT = { lng: -105.0074, lat: 39.7497 };
const FAR_POINT = { lng: -104.90, lat: 39.7497 };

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
    await new Promise((r) => setTimeout(r, 100));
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
        const out = r.result.map((x) => ({ id: x.id, source: x.source, label: x.label, boxes: x.boxes || null }));
        db.close();
        resolve(out);
      };
      r.onerror = () => { db.close(); resolve([]); };
    };
    req.onerror = () => resolve([]);
  }));
}

async function waitForStored(page, pred, timeout = 5000) {
  const deadline = Date.now() + timeout;
  let last = [];
  while (Date.now() < deadline) {
    last = await storedRecords(page);
    if (pred(last)) return last;
    await new Promise((r) => setTimeout(r, 50));
  }
  return last;
}

async function setInput(page, id, value) {
  await page.evaluate(({ id, value }) => {
    const el = document.getElementById(id);
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }, { id, value });
}

async function openCdotDialog(page) {
  const open = await page.evaluate(() => document.getElementById("cdot-popup").style.display !== "none");
  if (open) return;
  await page.click("#add-data-btn");
  await page.evaluate(() => App.openStreetNetwork("cdot"));
}

const finishedExpr = "/Calculated|No walksheds produced|could not|failed/i.test(document.getElementById('wsStatusText').textContent)";

(async () => {
  const { port, stop: stopServer } = await startStaticServer();
  const base = "http://127.0.0.1:" + port;

  let browser;
  try {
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
    let fail14 = false;
    const cdotRequests = [];
    await routeVendoredAssets(context, port, (route, url) => {
      if (url.includes("overpass-api.de")) {
        overpassHits++;
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ elements: [] }) });
        return true;
      }
      if (url.startsWith("https://dtdapps.codot.gov/")) {
        const u = new URL(url);
        const layer = (u.pathname.match(/FeatureServer\/(\d+)\/query/) || [])[1];
        const offset = u.searchParams.get("resultOffset");
        cdotRequests.push({ layer, offset, geometry: u.searchParams.get("geometry") });
        if (fail14 && layer === "14") {
          route.fulfill({ status: 503, contentType: "text/plain", body: "Service Unavailable" });
          return true;
        }
        const body = PAGES[layer + ":" + offset];
        route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: { "Access-Control-Allow-Origin": "*" },
          body: body || JSON.stringify({ type: "FeatureCollection", features: [] }),
        });
        return true;
      }
      return false;
    });
    const count = (layer) => cdotRequests.filter((r) => r.layer === layer).length;

    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));
    page.on("dialog", (d) => d.accept());

    await page.goto(base + "/index.html", { waitUntil: "load" });
    await page.waitForFunction("window.App && window.App.map && window.App.map.loaded()", { timeout: 30000 });

    check("engine and source modules loaded",
      await page.evaluate(() => !!(window.CdotRoads && App.cdotSource && typeof App.loadRoadNetworkFromCdot === "function")));
    check("CDOT is off on a clean first visit", !(await page.evaluate(() => App.cdotSource.isActive())));

    // ---- 1. Switch CDOT on from the dialog ----
    await openCdotDialog(page);
    check("dialog opens from the Add Data menu",
      await page.evaluate(() => document.getElementById("cdot-popup").style.display !== "none"));
    await page.click("#cdotUse");
    check("CDOT becomes the street source", await page.evaluate(() => App.cdotSource.isActive()));
    const ui = await page.evaluate(() => ({
      btn: document.getElementById("cdotUse").textContent,
      info: document.getElementById("cdotInfo").textContent,
      stored: localStorage.getItem("mat-cdot-source"),
    }));
    check("button and info show the active state",
      ui.btn === "Using CDOT — switch back to OpenStreetMap" && ui.info.includes("Layers in use: 14+17") &&
      ui.info.includes("not saved in the session file"), JSON.stringify(ui));
    check("setting remembered for this browser",
      JSON.stringify(JSON.parse(ui.stored || "null")) === JSON.stringify({ active: true, layers: [14, 17] }), String(ui.stored));
    check("status says CDOT will supply streets",
      !!(await waitStatus(page, "CDOT will supply streets for new downloads.")));

    // Unchecking every layer must be refused.
    await page.click("#cdotLayer14");
    await page.click("#cdotLayer17");
    const refused = await page.evaluate(() => ({
      layers: App.cdotSource.layers(),
      c17: document.getElementById("cdotLayer17").checked,
      msg: document.getElementById("cdotLayerMsg").textContent,
      shown: document.getElementById("cdotLayerMsg").style.display !== "none",
    }));
    check("unchecking the last layer is refused",
      JSON.stringify(refused.layers) === "[17]" && refused.c17 && refused.shown && refused.msg === "Choose at least one layer.",
      JSON.stringify(refused));
    await page.click("#cdotLayer14");
    check("layers back to 14+17", await page.evaluate(() => App.cdotSource.layersKey()) === "14+17");
    await page.click("#street-net-popup-close");

    // ---- 2. With prefetch on, one Calculate press downloads squares and runs ----
    await page.evaluate(() => { App.cdotSource.setPrefetch(true); App.streetPrefetch._limits.debounceMs = 100; });
    await page.evaluate(({ lat, lng }) => App.addPoint(lng, lat), POINT);
    await page.evaluate(() => App.openModulePopup("walkshed"));
    await page.waitForSelector("#wsComputeBtn", { timeout: 10000 });
    await setInput(page, "wsMinutes", "5");
    await setInput(page, "wsMinutes2", "");
    await setInput(page, "wsSpeed", "3.1");
    await page.evaluate(() => { window.__statusLog.length = 0; });
    await page.evaluate(() => document.getElementById("wsComputeBtn").click());
    const loaded = await waitStatus(page, "CDOT road segments loaded");
    check("loaded status names the ready squares", !!loaded && /squares were ready/.test(loaded), String(loaded));
    check("no Overpass request", overpassHits === 0, "hits=" + overpassHits);
    const done = await waitFor(page, finishedExpr, 30000);
    const wsStatus = await page.evaluate(() => document.getElementById("wsStatusText").textContent);
    check("Walkshed run finished with prefetch on (box spans several squares)",
      done && wsStatus.includes("Calculated") && wsStatus.includes("Streets: CDOT 14+17."), wsStatus);
    const covered = await page.evaluate(({ lat, lng }) => {
      const e = turf.bboxPolygon(turf.bbox(turf.circle([lng, lat], 0.92, { units: "kilometers" })));
      return App.roadNetworkCoversExtent(e);
    }, POINT);
    check("loaded area counts as covering the walk box", covered === true, String(covered));

    await page.evaluate(async () => { await App.networkStore.clear(); localStorage.removeItem("mat-cdot-source"); });
    check("no uncaught page errors", pageErrors.length === 0, pageErrors.join(" | ").slice(0, 300));
  } finally {
    if (browser) await browser.close().catch(() => {});
    stopServer();
  }

  const failedChecks = results.filter((r) => !r.pass);
  console.log("\n" + (failedChecks.length
    ? "FAIL — " + failedChecks.length + "/" + results.length + " checks failed"
    : "PASS — " + results.length + "/" + results.length + " checks passed"));
  process.exit(failedChecks.length ? 1 : 0);
})();
