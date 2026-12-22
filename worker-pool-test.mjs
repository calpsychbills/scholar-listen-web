import assert from 'node:assert/strict';
import {createWorkerPool} from './web/worker-pool.js';
const workers=[];const pool=createWorkerPool({size:3,staggerMs:0,factory:()=>{const w={postMessage(m){this.m=m},terminate(){}};workers.push(w);return w}});
const jobs=[0,1,2].map(index=>pool.submit({index,text:'test',voice:'heart'}));
await new Promise(r=>setTimeout(r,10));assert.equal(workers.length,3);
for(const w of workers.slice().reverse())w.onmessage({data:{id:w.m.id,buffers:[new Int16Array([w.m.id]).buffer]}});
const result=await Promise.all(jobs);assert.deepEqual(result.map(x=>x.index),[0,1,2]);pool.close();
console.log('Worker pool ordering checks passed');
