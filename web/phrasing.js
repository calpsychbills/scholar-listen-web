// Retain the original passage numbers for bookmarks, edits and offline audio.
export function reflow(raw,barriers,lineStarts,pdf){
 const groups=[]
 for(let i=0;i<raw.length;i++){
  const text=raw[i],previous=groups.at(-1)
  const prefix=previous?.text||''
  const abbreviated=/(?:\b(?:Dr|Prof|Mr|Mrs|Ms|Fig|Figs|Eq|Ref|Refs|No|vs|et al|e\.g|i\.e|U\.S))\.$/i.test(prefix)||/\b[A-Z]\.$/.test(prefix)
  const continued=abbreviated||!/[.!?…。]["'”’)\]]*$/u.test(prefix)
  const list=/^(?:[-•▪*]\s|\(?\d+[.)]\s)/u.test(text)
  const wrap=lineStarts.has(i)
  if(previous&&continued&&!barriers.has(i)&&!list&&
     (!wrap||pdf||abbreviated||/^[\p{Ll}]/u.test(text))&&
     prefix.length+text.length<420){
   // Discretionary hyphens can disappear. Preserve hard hyphens in compounds.
   previous.text=prefix.replace(/\u00ad$/,'')+(/[-\u00ad]$/.test(prefix)?'':' ')+text
   previous.fragments.push(text)
  }else groups.push({start:i,text,fragments:[text]})
 }
 return groups
}

// Keep sentences intact when feasible. Prefer clause breaks for long input.
export function speechPieces(input){
 const result=[]
 let rest=input.trim()
 while(rest.length>300){
  const head=rest.slice(0,301)
  const breaks=[...head.matchAll(/[.!?;:,—]\s+/gu)].filter(m=>m.index>=110)
  let end=breaks.at(-1)?.index
  if(end!=null)end++
  else end=head.lastIndexOf(' ')
  if(end<1)end=Array.from(head).slice(0,280).join('').length
  result.push(rest.slice(0,end).trim())
  rest=rest.slice(end).trim()
 }
 if(rest)result.push(rest)
 return result
}