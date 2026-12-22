// An original simulated study for the release test. No recorded clips or mock workers.
const assert=require('node:assert/strict')
module.exports=async browser=>{
 const page=await browser.newPage({viewport:{width:390,height:844}})
 await page.setContent(`<style>body{font:16px/1.5 serif;margin:48px}h2{font-size:22px}section{break-before:page}</style>
 <h2>Abstract</h2>
 <p>How does a brief period of quiet rest influence memory for unfamiliar sounds? This simulated experiment compares recognition after silence with recognition after a visual task. The example illustrates how the timing of a distraction can change the interpretation of an apparent memory advantage.</p>
 <h2>Introduction</h2>
 <p>A sound can seem familiar long after its source has been forgotten. One explanation is that people retain a general impression of the sound without remembering details of its acoustic structure. Another possibility is that they remember when they first heard it. To distinguish these accounts, we varied the similarity between new sounds and the original recordings.</p>
 <h2>Methods</h2>
 <p>Participants listened through headphones in a quiet room. Each recording lasted two seconds. A computer assigned the order of the recordings separately for each listener. Half of the listeners rested before the recognition test. The other half searched a screen for pairs of matching shapes. Both groups completed the test after the same interval.</p>
 <section><h2>Results</h2>
 <p>In the simulated data, listeners in both groups recognized most of the original recordings. Errors were more common when a new sound shared a rhythm with an earlier example. The difference between the two groups was small for distinct sounds and larger for similar sounds. Several listeners described using a verbal label to remember a particular rhythm.</p>
 <h2>Discussion</h2>
 <p>The apparent advantage of rest could reflect a difference in attention during the test. Listeners who had just completed the visual task might have needed more time to switch back to listening. A second experiment could introduce a short practice period before testing either group. This would help separate the effects of task switching from the effects of memory consolidation.</p>
 <h2>Conclusion</h2>
 <p>The comparison highlights the importance of choosing an appropriate control condition. A useful follow up would measure attention independently and report uncertainty around each estimate. These illustrative observations come from a fictional study and are intended only for testing a scientific reading application.</p></section>`)
 const buffer=await page.pdf({format:'Letter'})
 await page.goto('http://localhost:8080/scholar-listen-web/')
 await page.evaluate(async()=>{await navigator.serviceWorker.ready})
 await page.setInputFiles('#files',{name:'Memory study.pdf',mimeType:'application/pdf',buffer})
 await page.waitForFunction(()=>document.querySelector('#name').textContent==='Memory study')
 const chapters=await page.locator('#chapters button').allTextContents()
 console.log('Real PDF chapters',JSON.stringify(chapters))
 assert.ok(chapters.length>=6)
 await page.selectOption('#engine','kokoro')
 await page.click('#prepSettings summary')
 await page.selectOption('#workerLimit','2')
 await page.evaluate(()=>{
  window.inFlight=window.peakJobs=0
  const Native=window.Worker
  window.Worker=class extends Native {
   constructor(...args){
    super(...args)
    this.addEventListener('message',({data})=>{if(data.buffers||data.error)window.inFlight--})
   }
   postMessage(...args){
    window.peakJobs=Math.max(window.peakJobs,++window.inFlight)
    super.postMessage(...args)
   }
  }
 })
 const start=Date.now()
 await page.check('#autoPaper')
 assert.ok(await page.isChecked('#progressiveMode'))
 assert.ok(await page.isHidden('#bufferGoal'))
 await page.waitForFunction(()=>/Whole paper ready|interrupted|Storage full/.test(document.querySelector('#paperState').textContent),null,{timeout:900000})
 const state=await page.textContent('#paperState')
 console.log('Real PDF auto',state,(Date.now()-start)/1000)
 assert.match(state,/Whole paper ready/)
 const peak=await page.evaluate(()=>window.peakJobs)
 console.log('Concurrent Kokoro jobs',peak)
 assert.equal(peak,2)
 const packed=await page.evaluate(async()=>{
  const db=await new Promise((resolve,reject)=>{
   const r=indexedDB.open('scholarlisten-vault-1')
   r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)
  })
  const rows=await new Promise((resolve,reject)=>{
   const r=db.transaction('pcm').objectStore('pcm').getAll()
   r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)
  })
  db.close()
  return rows.length>0&&rows.every(r=>r.archive&&!r.pcm)
 })
 assert.ok(packed)
 await page.click('#closePaper')
 assert.equal(await page.textContent('#name'),'How historians read evidence')
 await page.context().setOffline(true)
 await page.reload()
 await page.getByText('Memory study',{exact:true}).first().click()
 await page.waitForFunction(()=>document.querySelector('#name').textContent==='Memory study')
 assert.equal(await page.inputValue('#engine'),'kokoro')
 assert.ok(await page.isChecked('#progressiveMode'))
 assert.ok(await page.isChecked('#autoPaper'))
 assert.equal(await page.inputValue('#workerLimit'),'2')
 await page.waitForFunction(()=>document.querySelector('#paperState').textContent.includes('Whole paper ready'))
 await page.evaluate(()=>{
  window.audioStats={count:0,duration:0,maxGap:0,last:0,peak:0,workers:0}
  window.Worker=class{constructor(){audioStats.workers++;throw Error('Unexpected offline synthesis')}}
  const original=AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start=function(when,...rest){
   const s=window.audioStats
   if(s.count)s.maxGap=Math.max(s.maxGap,when-s.last)
   s.last=when+this.buffer.duration/this.playbackRate.value
   s.duration+=this.buffer.duration;s.count++
   for(const x of this.buffer.getChannelData(0))s.peak=Math.max(s.peak,Math.abs(x))
   return original.call(this,when,...rest)
  }
 })
 await page.click('#play')
 await page.waitForFunction(()=>document.querySelector('#status').textContent==='Finished reading.'||document.querySelector('#note').textContent.includes('failed'),null,{timeout:360000})
 const stats=await page.evaluate(()=>window.audioStats)
 console.log('Real PDF archived offline playback',JSON.stringify(stats))
 assert.equal(await page.textContent('#status'),'Finished reading.',await page.textContent('#note'))
 assert.equal(stats.workers,0)
 assert.ok(stats.count>=6&&stats.duration>75&&stats.peak>.01&&stats.maxGap<.05)
 await page.close()
}
