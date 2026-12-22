import {segmentSpeech} from './linguistic-segmenter.js';
// Never merge across source passage boundaries; retain mapping for navigation.
export function buildSpeechPlan(passages,{transform=s=>s,...options}={}){
 const entries=[];
 for(let i=0;i<passages.length;i++){
  const passage=passages[i],source=typeof passage==='string'?i:passage.start;
  const text=transform(typeof passage==='string'?passage:passage.text);
  const pieces=segmentSpeech(text,options);
  for(let j=0;j<pieces.length;j++)entries.push({index:entries.length,source,part:j,text:pieces[j]});
 }
 return {entries,segments:entries.map(e=>e.text),indexForSource(source){const i=entries.findIndex(e=>e.source>=source);return i<0?null:i},sourceForIndex(index){return entries[index]?.source??null}};
}
