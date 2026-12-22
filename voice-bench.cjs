// Run on the built local site with node voice-bench.cjs, or tag a test push [voice-bench].
const os=require('node:os')
async function benchmark(browser){
 const page=await browser.newPage({serviceWorkers:'block'})
 try{
 await page.goto('http://localhost:8080/scholar-listen-web/')
 page.on('console',m=>{if(m.text().startsWith('BENCH'))console.log(m.text())})
 console.log('BENCH host',os.cpus()[0].model,os.availableParallelism(),browser.version())
 await page.evaluate(async()=>{
  const {createCompiler}=await import('./compiler.js')
  const {documentAudio}=await import('./document-audio.js')
  const {createWorkerPool}=await import('./worker-pool.js')
  const voice='af_bella'
  const lines=[
   'The study examined how listeners remember unfamiliar sounds.',
   'Participants listened to a sequence of short recordings and identified changes in the rhythm of each example.',
   'Half of the group then rested in silence.',
   'The other participants completed a visual search task before returning to the same room for a recognition test.',
   'We measured both response time and accuracy.',
   'Errors were more frequent when a new sound shared its rhythm with one of the original recordings.',
   'The difference varied across listeners.',
   'A second experiment could help separate the effects of task switching from those of memory consolidation.'
  ]
  const pairs=lines.flatMap((s,i)=>i%2?[]:[s+' '+lines[i+1]])
  const now=()=>performance.now()/1000
  const log=(name,obj)=>console.log('BENCH '+name+' '+JSON.stringify(obj,(k,v)=>typeof v==='number'?+v.toFixed(3):v))
  log('device',{cores:navigator.hardwareConcurrency,webgpu:!!navigator.gpu,voice,words:lines.join(' ').split(' ').length})
  const factory=()=>new Worker('./kokoro-worker.js?v=16',{type:'module'})
  const cold=now(),warm=createWorkerPool({factory})
  try{await warm.submit({index:0,text:'Audio preparation begins.',voice})}finally{warm.close()}
  log('cold',{downloadAndFirst:now()-cold})
  async function run(workers,segments,continuous=false){
   const vault=documentAudio(crypto.randomUUID(),()=>true)
   const start=now(),events=[],finished=[]
   let writes=0,packedSeconds=0,created=0
   const put=async(key,pcm)=>{
    const t=now()
    await vault.put(key,pcm)
    packedSeconds+=now()-t;writes++
   }
   const make=()=>{created++;return factory()}
   function accept(index,pcm){
    const audio=pcm.size/48000
    if(!audio)throw Error('Empty audio')
    events.push({index,at:now()-start,audio})
   }
   if(!continuous){
    const compiler=createCompiler({workers,factory:make,vault:{get:vault.get,put},onStorageError:e=>{throw e}})
    try{await compiler.compile(segments,{voice,onBlock:({index,pcm,cached})=>{
     if(cached)throw Error('Unexpected hit')
     accept(index,pcm)
    }})}finally{compiler.close()}
   }else{
    const pool=createWorkerPool({factory:make,size:workers})
    const {blockKey}=await import('./compiler.js')
    const {analyzePCM}=await import('./acoustics.js')
    let cursor=0
    try{
     await Promise.all(segments.map(async(text,index)=>{
      const key=await blockKey(text,voice)
      if(await vault.get(key))throw Error('Unexpected hit')
      const {pcm}=await pool.submit({index,text,voice})
      await put(key,pcm)
      analyzePCM(new Int16Array(await pcm.arrayBuffer()))
      finished[index]=pcm
      while(finished[cursor]){accept(cursor,finished[cursor]);cursor++}
     }))
    }finally{pool.close()}
   }
   const wall=now()-start
   let audio=0,minStart=0
   for(const e of events){minStart=Math.max(minStart,e.at-audio);audio+=e.audio}
   if(writes!==segments.length||events.length!==segments.length)throw Error('Missing audio')
   log('trial',{workers,created,continuous,blocks:segments.length,wall,audio,ratio:audio/wall,first:events[0].at,minStart,packedSeconds,events})
   const t=now()
   const replay=createCompiler({vault,workers:1,factory(){throw Error('Unexpected synthesis')}})
   try{await replay.compile(segments,{voice})}finally{replay.close()}
   log('replay',{seconds:now()-t})
   await vault.clear()
  }
  for(const n of [1,2,3])await run(n,lines)
  await run(2,pairs)
  await run(2,lines,true)
  await run(2,lines)
 })
 }finally{await page.close()}
}
module.exports=benchmark
if(require.main===module)(async()=>{
 const browser=await require('playwright').chromium.launch()
 try{await benchmark(browser)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
