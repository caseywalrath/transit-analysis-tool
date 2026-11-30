#!/usr/bin/env node
// test/featureserver-server.test.mjs
//
// Behavior test for the local GeoPackage FeatureServer
// (tools/featureserver/gpkg_featureserver.py). Builds the fixture GeoPackage,
// runs the real Python server against it and checks the answers the app relies
// on: metadata, the spatial query, paging, error bodies, injected failures, the
// Web Mercator round trip, CORS, geometry decoding and the loopback-only bind.
//
// The temp folder and the GeoPackage file name both contain a space, so paths
// with spaces are exercised. The server is read-only: the fixture must be
// byte-identical, in the same folder listing, after every server has stopped.
//
// USAGE
//   node test/featureserver-server.test.mjs
//
// Needs python3 on PATH and no npm packages. Exits 0 when every check passes,
// 1 otherwise. The last line is "PASS — n/n checks passed" or
// "FAIL — k/n checks passed".

import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const FIXTURE_SCRIPT = path.join(ROOT, "test", "fixtures", "make-featureserver-fixture.py");
const SERVER_SCRIPT = path.join(ROOT, "tools", "featureserver", "gpkg_featureserver.py");
const SERVICE_PATH = "/arcgis/rest/services/edges_net/FeatureServer";
const TOTAL = 20;

// BOX_A covers fids 1-16 and 18; BOX_B overlaps fid 18's bounding box but not its line.
const BOX_A = [-105.0011, 39.9989, -104.9939, 40.0031];
const BOX_B = [-104.9969, 40.0012, -104.9962, 40.0019];
const ALL_A_IDS = [...Array.from({ length: 16 }, (_, i) => i + 1), 18];

let fixture = "";
let dir = null;
let initialHash = "";
let initialListing = [];
let plain = null;

const live = new Set();
const results = [];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function check(name, fn) {
  try {
    const note = await fn();
    results.push(true);
    console.log(note ? `ok ${name}  (${note})` : `ok ${name}`);
  } catch (err) {
    results.push(false);
    console.log(`FAIL ${name}: ${err.message}`);
  }
}

// Compares with JSON text so arrays, nulls and strings all show up in the message.
function same(actual, expected, label) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label}: actual ${a} vs expected ${e}`);
}

function expectThat(cond, label, actualText, expectedText) {
  if (!cond) throw new Error(`${label}: actual ${actualText} vs expected ${expectedText}`);
}

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function listDir(folder) {
  return fs.readdirSync(folder).sort().map((name) => {
    const st = fs.statSync(path.join(folder, name));
    return `${name} ${st.size} ${st.mtimeMs}`;
  });
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function getText(url, init = {}) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(10000) });
  const text = await res.text();
  return { status: res.status, headers: res.headers, text };
}

async function getJson(url) {
  const r = await getText(url);
  return { status: r.status, headers: r.headers, body: JSON.parse(r.text) };
}

// Extra params override or extend the standard set; the order of the standard set is fixed.
function query(base, box, offset, extra = {}) {
  const params = new Map([
    ["where", "1=1"],
    ["geometry", box.join(",")],
    ["geometryType", "esriGeometryEnvelope"],
    ["inSR", "4326"],
    ["spatialRel", "esriSpatialRelIntersects"],
    ["outFields", "*"],
    ["outSR", "4326"],
    ["returnGeometry", "true"],
    ["returnZ", "false"],
    ["returnM", "false"],
    ["orderByFields", "fid"],
    ["resultOffset", String(offset)],
    ["resultRecordCount", "2000"],
    ["f", "geojson"],
  ]);
  for (const [k, v] of Object.entries(extra)) params.set(k, String(v));
  const qs = [...params].map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
  return `${base}/0/query?${qs}`;
}

// Follows pages while the server says more follow, exactly as the app's client does.
async function allPages(base, box, extra = {}) {
  const pages = [];
  let offset = 0;
  for (let guard = 0; guard < 100; guard++) {
    const { body } = await getJson(query(base, box, offset, extra));
    if (!Array.isArray(body.features)) throw new Error(`no features array: ${JSON.stringify(body)}`);
    pages.push(body);
    if (body.exceededTransferLimit !== true) return pages;
    offset += body.features.length;
  }
  throw new Error("more than 100 pages; paging never ended");
}

const idsOf = (pages) => pages.flatMap((p) => p.features.map((f) => f.id));
const byId = (features) => new Map(features.map((f) => [f.id, f]));

function coordsOf(geom) {
  if (geom.type === "LineString") return geom.coordinates;
  if (geom.type === "MultiLineString") return geom.coordinates.flat();
  throw new Error(`unexpected geometry type ${geom.type}`);
}

async function startServer(extraArgs = []) {
  const port = await freePort();
  let stderr = "";
  const proc = spawn(
    "python3",
    ["-I", SERVER_SCRIPT, fixture, "--port", String(port), "--quiet", ...extraArgs],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  const handle = { port, base: `http://127.0.0.1:${port}${SERVICE_PATH}`, proc, exited: false };
  proc.stderr.on("data", (d) => {
    stderr += d;
  });
  proc.on("exit", () => {
    handle.exited = true;
  });
  proc.on("error", (e) => {
    handle.exited = true;
    stderr += e.message;
  });
  live.add(handle);

  const deadline = Date.now() + 10000;
  for (;;) {
    if (handle.exited) {
      await stopServer(handle);
      throw new Error(`server exited during start: ${stderr.trim()}`);
    }
    try {
      const r = await fetch(`${handle.base}?f=json`, { signal: AbortSignal.timeout(1000) });
      await r.arrayBuffer();
      if (r.status === 200) return handle;
    } catch {
      // Not listening yet.
    }
    if (Date.now() > deadline) {
      await stopServer(handle);
      throw new Error(`server did not answer within 10 s: ${stderr.trim()}`);
    }
    await sleep(100);
  }
}

