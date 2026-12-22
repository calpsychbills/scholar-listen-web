import assert from 'node:assert/strict';
import {packArchive,openArchive} from './web/archive-transfer.js';
const blocks=[new Blob([new Int16Array([1,-2,3])]),new Blob([new Int16Array(24000).fill(123)])];
const blob=await packArchive({title:'Paper',text:'Scientific text',voice:'af_heart',blocks});
const opened=await openArchive(blob);assert.equal(opened.manifest.text,'Scientific text');
for(let i=0;i<blocks.length;i++)assert.deepEqual(new Uint8Array(await (await opened.read(i)).arrayBuffer()),new Uint8Array(await blocks[i].arrayBuffer()));
await assert.rejects(()=>openArchive(blob.slice(0,-1)));await assert.rejects(()=>opened.read(2));
const damaged=new Blob([blob.slice(0,-1),new Uint8Array([(new Uint8Array(await blob.slice(-1).arrayBuffer())[0])^255])]);const bad=await openArchive(damaged);await assert.rejects(()=>bad.read(1));
console.log('Portable archive roundtrip and corruption checks passed');
