import {readFileSync as read,writeFileSync as write,existsSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const src=pathToFileURL(resolve(process.argv[2])+'/v3/src/').href
const {regionAround}=await import(src+'data/census.ts')
const {rideRatios,adjustment,VEHICLE_CELLS,RIDE_CELLS}=await import(src+'engines/demand.ts')
const {blocksOf,peopleIn}=await import(src+'data/microtransit.ts')
const key=process.env.CENSUS_API_KEY
if (!key) throw new Error('Set CENSUS_API_KEY for an optional source refresh.')
const json=f=>JSON.parse(read(f))
const all=[...RIDE_CELLS.workers.flat(),...RIDE_CELLS.riders.flat(),...VEHICLE_CELLS.flat()]
const vehicles=VEHICLE_CELLS
async function regional(geoid){
 const region=regionAround(geoid)
 const rows=[]
 for (const state of new Set(region.map(x=>x.slice(0,2)))){
  const county=region.filter(x=>x.startsWith(state)).map(x=>x.slice(2)).join(',')
  const name='region-'+state+'.json'
  if(!existsSync(name)){
   const query=new URLSearchParams({get:all.flatMap(k=>[k+'E',k+'M']).join(','),for:'county:'+county,in:'state:'+state,key})
   const r=await fetch('https://api.census.gov/data/2024/acs/acs5?'+query,{signal:AbortSignal.timeout(40000)})
   if(!r.ok)throw Error(String(r.status))
   const j=await r.json()
   assert(Array.isArray(j))
   write(name,JSON.stringify(j))
  }
  const [headers,...result]=json(name)
  for(const row of result) rows.push(Object.fromEntries(headers.map((h,i)=>[h,+row[i]])))
 }
 assert.equal(rows.length,region.length)
 function sum(cells){
  let value=0,margin=0,missing=false
  for(const row of rows)for(const cell of cells){
   value+=Math.max(0,row[cell+'E'])
   if(row[cell+'M']<0)missing=true
   margin+=row[cell+'M']**2
  }
  return {value,margin:missing?null:Math.sqrt(margin)}
 }
 return rideRatios(RIDE_CELLS.riders.map(sum),RIDE_CELLS.workers.map(sum),vehicles.map(x=>sum(x).value))
}
const sets=json('new.geojson').features
const out={}
for(const state of ['ut','ca']){
 const ratios=await regional(state==='ca'?'06037':'49035')
 const jobs=new Map(gunzipSync(read(state+'_wac_S000_JT00_2024.csv.gz')).toString().trim().split(/\r?\n/).slice(1).map(row=>{const [k,v]=row.split(',',2);return [k,+v]}))
 console.log(state,ratios)
 for(const {id,geometry,properties} of sets.filter(f=>f.properties.state===state)){
  function records(s){
   let rows=[]
   for(let i=0;existsSync(id+'-'+s+'-'+i+'.json');i+=2000)rows.push(...json(id+'-'+s+'-'+i+'.json').features.map(f=>f.attributes))
   return rows
  }
  const pops=new Map(records('groups').map(r=>[r.GEOID,r.POP100]))
  const counts=new Map()
  for(const county of new Set([...pops.keys()].map(k=>k.slice(0,5)))){
   if(!existsSync('acs-'+county+'-2024.json'))continue
   const hh=new Map(json('vehicles-'+county+'-2024.json').slice(1).map(([n,a,b,c,d,...k])=>[k.join(''),[+a + +b,+c + +d,n-a-b-c-d]]))
   for(let [n,...k] of json('acs-'+county+'-2024.json').slice(1)){
    let g=k.join('')
    counts.set(g,[+n,adjustment(hh.get(g),ratios)])
   }
  }
  const blocks=records('blocks').map(({GEOID:g,INTPTLON:x,INTPTLAT:y,POP100:p})=>{
   const group=g.slice(0,12)
   const [n,rate]=counts.get(group)??[0,1]
   const residents=pops.get(group)?n*p/pops.get(group):0
   return {geoid:g,at:[+x,+y],residents,riders:residents*rate,jobs:jobs.get(g)??0}
  })
  const keep=blocksOf(geometry.type==='Polygon'?[geometry.coordinates]:geometry.coordinates,blocks)
  const {residents,jobs:njobs}=json(id+'-total.json')
  assert(Math.abs(peopleIn(keep)-residents-njobs)<1e-5)
  out[id]=keep.map(({at,residents,riders,jobs})=>[...at,residents,riders,jobs])
 }
}
write('simulation-blocks.json',JSON.stringify(out))
