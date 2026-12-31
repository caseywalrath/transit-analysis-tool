import {input,sum,med,pc,round,groups,current,resize,exp,changed,anchor} from './base.mjs'
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
const mb=input('boston').cases,s=input('schedule'),p=input('service-span-inputs')
const large=(a,b)=>100*b>=115*a || 100*a>=115*b
const controls={}
const boston=[]
for (const year of [2016,2017,2018,2022,2023,2024]){
 const rows=mb.flatMap(([route,y,a,b,shared])=>{
  if(year!==y||a[1]<100||b[1]<=0)return []
  const t=s[y].trips[route],u=s[y+1].trips[route]
  if(!t||!u)return []
  const overlap=shared/Math.max(a[3],b[3]),spanDiff=Math.abs(a[2]-b[2])
  const miss=Math.max(Math.abs(a[0]/t-1),Math.abs(b[0]/u-1))
  if(overlap<.85||spanDiff>3600||miss>.05000001)return []
  return [{route,y,t,u,reported:[a[0],b[0]],riders:a[1],actual:b[1],overlap,spanDiff,miss,span:a[2],dirs:a[4],collisions:a[6]+b[6],length:b[5]/a[5]}]
 })
 const steady=rows.filter(q=>q.actual>=100&&100*Math.abs(q.u-q.t)<5*q.t)
 const drift=med(steady.map(q=>q.actual/q.riders))
 controls[year]={eligible:rows.length,steady:steady.length,drift}
 for(const q of rows) if(large(q.t,q.u)) boston.push({...q,x:q.u/q.t,z:q.actual/q.riders/drift})
}
const prt=p.cases.map(([route,y,riders,actual,shared,a,b])=>{
 const count=arr=>sum(arr[3].map(([k,n])=>n))
 const t=count(a),u=count(b),drift=p.periods.find(x=>x.years===y).medianRidershipRatio
 const span=q=>q[0]-q[3][0][0]
 return {route,y,riders,actual,t,u,x:u/t,z:actual/riders/drift,overlap:shared/Math.max(a[2],b[2]),spanDiff:Math.abs(span(a)-span(b)),span:span(a),dirs:2}
})
// Illustrative varying response. Smooth across thresholds by integrating elasticity in log trips.
// Average spacing estimated from hours of service and directions. Kept constant span for this diagnostic.
function taper(q){
 const threshold=q.span*q.dirs/60
 const points=[0,threshold/60,threshold/30,threshold/15,Infinity]
 const powers=[.75,.65,.55,.40]
 const integral=t=>sum(powers.map((e,i)=>e*Math.log(Math.max(points[i],Math.min(t,points[i+1]))/Math.max(1,points[i]))))
 return Math.exp(integral(q.u)-integral(q.t))
}
const methods={flat:q=>1,half:q=>q.x**.5,v2:q=>q.x**.6,default:q=>q.x**exp,upper:q=>q.x**.75,proportional:q=>q.x,illustrative:q=>q.x**1.23,taper}
const elasticity=rows=>sum(rows.map(q=>Math.log(q.x)*Math.log(q.z)))/sum(rows.map(q=>Math.log(q.x)**2))
function score(rows,fn){
 const errors=rows.map(q=>fn(q)-q.z)
 return {median:pc(med(errors.map((e,i)=>Math.abs(e)/rows[i].z))),absPoints:pc(med(errors.map(Math.abs))),biasPoints:pc(med(errors)),wape:pc(sum(errors.map((e,i)=>Math.abs(e)*rows[i].riders))/sum(rows.map(q=>q.riders*q.z))),delta:pc(med(errors.map((e,i)=>e*Math.sign(rows[i].x-1))))}
}
function describe(rows){
 const unique=new Set(rows.map(q=>q.route))
 const omit=[...unique].map(r=>elasticity(rows.filter(q=>q.route!==r)))
 const leaveYear=[...new Set(rows.map(q=>q.y))].map(y=>elasticity(rows.filter(q=>q.y!==y)))
 const by=map=>Object.fromEntries(Object.entries(map).map(([name,fn])=>[name,score(rows,fn)]))
 return {n:rows.length,unique:unique.size,increases:rows.filter(q=>q.x>1).length,slope:round(elasticity(rows)),omitRoute:[Math.min(...omit),Math.max(...omit)],omitPeriod:[Math.min(...leaveYear),Math.max(...leaveYear)],direction:rows.filter(q=>(q.x-1)*(q.z-1)>0).length,diminishing:rows.filter(q=>(q.x-1)*(q.z/q.x-1)<0).length,minX:Math.min(...rows.map(q=>q.x)),maxX:Math.max(...rows.map(q=>q.x)),scores:by(methods)}
}
const subset=prt.filter(q=>q.spanDiff<=3600)
const samples={
 pittsburgh:prt,similarSpan:subset,similarStops:subset.filter(q=>q.overlap>=.85),
 boston,bostonStrict:boston.filter(q=>q.overlap>=.9&&q.spanDiff<=1800&&q.miss<=.02000001&&q.collisions===0&&Math.abs(q.length-1)<=.10),
 bostonDepartures:boston.map(q=>({...q,x:q.reported[1]/q.reported[0]})),
 bostonNoDrift:boston.map(q=>({...q,z:q.actual/q.riders})),
 bostonGains:boston.filter(q=>q.x>1),bostonCuts:boston.filter(q=>q.x<1),
 bostonPre:boston.filter(q=>q.y<2020),bostonPost:boston.filter(q=>q.y>=2020),
 prtGains:subset.filter(q=>q.x>1),prtCuts:subset.filter(q=>q.x<1)
}
const results=Object.fromEntries(Object.entries(samples).map(([k,rows])=>[k,describe(rows)]))
assert.equal(results.pittsburgh.slope.toFixed(2),'0.65')
assert.equal(results.similarSpan.slope.toFixed(2),'0.52')
// Isolate the ratio the V3 new-route formula would have implied, using one fixed 2026 market.
const peers=groups.find(g=>g.agency==='PRT').rows
const replay=subset.flatMap(q=>{
 const target=peers.find(r=>r.number===q.route)
 if(!target)return []
 const pool=peers.filter(r=>r.key!==target.key)
 const start=resize(target,q.t/target.trips),end=resize(target,q.u/target.trips)
 const ratio=current(end,pool).middle/current(start,pool).middle
 const linked=anchor(end,pool,q.t).middle/current(start,pool).middle
 assert(Math.abs(linked-q.x**exp)<1e-10)
 assert(Math.abs(changed(q.riders,start,end).middle/q.riders-linked)<1e-10)
 return [{...q,ratio,linked}]
})
const paired={n:replay.length,standalone:score(replay,q=>q.ratio),linked:score(replay,q=>q.linked),wins:replay.filter(q=>Math.abs(q.linked-q.z)<Math.abs(q.ratio-q.z)).length}
writeFileSync('changes-out.json',JSON.stringify({controls,results,paired,boston,prt,replay},null,2))
for(const [name,a] of Object.entries(results))console.log(name,a.n,a.increases,a.slope,Object.values(a.scores).map(k=>k.median).join(', '))
console.log(paired)
