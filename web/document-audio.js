import {createVault} from './audio-vault.js'
import {blockKey} from './compiler.js'
import {buildSpeechPlan} from './speech-plan.js'
import {packArchive,openArchive} from './archive-transfer.js'

const db=createVault()
export function documentAudio(id,packing){
 const range=IDBKeyRange.bound([id],[id,[]])
 return {
  get:k=>db.get([id,k]), put:(k,pcm)=>packing?db.putPacked([id,k],pcm,packing):db.put([id,k],pcm),
  keys:async()=>new Set((await db.keys(range)).map(k=>k[1])),
  async closePaper(){
   for(const key of await db.keys(range))await db.archive(key)
  },
  clear:()=>db.remove(range),
  async coverage(segments,voice,valid){
   const keys=new Set((await db.keys(range)).map(key=>key[1]))
   if(!keys.size)return 0
   let count=0
   for(let i=0;i<segments.length&&valid();i+=64){
    const hashes=await Promise.all(segments.slice(i,i+64).map(s=>blockKey(s,voice)))
    count+=hashes.filter(k=>keys.has(k)).length
   }
   return count
  },
  async convert(action,progress){
   const keys=await db.keys(range)
   if(!keys.length)throw Error('No progressive audio yet. Choose Prep first.')
   for(const [i,key] of keys.entries()){
    progress(i+1,keys.length)
    if(!await db[action](key))throw Error('Recording changed. Try again.')
   }
  }
 }
}
// Keep existing single-sentence audio and avoid joining across navigation boundaries.
export async function planFor({id,voice,spoken,sections,breaks=[],joins},valid=()=>true){
 if(joins)return buildSpeechPlan(spoken,{joins})
 const locked=new Set([...breaks,...sections.flatMap(s=>[s.start,s.start+1])])
 const keys=await documentAudio(id).keys().catch(()=>new Set())
 const pairs=[]
 for(let i=0;i+1<spoken.length;i++){
  if(!valid())throw Error('Plan cancelled')
  const a=spoken[i],b=spoken[i+1]
  if(locked.has(i+1)||!/[.!?]["'”’)]?$/.test(a)||!/[.!?]["'”’)]?$/.test(b)||a.length+b.length+1>280)continue
  if(keys.size){
   const [both,left,right]=await Promise.all([a+' '+b,a,b].map(s=>blockKey(s,voice)))
   if(!keys.has(both)&&(keys.has(left)||keys.has(right)))continue
  }
  pairs.push(i++)
 }
 return buildSpeechPlan(spoken,{joins:pairs})
}
export async function exportBook({id,title,voice,parts,spoken,sections,position,breaks,joins},progress){
 const vault=documentAudio(id)
 const plan=await planFor({id,voice,spoken,sections,breaks,joins})
 const {segments}=plan
 const blocks=segments.map((text,i)=>async()=>{
  progress(i+1,segments.length)
  const pcm=await vault.get(await blockKey(text,voice))
  if(!pcm)throw Error('Choose Prep to finish this voice before exporting.')
  return pcm
 })
 return packArchive({title,voice,text:parts.join('\n'),blocks,metadata:{spoken,sections,position,joins:plan.joins}})
}
export async function importBook(file,voices,progress){
 const {manifest:m,read}=await openArchive(file)
 const parts=m.text.split('\n'),{spoken,sections,position,joins=[]}=m.metadata||{}
 const valid=i=>Number.isInteger(i)&&i>=0&&i<parts.length
 const line=s=>typeof s==='string'&&s.trim()&&s.length<=8192
 if(!voices.includes(m.voice)||!line(m.title)||!valid(position)||parts.length>10000||
    !parts.every(line)||!Array.isArray(spoken)||spoken.length!==parts.length||!spoken.every(line)||
    !Array.isArray(sections)||sections.length>parts.length||
    !sections.every(s=>s&&valid(s.start)&&line(s.name)&&Number.isInteger(s.depth)&&s.depth>=1&&s.depth<=10))
   throw Error('Unsupported recording or chapters.')
 if(!Array.isArray(joins)||!joins.every(i=>valid(i)&&valid(i+1)))throw Error('Invalid recording layout')
 const {segments}=buildSpeechPlan(spoken,{joins})
 if(!segments.length||segments.length!==m.entries.length)throw Error('Recording length mismatch.')
 const id=crypto.randomUUID(),vault=documentAudio(id)
 try{
  for(const [i,text] of segments.entries()){
   progress(i+1,segments.length)
   const pcm=await read(i)
   progress(i+1,segments.length)
   await vault.put(await blockKey(text,m.voice),pcm)
  }
  return {id,type:'Text',title:m.title,text:m.text,pos:position,recording:{
   voice:m.voice,spoken,joins,sections:sections.map(({start,name,depth,opening})=>({start,name,depth,opening:!!opening}))}}
 }catch(error){await vault.clear();throw error}
}
