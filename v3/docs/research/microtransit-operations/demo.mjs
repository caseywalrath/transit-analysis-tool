import {readFileSync as read,writeFileSync as write} from 'node:fs'
const d=JSON.parse(read('results.json')).data, sim=JSON.parse(read('simulations.json'))
const data=d.filter(x=>sim[x.id]).map(({id,name,agency,windows,residents,jobs,share,y})=>({id,name,agency,windows,residents,jobs,share,y,s:sim[id]}))
write('Demand-and-fleet.html',read('template.html','utf8').replace('/*INPUT*/',JSON.stringify(data)))
