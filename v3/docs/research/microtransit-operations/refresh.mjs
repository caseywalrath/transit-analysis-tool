// Run in the study folder with a V3 checkout. Reuse the Part B public Census refresh functions verbatim except for the import paths and resource guard.
import {readFileSync as read, writeFileSync as write, existsSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
const root=pathToFileURL(resolve(process.argv[2])+'/v3/').href
const raw=new URL('docs/research/microtransit-rates.mjs',root)
const src=read(raw,'utf8')
const code=(src.slice(0,src.indexOf('const here'))+src.slice(src.indexOf('const tiger ='),src.indexOf('let counts'))).replaceAll('../../src/',root+'src/').replace('rows.length < 50000','rows.length < 100000')+
`\nconst cache=resolve('.')
const censusKey=process.env.CENSUS_API_KEY
if (!censusKey) throw new Error('Set CENSUS_API_KEY for an optional source refresh.')
export {count}
`
write('_engine.mjs',code)
const {count}=await import('./_engine.mjs')
let list=JSON.parse(read('new.geojson')).features.filter(f=>process.argv.length===3||process.argv.slice(3).includes(f.properties.state))
for (let f of list) {
 const out=f.id+'-total.json'
 if (existsSync(out)) continue
 try{
 const result=await count({id:f.id,acsYear:2024,jobsYear:2024,...f.properties},f)
 console.log(f.id,result)
 write(out,JSON.stringify(result))
 }catch(e){console.log(f.id,e.message.slice(0,100))}
}
