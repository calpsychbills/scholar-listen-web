import {detect} from './sections.js?v=1.2'
import {pronunciation} from './science.js?v=1.1'
const $=id=>document.getElementById(id), say=m=>$('status').textContent=m
const demo={id:'sample',type:'Sample',title:'How historians read evidence',text:
'Introduction\nImagine two accounts of the same strike. A newspaper describes a disruption. A worker remembers a victory. How would you decide what happened?\n\n# Ask who wrote it\nStart with the author and the audience. Was the paper speaking to business owners? Was the worker recalling the strike many years later? Each source can reveal something that the other leaves out.\n\n# Compare the accounts\nLook for a record made for another purpose. A payroll ledger might tell you how long work stopped. It cannot tell you what it felt like to risk a job. Reading these accounts together gives us a fuller history.'}
let db,docs=[],current,parts=[],sections=[],at=0,running=false,serial=0,voices=[],u
const speech=window.speechSynthesis
const button=(label,fn)=>{const b=document.createElement('button');b.textContent=label;b.onclick=fn;return b}
function transact(mode,fn){
 return new Promise((ok,no)=>{
 const t=db.transaction('docs',mode),r=fn(t.objectStore('docs'))
 t.oncomplete=()=>ok(r.result);t.onabort=()=>no(t.error)
 })
}
function library(){
 $('saved').textContent=docs.filter(x=>x.type==='PDF').length+'/10 PDFs · '+docs.filter(x=>x.type==='Text').length+'/30 texts'
 $('list').replaceChildren()
 for(const d of [...docs,demo]){
 const row=document.createElement('div');row.className='row'
 row.append(button(d.title,()=>openDoc(d)))
 if(d!==demo)row.append(button('Delete',async()=>{
 if(!confirm('Remove “'+d.title+'” from this browser?'))return
 try{await transact('readwrite',s=>s.delete(d.id));docs=docs.filter(x=>x!==d);if(current===d)openDoc(demo);library()}catch{say('Could not remove the document.')}
 }))
 $('list').append(row)
 }
}
let automatic=[],edits={},pages=[]
function openDoc(d){
 stop();current=d;parts=[];automatic=[];pages=[]
 const lines=d.text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
 const detected=detect(lines,d.layout)
 let saved=d.pos||0,oldIndex=0
 let legacy=d.legacy

 try{edits=JSON.parse(localStorage.getItem('sections:'+d.id)||'{}')||{}}catch{edits={}}
 lines.forEach((line,i)=>{
  if(detected[i])automatic.push({...detected[i],start:parts.length})
  const sentences=line.split(/(?<=[.!?])\s+/)
  // Older readers counted a heading number as a separate saved passage.
  if(detected[i]&&sentences.length>1&&/^(?:\d{1,2}|[IVXLCDM]{1,6})\.$/.test(sentences[0])){
   if(legacy&&d.pos>oldIndex)saved--
   sentences.splice(0,2,sentences[0]+' '+sentences[1])
   oldIndex++
  }
  for(const sentence of sentences){
   for(const chunk of sentence.match(/.{1,175}(?:\s+|$)|.{1,175}/gu)||[]){
    oldIndex++;parts.push(chunk.trim());pages.push(d.layout?.[i]?.page)
   }
  }
 })
 at=Math.max(0,Math.min(parts.length-1,saved))
 delete d.legacy;delete d.pos
 $('kind').textContent=d.type+' · Now reading';$('name').textContent=d.title
 $('seek').max=parts.length-1;rebuildSections()
}
function rebuildSections(){
 const map=new Map(automatic.map(s=>[s.start,s]))
 for(const [key,name] of Object.entries(edits)){
  const start=Number(key)
  if(!parts[start])continue
  if(!name)map.delete(start)
  else map.set(start,{name,start,depth:1})
 }
 if(!map.has(0))map.set(0,{name:'Opening',start:0,depth:1,opening:true})
 sections=[...map.values()].sort((a,b)=>a.start-b.start)
 $('chapters').replaceChildren(...sections.map(s=>{
  const b=button(s.name,()=>go(s.start))
  b.style.paddingLeft=(10+Math.min(s.depth-1,3)*15)+'px'
  if(pages[s.start]){const page=document.createElement('span');page.textContent='p. '+pages[s.start];b.append(page)}
  return b
 }))
 $('resetSections').hidden=!Object.keys(edits).length
 render()
}
function saveSections(){
 try{localStorage.setItem('sections:'+current.id,JSON.stringify(edits))}
 catch{say('Changes apply to this visit only. Browser storage is unavailable.')}
 rebuildSections()
}
$('markSection').onclick=()=>{
 const s=sections[section()]
 if(at===s.start&&!s.opening){edits[at]=null;saveSections();return}
 const name=prompt('Name the section that starts at this passage',parts[at].slice(0,85))
 if(name?.trim()){edits[at]=name.trim().slice(0,110);saveSections()}
}
$('resetSections').onclick=()=>{
 if(confirm('Reset section changes for this document?')){edits={};saveSections()}
}
function section(){return sections.findLastIndex(s=>s.start<=at)}
function render(){
 const i=section()
 $('markSection').textContent=sections[i].start===at&&!sections[i].opening?'Hide this heading':'Add heading here'
 $('where').textContent=(i+1)+' of '+sections.length
 $('heading').textContent=sections[i].name;$('excerpt').textContent=parts[at]
 $('seek').value=at;$('counter').textContent='Passage '+(at+1)+' of '+parts.length
 $('play').textContent=running?'Pause':'Play'
 $('prev').disabled=i===0&&at===0;$('next').disabled=i===sections.length-1
 Array.from($('chapters').children).forEach((b,j)=>b.classList.toggle('active',i===j))
 if(current.pos!==at){
 current.pos=at
 try{localStorage.setItem('pos12:'+current.id,at)}catch{}
 }
}
function stop(){serial++;previewing=false;$('preview').textContent='Preview voice';running=false;speech?.cancel();$('play').textContent='Play'}
function go(n){const resume=running;stop();at=Math.min(parts.length-1,Math.max(0,n));render();if(resume)read()}
function read(){speak(parts[at],false)}
function speak(text,preview){
 const voice=voices[+$('voice').value]
 if(!voice){refresh();return report('Select an installed local voice. If none appear, check device speech settings.')}
 const token=++serial;running=!preview;previewing=preview;render()
 if(preview)$('preview').textContent='Stop preview'
 u=new SpeechSynthesisUtterance(transform(text))
 u.voice=voice;u.lang=voice.lang;u.rate=+$('rate').value
 u.onend=()=>{if(token!==serial)return;if(preview){stop();return}if(at+1<parts.length){at++;read()}else{stop();at=0;render();say('Finished reading.')}}
 u.onerror=()=>{if(token===serial){stop();report('Speech interrupted. Try another voice or press Play again.')}}
 speech.speak(u)
}
function refresh(){
 const last=prefs.voice||voices[+$('voice').value]?.voiceURI
 voices=(speech?.getVoices()||[]).filter(v=>v.localService).sort((a,b)=>Number(b.lang.startsWith('en'))-Number(a.lang.startsWith('en')))
 $('voice').replaceChildren(...voices.map((v,i)=>new Option(v.name+' · '+v.lang,i)))
 if(!voices.length)$('voice').add(new Option('No local voice',''))
 else $('voice').selectedIndex=Math.max(0,voices.findIndex(v=>(v.voiceURI||v.name)===last))
}
let previewing=false, prefs={}, transform
const prefKey='scholarlisten:voice:1'
function report(msg){say(msg);$('studioMsg').textContent=msg}
function savePrefs(){
 try{localStorage.setItem(prefKey,JSON.stringify(prefs));return true}
 catch{report('Storage unavailable. These settings apply for this visit.');return false}
}
function showSample(){
 $('result').textContent=transform($('sample').value)
}
function rebuild(){
 transform=pronunciation(prefs.entries,prefs.science)
 showSample()
 $('rules').replaceChildren()
 prefs.entries.forEach(([term,value],i)=>{
 const row=document.createElement('div'),label=document.createElement('span')
 row.className='row';label.textContent=term+' → '+value
 row.append(label,button('Edit',()=>{
 $('term').value=term;$('spoken').value=value;$('spoken').focus()
 }),button('Remove',()=>{
 prefs.entries.splice(i,1);rebuild();if(savePrefs())$('studioMsg').textContent='Removed '+term
 }))
 $('rules').append(row)
 })
}
function setupStudio(){
 try{prefs=JSON.parse(localStorage.getItem(prefKey)||'{}')||{}}catch{}
 if(!Array.isArray(prefs.entries))prefs.entries=[]
 prefs.science=prefs.science!==false
 $('science').checked=prefs.science
 if(Array.from($('rate').options).some(o=>o.value===prefs.rate))$('rate').value=prefs.rate
 rebuild()
 $('sample').oninput=showSample
 $('useLine').onclick=()=>{$('sample').value=parts[at];showSample()}
 $('preview').onclick=()=>{
 if(previewing){stop();return}
 const sample=$('sample').value.trim()
 if(!sample)return report('Enter a sample or use the current passage.')
 stop();report('');speak(sample,true)
 }
 $('studio').ontoggle=()=>{if(!$('studio').open&&previewing)stop()}
 $('science').onchange=()=>{
 prefs.science=$('science').checked;savePrefs();rebuild();go(at)
 }
 $('ruleForm').onsubmit=e=>{
 e.preventDefault()
 const term=$('term').value.trim(),value=$('spoken').value.trim()
 if(!term||!value)return report('Enter both the term and its pronunciation.')
 const i=prefs.entries.findIndex(([k])=>k.toLowerCase()===term.toLowerCase())
 if(i<0&&prefs.entries.length>=200)return report('Remove a correction before adding more than 200.')
 if(i<0)prefs.entries.push([term,value]);else prefs.entries[i]=[term,value]
 e.target.reset();if(previewing)stop()
 rebuild();if(savePrefs())$('studioMsg').textContent='Saved '+term+'. Applies from the next passage.'
 }
}
setupStudio()
refresh();speech?.addEventListener('voiceschanged',refresh)
$('play').onclick=()=>{say('');if(previewing)stop();running?stop():read()}
$('prev').onclick=()=>go(sections[Math.max(0,section()-1)].start)
$('next').onclick=()=>go(sections[section()+1].start)
$('seek').onchange=e=>go(+e.target.value)
$('voice').onchange=()=>{const v=voices[+$('voice').value];prefs.voice=v?.voiceURI||v?.name;savePrefs();go(at)}
$('rate').onchange=()=>{prefs.rate=$('rate').value;savePrefs();go(at)}
function skip(dir){
 let words=75*Number($('rate').value),i=at
 while(words>0&&parts[i+dir]){if(dir<0)i--;words-=parts[i].split(/\s+/).length;if(dir>0)i++}
 go(i)
}
$('back').onclick=()=>skip(-1);$('next30').onclick=()=>skip(1)
$('paste').onclick=()=>{$('editor').hidden=!$('editor').hidden;if(!$('editor').hidden)$('text').focus()}
async function add(type,title,text,file,layout){
 if(!text.trim())throw Error('No selectable text. Try a text PDF or paste text.')
 const d={id:crypto.randomUUID(),type,title,text,file,layout}
 if(!db)throw Error('Browser storage unavailable. Open in Safari and allow site data.')
 await new Promise((ok,no)=>{
 const t=db.transaction('docs','readwrite'),s=t.objectStore('docs'),count=s.index('type').count(type)
 count.onsuccess=()=>{if(count.result>=(file?10:30)){no(Error(type+' library full. Remove a document first.'));t.abort()}else s.add(d)}
 t.oncomplete=ok;t.onabort=()=>no(Error('Storage unavailable. Check device space.'))
 })
 docs.unshift(d);library();openDoc(d)
}
$('save').onclick=async()=>{
 const value=$('text').value.trim()
 $('save').disabled=true
 try{await add('Text',$('title').value.trim()||value.slice(0,65),value);$('editor').hidden=true;$('text').value=$('title').value='';say('Saved in this browser.')}
 catch(e){say(e.message)}finally{$('save').disabled=false}
}
$('pdf').onclick=()=>$('files').click()
$('files').onchange=async e=>{
 const files=Array.from(e.target.files);e.target.value='';$('pdf').disabled=true
 const errors=[]
 for(const f of files){
 let pdf
 try{
 if(f.size>50*1024*1024)throw Error('Over the 50 MB limit.')
 say('Opening '+f.name)
 const lib=await import('./pdf.mjs');lib.GlobalWorkerOptions.workerSrc=new URL('./pdf.worker.mjs',import.meta.url).href
 pdf=await lib.getDocument({data:await f.arrayBuffer(),isEvalSupported:false}).promise
 const lines=[],sizes=[]
 for(let n=1;n<=pdf.numPages;n++){
 say('Reading page '+n+' of '+pdf.numPages)
 const page=await pdf.getPage(n),content=await page.getTextContent()
 let line='',y,height=0
 function flush(){
  if(line.trim()){lines.push(line);sizes.push({page:n,height})}
  line='';height=0
 }
 for(const item of content.items){
 if(!item.transform)continue
 if(y!==undefined&&Math.abs(item.transform[5]-y)>4){flush()}
 y=item.transform[5];line+=item.str
 if(item.str.trim())height=Math.max(height,Math.abs(item.height||item.transform[3]))
 if(item.hasEOL){flush()}
 }
 flush();page.cleanup()
 }
 const heights=sizes.map(x=>x.height).filter(Boolean).sort((a,b)=>a-b)
 const body=heights[Math.floor(heights.length/2)]||0
 const layout=sizes.map(({page,height})=>({page,large:body>0&&height>body*1.13}))
 await add('PDF',f.name.replace(/\.pdf$/i,''),lines.join('\n'),f,layout)
 }catch(err){errors.push(f.name+' — '+err.message)}finally{await pdf?.destroy().catch(()=>{})}
 }
 $('pdf').disabled=false;say(errors.join(' · ')||'Saved in this browser.')
}
$('share').onclick=async()=>{
 const url=new URL('./',location.href).href
 try{if(navigator.share)await navigator.share({title:'ScholarListen',url});else{await navigator.clipboard.writeText(url);say('App link copied.')}}catch(e){if(e.name!=='AbortError')say(url)}
}
openDoc(demo);library()
const request=indexedDB.open('scholarlisten-web',1)
request.onupgradeneeded=()=>request.result.createObjectStore('docs',{keyPath:'id'}).createIndex('type','type')
request.onerror=()=>say('Local storage is unavailable.')
request.onsuccess=async()=>{
 db=request.result
 docs=await transact('readonly',s=>s.getAll())
 for(const d of docs){try{const v=localStorage.getItem('pos12:'+d.id);d.legacy=v===null;d.pos=Number(v??localStorage.getItem('pos:'+d.id))||0}catch{}}
 library()
}