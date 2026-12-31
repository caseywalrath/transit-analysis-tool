import {methods,test,summary,med,groups,round} from './base.mjs'
import assert from 'node:assert/strict'
let results={}
for(const [name,fn] of Object.entries(methods)){
 const a=test(fn),l=test(fn,true)
 results[name]={all:summary(a),launch:summary(l),agencies:groups.map(g=>[g.agency,summary(a.filter(r=>r.agency===g.agency))]),byTrips:[a.filter(r=>r.trips<40),a.filter(r=>r.trips>=40&&r.trips<100),a.filter(r=>r.trips>=100)].map(summary),launches:l.map(r=>[r.agency,r.number,...[r.riders,r.middle,r.middle*2**.65,r.middle*r.doubling].map(Math.round)])}
 if(name==='current'){assert.equal(results[name].all.up,349);assert.equal(results[name].launch.factor2,12)}
 if(!['current','adjusted'].includes(name))assert(a.every(r=>Math.abs(r.doubling-2**.65)<1e-8))
}
import {writeFileSync} from 'node:fs'
writeFileSync('test-out.json',JSON.stringify(results,null,2))
for(let [k,v] of Object.entries(results))console.log(k,JSON.stringify([v.all,v.launch]))
