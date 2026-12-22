// One local synthesizer fills a PCM queue. The second player decodes the
// upcoming block while the first plays, keeping memory use bounded.
export function rolling({start,count,rate,target,generate,stage,play,position,status,finished,failed}){
 const ready=[]
 let next=start,active,standby,seconds=0,busy=false,closed=false,started=false,generated=0,elapsed=0,stalls=0
 const adaptive=()=>target()===120
 const ratio=()=>elapsed?generated/elapsed:0
 const goal=()=>Math.min(25,target())*rate()
 function remaining(){
  return active?Math.max(0,active.duration-active.audio.currentTime):0
 }
 function total(){return remaining()+(standby?.duration||0)+seconds}
 function describe(){
  if(closed)return
  const time=n=>Math.floor(n/rate())+'s'
  const metrics=elapsed?' · '+ratio().toFixed(2)+'× generation · '+stalls+' underruns':''
  if(active){
   const ahead=(standby?.duration||0)+seconds
   status('Playing · '+time(remaining())+' left in block · '+time(ahead)+' ahead'+(next===count?' · All ready':'')+metrics)
  }else status((started?'Refilling':'Buffering')+' · '+time(total())+' ready'+metrics)
 }
 function tick(){
  if(closed||!active)return
  const item=active.items.findLast(x=>x.offset<=active.audio.currentTime)
  if(item)position(item.i)
  pump()
 }
 function prepare(force){
  if(standby||!ready.length)return
  const threshold=goal()
  if(!force&&next<count&&seconds<threshold&&ready.length<32)return
  let duration=0
  const items=[]
  while(ready.length&&duration<threshold){
   const item=ready.shift()
   items.push({...item,offset:duration})
   duration+=item.pcm.size/48000
  }
  seconds=Math.max(0,seconds-duration)
  const audio=stage(new Blob(items.map(x=>x.pcm)),active?.audio)
  standby={duration,items,audio}
 }
 function handoff(){
  if(closed||!active)return
  const last=active.items.at(-1).i
  active.audio.onended=null
  active.audio.ontimeupdate=null
  active=null
  if(last+1===count){finished();return}
  position(last+1)
  if(!standby&&!ready.length)stalls++
  pump()
 }
 function pump(){
  if(closed)return
  // If the phone is falling behind, stage a partial block before the end.
  prepare(started&&remaining()<1.2*rate())
  const doubled=target()===50||adaptive()
  const reserve=adaptive()?Math.max(goal(),Math.min(120*rate(),ratio()<rate()?120*rate():50*rate())-goal()):goal()
  if(!active&&standby&&(started||!doubled||seconds>=reserve||next===count||ready.length>=64)){
   started=true;active=standby;standby=null
   position(active.items[0].i)
   active.audio.ontimeupdate=tick
   active.audio.onended=handoff
   play(active.audio)
   prepare(false)
  }
  describe()
  fill()
 }
 async function fill(){
  if(closed||busy)return
  busy=true
  try{
   while(!closed&&next<count&&ready.length<64&&total()<(adaptive()?150:75)*rate()){
    const i=next
    const began=performance.now()
    const pcm=await generate(i,msg=>{if(!closed&&!active&&!standby&&!ready.length)status(msg)})
    if(closed)return
    if(!pcm.size)throw Error('Empty audio')
    elapsed+=(performance.now()-began)/1000;generated+=pcm.size/48000
    next++;ready.push({i,pcm});seconds+=pcm.size/48000
    pump()
   }
  }catch(error){if(!closed)failed(error)}
  finally{busy=false}
 }
 return {
  start:pump,update:pump,
  close(){
   closed=true
   for(const b of [active,standby])if(b){b.audio.onended=null;b.audio.ontimeupdate=null}
   ready.length=0;active=null;standby=null
  }
 }
}