function stopServer(handle) {
  live.delete(handle);
  return new Promise((resolve) => {
    if (handle.exited) return resolve();
    handle.proc.once("exit", () => resolve());
    handle.proc.kill("SIGKILL");
  });
}

async function stopAll() {
  await Promise.all([...live].map(stopServer));
}

async function withServer(extraArgs, fn) {
  const srv = await startServer(extraArgs);
  try {
    return await fn(srv);
  } finally {
    await stopServer(srv);
  }
}

async function runChecks() {
  plain = await startServer();

  await check("service-metadata", async () => {
    const { body } = await getJson(`${plain.base}?f=json`);
    same(body.layers[0].name, "pedestrian_edges", "layers[0].name");
    same(body.layers[1].name, "pedestrian_nodes", "layers[1].name");
    same(body.maxRecordCount, 2000, "maxRecordCount");
  });

  await check("layer-metadata", async () => {
    const { body } = await getJson(`${plain.base}/0?f=json`);
    const names = body.fields.map((f) => f.name);
    const byName = Object.fromEntries(body.fields.map((f) => [f.name, f]));
    same(body.objectIdField, "fid", "objectIdField");
    same(body.geometryType, "esriGeometryPolyline", "geometryType");
    same(names.includes("from_node_id"), true, "field from_node_id present");
    same(names.includes("highway"), true, "field highway present");
    same(byName.fid && byName.fid.type, "esriFieldTypeOID", "fid field type");
    same(body.maxRecordCount, 2000, "maxRecordCount");
    same(names.includes("geom"), false, "field geom absent");
  });

  await check("box-a-ids", async () => {
    const pages = await allPages(plain.base, BOX_A);
    same(idsOf(pages).slice().sort((a, b) => a - b), ALL_A_IDS, "sorted ids");
  });

  await check("box-b-exact", async () => {
    const { body } = await getJson(query(plain.base, BOX_B, 0));
    same(body.features.length, 0, "feature count");
  });

  await check("paging-5", async () => {
    await withServer(["--max-record-count", "5"], async (srv) => {
      const pages = await allPages(srv.base, BOX_A);
      same(pages.map((p) => p.features.length), [5, 5, 5, 2], "page sizes");
      for (let i = 0; i < 3; i++) {
        same(pages[i].exceededTransferLimit, true, `page ${i + 1} top-level exceededTransferLimit`);
        same(pages[i].properties && pages[i].properties.exceededTransferLimit, true,
          `page ${i + 1} properties.exceededTransferLimit`);
      }
      same([pages[3].exceededTransferLimit ?? null, (pages[3].properties && pages[3].properties.exceededTransferLimit) ?? null],
        [null, null], "page 4 exceeded flags");
      const ids = idsOf(pages);
      same(ids, ids.slice().sort((a, b) => a - b), "ids ascending across pages");
    });
  });

  await check("short-pages-3", async () => {
    await withServer(["--short-pages", "3"], async (srv) => {
      const meta = await getJson(`${srv.base}/0?f=json`);
      same(meta.body.maxRecordCount, 2000, "layer maxRecordCount");
      const first = await getJson(query(srv.base, BOX_A, 0));
      same(first.body.features.length, 3, "first page size");
      same(first.body.exceededTransferLimit, true, "first page exceededTransferLimit");
      const pages = await allPages(srv.base, BOX_A);
      same(idsOf(pages).slice().sort((a, b) => a - b), ALL_A_IDS, "sorted ids over all pages");
    });
  });

  await check("where-error", async () => {
    const r = await getJson(query(plain.base, BOX_A, 0, { where: "x=1" }));
    same(r.status, 200, "HTTP status");
    same(r.body.error && r.body.error.code, 400, "error.code");
  });

  await check("outfields-error", async () => {
    const r = await getJson(query(plain.base, BOX_A, 0, { outFields: "nope" }));
    same(r.status, 200, "HTTP status");
    same(r.body.error && r.body.error.code, 400, "error.code");
  });

  await check("bad-layer", async () => {
    const r = await getJson(`${plain.base}/99?f=json`);
    same(r.status, 200, "HTTP status");
    same(r.body.error && r.body.error.code, 400, "error.code");
  });

  await check("fail-http500", async () => {
    await withServer(["--fail-on-request", "2", "--fail-mode", "http500"], async (srv) => {
      const first = await getJson(query(srv.base, BOX_A, 0));
      same([first.status, first.body.features.length > 0], [200, true], "first query status and features");
      const second = await getText(query(srv.base, BOX_A, 0));
      same(second.status, 500, "second query status");
      const third = await getJson(query(srv.base, BOX_A, 0));
      same(third.status, 200, "third query status");
    });
  });

  await check("fail-error", async () => {
    await withServer(["--fail-on-request", "1", "--fail-mode", "error"], async (srv) => {
      const r = await getJson(query(srv.base, BOX_A, 0));
      same(r.status, 200, "first query status");
      same(r.body.error !== undefined, true, "body.error present");
    });
  });

  await check("fail-malformed", async () => {
    await withServer(["--fail-on-request", "1", "--fail-mode", "malformed"], async (srv) => {
      const r = await getText(query(srv.base, BOX_A, 0));
      same(r.status, 200, "first query status");
      let parsed = true;
      try {
        JSON.parse(r.text);
      } catch {
        parsed = false;
      }
      same(parsed, false, `JSON.parse of ${JSON.stringify(r.text)} succeeds`);
    });
  });

  await check("fail-timeout", async () => {
    await withServer(["--fail-on-request", "1", "--fail-mode", "timeout", "--timeout-sleep", "3"], async (srv) => {
      let errName = null;
      try {
        await fetch(query(srv.base, BOX_A, 0), { signal: AbortSignal.timeout(1000) });
      } catch (e) {
        errName = e.name;
      }
      expectThat(errName === "TimeoutError" || errName === "AbortError", "fetch rejection",
        String(errName), "TimeoutError or AbortError");
    });
  });

  await check("mercator", async () => {
    await withServer(["--mercator-roundtrip"], async (merc) => {
      const plainById = byId((await allPages(plain.base, BOX_A)).flatMap((p) => p.features));
      const mercById = byId((await allPages(merc.base, BOX_A)).flatMap((p) => p.features));
      let maxDiff = 0;
      let nonZero = 0;
      for (const id of ALL_A_IDS) {
        const ca = coordsOf(plainById.get(id).geometry);
        const cb = coordsOf(mercById.get(id).geometry);
        same(cb.length, ca.length, `fid ${id} vertex count`);
        for (let i = 0; i < ca.length; i++) {
          for (let k = 0; k < 2; k++) {
            const d = Math.abs(ca[i][k] - cb[i][k]);
            if (d > maxDiff) maxDiff = d;
            if (d !== 0) nonZero++;
          }
        }
      }
      expectThat(maxDiff < 1e-8, "max coordinate difference", String(maxDiff), "< 1e-8");
      expectThat(nonZero > 0, "coordinates changed by the round trip", String(nonZero), "> 0");
    });
  });

  await check("options-cors", async () => {
    const opt = await getText(`${plain.base}/0/query`, { method: "OPTIONS" });
    same(opt.status, 204, "OPTIONS status");
    same(opt.headers.get("access-control-allow-private-network"), "true", "allow-private-network");
    same(opt.headers.get("access-control-allow-origin"), "*", "OPTIONS allow-origin");
    const get = await getText(`${plain.base}/0?f=json`);
    same(get.headers.get("access-control-allow-origin"), "*", "GET allow-origin");
  });

  await check("geometry-decoding", async () => {
    const byIdMap = byId((await allPages(plain.base, BOX_A)).flatMap((p) => p.features));
    const g13 = byIdMap.get(13).geometry;
    same(g13.type, "MultiLineString", "fid 13 type");
    same(g13.coordinates, [
      [[-105.0005, 40.0005], [-105.0005, 40.0015]],
      [[-104.9995, 40.0005], [-104.9985, 40.0005]],
    ], "fid 13 coordinates");
    const g14 = byIdMap.get(14).geometry;
    same(g14.type, "LineString", "fid 14 type");
    same(g14.coordinates, [[-105.0, 40.002], [-104.999, 40.0025]], "fid 14 coordinates");
    same(byIdMap.get(16).properties.sidewalk, null, "fid 16 sidewalk");
  });

  await check("outfields-list", async () => {
    const feats = (await allPages(plain.base, BOX_A, { outFields: "highway,way_id" })).flatMap((p) => p.features);
    same(feats.length, ALL_A_IDS.length, "feature count");
    for (const f of feats) {
      same(Object.keys(f.properties).sort(), ["fid", "highway", "way_id"], `property keys of fid ${f.id}`);
    }
  });

  await check("loopback-only", async () => {
    const addr = Object.values(os.networkInterfaces()).flat()
      .find((i) => (i.family === "IPv4" || i.family === 4) && !i.internal);
    if (!addr) return "no non-loopback address";
    let outcome = "answered";
    try {
      const r = await fetch(`http://${addr.address}:${plain.port}${SERVICE_PATH}?f=json`,
        { signal: AbortSignal.timeout(3000) });
      outcome = `answered with status ${r.status}`;
    } catch (e) {
      outcome = "rejected";
    }
    same(outcome, "rejected", `fetch to ${addr.address}:${plain.port}`);
  });

  await check("read-only", async () => {
    await stopAll();
    same(sha256(fixture), initialHash, "fixture SHA-256");
    same(listDir(dir), initialListing, "directory listing");
  });

  await check("missing-file", async () => {
    const missing = path.join(dir, "missing file.gpkg");
    const r = spawnSync("python3", ["-I", SERVER_SCRIPT, missing], { encoding: "utf8", timeout: 10000 });
    same(r.status, 2, "exit status");
  });
}

async function main() {
  try {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "fs fixture "));
    fixture = path.join(dir, "edges net.gpkg");
    const made = spawnSync("python3", ["-I", FIXTURE_SCRIPT, fixture], { encoding: "utf8", timeout: 60000 });
    if (made.status !== 0) throw new Error(`fixture build failed (status ${made.status}): ${made.stderr}`);
    initialHash = sha256(fixture);
    initialListing = listDir(dir);
    await runChecks();
  } catch (err) {
    console.log(`FAIL setup: ${err.message}`);
  } finally {
    await stopAll();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }

  const passed = results.filter(Boolean).length;
  const allPassed = passed === TOTAL;
  console.log(allPassed
    ? `PASS — ${passed}/${TOTAL} checks passed`
    : `FAIL — ${passed}/${TOTAL} checks passed`);
  process.exitCode = allPassed ? 0 : 1;
}

main();
