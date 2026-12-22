// One in-flight job per worker; callers retain sequence numbers for assembly.
export function createWorkerPool({factory,size=1,staggerMs=3000,timeoutMs=240000,maxPending=32}){
 if(!Number.isInteger(size)||size<1||size>4)throw Error('Invalid worker count');
 const slots=Array.from({length:size},()=>({worker:null,job:null,timer:null,delay:null}));
 const queue=[];let seq=0,closed=false;
 function finish(slot,error,data){
  const job=slot.job;if(!job)return;
  clearTimeout(slot.timer);slot.job=null;
  if(error)job.reject(error);else job.resolve({index:job.index,pcm:new Blob(data.buffers)});
  pump();
 }
 function fail(slot,error){slot.worker?.terminate();slot.worker=null;finish(slot,error)}
 function pump(){
  if(closed)return;
  for(const slot of slots){
   if(!queue.length)break;if(slot.job||slot.delay!==null)continue;
   const job=queue.shift();slot.job=job;
   try{
    if(!slot.worker){
     const worker=factory();slot.worker=worker;
     worker.onmessage=({data})=>{if(slot.worker!==worker)return;if(data.status){slot.job?.status?.(data.status);return}if(data.id!==slot.job?.id)return;if(data.error)finish(slot,Error(data.error));else if(!data.buffers?.length)finish(slot,Error('Empty audio'));else finish(slot,null,data)};
     worker.onerror=()=>{if(slot.worker===worker)fail(slot,Error('Worker crashed'))};
    }
    slot.timer=setTimeout(()=>fail(slot,Error('Synthesis timeout')),timeoutMs);
    slot.worker.postMessage({id:job.id,text:job.text,voice:job.voice});
   }catch(e){fail(slot,e)}
  }
 }
 for(let i=1;i<size;i++){const slot=slots[i];slot.delay=setTimeout(()=>{slot.delay=null;pump()},i*staggerMs)}
 return {
  submit({index,text,voice,status}){
   if(closed||queue.length>=maxPending)return Promise.reject(Error('Worker queue unavailable'));
   return new Promise((resolve,reject)=>{queue.push({id:++seq,index,text,voice,status,resolve,reject});pump()});
  },
  close(){closed=true;for(const job of queue.splice(0))job.reject(Error('Pool closed'));for(const slot of slots){clearTimeout(slot.delay);slot.worker?.terminate();slot.worker=null;finish(slot,Error('Pool closed'))}}
 };
}
