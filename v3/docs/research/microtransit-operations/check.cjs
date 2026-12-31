const {chromium}=require(require.resolve('@playwright/test',{paths:[process.argv[2]+'/v3']}))
const assert=require('node:assert/strict')
;(async()=>{
const b=await chromium.launch({headless:true})
try{
 const page=await b.newPage({viewport:{width:920,height:840}})
 page.on('pageerror', e=>{throw e})
 await page.goto(require('node:url').pathToFileURL(require('path').resolve('Demand-and-fleet.html')).href)
 await page.screenshot({path:'preview.png',fullPage:true})
 const sets=require('./simulations.json')
 const t=id=>page.locator('#'+id).textContent()
 assert.equal(await t('missed'),'45 unserved')
 assert.equal(await t('wait'),'14.4 min')
 for(let [id,a] of Object.entries(sets)){
  await page.selectOption('#zone',id)
  assert.equal(Object.keys(a[1].fixed).length,Object.keys(a[3].fixed).length)
  for(let k of [1,2,3]){
   await page.click('[data-rate="'+k+'"]')
   const n=await t('demand')
   assert.equal(n,Math.round(a[k].count).toLocaleString('en-US'))
   await page.click('[data-mode="target"]')
   assert.equal(+(await t('fleet')),a[k].required)
   assert((await t('status')).includes('Both goals met.'))
   await page.click('[data-mode="fleet"]')
   await page.locator('#vehicles').press('Home')
   assert.equal(+(await t('fleet')),1)
   assert.equal(n,await t('demand'))
   assert(!/NaN|undefined|Infinity/.test(await page.locator('body').innerText()))
  }
 }
 await page.setViewportSize({width:360,height:790})
 await page.click('summary')
 await page.selectOption('#zone','highland')
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 console.log('PASS: 12 zones, 3 rates, fixed and target fleets, mobile width')
}finally{await b.close()}
})()
