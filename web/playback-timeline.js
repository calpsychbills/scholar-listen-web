// Foreground Web Audio scheduler. Playback rate changes pitch; retain media
// player fallback when pitch preservation or background playback is required.
export function createTimeline(context,{lead=.05,onEnded=()=>{},onGap=()=>{},maxAhead=180}={}){
 let cursor=0,closed=false;const nodes=new Set();
 function enqueue(index,pcm,{rate=1,offset=0}={}){
  if(closed||context.state!=='running')throw Error('Audio context unavailable');
  if(!(pcm instanceof Int16Array)||!pcm.length||!Number.isFinite(rate)||rate<=0||!Number.isFinite(offset)||offset<0||offset>=pcm.length/24000)throw Error('Invalid timeline input');
  const now=context.currentTime;
  if(cursor-now>=maxAhead)throw Error('Timeline full');
  const start=cursor>now?cursor:now+lead;
  const gap=cursor>0?Math.max(0,start-cursor):0;
  const buffer=context.createBuffer(1,pcm.length,24000),channel=buffer.getChannelData(0);
  for(let i=0;i<pcm.length;i++)channel[i]=pcm[i]/32768;
  const source=context.createBufferSource();source.buffer=buffer;source.playbackRate.value=rate;source.connect(context.destination);
  const end=start+(buffer.duration-offset)/rate;
  const entry={source,index,start,end,offset,rate};
  source.onended=()=>{nodes.delete(entry);source.disconnect();if(!closed)onEnded(index)};
  try{source.start(start,offset)}catch(e){source.disconnect();throw e}
  nodes.add(entry);cursor=end;if(gap>0)onGap(gap);
  return {start,end,gap};
 }
 function reset(){for(const entry of nodes){entry.source.onended=null;try{entry.source.stop()}catch{}entry.source.disconnect()}nodes.clear();cursor=0}
 return {enqueue,reset,close(){closed=true;reset()},ahead(){return Math.max(0,cursor-context.currentTime)},position(){const now=context.currentTime;for(const e of nodes)if(now>=e.start&&now<e.end)return {index:e.index,offset:e.offset+(now-e.start)*e.rate};return null}};
}
