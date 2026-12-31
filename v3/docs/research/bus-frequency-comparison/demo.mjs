import {groups,current,resize,peersOf,exp} from './base.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const routes=groups.flatMap(({rows})=>rows.filter(r=>r.launch).map(r=>{
 const peers=rows.filter(p=>!p.launch),start=peersOf(r,peers).peers.map(p=>p.key)
 const min=Math.ceil(r.trips/2),max=r.trips*2
 const values=Array.from({length:max-min+1},(_,i)=>{
   const a=resize(r,(i+min)/r.trips),like=peersOf(a,peers)
   return [current(a,peers).middle,like.peers.filter(p=>!start.includes(p.key)).length]
 })
 const base=values[r.trips-min][0]
 assert(Math.abs(base-current(r,peers).middle)<1e-6)
 return {name:r.agency+' '+r.number,min,max,trips:r.trips,base,values,hours:r.hours,riders:r.riders}
}))
assert(routes.length===16)
const html=readFileSync('template.html','utf8').replace('ROUTE_DATA',JSON.stringify(routes)).replace('ELASTICITY',String(exp))
writeFileSync('Frequency-comparison.html',html)
