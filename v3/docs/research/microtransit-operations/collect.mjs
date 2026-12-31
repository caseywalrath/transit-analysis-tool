import {readFileSync as read,writeFileSync as write} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
const [repo]=process.argv.splice(2)
let prior
const log=console.log
console.log=s=>{prior=JSON.parse(s).rows}
try{await import(pathToFileURL(resolve(repo,'v3/docs/research/microtransit-rates.mjs')).href)}finally{console.log=log}
const old=prior.filter(x=>x.main).map(({id,name,agency,state,observed,windows,sqMi,residents,jobs,alternative,acsYear,jobsYear,share})=>({id,name,agency,state,observed,windows,sqMi,residents,jobs,alternative,acsYear,jobsYear,priorShare:share}))
// Montgomery County reports completed bookings and passengers separately. Use Table 2-5's passenger totals over 120 weekdays.
for (let r of old.filter(x=>x.state==='md')){
 const [booked,persons]=r.id==='rockville'?[1187,1504]:[2808,3046]
 r.previousWeekday=r.observed
 r.bookings=booked
 r.observed=persons/120
}
const cars=JSON.parse(read('cars.json'))
const extra=[
 ['westside','Salt Lake City Westside',487,240,1455],
 ['davis','South Davis',229,360,1260],
 ['southvalley','Southern Salt Lake County',966,240,1455],
 ['tooele','Tooele',208,420,1140],
 ['watts','Watts / Compton',456,300,1380,133],
 ['lax','LAX / Inglewood',144,300,1260,47],
 ['elmonte','El Monte',161,360,1320,52],
 ['noho','North Hollywood / Burbank',153,360,1320,52],
 ['highland','Highland Park / Eagle Rock / Glendale',520,330,1320,154],
 ['pasadena','Pasadena / Altadena / Sierra Madre',540,330,1320,137],
 ['valley','Northwest San Fernando Valley',213,330,1320,45],
 ['ucla','UCLA / Westwood / VA',118,540,1260,33]
].map(([id,name,observed,from,to,serviceHours])=>({id,name,agency:serviceHours?'LA Metro':'UTA',state:serviceHours?'ca':'ut',observed,windows:[[from,to]],serviceHours,...JSON.parse(read(id+'-total.json')),acsYear:2024,jobsYear:2024}))
write('observations.json',JSON.stringify([...old,...extra].map(x=>({...x,homes:cars[x.id]})),null,2))
