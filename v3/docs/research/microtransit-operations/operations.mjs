import {readFileSync as read,writeFileSync as write} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const src=pathToFileURL(resolve(process.argv[2])+'/v3/src/').href
const {serviceOf,SEEDS}=await import(src+'data/microtransit.ts')
const {USUAL_RULES,USUAL_RIDE,fleetFor,servedBy,dispatch}=await import(src+'engines/dispatch.ts')
const json=f=>JSON.parse(read(f))
const table=json('simulation-blocks.json'),base=json('simulations.json')
for(const mode of ['standard','tight','workload']){
const out=[]
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])*USUAL_RULES.detour
function metrics(v,days,rules,span){
 const res=servedBy(v,days,rules)
 let miles=0,empty=0,direct=0,passenger=0,sharedTime=0,carried=0,ride=0
 for(const day of days){
  const all=dispatch(v,day,rules)
  carried+=all.length
  const stops=Array.from({length:v},()=>[])
  for(const {vehicle,pickup,dropoff,request:q} of all){
   direct+=dist(q.from,q.to)
   ride+=dropoff-pickup-q.boardMin
   stops[vehicle].push([pickup,q.from,1],[dropoff,q.to,-1])
  }
  for(const [i,s] of stops.entries()){
   let prev=rules.starts[i%rules.starts.length],on=0,last=0
   for(const [t,p,d] of s.sort((a,b)=>a[0]-b[0])){
    const m=dist(prev,p)
    assert(t-last+1e-5>=60*m/rules.mph)
    miles+=m
    passenger+=on*m
    if(!on)empty+=m
    if(on>1)sharedTime+=on*(t-last)*1
    sharedTime+=(on-(d===-1?1:0))*(on+(d===1?1:0)>1?1:0)
    on+=d
    prev=p
    last=t+1
   }
   assert.equal(on,0)
  }
 }
 const n=days.length,hours=span*v+(res.extraHours||0),completed=carried/n
 assert(Math.abs(completed-days[0].length*res.served)<1e-6)
 const idle=1-(miles/rules.mph+2*carried/60)/(hours*n)
 assert(idle>=-1e-6&&sharedTime<=ride+1e-6)
 return {v,hours,completed,wait:res.averageWait,shared:res.shared,sharedTime:sharedTime/ride,direct:direct/carried,passenger:passenger/carried,ride:ride/carried,miles:miles/n,empty:empty/n,idle}
}
for(const r of json('results.json').data.filter(x=>table[x.id])){
 const {count,days:num,required}=base[r.id][2],[[from,to]]=r.windows,span=(to-from)/60
 const blocks=table[r.id].map(([x,y,residents,riders,jobs])=>({at:[x,y],residents,riders,jobs}))
 const {drawn,dispatching}=serviceOf(blocks,{pattern:'anywhere',places:[]},.15,{...USUAL_RULES,...USUAL_RIDE,averageWait:15,leastVehicles:1})
 let days
 const old=[...SEEDS]
 try {SEEDS.splice(0,SEEDS.length,...[1,2,3,4,5,6,7,8,10,11].slice(0,num));days=drawn(count,{from,to})} finally{SEEDS.splice(0,SEEDS.length,...old)}
 if(mode==='tight') days=days.map(day=>day.map(q=>({...q,rideShare:1.25,rideExtra:2})))
 if(mode==='workload'){
  if(!r.serviceHours)continue
  const n=r.serviceHours/span,lo=Math.floor(n),hi=lo+1
  for(const k of [1,2,3]){
   const opts=base[r.id][k],saved=[...SEEDS]
   try{SEEDS.splice(0,SEEDS.length,...[1,2,3,4,5,6,7,8,10,11].slice(0,opts.days));days=drawn(opts.count,{from,to})}finally{SEEDS.splice(0,SEEDS.length,...saved)}
   const rules={...dispatching,close:to}
   out.push({id:r.id,k,count:opts.count,lo:metrics(lo,days,rules,span),hi:metrics(hi,days,rules,span),weightHi:n-lo})
  }
  write('workload.json',JSON.stringify(out,null,2))
  continue
 }
 for(const mph of mode==='tight'?[18,22]:[15,18,22,26])for(const seats of mode==='tight'?[6]:[6,1,2]){
  if(seats===2&&mph!==22)continue
  const rules={...dispatching,mph,seats,close:to}
  const fleet=await fleetFor(days,rules)
  assert(fleet)
  if(mode==='standard'&&mph===22&&seats===6)assert.equal(fleet.vehicles,required)
  const cache=new Map(),at=v=>{if(!cache.has(v))cache.set(v,metrics(v,days,rules,span));return cache.get(v)}
  const target=at(fleet.vehicles),fixed=at(required)
  assert(target.completed/count>=.95&&target.wait<=15)
  const row={id:r.id,agency:r.agency,count,span,mph,seats,target,fixed}
  if(r.serviceHours){
   const n=r.serviceHours/span,lo=Math.floor(n),hi=lo+1
   row.la={hours:r.serviceHours,observed:r.y,lo:at(lo),hi:at(hi),weightHi:n-lo}
  }
  out.push(row)
 }
 console.log(r.id,out.filter(x=>x.id===r.id).map(x=>x.target.v))
 write(mode==='tight'?'short-detours.json':'operations.json',JSON.stringify(out,null,2))
}
}
