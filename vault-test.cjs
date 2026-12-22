const {chromium}=require('playwright');const assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true});try{
 const page=await browser.newPage();await page.goto('http://localhost:8080/scholar-listen-web/');
 const result=await page.evaluate(async()=>{const {createVault,audioKey}=await import('./audio-vault.js');const v=createVault('test-vault');const id={text:'Scientific sentence.',voice:'af_heart',model:'test'};const k=await audioKey(id);await v.put(k,new Blob([new Int16Array([1,-2,3])]));return {k,distinct:k!==await audioKey({...id,voice:'am_michael'})};});
 assert.ok(result.distinct);await page.reload();
 const samples=await page.evaluate(async k=>{const {createVault}=await import('./audio-vault.js');const v=createVault('test-vault');if(!await v.archive(k))throw Error('Archive failed');const pcm=await v.get(k);if(!await v.restore(k))throw Error('Restore failed');const a=Array.from(new Int16Array(await pcm.arrayBuffer()));await v.remove(k);if(await v.get(k)!==null)throw Error('Delete failed');return a;},result.k);
 assert.deepEqual(samples,[1,-2,3]);console.log('Persistent vault reload checks passed');
 }finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
