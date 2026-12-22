// One synthesis worker continuously feeds a bounded queue. Each PCM block
// contains several passages, with sample-accurate offsets for the reading UI.
const bytesPerSecond=48000
export function rolling({player,start,count,rate,target,generate,play,position,status,finished,failed}){
 let next=start,block=null,buffered=0,busy=false,closed=false,started=false
 const ready=[]
 const valid=()=>!closed
 function available(){
  return buffered+(block?Math.max(0,block.duration-player.currentTime):0)
 }
 function describe(){
  if(!valid())return
  const seconds=Math.floor(available()/rate())
  if(block)status('Playing · '+seconds+'s buffered'+(next===count?' · Fully buffered':''))
  else status((started?'Refilling':'Buffering')+' · '+seconds+'s ready')
 }
 function advance(){
  if(!valid()||!block)return
  const elapsed=player.currentTime
  const entry=block.items.findLast(item=>elapsed>=item.offset)
  if(entry)position(entry.i)
  describe()
  fill()
 }
 function launch(handoff=false){
  if(!valid()||block||!ready.length)return
  const goal=target()*rate()
  // Play even a partial block at handoff instead of waiting in silence.
  if(!handoff&&buffered<goal&&next<count&&ready.length<32)return
  let duration=0
  const items=[]
  // Never split a passage at the boundary. Prefer longer blocks once warm.
  const limit=started?Math.max(30,goal):goal
  while(ready.length&&duration<limit){
   const item=ready.shift()
   items.push({...item,offset:duration})
   duration+=item.pcm.size/bytesPerSecond
  }
  buffered=Math.max(0,buffered-duration)
  block={items,duration}
  started=true
  position(items[0].i)
  player.ontimeupdate=advance
  player.onended=()=>{
   if(!valid()||!block)return
   const last=block.items.at(-1).i
   block=null
   if(last+1===count){finished();return}
   position(last+1)
   launch(true)
   describe()
   fill()
  }
  play(new Blob(items.map(x=>x.pcm)))
  describe()
 }
 async function fill(){
  if(!valid()||busy)return
  busy=true
  try{
   while(valid()&&next<count&&ready.length<64&&available()<Math.max(75,3*target())*rate()){
    const i=next
    const pcm=await generate(i,msg=>{if(valid()&&!block&&!ready.length)status(msg)})
    if(!valid())return
    if(!pcm.size)throw Error('Empty audio')
    next++;ready.push({i,pcm});buffered+=pcm.size/bytesPerSecond
    launch()
    describe()
   }
  }catch(error){if(valid())failed(error)}
  finally{busy=false}
 }
 return {
  start(){describe();fill()},
  update(){launch();advance();fill()},
  close(){closed=true;player.onended=null;player.ontimeupdate=null;ready.length=0;block=null}
 }
}