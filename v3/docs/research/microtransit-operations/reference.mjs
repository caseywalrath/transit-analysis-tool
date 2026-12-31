import {readFileSync as read,writeFileSync as write} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const root=pathToFileURL(resolve(process.argv[2])+'/v3/').href
const {rulesFor,threeDays}=await import(root+'test/fixtures/squareZone.ts')
const {servedBy,fleetFor}=await import(root+'src/engines/dispatch.ts')
const cases=JSON.parse(read(new URL(root+'test/fixtures/zones.json')))
const all=[]
const med=a=>{a.sort((a,b)=>a-b);return (a[Math.floor(a.length/2)]+a[Math.floor((a.length-1)/2)])/2}
for(const mph of [15,18,22,26])for(const policy of ['standard','tight','solo']){
 const results=[]
 for(const z of cases){
  const [wd,sat,sun]=z.hours??[12,0,0],annual=wd*255+sat*52+sun*58
  const rate=({per,value})=>value/({year:annual,month:annual/12,week:5*wd,weekday:wd}[per])
  const p=z.trips?rate(z.trips):z.tripsPerRevenueHour*z.vehicles
  const inService=z.revenueHours?rate(z.revenueHours):z.trips&&z.tripsPerRevenueHour?p/z.tripsPerRevenueHour:z.vehicles
  const trips=Math.round(p*wd),reported=Array.isArray(z.averageWaitMin)?med(z.averageWaitMin):z.averageWaitMin
  const days=threeDays(z.sqMi,trips,360,360+wd*60)
  if(policy==='tight')for(const day of days)for(const q of day)Object.assign(q,{rideShare:1.25,rideExtra:2})
  const rules={...rulesFor(z.sqMi),mph,seats:policy==='solo'?1:6,close:360+wd*60}
  const fixed=servedBy(Math.max(1,Math.round(inService)),days,rules)
  const fleet=await fleetFor(days,rules)
  results.push({name:z.name,trips,inService,reported,hasHours:!!z.revenueHours,v:fleet?.vehicles??null,wait:fixed.averageWait,shared:fixed.shared,served:fixed.served})
 }
 const waits=results.filter(r=>r.reported!==null).map(r=>r.wait-r.reported)
 const hours=results.filter(r=>r.hasHours)
 const n=results.filter(r=>r.v!=null)
 console.log(mph,policy,n.length,med(n.map(r=>r.v/r.inService)).toFixed(2),med(waits).toFixed(2),med(waits.map(Math.abs)).toFixed(2),med(hours.map(r=>Math.abs(r.v/r.inService-1))).toFixed(2),hours.map(r=>r.v).join(','),results[10].shared.toFixed(2))
 if(mph===22&&policy==='standard')assert.equal(med(waits).toFixed(1),'-4.2')
 all.push({mph,policy,results})
}
write('reference.json',JSON.stringify(all,null,2))
