// Lossless gzip of PCM, independently decodable. Not FLAC or a media container.
const MAX=120*48000;
async function transform(blob,stream,limit){
 const reader=blob.stream().pipeThrough(stream).getReader(),chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw Error('Audio block exceeds limit')}chunks.push(value)}}finally{reader.releaseLock()}
 return new Blob(chunks);
}
async function digest(blob){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('')}
export async function decodeBlock(record){
 if(record.version!==1||!Number.isInteger(record.bytes)||record.bytes<=0||record.bytes>MAX||record.bytes%2||!(record.data instanceof Blob)||record.data.size>MAX+65536)throw Error('Invalid archive block');
 const pcm=record.codec==='pcm'?record.data:record.codec==='gzip-pcm'?await transform(record.data,new DecompressionStream('gzip'),record.bytes):null;
 if(!pcm||pcm.size!==record.bytes||await digest(pcm)!==record.hash)throw Error('Archive integrity failure');
 return pcm;
}
export async function encodeBlock(pcm){
 if(!(pcm instanceof Blob)||!pcm.size||pcm.size>MAX||pcm.size%2)throw Error('Invalid PCM block');
 let data=pcm,codec='pcm';
 if(typeof CompressionStream==='function'&&typeof DecompressionStream==='function'){
  const compressed=await transform(pcm,new CompressionStream('gzip'),MAX+65536);
  if(compressed.size<pcm.size){data=compressed;codec='gzip-pcm'}
 }
 const record={version:1,codec,data,bytes:pcm.size,hash:await digest(pcm)};
 await decodeBlock(record);return record;
}
