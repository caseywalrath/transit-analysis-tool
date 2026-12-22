// Records a third of a mile of central Denver's streets as Overture Maps publishes them, in a small file of the same form.
// streets.pmtiles: the four tiles around the Capitol in release 2026-12-16.0, with only the streets nearby and what the app reads of them.
// Run from v3/: NODE_USE_ENV_PROXY=1 node test/fixtures/near/record-tiles.mjs <release>
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader, PbfWriter } from 'pbf'
import { PMTiles, zxyToTileId } from 'pmtiles'

const [CENTER, REACH] = [[-104.9805, 39.7385], [0.0066, 0.0051]]
const file = new PMTiles(`https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/${process.argv[2]}/transportation.pmtiles`)
const short = new Map()
/** Their long ids do not shrink when the file is packed. */
const idFor = (id) => { if (!short.has(id)) short.set(id, short.size.toString(36)); return short.get(id) }

const varints = (values) => { const out = new PbfWriter(); for (const value of values) out.writeVarint(value); return out.finish() }
const zigzag = (value) => (value << 1) ^ (value >> 31)
function layerOf(name, type, features) {
  const [keys, values] = [new Map(), new Map()]
  const indexOf = (map, value) => { if (!map.has(value)) map.set(value, map.size); return map.get(value) }
  const packed = features.map(({ properties, lines }) => {
    const tags = Object.entries(properties).flatMap(([key, value]) => [indexOf(keys, key), indexOf(values, String(value))])
    const steps = []
    let [x, y] = [0, 0]
    const go = (point) => { steps.push(zigzag(point.x - x), zigzag(point.y - y)); ({ x, y } = point) }
    for (const [start, ...rest] of lines) {
      steps.push(9)
      go(start)
      if (rest.length) steps.push((rest.length << 3) | 2)
      rest.forEach(go)
    }
    return { tags, steps }
  })
  return (_, out) => {
    out.writeStringField(1, name)
    for (const { tags, steps } of packed) out.writeMessage(2, (__, one) => { one.writePackedVarint(2, tags); one.writeVarintField(3, type); one.writePackedVarint(4, steps) }, null)
    for (const key of keys.keys()) out.writeStringField(3, key)
    for (const value of values.keys()) out.writeMessage(4, (__, one) => one.writeStringField(1, value), null)
    out.writeVarintField(5, 4096)
    out.writeVarintField(15, 2)
  }
}

const tiles = []
const ways = new Set()
for (const [col, row] of [[3413, 6217], [3413, 6218], [3414, 6217], [3414, 6218]]) {
  const { segment, connector } = new VectorTile(new PbfReader(new Uint8Array((await file.getZxy(14, col, row)).data))).layers
  const isNear = (line) => line.some(({ x, y }) => {
    const [lng, lat] = [((col + x / 4096) / 2 ** 14) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - (2 * (row + y / 4096)) / 2 ** 14))) * 180) / Math.PI]
    return Math.abs(lng - CENTER[0]) < REACH[0] && Math.abs(lat - CENTER[1]) < REACH[1]
  })
  const [streets, used] = [[], new Set()]
  for (let i = 0; i < segment.length; i++) {
    const feature = segment.feature(i)
    const lines = feature.loadGeometry()
    const { id, subtype, class: kind, subclass, connectors, sources, access_restrictions: access, names, '@name': name } = feature.properties
    if (subtype !== 'road' || !lines.some(isNear)) continue
    const meets = JSON.parse(connectors).map(({ connector_id, at }) => { used.add(connector_id); return { connector_id: idFor(connector_id), at } })
    const from = JSON.parse(sources).map(({ dataset, property, record_id, between }) => ({ dataset, property, record_id, between }))
    for (const { record_id } of from) ways.add(record_id)
    streets.push({ lines, properties: { id: idFor(id), subtype, class: kind, ...(subclass && { subclass }), connectors: JSON.stringify(meets), sources: JSON.stringify(from), ...(access && { access_restrictions: access }), ...(names && { names }), ...(name && { '@name': name }) } })
  }
  const corners = []
  for (let i = 0; i < connector.length; i++) {
    const feature = connector.feature(i)
    if (used.has(feature.properties.id)) corners.push({ lines: feature.loadGeometry(), properties: { id: idFor(feature.properties.id) } })
  }
  const out = new PbfWriter()
  out.writeMessage(3, layerOf('segment', 2, streets), null)
  out.writeMessage(3, layerOf('connector', 1, corners), null)
  tiles.push({ id: zxyToTileId(14, col, row), bytes: gzipSync(out.finish(), { level: 9 }) })
  console.log(col, row, streets.length, corners.length, tiles.at(-1).bytes.length)
}

tiles.sort((a, b) => a.id - b.id)
const lengths = tiles.map(({ bytes }) => bytes.length)
const directory = gzipSync(varints([tiles.length, ...tiles.map(({ id }, i) => id - (tiles[i - 1]?.id ?? 0)), ...tiles.map(() => 1), ...lengths, 1, ...tiles.slice(1).map(() => 0)]))
const head = Buffer.alloc(127)
head.write('PMTiles')
head[7] = 3
const data = 127 + directory.length
const total = lengths.reduce((sum, length) => sum + length, 0)
;[127, directory.length, data, 0, data, 0, data, total, tiles.length, tiles.length, tiles.length].forEach((value, i) => head.writeBigUInt64LE(BigInt(value), 8 + i * 8))
// In order, both kinds of packing, street tiles, and the one zoom there is.
;[1, 2, 2, 1, 14, 14].forEach((value, i) => { head[96 + i] = value })
writeFileSync(join(import.meta.dirname, 'streets.pmtiles'), Buffer.concat([head, directory, ...tiles.map(({ bytes }) => bytes)]))
console.log(data + total, 'bytes', ways.size, 'ways')
