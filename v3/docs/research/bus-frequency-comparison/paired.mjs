import {groups,input,med,pc,current,resize,anchor,exp,round,sum,peersOf,changed} from './base.mjs'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const {replay,boston}=input('changes-out')
const annual=Object.fromEntries(input('service-span-inputs').sources.filter(s=>![2019,2026].includes(+s.year)).map(s=>{
 const data=input(s.year+'-routes')
 assert(data.timetableSha256===s.sha256 && data.dates.weekday===s.date && new Set(data.rows.map(p=>p.number)).size===data.rows.length)
 assert(data.rows.every(p=>p.demand>0&&p.riders>0&&p.trips>0&&p.hours>0))
 return [s.year,data.rows]
}))
function startYear(q){
 const routes=annual[q.y.split('-')[0]]
 const r=routes.find(r=>r.number===q.route),train=routes.filter(p=>p.number!==q.route)
 assert(r.trips===q.t&&Math.abs(r.riders-q.riders)<1e-5)
 const alt=resize(r,q.x)
 const base=current(r,train).middle, separate=current(alt,train).middle, proposed=anchor(alt,train,q.t).middle
 const flag=peersOf(r,train).isFar||peersOf(r,train).isMixed
 return {...q,train:train.length,base,separate,proposed,flag}
}
function score(rows){
 const median=fn=>pc(med(rows.map(fn)))
 const summarize=name=>{
  const ratios=rows.map(q=>q[name]/q.base)
  const errors=rows.map((q,i)=>Math.abs(ratios[i]-q.z)/q.z)
  return {
   ratioError:pc(med(errors)),levelError:median(q=>Math.abs(q[name]/(q.riders*q.z)-1)),
   levelBias:median(q=>q[name]/(q.riders*q.z)-1),incrementError:median(q=>Math.abs((q[name]-q.base)/q.riders-(q.z-1))),
   totalAbsIncrementError:Math.round(sum(rows.map(q=>Math.abs(q[name]-q.base-q.riders*(q.z-1))))),
   ties:rows.filter((q,i)=>Math.abs(ratios[i]-q.x)<=1e-8).length,productivityHits:rows.filter((q,i)=>Math.abs(ratios[i]-q.x)>1e-8&&Math.sign(ratios[i]-q.x)===Math.sign(q.z-q.x)).length
  }
 }
 return {n:rows.length,baseError:median(q=>Math.abs(q.base/q.riders-1)),separate:summarize('separate'),proposed:summarize('proposed'),wins:rows.filter(q=>Math.abs(q.proposed/q.base-q.z)<Math.abs(q.separate/q.base-q.z)).length}
}
const paired=replay.map(startYear)
const results={historical:score(paired),stableStops:score(paired.filter(q=>q.overlap>=.85)),increases:score(paired.filter(q=>q.x>1)),cuts:score(paired.filter(q=>q.x<1)),matched:score(paired.filter(q=>!q.flag))}
console.log(JSON.stringify(results))
const stress={}
for(const f of [.5,.75,1.1,1.25,1.5,2]){
 const a=groups.flatMap(({rows})=>rows.map(r=>{
  const train=rows.filter(p=>p.key!==r.key),ref=current(r,train),alt=resize(r,f),b=current(alt,train)
  const scale=anchor(alt,train,r.trips)
  const rev=anchor(r,train,r.trips*f)
  for(const k of ['low','middle','high']){
   assert(Math.abs(scale[k]/ref[k]-f**exp)<1e-8)
   assert(Math.abs(rev[k]/b[k]-f**(-exp))<1e-8)
  }
  assert(Math.abs(scale.middle/changed(ref.middle,r,alt).middle-1)<1e-8)
  return {factor:b.middle/ref.middle,origin:rev.middle/ref.middle,reverse:rev.middle/r.riders}
 }))
 stress[f]={median:round(med(a.map(x=>x.factor))),moreEfficient:a.filter(x=>x.factor>f+1e-8).length,lessEfficient:a.filter(x=>x.factor<f-1e-8).length,opposite:a.filter(x=>(x.factor-1)*(f-1)<-1e-8).length,linked:round(f**exp),origin:round(med(a.map(x=>x.origin))),medianBackError:pc(med(a.map(x=>Math.abs(x.reverse-1))))}
}
console.log(stress)
writeFileSync('paired-out.json',JSON.stringify({results,stress,paired},null,2))
