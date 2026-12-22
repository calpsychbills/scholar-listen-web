import {encodeBlock,decodeBlock} from './audio-codec.js';
// Binary container: 8-byte magic, uint32 manifest length, JSON, then payloads.
const magic='SLISTEN1',MAX=512*1024*1024,MAX_MANIFEST=4*1024*1024;
export async function packArchive({title,text,voice,blocks,metadata={}}){
 if(typeof text!=='string'||typeof title!=='string'||typeof voice!=='string'||!Array.isArray(blocks)||blocks.length>10000)throw Error('Invalid archive input');
 const entries=[],payload=[];let offset=0;
 let decoded=0;
 for(const source of blocks){
  const pcm=typeof source==='function'?await source():source;
  if((decoded+=pcm.size)>MAX)throw Error('Decoded audio too large');
  const r=await encodeBlock(pcm);
  entries.push({version:r.version,codec:r.codec,bytes:r.bytes,hash:r.hash,offset,length:r.data.size});
  payload.push(r.data);offset+=r.data.size;if(offset>MAX)throw Error('Archive too large');
 }
 const manifest=new TextEncoder().encode(JSON.stringify({version:1,title,text,voice,metadata,entries}));
 if(manifest.length>MAX_MANIFEST||offset+manifest.length+12>MAX)throw Error('Archive too large');
 const header=new Uint8Array(12);header.set(new TextEncoder().encode(magic));new DataView(header.buffer).setUint32(8,manifest.length,true);
 return new Blob([header,manifest,...payload],{type:'application/octet-stream'});
}
export async function openArchive(blob){
 if(!(blob instanceof Blob)||blob.size<12||blob.size>MAX)throw Error('Invalid archive size');
 const header=await blob.slice(0,12).arrayBuffer();
 if(new TextDecoder().decode(header.slice(0,8))!==magic)throw Error('Invalid archive magic');
 const length=new DataView(header).getUint32(8,true),base=12+length;
 if(!length||length>MAX_MANIFEST||base>blob.size)throw Error('Invalid manifest length');
 const manifest=JSON.parse(await blob.slice(12,base).text());
 if(manifest.version!==1||typeof manifest.text!=='string'||typeof manifest.title!=='string'||typeof manifest.voice!=='string'||!Array.isArray(manifest.entries)||manifest.entries.length>10000)throw Error('Unsupported manifest');
 let offset=0,decoded=0;
 for(const e of manifest.entries){
  if(e.offset!==offset||!Number.isInteger(e.length)||e.length<=0||e.length>5760000+65536||!Number.isInteger(e.bytes)||e.bytes<=0||e.bytes>5760000||e.bytes%2||!['pcm','gzip-pcm'].includes(e.codec)||e.version!==1||typeof e.hash!=='string'||!/^[a-f0-9]{64}$/.test(e.hash))throw Error('Invalid block index');
  if((decoded+=e.bytes)>MAX)throw Error('Decoded audio too large');
  offset+=e.length;if(base+offset>blob.size)throw Error('Truncated archive');
 }
 if(base+offset!==blob.size)throw Error('Unexpected archive payload');
 return {manifest,async read(index){if(!Number.isInteger(index)||index<0||index>=manifest.entries.length)throw Error('Invalid block index');const e=manifest.entries[index];return decodeBlock({...e,data:blob.slice(base+e.offset,base+e.offset+e.length)})}};
}
