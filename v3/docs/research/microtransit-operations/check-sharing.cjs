const {chromium}=require(require.resolve('@playwright/test',{paths:[process.argv[2]+'/v3']}))
const assert=require('node:assert/strict')
;(async()=>{
const b=await chromium.launch({headless:true})
try{
 const page=await b.newPage({viewport:{width:920,height:840}})
 page.on('pageerror', e=>{throw e})
 await page.goto(require('node:url').pathToFileURL(require('path').resolve('Shared-rides.html')).href)
 await page.screenshot({path:'sharing-screen.png',fullPage:true})
 assert.equal(await page.locator('#fleet').textContent(),'17')
 for(const width of [920,360]){
  await page.setViewportSize({width,height:840})
  const n=await page.evaluate(()=>{
   let count=0
   const z=document.getElementById('zone'),s=document.getElementById('scenario')
   for(const opt of z.options){
    z.value=opt.value;z.dispatchEvent(new Event('change'))
    for(const choice of s.options){
     s.value=choice.value;s.dispatchEvent(new Event('change'))
     for(const b of document.querySelectorAll('button')){
      b.click()
      const values=document.querySelectorAll('tr.on td')
      if(values.length!==5||values[0].textContent!==b.textContent||values[1].textContent!==document.getElementById('fleet').textContent||document.documentElement.scrollWidth>innerWidth || /NaN|undefined|Infinity/.test(document.body.innerText))throw Error([opt.value,choice.value,b.textContent].join(' '))
      count++
     }
    }
   }
   return count
  })
  assert.equal(n,228)
 }
 console.log('PASS: 228 choices at 920px and 360px')
}finally{await b.close()}
})()
