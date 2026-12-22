import assert from 'node:assert/strict';
import {createSession} from './web/progressive-session.js';
const starts=[];const context={state:'running',currentTime:0,destination:{},createBuffer(c,n,s){return {duration:n/s,getChannelData:()=>new Float32Array(n)}},createBufferSource(){return {playbackRate:{},connect(){},disconnect(){},start(t){starts.push(t)},stop(){}}}};
const map=new Map();const vault={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v)};
const factory=()=>({postMessage(m){queueMicrotask(()=>this.onmessage({data:{id:m.id,buffers:[new Int16Array(24000).buffer]}}))},terminate(){}});
const s=createSession({context,segments:['one','two'],voice:'af_heart',compilerOptions:{vault,factory}});
try{await s.start();assert.equal(starts.length,1);await new Promise(r=>setTimeout(r,350));assert.equal(starts.length,2);assert.ok(Math.abs(starts[1]-starts[0]-1)<1e-9)}finally{s.close()}
console.log('Progressive session scheduling checks passed');
