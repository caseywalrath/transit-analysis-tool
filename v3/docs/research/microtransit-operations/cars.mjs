import {readFileSync as read,writeFileSync as write,existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
const root=pathToFileURL(resolve(process.argv[2])+'/v3/').href
const old=root+'docs/research/microtransit-rates-data/'
const json=p=>JSON.parse(read(p.startsWith('file:')?new URL(p):p))
const key=process.env.CENSUS_API_KEY
if (!key) throw new Error('Set CENSUS_API_KEY for an optional source refresh.')
const {blocksInside}=await import(root+'src/engines/people.ts')
const {VEHICLE_CELLS}=await import(root+'src/engines/demand.ts')
const cache=new Map()
async function cars(county,year){
 const name='vehicles-'+county+'-'+year+'.json'
 if(cache.has(name))return cache.get(name)
 if(!existsSync(name)){
  const params=new URLSearchParams({get:['B25044_001E',...VEHICLE_CELLS[0].map(x=>x+'E'),'B25044_004E','B25044_011E'].join(','),for:'block group:*',in:'state:'+county.slice(0,2)+' county:'+county.slice(2),key})
  const r=await fetch('https://api.census.gov/data/'+year+'/acs/acs5?'+params,{signal:AbortSignal.timeout(45000)})
  if(!r.ok)throw Error(String(r.status))
  const data=await r.json()
  if (!Array.isArray(data))throw Error('ACS error')
  write(name,JSON.stringify(data))
 }
 const rows=json(name).slice(1).map(([n,a,b,c,d,...geo])=>[geo.join(''),[+n,+a + +b,+c + +d]])
 const out=new Map(rows)
 cache.set(name,out)
 return out
}
const oldData=json(old+'sources.json').filter(r=>r.main)
const extras=json('new.geojson').features
const table={}
for(let item of [...oldData,...extras.map(f=>({id:f.id,acsYear:2024}))]){
 const {id,acsYear}=item
 const oldCase=oldData.includes(item)
 const g=(oldCase?json(old+'boundaries.geojson').features:extras).find(x=>x.id===id).geometry
 const parts=g.type==='Polygon'?[g.coordinates]:g.coordinates
 const prefix=(oldCase?process.argv[3]+'/':'')+id+'-'
 const pull=(name)=>{
  let result=[]
  for(let i=0;existsSync(prefix+name+'-'+i+'.json');i+=2000)result.push(...json(prefix+name+'-'+i+'.json').features.map(f=>f.attributes))
  return result
 }
 const selected=blocksInside(parts,pull('blocks').map(r=>({at:[+r.INTPTLON,+r.INTPTLAT],geoid:r.GEOID,homes:r.HU100})))
 const expected=(oldCase?json(old+'counts.json')[id]:json(id+'-total.json')).blocks
 if(selected.length!==expected)throw Error(id+' wrong selection '+selected.length+'/'+expected)
 const groups=new Map(pull('groups').map(g=>[g.GEOID,g]))
 const counts=new Map()
 for(let b of selected){const g=b.geoid.slice(0,12);counts.set(g,(counts.get(g)||0)+b.homes)}
 const totals=[0,0,0]
 for(let [g,n] of counts){
  if(!n)continue
  const one=(await cars(g.slice(0,5),acsYear)).get(g)
  const full=groups.get(g)
  let homes=full.HU100
  if(!homes){
    const id=g.slice(0,5), name='home-'+id+'.json'
    if(!existsSync(name)){
      const query=new URLSearchParams({where:"STATE='"+id.slice(0,2)+"' AND COUNTY='"+id.slice(2)+"'",outFields:'GEOID,HU100',returnGeometry:'false',f:'json',resultRecordCount:2000})
      let rows=[]
      for(;;){
        query.set('resultOffset',String(rows.length));query.set('orderByFields','GEOID')
        const pg=await (await fetch('https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Tracts_Blocks/MapServer/11/query?'+query)).json()
        if(!pg.features?.length)throw Error('bad group data for '+id)
        rows.push(...pg.features.map(f=>[f.attributes.GEOID,f.attributes.HU100]))
        if(!pg.exceededTransferLimit)break
      }
      write(name,JSON.stringify(Object.fromEntries(rows)))
    }
    homes=json(name)[g]
  }
  if(!one||!(homes>=n)||one.some(x=>!(x>=0)))throw Error(id+' '+g+' '+n+' / '+homes)
  for(let i=0;i<3;i++)totals[i]+=one[i]*n/homes
 }
 table[id]=totals
 console.log(id,totals.map(v=>v.toFixed(1)))
 write('cars.json',JSON.stringify(table,null,2))
}
