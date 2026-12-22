// Policy only: worker count changes are recommendations at safe job boundaries.
// Throughput must be measured as newly synthesized seconds per wall-clock second.
export function createResourceController({maxWorkers=3,maxBytes=32*1024*1024,cooldownMs=60000,clock=()=>performance.now()}={}){
 let workers=1,lastChange=clock(),baseline=null,trial=false,failures=0;
 const ceiling=Math.max(1,Math.min(4,Math.floor(maxWorkers)));
 function decide({bufferSeconds,rate=1,queuedBytes=0,throughput=null,measurementSeconds=0,workerFailure=false,quotaFailure=false,missingNext=false,underrun=false}){
  const now=clock(),wall=bufferSeconds/Math.max(.1,rate),pressure=queuedBytes>=maxBytes;
  if(workerFailure)failures++;
  const change=n=>{workers=n;lastChange=now};
  if(workerFailure||pressure){if(workers>1)change(workers-1);trial=false;baseline=null}
  else if(now-lastChange>=cooldownMs&&measurementSeconds>=20&&Number.isFinite(throughput)){
   if(trial){
    if(throughput<baseline*1.1){change(Math.max(1,workers-1));failures++}
    trial=false;baseline=null;lastChange=now;
   }else if(wall<120&&throughput<rate*1.25&&workers<ceiling&&failures<2){
    baseline=throughput;trial=true;change(workers+1);
   }
  }
  return {workers,decode:wall<120&&!pressure,prioritizeNext:missingNext,
   synthesize:!pressure&&!quotaFailure&&(missingNext||wall<300),
   compress:!pressure&&!quotaFailure&&!underrun&&wall>=180,
   pauseStorage:quotaFailure,trial,bufferWallSeconds:wall};
 }
 return {decide};
}
