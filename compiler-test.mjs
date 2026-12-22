import assert from 'node:assert/strict';
import {createCompiler} from './web/compiler.js';
const map=new Map();let generated=0;
const vault={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v)};
const factory=()=>({postMessage(m){generated++;setTimeout(()=>this.onmessage({data:{id:m.id,buffers:[new Int16Array([100,200]).buffer]}}),0)},terminate(){}});
const c=createCompiler({vault,factory});const order=[];
await c.compile(['one','two'],{voice:'af_heart',onBlock:b=>order.push(b.index)});
assert.deepEqual(order,[0,1]);assert.equal(generated,2);
await c.compile(['one','two'],{voice:'af_heart',onBlock:b=>assert.equal(b.cached,true)});
assert.equal(generated,2);c.close();
console.log('Compiler checkpoint and cache reuse checks passed');

const sequence=[]
const pool=createCompiler({workers:2,staggerMs:0,vault:{get:async()=>null,put:async()=>{}},
 factory:()=>({postMessage(m){
  sequence.push('start'+m.text)
  setTimeout(()=>{sequence.push('end'+m.text);this.onmessage({data:{id:m.id,buffers:[new Int16Array([123]).buffer]}})},m.text==='slow'?160:5)
 },terminate(){}})})
const output=[]
try{
 await pool.compile(['start','slow','third','fourth'],{voice:'af_bella',onBlock:b=>output.push(b.index)})
 assert.deepEqual(output,[0,1,2,3])
 assert.ok(sequence.indexOf('startthird')<sequence.indexOf('endslow'))
}finally{pool.close()}
