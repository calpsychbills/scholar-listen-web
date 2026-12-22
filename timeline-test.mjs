import assert from 'node:assert/strict';
import {createTimeline} from './web/playback-timeline.js';
const starts=[];const ctx={state:'running',currentTime:0,destination:{},createBuffer(c,n,s){return {duration:n/s,getChannelData:()=>new Float32Array(n)}},createBufferSource(){return {playbackRate:{},connect(){},disconnect(){},start(t,o){starts.push([t,o])},stop(){}}}};
const t=createTimeline(ctx);const pcm=new Int16Array(24000);
const a=t.enqueue(0,pcm),b=t.enqueue(1,pcm);assert.equal(a.end,b.start);assert.equal(b.gap,0);
ctx.currentTime=.55;assert.equal(t.position().index,0);assert.ok(Math.abs(t.position().offset-.5)<1e-9);
t.reset();const c=t.enqueue(2,pcm,{rate:2,offset:.2});assert.ok(Math.abs(c.end-c.start-.4)<1e-9);t.close();assert.throws(()=>t.enqueue(3,pcm));
console.log('Timeline scheduling checks passed');
