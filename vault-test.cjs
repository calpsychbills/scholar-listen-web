const {chromium}=require('playwright');const assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true});try{
 const page=await browser.newPage();await page.goto('http://localhost:8080/scholar-listen-web/');
 const result=await page.evaluate(async()=>{const {createVault,audioKey}=await import('./audio-vault.js');const v=createVault('test-vault');const id={text:'Scientific sentence.',voice:'af_heart',model:'test'};const k=await audioKey(id);await v.put(k,new Blob([new Int16Array([1,-2,3])]));return {k,distinct:k!==await audioKey({...id,voice:'am_michael'})};});
 assert.ok(result.distinct);await page.reload();
 const samples=await page.evaluate(async k=>{const {createVault}=await import('./audio-vault.js');const v=createVault('test-vault');if(!await v.archive(k))throw Error('Archive failed');const pcm=await v.get(k);if(!await v.restore(k))throw Error('Restore failed');const a=Array.from(new Int16Array(await pcm.arrayBuffer()));await v.remove(k);if(await v.get(k)!==null)throw Error('Delete failed');return a;},result.k);
 assert.deepEqual(samples,[1,-2,3]);console.log('Persistent vault reload checks passed');
 page.setDefaultTimeout(9000)
 page.on('pageerror',e=>console.error(e))
 page.on('dialog',d=>d.accept())
 await page.evaluate(()=>{
  window.calls=0
  window.Worker=class{
   postMessage({id}){window.calls++;queueMicrotask(()=>this.onmessage({data:{id,buffers:[new Int16Array(3600).fill(123).buffer]}}))}
   terminate(){}
  }
 })
 assert.equal(await page.textContent('#prep'),'Prep')
 async function action(name,prefix){
  await page.click('[data-action="'+name+'"]')
  await page.waitForSelector('#vaultBusy',{state:'hidden'})
  assert.ok((await page.textContent('#note')).startsWith(prefix),await page.textContent('#note'))
 }
 await action('store','Stored')
 assert.equal(await page.inputValue('#engine'),'kokoro')
 assert.ok(await page.isChecked('#progressiveMode'))
 await page.click('#audioTools summary')
 const calls=await page.evaluate(()=>window.calls)
 assert.ok(calls>1)
 await action('archive','Archived')
 await action('store','Stored')
 assert.equal(await page.evaluate(()=>window.calls),calls)
 await action('restore','Restored')
 await page.click('#next')
 const pos=await page.inputValue('#seek')
 const chapters=await page.locator('#chapters button').allTextContents()
 await action('export','Ready')
 const download=page.waitForEvent('download')
 await page.click('#downloads a')
 const path=await (await download).path()
 await page.setInputFiles('#bookFile',path)
 await page.waitForSelector('#vaultBusy',{state:'hidden'})
 assert.match(await page.textContent('#note'),/Recording imported/)
 assert.equal(await page.inputValue('#seek'),pos)
 assert.deepEqual(await page.locator('#chapters button').allTextContents(),chapters)
 await page.click('#play')
 await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Finished reading'))
 assert.equal(await page.evaluate(()=>window.calls),calls)
 await action('delete','Progressive audio deleted')
 assert.deepEqual(await page.locator('#chapters button').allTextContents(),chapters)
 await page.locator('#list button').last().click()
 await action('store','Stored')
 assert.equal(await page.evaluate(()=>window.calls),calls)
 console.log('Store, archive, restore, transfer, playback and isolated deletion passed')
 await page.setViewportSize({width:390,height:844})
 for(const title of ['First paper on memory and attention','Second paper']){
  await page.click('#paste')
  await page.fill('#title',title)
  await page.fill('#text',title+' with unique text for narration.')
  await page.click('#save')
  await page.waitForFunction(t=>document.querySelector('#name').textContent===t,title)
 }
 await page.selectOption('#engine','device')
 const before=await page.evaluate(()=>window.calls)
 const prep=page.getByRole('button',{name:'Prep First paper on memory and attention',exact:true})
 await prep.click()
 await page.waitForSelector('#vaultBusy',{state:'hidden'})
 assert.equal(await page.textContent('#name'),'First paper on memory and attention')
 assert.match(await page.textContent('#note'),/^Stored/)
 const after=await page.evaluate(()=>window.calls)
 assert.ok(after>before)
 await prep.click()
 await page.waitForSelector('#vaultBusy',{state:'hidden'})
 assert.equal(await page.evaluate(()=>window.calls),after)
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 console.log('Library Prep selects the right title and reuses its audio')
 if(process.env.GITHUB_REF_NAME==='feature/audio-vault'&&process.env.GITHUB_EVENT_PATH&&
    JSON.parse(require('node:fs').readFileSync(process.env.GITHUB_EVENT_PATH,'utf8')).head_commit?.message?.includes('[voice-bench]'))
  await require('./voice-bench.cjs')(browser)
 await page.evaluate(async()=>{
  const {planFor,documentAudio}=await import('./document-audio.js')
  const {blockKey}=await import('./compiler.js')
  const id=crypto.randomUUID(),voice='af_bella'
  const spoken=['First.','Second.','Methods.','Third.','Fourth.','Fifth.','Sixth.']
  const opts={id,voice,spoken,sections:[{start:2}],breaks:[4]}
  const plan=await planFor(opts)
  if(plan.joins.join()!=='0,4')throw Error('Section or paragraph boundary crossed')
  const vault=documentAudio(id)
  await vault.put(await blockKey('First.',voice),new Blob([new Int16Array([1,2])]))
  if((await planFor(opts)).joins.join()!=='4')throw Error('Existing narration bypassed')
  await vault.clear()
 })
 console.log('Grouping boundaries and existing audio checks passed')
 await require('./paper-test.cjs')(browser)
 }finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
