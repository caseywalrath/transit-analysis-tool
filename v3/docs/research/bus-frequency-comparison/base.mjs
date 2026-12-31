import {readFileSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
if (!process.argv[2]) throw Error("Pass the path to the V3 repository root")
export const {peersOf,fromPeers,USUAL_ELASTICITIES,changed}=await import(pathToFileURL(resolve(process.argv[2],'v3/src/engines/ridership.ts')))
export const input=name=>JSON.parse(readFileSync(name+'.json','utf8'))
export const sum=a=>a.reduce((t,x)=>t+x,0), avg=a=>sum(a)/a.length
export const med=a=>{assert(a.length);const s=a.toSorted((x,y)=>x-y);return (s[(s.length-1)>>1]+s[s.length>>1])/2}
export const pc=x=>+(100*x).toFixed(2), round=x=>+x.toFixed(4)
export const exp=USUAL_ELASTICITIES.trips.middle
assert.equal(exp,0.65)
const market=input('market')
export const groups=input('fixed-route-frequency-inputs').snapshots.map(({agency,routes})=>({agency,rows:routes.map(([id,number,riders,trips,hours,demand,loop,launch])=>{
 const key=agency+'/'+id,[near,pace]=market[key]
 return {key,agency,number,riders,trips,hours,demand,isLoop:!!loop,isRail:false,launch:!!launch,near,pace}
})}))
export const resize=(r,f)=>({...r,trips:r.trips*f,hours:r.hours*f})
export const current=(r,train)=>fromPeers(peersOf(r,train).peers,r.hours)
export const anchor=(r,train,reference)=> {
 const ref=resize(r,reference/r.trips), range=current(ref,train)
 const k=(r.trips/reference)**exp
 return {low:k*range.low,middle:k*range.middle,high:k*range.high}
}
export function marketPeers(r,train,fields) {
 const same=train.filter(p=>p.isLoop===r.isLoop), pool=same.length>=3?same:train
 const val=(p,k)=>Math.log(k==='runtime'?p.hours/p.trips:p[k])
 const scales=fields.map(k=>{const v=pool.map(p=>val(p,k)),m=avg(v);return Math.sqrt(avg(v.map(x=>(x-m)**2)))||1})
 const d=p=>sum(fields.map((k,i)=>((val(p,k)-val(r,k))/scales[i])**2))
 return pool.map(p=>[d(p),p]).sort(([a,x],[b,y])=>a-b||(x.key<y.key?-1:1)).slice(0,8).map(pair=>pair[1])
}
export const methods={
 current,
 adjusted:(r,train)=>normalized(r,peersOf(r,train).peers),
 density:(r,train)=>normalized(r,marketPeers(r,train,['demand'])),
 common:(r,train)=>anchor(r,train,r.isLoop?30:60),
 expected:(r,train)=>anchor(r,train,med(marketPeers(r,train,['demand','near','pace','runtime']).map(p=>p.trips))),
 market:(r,train)=>normalized(r,marketPeers(r,train,['demand','near','pace','runtime'])),
 linear:(r,train)=>{const ps=marketPeers(r,train,['demand','near','pace','runtime']);return fromPeers(ps.map(p=>({...p,hours:1,riders:p.riders*(r.trips/p.trips)**exp})),1)}
}
function normalized(r,ps){return fromPeers(ps.map(p=>({...p,riders:p.riders*(r.trips/p.trips)**(exp-1)})),r.hours)}
export function test(model,launch=false) {
 return groups.flatMap(({rows})=>rows.filter(r=>!launch||r.launch).map(r=>{
   const train=rows.filter(p=>launch?!p.launch:p.key!==r.key)
   const predict=f=>model(resize(r,f),train)
   const {low,middle,high}=predict(1)
   assert(low>0&&low<=middle&&middle<=high)
   const ratio=middle/r.riders
   const doubling=predict(2).middle/middle
   const step=predict((r.trips+1)/r.trips).middle/middle
   return {...r,low,middle,high,ratio,doubling,step}
 }))
}
export function summary(a){
 const n=a.length
 return {n,err:pc(med(a.map(r=>Math.abs(r.ratio-1)))),bias:pc(med(a.map(r=>r.ratio))-1),factor2:a.filter(r=>r.ratio>=0.5&&r.ratio<=2).length,range:a.filter(r=>r.riders>=r.low&&r.riders<=r.high).length,double:round(med(a.map(r=>r.doubling))),up:a.filter(r=>r.doubling>2+1e-8).length,drop:a.filter(r=>r.step<1-1e-8).length,step10:a.filter(r=>Math.abs(r.step-1)>.1).length}
}
