import {readFileSync as read,writeFileSync as write} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const src=pathToFileURL(resolve(process.argv[2])+'/v3/src/').href
const {peopleIn,serviceOf,SEEDS}=await import(src+'data/microtransit.ts')
const {tripsOn,USUAL_ZONE_DEMAND:d}=await import(src+'engines/microtransit.ts')
const {USUAL_RULES,USUAL_RIDE,fleetFor,servedBy}=await import(src+'engines/dispatch.ts')
const json=f=>JSON.parse(read(f))
const table=json('simulation-blocks.json')
const out={}
const oldSeeds=[...SEEDS]
assert.deepEqual(oldSeeds,[1,2,3])
for(const r of json('results.json').data.filter(x=>table[x.id])){
 const [[from,to]]=r.windows,run={from,to}
 const blocks=table[r.id].map(([x,y,residents,riders,jobs])=>({at:[x,y],residents,riders,jobs}))
 assert(Math.abs(peopleIn(blocks)-r.m)<.0001)
 const {drawn,dispatching}=serviceOf(blocks,{pattern:'anywhere',places:[]},d.hub,{...USUAL_RULES,...USUAL_RIDE,averageWait:15,leastVehicles:1})
 const rules={...dispatching,close:to}
 const res={}
 let maxFleet=0
 for(const rate of [3,2,1]){
  const count=tripsOn(peopleIn(blocks),rate,'weekday',run,d)
  // Match Part A's day selection inside this process only. Restore the Part B seeds even on errors.
  const seeds=[1,2,3,4,5,6,7,8,10,11].slice(0,count<500?10:count<=1000?7:count<=2000?5:3)
  let days
  try{SEEDS.splice(0,SEEDS.length,...seeds);days=drawn(count,run)}finally{SEEDS.splice(0,SEEDS.length,...oldSeeds)}
  const fleet=await fleetFor(days,rules,()=>{})
  const prior=await fleetFor(days.slice(0,3),rules,()=>{})
  assert(fleet&&prior)
  const fixed={}
  maxFleet=Math.max(maxFleet,fleet.vehicles+2)
  for (let v=1;v<=maxFleet;v++){
   const {served,averageWait,extraHours=0}=servedBy(v,days,rules)
   fixed[v]={served,averageWait,extraHours}
   if(v===fleet.vehicles) assert(averageWait<=15&&served>=.95)
  }
  res[rate]={count,days:days.length,required:fleet.vehicles,prior:prior.vehicles,fixed}
 }
 out[r.id]=res
 console.log(r.id,[1,2,3].map(k=>res[k].required),res[2].prior,res[2].fixed[Math.max(1,Math.round(res[2].required/2))])
}
assert.equal(Object.keys(out).length,12)
write('simulations.json',JSON.stringify(out,null,2))
