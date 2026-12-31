// Research only. Instrument a copy in memory to retain the original pickup time and limit later revisions.
import {readFileSync as read,writeFileSync as write} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {stripTypeScriptTypes} from 'node:module'
import assert from 'node:assert/strict'
const src=pathToFileURL(resolve(process.argv[2])+'/v3/src/').href
const {serviceOf,SEEDS}=await import(src+'data/microtransit.ts')
const {USUAL_RULES,USUAL_RIDE,dispatch:original}=await import(src+'engines/dispatch.ts')
const json=f=>JSON.parse(read(f)),base=json('simulations.json'),table=json('simulation-blocks.json')
let code=read(new URL(src+'engines/dispatch.ts'),'utf8')
function edit(a,b){assert.equal(code.split(a).length,2);code=code.replace(a,b)}
edit("import { DETOUR } from './paths.ts'","const DETOUR = "+USUAL_RULES.detour)
edit('riders.push(rider)','rider.firstPickup = rider.pickup; rider.latest = Math.min(rider.latest, rider.pickup + (request.slip ?? Infinity)); riders.push(rider)')
edit('({ request, vehicle, pickup, dropoff }) => ({ request, vehicle, pickup, dropoff })','({ request, vehicle, pickup, dropoff, firstPickup }) => ({ request, vehicle, pickup, dropoff, firstPickup })')
const {dispatch,servedBy,fleetFor,sharing}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(code)).toString('base64'))
const more=process.argv[3]==='more', options=process.argv[3]==='options',matched=process.argv[3]==='matched'
const policies={
 off:[0,0,0,2,1],
 ratio2:[.5,0,Infinity,2,6],
 ratio:[.5,0,Infinity,Infinity,6],
 solo:[0,0,0,Infinity,1],
 current:[.5,5,Infinity,Infinity,6],
 priorTest:[.25,2,Infinity,Infinity,6],
 rideOnly:[.5,0,5,Infinity,6],
 pickupOnly:[.5,5,Infinity,2,6],
 limited:[.5,0,5,2,6],
 strict:[.25,0,3,2,6],
 locked:[.5,0,5,0,6]
}
const out=[],sum=arr=>arr.reduce((a,b)=>a+b,0)
function prepare(days,name,rules){
 const [fraction,extra,cap,slip]=policies[name]
 return days.map(day=>day.map((q,index)=>{
  const direct=Math.hypot(q.from[0]-q.to[0],q.from[1]-q.to[1])*rules.detour*60/rules.mph
  const allowed=Math.min(cap,fraction*direct+extra)
  return {...q,index,slip,direct,allowed,...(cap===Infinity?{rideShare:1+fraction,rideExtra:extra}:{rideShare:1,rideExtra:allowed})}
 }))
}
function examine(days,v,rules,span,compare,check){
 let all=[],byDay=[],nShared=0,travel=0,overlap=0,paired=[],only=0,lost=0
 const res=servedBy(v,days,rules)
 for(const [d,day] of days.entries()){
  const rides=dispatch(v,day,rules)
  if(check)assert.deepEqual(rides.map(({firstPickup,...x})=>x),original(v,day,rules))
  const times=new Map()
  for(const {request:q,pickup,dropoff,firstPickup} of rides){
   const ride=dropoff-pickup-q.boardMin,extra=ride-q.direct,slip=pickup-firstPickup
   assert(extra>=-1e-5&&extra<=q.allowed+1e-5&&slip>=-1e-5&&slip<=q.slip+1e-5)
   assert(pickup-q.at<=rules.longestWait+1e-5)
   travel+=ride
   times.set(q.index,dropoff-q.at)
   all.push({extra,slip,ratio:extra/q.direct,time:dropoff-q.at})
   if(compare){
    const other=compare[d].get(q.index)
    if(other===undefined)only++
    else paired.push(dropoff-q.at-other)
   }
  }
  byDay.push(times)
  if(compare)lost+=Array.from(compare[d].keys()).filter(i=>!times.has(i)).length
  nShared+=sharing(rides)
  // Overlap of passenger time, excluding each rider's own boarding minute.
  const events=rides.flatMap(r=>[[r.pickup+r.request.boardMin,1,r.vehicle],[r.dropoff,-1,r.vehicle]]).sort((a,b)=>a[0]-b[0])
  const onboard=Array(v).fill(0),last=Array(v).fill(0)
  for(const [time,k,i]of events){
   if(onboard[i]>1)overlap+=(time-last[i])*onboard[i]
   onboard[i]+=k;last[i]=time
  }
  assert(onboard.every(n=>n===0))
 }
 const n=all.length,avg=fn=>sum(all.map(fn))/n,qt=(a,p)=>a.sort((x,y)=>x-y)[Math.ceil(a.length*p)-1]
 assert(Math.abs(res.shared-nShared/n)<1e-7&&Math.abs(res.served-n/(days.length*days[0].length))<1e-7)
 const result={v,served:res.served,wait:res.averageWait,hours:v*span+(res.extraHours||0),share:res.shared,timeShare:overlap/travel,
  rideExtra:avg(r=>r.extra),p90:qt(all.map(r=>r.extra),.90),over5:avg(r=>+(r.extra>5.00001)),overHalf:avg(r=>+(r.ratio>.50001)),
  pickupSlip:avg(r=>r.slip),slip2:avg(r=>+(r.slip>2.00001)),slip5:avg(r=>+(r.slip>5.00001)),overBoth:avg(r=>+(r.extra>5.00001||r.slip>2.00001||r.ratio>.50001)),elapsed:avg(r=>r.time)}
 if(compare)Object.assign(result,{paired:paired.length/days.length,only:only/days.length,lost:lost/days.length,delta:sum(paired)/paired.length,slower5:paired.filter(x=>x>5).length/paired.length})
 return {result,byDay}
}
for(const r of json('results.json').data.filter(r=>table[r.id])){
 const [[from,to]]=r.windows,span=(to-from)/60
 const blocks=table[r.id].map(([x,y,residents,riders,jobs])=>({at:[x,y],residents,riders,jobs}))
 const {drawn,dispatching}=serviceOf(blocks,{pattern:'anywhere',places:[]},.15,{...USUAL_RULES,...USUAL_RIDE,averageWait:15,leastVehicles:1})
 const cases=[['central',base[r.id][2].count,22],['slower',base[r.id][2].count,18],['low',base[r.id][1].count,22]]
 if(['davis','westside','ucla','tooele'].includes(r.id))for(const n of [20,50,100,200])cases.push(['n'+n,n,22])
 if(more)cases.splice(0,cases.length,['hard15',base[r.id][2].count,22],['ratio',base[r.id][2].count,22])
 if(matched)cases.splice(0,1,['hard15',base[r.id][2].count,22])
 if(options)cases.splice(0,cases.length,['options',base[r.id][2].count,22],['dwell',base[r.id][2].count,22])
 for(const [scenario,count,mph]of cases){
  const old=[...SEEDS],num=count<500?10:count<=1000?7:count<=2000?5:3
  let raw
  try{SEEDS.splice(0,SEEDS.length,...[1,2,3,4,5,6,7,8,10,11].slice(0,num));raw=drawn(count,{from,to})}finally{SEEDS.splice(0,SEEDS.length,...old)}
  if(scenario==='dwell')raw=raw.map(day=>day.map(q=>({...q,boardMin:2})))
  let v,solo
  for(const name of matched?['off','limited','pickupOnly']:options?['off','limited','ratio2','pickupOnly']:scenario==='ratio'?['ratio']:['current','solo',...(scenario==='central'?['priorTest','rideOnly','pickupOnly','locked']:[]),'limited','strict']){
   const rules={...dispatching,close:to,mph,seats:policies[name][4],...(scenario==='hard15'?{longestWait:15}:{})}
   const days=prepare(raw,name,rules)
   const fleet=await fleetFor(days,rules)
   assert(fleet)
   if(name==='current'||name==='off'||scenario==='ratio'){
    v=scenario==='ratio'||scenario==='options'?base[r.id][2].required:fleet.vehicles
    if(scenario==='central')assert.equal(v,base[r.id][2].required)
    solo=examine(prepare(raw,options||matched?'off':'solo',rules),v,{...rules,seats:1},span).byDay
   }
   const fixed=examine(days,v,rules,span,solo,name==='current'&&scenario==='central').result
   const target=v===fleet.vehicles?fixed:examine(days,fleet.vehicles,rules,span).result
   assert(target.served>=.95&&target.wait<=15)
   out.push({id:r.id,scenario,mph,name,requests:Math.round(count),num,span,fixed,target})
  }
 }
 console.log(r.id,out.length)
 write(matched?'pooling-matched.json':options?'pooling-options.json':more?'pooling-more.json':'pooling.json',JSON.stringify(out,null,2))
}
if(more){
 const {rulesFor,threeDays}=await import(src+'../test/fixtures/squareZone.ts')
 const cases=json(new URL(src+'../test/fixtures/zones.json'))
 const historic=json('reference.json').find(x=>x.mph===22&&x.policy==='standard').results
 const checks=[]
 for(const [i,z]of cases.entries()){
  const {trips,inService,reported,hasHours}=historic[i]
  const span=z.hours?.[0]??12, raw=threeDays(z.sqMi,trips,360,360+span*60)
  for(const name of ['current','ratio','limited','strict','solo']){
   const rules={...rulesFor(z.sqMi),seats:policies[name][4],close:360+span*60}
   const days=prepare(raw,name,rules),v=Math.max(1,Math.round(inService))
   const fixed=examine(days,v,rules,span).result
   const target=(await fleetFor(days,rules)).vehicles
   if(name==='current')assert.equal(target,historic[i].v)
   checks.push({id:z.name,name,trips,inService,reported,hasHours,fixed,target})
  }
 }
 write('pooling-reference.json',JSON.stringify(checks,null,2))
}
