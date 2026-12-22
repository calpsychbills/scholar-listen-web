import {trimEdges} from './web/acoustics.js'
import {speechPieces} from './web/phrasing.js'
import {KokoroTTS,env} from 'kokoro-js'
import {env as hf} from '@huggingface/transformers'
env.wasmPaths=new URL('./ort/',self.location.href).href
hf.backends.onnx.wasm.numThreads=1
hf.allowLocalModels=false
hf.useBrowserCache=true
let model,queue=Promise.resolve()
function progress(p){
 if(p.status==='progress'&&p.file?.endsWith('.onnx')&&Number.isFinite(p.progress))
  postMessage({status:'Downloading Kokoro · '+Math.floor(p.progress)+'%'})
}
async function generate({id,text,voice}){
 try{
  if(!model){
   postMessage({status:'Loading Kokoro…'})
   model=await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX',{dtype:'q8',device:'wasm',progress_callback:progress})
  }
  postMessage({status:'Preparing speech…'})
  const buffers=[]
  for(const piece of speechPieces(text)){
   if(!piece.trim())continue
   const result=await model.generate(piece.trim(),{voice,speed:1})
   if(result.sampling_rate!==24000||!result.audio?.length)throw Error('Missing 24 kHz audio')
   const pcm=new Int16Array(result.audio.length)
   for(let i=0;i<pcm.length;i++)pcm[i]=32767*Math.max(-1,Math.min(1,result.audio[i]))
   buffers.push(trimEdges(pcm).buffer)
  }
  if(!buffers.length)throw Error('Empty speech')
  postMessage({id,buffers},buffers)
 }catch(error){postMessage({id,error:String(error.message||error)})}
}
self.onmessage=({data})=>{queue=queue.then(()=>generate(data))}
