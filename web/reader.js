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
function openDoc(d){
 stop();current=d;parts=[];sections=[]
 for(const line of d.text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)){
 const h=line.match(/^(?:#{1,6}\s+|(?:\d+(?:\.\d+)*[.)]?)\s+)(.{1,85})$/)
 if((h&&!/[.!?]$/.test(line))||/^(?:abstract|introduction|background|objectives?|materials and methods|methods?|methodology|participants|procedure|analysis|results?(?: and discussion)?|discussion|limitations|conclusions?|summary|references|acknowledg[e]?ments|appendix)\s*[:.]?$/i.test(line)){
 sections.push({name:h?h[1]:line,start:parts.length})
 }else if(!sections.length)sections.push({name:'Opening',start:0})
 for(const sentence of line.split(/(?<=[.!?])\s+/)){
 for(const chunk of sentence.match(/.{1,175}(?:\s+|$)|.{1,175}/gu)||[])parts.push(chunk.trim())
 }
 }
 at=Math.min(parts.length-1,d.pos||0)
 $('kind').textContent=d.type+' · Now reading';$('name').textContent=d.title
 $('chapters').replaceChildren(...sections.map(s=>button(s.name,()=>go(s.start))))
 $('seek').max=parts.length-1;render()
}
function section(){return sections.findLastIndex(s=>s.start<=at)}
function render(){
 const i=section()
 $('heading').textContent=sections[i].name;$('excerpt').textContent=parts[at]
 $('seek').value=at;$('counter').textContent='Passage '+(at+1)+' of '+parts.length
 $('play').textContent=running?'Pause':'Play'
 $('prev').disabled=i===0&&at===0;$('next').disabled=i===sections.length-1
 Array.from($('chapters').children).forEach((b,j)=>b.classList.toggle('active',i===j))
 if(current.pos!==at){
 current.pos=at
 try{localStorage.setItem('pos:'+current.id,at)}catch{}
 }
}
function stop(){serial++;running=false;speech?.cancel();$('play').textContent='Play'}
function go(n){const resume=running;stop();at=Math.min(parts.length-1,Math.max(0,n));render();if(resume)read()}
function read(){
 const voice=voices[+$('voice').value]
 if(!voice){refresh();say('Select an installed local voice to play. If none appear, check your device speech settings.');return}
 const token=++serial;running=true;render()
 u=new SpeechSynthesisUtterance(parts[at].replace(/\b(DNA|RNA|MRI|EEG|ADHD)\b/g,x=>x.split('').join(' ')))
 u.voice=voice;u.lang=voice.lang;u.rate=+$('rate').value
 u.onend=()=>{if(token!==serial)return;if(at+1<parts.length){at++;read()}else{stop();at=0;render();say('Finished reading.')}}
 u.onerror=()=>{if(token===serial){stop();say('Speech interrupted. Try another voice or press Play again.')}}
 speech.speak(u)
}
function refresh(){
 const last=voices[+$('voice').value]?.voiceURI
 voices=(speech?.getVoices()||[]).filter(v=>v.localService).sort((a,b)=>Number(b.lang.startsWith('en'))-Number(a.lang.startsWith('en')))
 $('voice').replaceChildren(...voices.map((v,i)=>new Option(v.name+' · '+v.lang,i)))
 if(!voices.length)$('voice').add(new Option('No local voice',''))
 else $('voice').selectedIndex=Math.max(0,voices.findIndex(v=>v.voiceURI===last))
}
refresh();speech?.addEventListener('voiceschanged',refresh)
$('play').onclick=()=>{say('');running?stop():read()}
$('prev').onclick=()=>go(sections[Math.max(0,section()-1)].start)
$('next').onclick=()=>go(sections[section()+1].start)
$('seek').onchange=e=>go(+e.target.value)
$('voice').onchange=$('rate').onchange=()=>go(at)
function skip(dir){
 let words=75*Number($('rate').value),i=at
 while(words>0&&parts[i+dir]){if(dir<0)i--;words-=parts[i].split(/\s+/).length;if(dir>0)i++}
 go(i)
}
$('back').onclick=()=>skip(-1);$('next30').onclick=()=>skip(1)
$('paste').onclick=()=>{$('editor').hidden=!$('editor').hidden;if(!$('editor').hidden)$('text').focus()}
async function add(type,title,text,file){
 if(!text.trim())throw Error('No selectable text. Try a text PDF or paste text.')
 const d={id:crypto.randomUUID(),type,title,text,file}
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
 const lines=[]
 for(let n=1;n<=pdf.numPages;n++){
 say('Reading page '+n+' of '+pdf.numPages)
 const page=await pdf.getPage(n),content=await page.getTextContent()
 let line='',y
 for(const item of content.items){
 if(!item.transform)continue
 if(y!==undefined&&Math.abs(item.transform[5]-y)>4){lines.push(line);line=''}
 y=item.transform[5];line+=item.str
 if(item.hasEOL){lines.push(line);line=''}
 }
 lines.push(line);page.cleanup()
 }
 await add('PDF',f.name.replace(/\.pdf$/i,''),lines.join('\n'),f)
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
 for(const d of docs){try{d.pos=Number(localStorage.getItem('pos:'+d.id))||0}catch{}}
 library()
}