// Infer chapter boundaries independently of speech chunks and bookmarks.
const familiar = /^(?:abstract|plain language summary|executive summary|key (?:points|findings|messages|takeaways)|highlights|introduction|background(?: and (?:aims|objectives|rationale))?|overview|purpose|aims?|objectives?|research questions?|hypotheses|literature review|theoretical framework|conceptual framework|methods? (?:&|and) materials|materials (?:&|and) methods|patients and methods|experimental procedures|methods?|methodology|study (?:design|population|sample|setting|selection|protocol)|participants(?: and procedure[s]?)?|subjects|sample|setting|recruitment|inclusion criteria|exclusion criteria|eligibility criteria|measures|measurements|instruments|interventions?|outcomes?|procedure[s]?|data (?:collection|sources|extraction|analys[ie]s|synthesis)|statistical (?:analys[ie]s|methods|approach)|analysis|results?(?: and discussion)?|findings|discussion(?: and conclusions?)?|strengths and limitations|limitations(?: and future directions)?|(?:clinical |practical |policy )?implications|recommendations|future (?:directions|research)|conclusions?(?: and recommendations)?|summary|acknowledg[e]?ments|author contributions|funding(?: sources)?|disclosures?|conflicts? of interest|competing interests|declaration of competing interest|ethics statement|data availability(?: statement)?|supplementary (?:material[s]?|information)|references|bibliography|works cited|appendi(?:x(?: [a-z0-9])?|ces))$/i
const citations=/^(references|bibliography|works cited)$/i
const clean=s=>s.normalize('NFKC').replace(/\u00ad/g,'').replace(/\s+/g,' ').trim()
export function detect(lines,layout=[]){
 let refs=false
 const count=new Map()
 for(const line of lines){const key=clean(line);count.set(key,(count.get(key)||0)+1)}
 return lines.map((raw,i)=>{
  const line=clean(raw)
  const md=line.match(/^(#{1,6})\s+(.{1,110}?)\s*#*$/)
  const number=line.match(/^(?:(\d{1,2}(?:\.\d{1,2}){0,4})[.)]?|([IVXLCDM]{1,6})\.)\s+(.+)$/)
  const title=(md?.[2]||number?.[3]||line).replace(/[:.]$/,'').trim()
  const depth=md?.[1].length||number?.[1]?.split('.').length||1
  const found={name:title,depth}
  if(md||familiar.test(title)){refs=citations.test(title);return found}
  // Structured abstracts can place the first sentence on the heading line.
  const lead=line.match(/^([\p{L} &]{3,42})\s*(?::|[—–])\s*\S/u)
  if(lead&&familiar.test(lead[1].trim())&&!refs)return {name:lead[1].trim(),depth:1}
  if(refs||!title||title.length>90||count.get(line)>1||!/^\p{Lu}/u.test(title))return null
  if(/[.!?;,–—-]$|\.{2,}|https?:|@|[,;]|\s\d{1,4}$/.test(line)||/^(?:Figure|Table|Box|Page|Fig\.|Vol\.|Copyright|Supplementary Table)\s/i.test(title))return null
  const words=title.split(' ')
  if(words.length>11||/\b(?:a|an|and|the|or|to|of|on|in|with|for|from|by|at|is|are|that|as|into|through|their|our|specific)$/i.test(title))return null
  const caps=title===title.toUpperCase()&&words.length>=2
  const styled=layout[i]?.large
  const titleCase=words.every(w=>/^(?:a|an|and|the|or|to|of|on|in|with|for|from|by|at|as|into|through|&|vs)$/i.test(w)||/^[\p{Lu}\d(]/u.test(w))
  if(caps||styled||(number&&(titleCase||depth>1)&&!/^(?:To |We |The authors |These |This )/i.test(title)))return found
  return null
 })
}