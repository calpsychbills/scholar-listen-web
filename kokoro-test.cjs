const {chromium}=require('playwright'),assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required']})
 try{
 const page=await browser.newPage({viewport:{width:390,height:844}})
 page.on('pageerror',e=>console.log('page error',e.message))
 page.on('console',m=>console.log(m.type(),m.text().slice(0,280)))
 page.on('requestfailed',r=>console.log('request failed',r.url().split('?')[0].slice(0,165)))
 const url=process.env.SCHOLAR_URL||'http://localhost:8080/scholar-listen-web/'
 await page.goto(url)
 await page.evaluate(async()=>{await navigator.serviceWorker.ready})
 await page.click('#paste')
 await page.fill('#title','Voice check')
 await page.fill('#text','The results are clear.')
 await page.click('#save')
 await page.waitForFunction(()=>document.querySelector('#name').textContent==='Voice check')
 await page.selectOption('#engine','kokoro')
 await page.evaluate(()=>document.getElementById('sample').value='The brain adapts to change.')
 const waitForAudio=async()=>{
 await page.waitForFunction(()=>document.querySelector('#kokoroPlayer').duration>0.2||document.querySelector('#note').textContent.includes('Could not'),null,{timeout:230000})
 assert(!(await page.textContent('#note')).includes('Could not'),await page.textContent('#note'))
 }
 await page.click('#listen')
 await waitForAudio()
 await page.waitForFunction(()=>document.querySelector('#kokoroPlayer').currentTime>0.08)
 console.log('Real Kokoro Heart playback advanced')
 await page.selectOption('#naturalVoice','am_michael')
 await page.click('#listen')
 await waitForAudio()
 await page.waitForFunction(()=>document.querySelector('#kokoroPlayer').currentTime>0.08)
 console.log('Real Kokoro Michael playback advanced')
 await page.selectOption('#naturalVoice','af_heart')
 await page.click('#paste')
 await page.fill('#title','Continuous reading')
 await page.fill('#text','We studied memory. The sample was small. The results were clear. More evidence is needed. The next step is replication. The study ends here.')
 await page.click('#save')
 await page.waitForFunction(()=>document.querySelector('#name').textContent==='Continuous reading')
 assert.equal(await page.inputValue('#bufferGoal'),'12')
 for(const goal of ['4','12']){
 await page.selectOption('#bufferGoal',goal)
 await page.evaluate(()=>{document.getElementById('status').textContent=''})
 await page.evaluate(()=>{
  window.watch?.disconnect()
  window.metrics={start:performance.now(),starts:[],ends:[],passages:[]}
  const decks=document.querySelectorAll('.speechDeck')
  if(!window.measuring){window.measuring=true;for(const audio of decks){
  audio.addEventListener('playing',()=>{if(audio.duration>0.2)metrics.starts.push(performance.now())})
  audio.addEventListener('ended',()=>{if(audio.duration>0.2)metrics.ends.push(performance.now())})
  }}
  window.watch=new MutationObserver(()=>metrics.passages.push(document.querySelector('#excerpt').textContent))
  window.watch.observe(document.querySelector('#excerpt'),{childList:true})
 })
 await page.click('#play')
 await page.waitForFunction(()=>document.querySelector('#status').textContent==='Finished reading.',null,{timeout:150000})
 const metrics=await page.evaluate(()=>window.metrics)
 const gaps=metrics.starts.slice(1).map((t,i)=>Math.round(t-metrics.ends[i]))
 console.log('Rolling audio metrics',JSON.stringify({goal,startupMs:Math.round(metrics.starts[0]-metrics.start),blocks:metrics.starts.length,gapsMs:gaps,passages:new Set(metrics.passages).size}))
 assert(metrics.starts.length>0&&metrics.starts.length<6)
 assert.equal(new Set(metrics.passages).size,6)
 assert(gaps.every(Number.isFinite))
 if(goal==='4'){
  await page.selectOption('#naturalVoice','af_bella')
  await page.selectOption('#naturalVoice','af_heart')
 }
 }
 await page.click('#play')
 await waitForAudio()
 await page.click('#play')
 await page.waitForTimeout(400)
 assert.equal(await page.textContent('#play'),'Play')
 await page.getByText('Voice check',{exact:true}).click()
 await page.click('#drive')
 await page.waitForFunction(()=>document.querySelector('#downloads a')||document.querySelector('#note').textContent.includes('Could not'),null,{timeout:120000})
 const stats=await page.evaluate(async()=>{
 const link=document.querySelector('#downloads a')
 if(!link)throw Error(document.querySelector('#note').textContent)
 const bytes=await (await fetch(link.href)).arrayBuffer()
 const pcm=new Int16Array(bytes,44)
 return [new TextDecoder().decode(bytes.slice(0,4)),pcm.length,pcm.some(x=>Math.abs(x)>100)]
 })
 assert(stats[0]==='RIFF'&&stats[1]>4800&&stats[2])
 console.log('Non-silent WAV verified',stats)
 // Isolate media handoff from device-dependent inference. Use real cached
 // Kokoro audio repeatedly to cross two full 25 s boundaries.
 const handoffs=await page.evaluate(async()=>{
  const {rolling}=await import('./rolling.js?v=16')
  const {wav}=await import('./natural.js?v=16')
  const clip=(await (await fetch(document.querySelector('#downloads a').href)).blob()).slice(44)
  const count=Math.ceil(65*48000/clip.size)
  const players=[new Audio(),new Audio()]
  const starts=[],ends=[],ready=[],order=[],staged=[]
  let generated=0
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('Long playback stalled')),110000)
   for(const a of players){
    a.preload='auto'
    a.addEventListener('playing',()=>starts.push(performance.now()))
    a.addEventListener('ended',()=>ends.push(performance.now()))
   }
   const r=rolling({start:0,count,target:()=>50,rate:()=>1,
    generate:async()=>{generated++;return clip},
    stage:(pcm,active)=>{
     const a=players.find(x=>x!==active)
     if(a.src)URL.revokeObjectURL(a.src)
     a.src=URL.createObjectURL(wav(pcm))
     staged.push(pcm.size/48000)
     return a
    },
    play:a=>{order.push(players.indexOf(a));ready.push(generated*clip.size/48000);a.play().catch(reject)},
    position:()=>{},status:()=>{},failed:reject,
    finished:()=>{clearTimeout(timer);r.close();resolve({order,ready,staged,gaps:starts.slice(1).map((v,i)=>Math.round(v-ends[i]))})}
   })
   r.start()
  })
 })
 console.log('Prepared 65 second double buffer',JSON.stringify(handoffs))
 assert.deepEqual(handoffs.order,[0,1,0])
 assert(handoffs.ready[0]>=50)
 assert(handoffs.gaps.every(v=>v>=0&&v<1000))
 await page.waitForFunction(()=>!!navigator.serviceWorker.controller)
 await page.context().setOffline(true)
 await page.reload()
 await page.getByText('Voice check',{exact:true}).click()
 assert.equal(await page.inputValue('#engine'),'kokoro')
 assert.equal(await page.inputValue('#bufferGoal'),'12')
 await page.click('#play')
 await waitForAudio()
 await page.waitForFunction(()=>document.querySelector('#kokoroPlayer').currentTime>0.08)
 console.log('Prepared reading plays offline after reload')
 await page.selectOption('#engine','device')
 assert(await page.isVisible('#voice'))
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})