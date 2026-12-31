import {readFileSync as read,writeFileSync as write} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const src=pathToFileURL(resolve(process.argv[2])+'/v3/src/').href
const {serviceOf,SEEDS}=await import(src+'data/microtransit.ts')
const {USUAL_RULES,USUAL_RIDE,servedBy}=await import(src+'engines/dispatch.ts')
const json=f=>JSON.parse(read(f))
const sim=json('simulations.json'),table=json('simulation-blocks.json')
const old=[...SEEDS]
const outputs=[]
const rows=json('results.json').data.filter(r=>r.serviceHours)
for(const r of rows){
 const [[from,to]]=r.windows
 const blocks=table[r.id].map(([x,y,residents,riders,jobs])=>({at:[x,y],residents,riders,jobs}))
 const span=(to-from)/60,n=r.serviceHours/span,lo=Math.floor(n),hi=lo+1
 for(const mph of [22,15]){
  const {drawn,dispatching}=serviceOf(blocks,{pattern:'anywhere',places:[]},.15,{...USUAL_RULES,...USUAL_RIDE,mph,averageWait:15,leastVehicles:1})
  for (let k of [1,2,3]){
   const {count,days,fixed}=sim[r.id][k]
   const seeds=[1,2,3,4,5,6,7,8,10,11].slice(0,days)
   let requests
   try{SEEDS.splice(0,SEEDS.length,...seeds);requests=drawn(count,{from,to})}finally{SEEDS.splice(0,SEEDS.length,...old)}
   const rides=v=>{
    const result=servedBy(v,requests,{...dispatching,close:to})
    if(mph===22&&fixed[v])assert(Math.abs(result.served-fixed[v].served)<1e-9)
    return count*result.served
   }
   const low=rides(lo),high=rides(hi)
   outputs.push({id:r.id,mph,k,count,observed:r.y,n,lo,hi,low,high,mix:low*(hi-n)+high*(n-lo)})
  }
 }
}
const sum=a=>a.reduce((s,v)=>s+v,0)
const summary=[]
for(let mph of [22,15])for(let k of [1,2,3]){
 const group=outputs.filter(x=>x.k===k&&x.mph===mph)
 const val={mph,k}
 for(const field of ['count','low','mix','high']){
  const a=group.map(x=>x[field]),y=group.map(x=>x.observed)
  const err=a.map((v,i)=>Math.abs(v-y[i])/y[i]).sort((a,b)=>a-b)
  val[field]=[sum(a),(err[3]+err[4])/2,sum(a.map((v,i)=>Math.abs(v-y[i])))/sum(y)]
 }
 summary.push(val)
}
write('supply.json',JSON.stringify({summary,outputs},null,2))
console.log(JSON.stringify(summary,(_,x)=>typeof x==='number'?+x.toFixed(3):x))
