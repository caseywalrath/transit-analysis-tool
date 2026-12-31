const {chromium}=require(require.resolve('@playwright/test',{paths:[process.argv[2]+'/v3']}))
const assert=require('node:assert/strict')
;(async()=>{
const b=await chromium.launch({headless:true})
try{
 const page=await b.newPage({viewport:{width:920,height:840}})
 page.on('pageerror', e=>{throw e})
 await page.goto(require('node:url').pathToFileURL(require('path').resolve('Speed-and-productivity.html')).href)
 await page.screenshot({path:'speed-screen.png',fullPage:true})
 const data=await page.evaluate(()=>[...document.querySelectorAll('option')].map(o=>o.value))
 assert.equal(data.length,12)
 assert.equal(await page.locator('#fleet').textContent(),'6')
 assert.equal(await page.locator('#served').textContent(),'271')
 assert.equal(await page.locator('#wait').textContent(),'12.9 min')
 const count=await page.evaluate(zones=>{
  let n=0
  for(const id of zones){
   const sel=document.querySelector('select')
   sel.value=id;sel.dispatchEvent(new Event('change'))
   for(const m of document.querySelectorAll('#mode button'))for(const p of document.querySelectorAll('#pool button'))for(const s of document.querySelectorAll('#speed button')){
    m.click();p.click();s.click()
    if(document.querySelectorAll('tr.on').length!==1||/undefined|NaN|Infinity/.test(document.body.innerText)||!document.querySelector('tr.on').innerText.includes(s.innerText))throw Error(id)
    if(m.dataset.val==='target'&&!document.querySelector('.ok'))throw Error(id)
    n++
   }
  }
  return n
 },data)
 assert.equal(count,192)
 await page.setViewportSize({width:360,height:790})
 await page.selectOption('#zone','highland')
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 console.log('PASS: 192 interactive scenarios and 360px width')
}finally{await b.close()}
})()
