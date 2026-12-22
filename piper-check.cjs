// Test-only browser inference. No Piper assets are distributed with the app.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {execFileSync:exec}=require('node:child_process')
module.exports=async(page,lines)=>{
 const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'voice-test-'))
 const opts={cwd,timeout:150000,stdio:['pipe','pipe','pipe']}
 try{
  exec('python3',['-m','venv','env'],opts)
  const py=path.join(cwd,'env/bin/python')
  exec(py,['-m','pip','install','--disable-pip-version-check','piper-tts==1.3.0'],opts)
  exec(py,[path.resolve('piper-check.py')],{...opts,input:JSON.stringify(lines)})
  const fixture=JSON.parse(fs.readFileSync(path.join(cwd,'input.json')))
  await page.route('**/test-piper.onnx',r=>r.fulfill({path:path.join(cwd,'en_US-lessac-low.onnx')}))
  await page.route('**/test-ort.js',r=>r.fulfill({path:path.resolve('node_modules/onnxruntime-web/dist/ort.all.min.js'),contentType:'text/javascript'}))
  await page.addScriptTag({url:'./test-ort.js'})
  const stats=await page.evaluate(async({ids,rate,size,seconds})=>{
   const runtime=window.ort
   runtime.env.wasm.numThreads=1;runtime.env.wasm.wasmPaths=new URL('./ort/',location.href).href
   const start=performance.now()
   const session=await runtime.InferenceSession.create('./test-piper.onnx',{executionProviders:['wasm']})
   const loaded=performance.now()
   const longs=(a,shape)=>new runtime.Tensor('int64',BigInt64Array.from(a,BigInt),shape)
   let samples=0,peak=0
   for(const arr of ids){
    const result=await session.run({input:longs(arr,[1,arr.length]),input_lengths:longs([arr.length],[1]),scales:new runtime.Tensor('float32',Float32Array.of(.667,1,.8),[3])})
    const data=result[session.outputNames[0]].data
    samples+=data.length
    for(const x of data)peak=Math.max(peak,Math.abs(x))
   }
   const wall=(performance.now()-start)/1000+seconds
   return {size,peak,blocks:ids.length,load:(loaded-start)/1000,wall,audio:samples/rate,ratio:samples/rate/wall}
  },fixture)
  console.log('BENCH Piper',JSON.stringify(stats))
 }catch(e){console.log('BENCH Piper unavailable',String(e.stderr||e.message).slice(-480).replaceAll('\n',' '))}
 finally{fs.rmSync(cwd,{recursive:true,force:true})}
}
