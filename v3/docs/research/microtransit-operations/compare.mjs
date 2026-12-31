import {readFileSync as read,writeFileSync as write} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
const root=pathToFileURL(resolve(process.argv[2])+'/v3/src/').href
const {tripsOn,USUAL_ZONE_DEMAND:d}=await import(root+'engines/microtransit.ts')
const {peopleIn}=await import(root+'data/microtransit.ts')
const raw=JSON.parse(read('observations.json'))
const dart=JSON.parse(read('weekend.json'))
const sum=a=>a.reduce((s,v)=>s+v,0), avg=a=>sum(a)/a.length
const q=(a,f=.5)=>{a=[...a].sort((x,y)=>x-y);let i=(a.length-1)*f;return a[Math.floor(i)]*(1-i%1)+a[Math.ceil(i)]*(i%1)}
const quart=a=>[.25,.5,.75].map(p=>q(a,p))
const groups=(a,f=r=>r.agency)=>Object.values(Object.groupBy(a,f))
const stats=(a)=>({n:a.length,quart:quart(a),bins:[a.filter(x=>x<1).length,a.filter(x=>x>=1&&x<=3).length,a.filter(x=>x>3).length]})
const scale=(windows)=>Math.min(1,sum(windows.map(([from,to])=>tripsOn(1000,1,'weekday',{from,to},d))))
const data=raw.map(r=>{
 const m=peopleIn([r]),share=scale(r.windows),zero=r.homes[1]/r.homes[0],expo=share*m/1000,y=r.observed,rate=y/expo
 if(r.priorShare)assert(Math.abs(r.priorShare-share)<1e-7)
 return {...r,m,share,zero,expo,rate,y,typical:expo*2,servedIfTypical:y/(2*expo),density:m/r.sqMi}
})
const agencies=groups(data), subset=(...states)=>data.filter(x=>states.includes(x.state))
assert.equal(new Set(data.map(r=>r.id)).size,19)
assert.equal(agencies.length,8)
assert.equal(sum(subset('ca').map(x=>x.y)),2305)
assert.equal(sum(subset('ut').map(x=>x.y)),1890)
assert.deepEqual(d.per1000,[1,2,3])
function summaries(a){return stats(a.map(x=>x.rate))}
const omit=agencies.map(g=>[g[0].agency,summaries(data.filter(r=>!g.includes(r)))])
const totals={
 pooled:summaries(data),original:stats(data.slice(0,7).map(r=>(r.previousWeekday??r.y)/r.expo)),updated:summaries(data.slice(0,7)),noMD:summaries(data.filter(r=>r.state!=='md')),noVA:summaries(data.filter(r=>r.state!=='va')),additional:summaries(data.slice(7)),agencyMedians:stats(agencies.map(g=>q(g.map(x=>x.rate)))),
 losAngeles:summaries(subset('ca')),utah:summaries(subset('ut')),noProxies:summaries(data.slice(2)),
 annualAlternative:stats(data.map(r=>r.alternative??r.rate)),noSpan:stats(data.map(r=>1000*r.y/r.m)),omit,
 uclaEarly:scale([[435,1260]]),aboveTypical:data.filter(r=>r.rate>2).length,
 neededUnserved:data.filter(r=>r.rate<1).length,
 unserved75:data.filter(r=>r.rate<.5).length,
 la:{observed:sum(subset('ca').map(x=>x.y)),typical:sum(subset('ca').map(x=>x.typical)),hours:sum(subset('ca').map(x=>x.serviceHours))},
 ut:{observed:sum(subset('ut').map(x=>x.y)),typical:sum(subset('ut').map(x=>x.typical))},
 sensitivity:[1,.95,.85,.7,.5].map(f=>[f,stats(data.map(r=>r.rate/f)),stats(agencies.map(g=>q(g.map(r=>r.rate/f))))])
}
function score(rows,predictions){
 const ratios=rows.map((r,i)=>predictions[i]/r.y)
 assert(ratios.every(x=>isFinite(x)&&x>0))
 const factors=ratios.map(x=>Math.max(x,1/x))
 const byAgency=groups(rows.map((r,i)=>({agency:r.agency,loss:Math.log(factors[i])})))
 return {n:rows.length,medianFactor:q(factors),agencyFactor:Math.exp(avg(byAgency.map(g=>avg(g.map(x=>x.loss))))),underHalf:ratios.filter(x=>x<.5).length,overTwice:ratios.filter(x=>x>2).length,in2:factors.filter(x=>x<=2).length,medianSigned:q(ratios)-1,weightedAbs:sum(rows.map((r,i)=>Math.abs(predictions[i]-r.y)))/sum(rows.map(r=>r.y)),medianAbs:q(ratios.map(x=>Math.abs(x-1)))}
}
const fixed=Object.fromEntries([1,1.5,2,2.5,3].map(k=>[k,score(data,data.map(r=>r.expo*k))]))
// Fit the median agency-specific log-rate, then take the median across training agencies.
function peer(scale){
 return (train,r)=>scale(r)*Math.exp(q(groups(train).map(g=>q(g.map(x=>Math.log(x.y/scale(x)))))))
}
// Regress log completed rides per unit of exposure on one attribute. Each operator has equal weight.
function fit(attr){
 return (train,r)=>{
  const pairs=groups(train).flatMap(g=>g.map(x=>[attr(x),Math.log(x.rate),1/g.length]))
  const mean=j=>sum(pairs.map(a=>a[j]*a[2]))/sum(pairs.map(a=>a[2]))
  const mx=mean(0),my=mean(1)
  const slope=sum(pairs.map(([x,y,w])=>w*(x-mx)*(y-my)))/sum(pairs.map(([x,y,w])=>w*(x-mx)**2))
  return r.expo*Math.exp(my+slope*(attr(r)-mx))
 }
}
const models={
 byZone:(tr,r)=>q(tr.map(x=>x.rate))*r.expo,
 equal:peer(x=>x.expo),halfJob:peer(x=>x.share*(x.residents+.5*x.jobs)),doubleJob:peer(x=>x.share*(x.residents+2*x.jobs)),noJobs:peer(x=>x.share*x.residents),
 market:fit(x=>Math.log(x.m)),density:fit(x=>Math.log(x.density)),vehicle:fit(x=>x.zero),jobShare:fit(x=>x.jobs/x.m),
}
models.constant=(tr,r)=>r.expo*Math.exp(avg(groups(tr).map(g=>avg(g.map(x=>Math.log(x.rate))))))
const run=(rows,key='agency')=>Object.fromEntries(Object.entries(models).map(([name,fn])=>{
 const predictions=rows.map(r=>fn(rows.filter(x=>x[key]!==r[key]),r))
 return [name,{...score(rows,predictions),predictions}]
}))
const validation=run(data)
const checks={state:run(data,'state'),noLA:run(data.filter(r=>r.state!=='ca')),noProxies:run(data.slice(2)),noUtah:run(data.filter(r=>r.state!=='ut'))}
const local=data.filter(r=>agencies.find(g=>g.includes(r)).length>1)
const localTrial={typical:score(local,local.map(x=>x.typical)),sibling:score(local,local.map(r=>q(local.filter(x=>x!==r&&x.agency===r.agency).map(x=>x.rate))*r.expo))}
const weekend={}
for(const [group,lines] of Object.entries({all:Object.values(dart),inZone:Object.entries(dart).filter(([k])=>!k.includes('Zone to Zone')).map(([k,v])=>v)})){
 weekend[group]=[1,2].map(i=>({n:lines.length,median:q(lines.map(a=>a[i]/a[0])),weighted:sum(lines.map(a=>a[i]))/sum(lines.map(a=>a[0])),higher:lines.filter(a=>a[i]/a[0]>(i===1?d.saturday:d.sunday)).length}))
}
assert.equal(weekend.inZone[0].n,29)
const csv=['zone,agency,residents,jobs,sq_miles,zero_car_household_share,day_share,weekday_passengers,passengers_per_1000,low_requests,typical_requests,high_requests,passengers_divided_by_typical',
...data.map(r=>[JSON.stringify(r.name),JSON.stringify(r.agency),...[r.residents,r.jobs,r.sqMi,r.zero,r.share,r.y,r.rate,r.expo,r.typical,3*r.expo,r.servedIfTypical].map(x=>x.toFixed(5))].join(','))]
write('zones.csv',csv.join('\n')+'\n')
write('results.json',JSON.stringify({data,totals,fixed,validation,checks,localTrial,weekend},null,2))
const short=(_,x)=>typeof x==='number'?+x.toFixed(3):x
console.log(JSON.stringify(totals,short))
for(const [key,values] of Object.entries({fixed,validation,...checks,localTrial}))console.log(key,JSON.stringify(Object.fromEntries(Object.entries(values).map(([k,a])=>[k,[a.medianFactor,a.agencyFactor,a.in2,a.weightedAbs]])),short))
console.log(JSON.stringify(weekend,short))
for (let r of data)console.log(r.id, ...[r.share,r.rate,r.typical,r.y,r.zero*100,r.servedIfTypical].map(x=>x.toFixed(3)))
