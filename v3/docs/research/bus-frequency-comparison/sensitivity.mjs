import {input,sum,round,pc,med} from './base.mjs'
import {writeFileSync} from 'node:fs'
const {boston,prt}=input('changes-out')
const pitt=prt.filter(q=>q.spanDiff<=3600)
let seed=926
const rnd=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
const fit=rows=>sum(rows.map(q=>Math.log(q.x)*Math.log(q.z)))/sum(rows.map(q=>Math.log(q.x)**2))
const err=(a,e)=>med(a.map(q=>Math.abs(q.x**e/q.z-1)))
function info(rows){
 const units=[...Map.groupBy(rows,r=>r.route).values()]
 const draws=Array.from({length:5000},()=>fit(units.flatMap(()=>units[Math.floor(rnd()*units.length)]))).filter(Number.isFinite).sort((a,b)=>a-b)
 return {n:rows.length,routes:units.length,slope:round(fit(rows)),interval:[round(draws[Math.floor(.025*draws.length)]),round(draws[Math.floor(.975*draws.length)])],productivityDownOnIncrease:rows.filter(q=>q.x>1&&q.z<q.x).length,increases:rows.filter(q=>q.x>1).length,errors:[.5,.6,.65,.75,1].map(e=>pc(err(rows,e)))}
}
const samples={boston,pitt,allPittsburgh:prt,noMajorBoston:boston.filter(q=>q.x<1.8),noMajorPitt:pitt.filter(q=>q.x<1.8),bostonNoCollisions:boston.filter(q=>!q.collisions),bostonLiteral:boston.filter(q=>Math.abs(q.x-1)>=.15-1e-8),pittLiteral:pitt.filter(q=>Math.abs(q.x-1)>=.15-1e-8)}
const result=Object.fromEntries(Object.entries(samples).map(([k,a])=>[k,info(a)]))
console.log(JSON.stringify(result))
writeFileSync('sensitivity-out.json',JSON.stringify(result,null,2))
