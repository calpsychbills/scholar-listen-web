import {segmentSpeech} from './linguistic-segmenter.js';
// A join is the first source of a short sentence pair. Keep both seek targets.
export function buildSpeechPlan(passages,{transform=s=>s,joins=[],...options}={}){
 const entries=[],paired=new Set(joins);
 if(paired.size!==joins.length)throw Error('Duplicate join');
 for(let i=0;i<passages.length;i++){
  const passage=passages[i],source=typeof passage==='string'?i:passage.start;
  let text=transform(typeof passage==='string'?passage:passage.text);
  let end=source
  if(paired.has(i)){
   if(typeof passage!=='string'||typeof passages[i+1]!=='string'||paired.has(i+1))throw Error('Invalid join')
   text+=' '+transform(passages[++i]);end=i
   if(text.length>280)throw Error('Pair too long')
  }
  const pieces=segmentSpeech(text,options);
  for(let j=0;j<pieces.length;j++)entries.push({index:entries.length,source,end,part:j,text:pieces[j]});
 }
 return {entries,joins,segments:entries.map(e=>e.text),indexForSource(source){const i=entries.findIndex(e=>e.end>=source);return i<0?null:i},sourceForIndex(index){return entries[index]?.source??null}};
}
