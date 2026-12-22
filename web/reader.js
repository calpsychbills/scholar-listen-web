import {documentAudio,exportBook,importBook,planFor} from './document-audio.js'
import {createCompiler} from './compiler.js'
import {createSession} from './progressive-session.js';
import {reflow} from './phrasing.js?v=16'
import {rolling} from './rolling.js?v=16'
import {wav,synthesize,release,clearAudio,bufferedPCM,forgetRecent} from './natural.js?v=16'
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
 if(d!==demo){
  const prep=button('Prep',async()=>{
   if(current!==d)openDoc(d)
   await prepareCurrent()
   if(current===d)$('play').scrollIntoView({block:'center'})
  })
  prep.className='paperPrep'
  prep.setAttribute('aria-label','Prep '+d.title)
  row.append(prep)
 }
 if(d!==demo)row.append(button('Delete',async()=>{
 if(!confirm('Remove “'+d.title+'” from this browser?'))return
 try{if(current===d)stop();await documentAudio(d.id).clear();await clearAudio(d.id);await transact('readwrite',s=>s.delete(d.id));docs=docs.filter(x=>x!==d);if(prefs.paperVoices){delete prefs.paperVoices[d.id];savePrefs()}if(current===d)openDoc(demo);library()}catch{say('Could not remove the document.')}
 }))
 $('list').append(row)
 }
}
let paragraphBreaks=[]
let automatic=[],edits={},pages=[],phrases=[]
function openDoc(d){
 const previous=current
 stop();clearLinks();forgetRecent();current=d;
 $('closePaper').hidden=d===demo
 if(previous&&previous!==d)documentAudio(previous.id).closePaper().catch(()=>say('Some saved audio remains uncompressed.'))
 parts=[];automatic=[];pages=[]
 const lines=d.text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
 const detected=detect(lines,d.layout)
 const barriers=new Set(),lineStarts=new Set()
 const blankBefore=new Set()
 let n=0,blank=false
 for(const row of d.text.split(/\r?\n/)){
  if(!row.trim()){blank=true;continue}
  if(blank)blankBefore.add(n)
  n++;blank=false
 }
 let saved=d.pos||0,oldIndex=0
 let legacy=d.legacy

 try{edits=JSON.parse(localStorage.getItem('sections:'+d.id)||'{}')||{}}catch{edits={}}
 lines.forEach((line,i)=>{
  lineStarts.add(parts.length)
  if(detected[i]||detected[i-1]||blankBefore.has(i))barriers.add(parts.length)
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
 for(const key of Object.keys(edits))barriers.add(Number(key))
 phrases=reflow(parts,barriers,lineStarts,d.type==='PDF')
 if(d.recording){
  phrases=d.text.split('\n').map((text,start)=>({text,start,fragments:[text]}))
  automatic=d.recording.sections
  pages=[]
  $('engine').value='kokoro'
  $('naturalVoice').value=d.recording.voice
  $('progressiveMode').checked=true
  showEngine();showMode()
 }
 paragraphBreaks=phrases.flatMap((p,i)=>barriers.has(p.start)?[i]:[])
 const indices=new Map(phrases.map((p,i)=>[p.start,i]))
 automatic=automatic.map(h=>({...h,start:indices.get(h.start)}))
 edits=Object.fromEntries(Object.entries(edits).filter(([k])=>indices.has(+k)).map(([k,v])=>[indices.get(+k),v]))
 parts=phrases.map(p=>p.text)
 pages=phrases.map(p=>pages[p.start])
 at=Math.max(0,phrases.findLastIndex(p=>p.start<=saved))
 delete d.legacy;delete d.pos
 $('kind').textContent=d.type+' · Now reading';$('name').textContent=d.title
 $('seek').max=parts.length-1;rebuildSections()
 if(!d.recording){
  $('progressiveMode').checked=!!prefs.wholePaper
  const voice=prefs.paperVoices?.[d.id]||prefs.naturalVoice
  if(Array.from($('naturalVoice').options).some(o=>o.value===voice))$('naturalVoice').value=voice
  showMode()
 }
 queuePaper()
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
 try{localStorage.setItem('sections:'+current.id,JSON.stringify(Object.fromEntries(Object.entries(edits).map(([k,v])=>[phrases[+k].start,v]))))}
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
 try{localStorage.setItem('pos12:'+current.id,phrases[at].start)}catch{}
 }
}
function stop(){serial++;stopNatural();previewing=false;$('preview').textContent='Preview voice';running=false;speech?.cancel();$('play').textContent='Play';queuePaper()}
function go(n){const resume=running;stop();at=Math.min(parts.length-1,Math.max(0,n));render();if(resume)read()}
function read(){speak(parts[at],false)}
function speak(text,preview){
 cancelPaper()
 if(driving)stop()
 if(natural())return narrate(text,preview)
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
 if(current)queuePaper()
 transform=pronunciation(prefs.entries,prefs.science)
 showSample()
 $('rules').replaceChildren()
 prefs.entries.forEach(([term,value],i)=>{
 const row=document.createElement('div'),label=document.createElement('span')
 row.className='row';label.textContent=term+' → '+value
 row.append(label,button('Edit',()=>{
 $('term').value=term;$('spoken').value=value;$('spoken').focus()
 }),button('Remove',()=>{
 if(driving)stop();prefs.entries.splice(i,1);rebuild();if(stream||progressive)go(at);if(savePrefs())$('studioMsg').textContent='Removed '+term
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
 e.target.reset();if(previewing||driving)stop()
 rebuild();if(stream||progressive)go(at);if(savePrefs())$('studioMsg').textContent='Saved '+term+'. Applies from the next passage.'
 }
}
const decks=[new Audio(),new Audio()]
for(const deck of decks){deck.hidden=true;deck.preload='auto';deck.className='speechDeck';document.body.append(deck)}
let player=decks[0]
player.id='kokoroPlayer'
let idleTimer,idleCompiler,idleEpoch=0
let driving=false,stream,readyLinks=[]
const natural=()=>$('engine').value==='kokoro'
const note=msg=>$('note').textContent=msg
function unload(deck){
 deck.onended=null;deck.ontimeupdate=null;deck.pause();deck.removeAttribute('src')
 if(deck.url)URL.revokeObjectURL(deck.url)
 deck.url=null
}
function silence(){
 decks.forEach(unload)
 $('retry').hidden=true
}
function clearLinks(){
 readyLinks.forEach(url=>URL.revokeObjectURL(url));readyLinks=[]
 $('downloads').replaceChildren()
}
function assign(blob,deck=player){
 unload(deck)
 deck.url=URL.createObjectURL(blob);deck.src=deck.url
 return deck
}
function prime(){
 if(!natural()||!navigator.userActivation?.isActive)return
 for(const deck of decks){
  assign(wav(new Blob([new Int16Array(1200)])),deck)
  deck.play().catch(()=>{})
 }
}
function endDrive(){
 driving=false;$('progress').hidden=true;$('drive').textContent='Prepare for drive'
}
let progressive,progressiveContext,progressiveTimer;
function stopNatural(){
 clearInterval(progressiveTimer);progressive?.close();progressive=null;progressiveContext?.close().catch(()=>{});progressiveContext=null;
 stream?.close();stream=null;silence()
 if(driving){release();endDrive()}
 note('');$('listen').textContent='Try voice'
}
function naturalFailure(error){
 console.warn('Kokoro unavailable',error.name)
 stop();release()
 note('Could not prepare audio. Check Wi-Fi and storage, or select Device voices above.')
}
function makePCM(i,text,token,save=false){
 const voice=$('naturalVoice').value
 const phrase=phrases[i]
 return synthesize(current.id,phrase?.start??i,text,voice,msg=>{if(token===serial&&!save)note(msg)},save,phrase?.fragments.map(transform))
}
async function playReady(token){
 try{
  player.playbackRate=+$('rate').value
  await player.play()
  if(token===serial){$('retry').hidden=true;if(previewing)note('Voice preview')}
 }catch(error){
  if(token!==serial)return
  if(error.name!=='NotAllowedError')return naturalFailure(error)
  $('retry').hidden=false;note('Tap Play ready audio to start.')
  $('retry').onclick=()=>playReady(token)
 }
}
async function narrate(text,preview){
 if(!preview&&$('progressiveMode').checked)return startProgressive();
 const token=++serial
 running=!preview;previewing=preview;render()
 prime()
 if(preview){
  $('preview').textContent='Stop preview';$('listen').textContent='Stop preview'
  note('Preparing speech…')
  try{
   const pcm=await makePCM(-1,transform(text),token)
   if(token!==serial)return
   assign(wav(pcm))
   player.onended=()=>{if(token===serial)stop()}
   await playReady(token)
  }catch(error){if(token===serial)naturalFailure(error)}
  return
 }
 const doc=current.id,voice=$('naturalVoice').value
 stream=rolling({
  start:at,count:parts.length,
  rate:()=>Number($('rate').value),target:()=>Number($('bufferGoal').value),
  generate:(i,msg)=>bufferedPCM(doc,phrases[i].start,transform(parts[i]),voice,msg,phrases[i].fragments.map(transform)),
  position:i=>{if(token===serial&&i!==at){at=i;render()}},
  status:msg=>{if(token===serial&&$('retry').hidden)note(msg)},
  stage:(pcm,active)=>assign(wav(pcm),active?decks.find(d=>d!==active):player),
  play:deck=>{
   player.removeAttribute('id');player=deck;player.id='kokoroPlayer'
   playReady(token)
  },
  finished:()=>{stop();at=0;render();say('Finished reading.')},
  failed:naturalFailure
 })
 stream.start()
}
async function startProgressive(){
 const token=++serial;running=true;render();note('Preparing progressive audio…');
 try{
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!Audio)throw Error('Web Audio unavailable');
  const context=new Audio();progressiveContext=context;await context.resume();
  if(token!==serial)return;
  const preparedPlan=await planFor(planInput(),()=>token===serial)
  if(token!==serial)return
  const session=createSession({context,preparedPlan,compilerOptions:{vault:documentAudio(current.id)},voice:$('naturalVoice').value,workers:+$('workerLimit').value,rate:+$('rate').value,
   onEnded:()=>{if(token===serial){stop();at=0;render();say('Finished reading.')}},
   onError:e=>{if(token===serial){stop();note('Progressive playback failed: '+e.message+'. Uncheck Whole paper to use the existing player.')}}});
  progressive=session;
  progressiveTimer=setInterval(()=>{if(token!==serial)return;const p=session.position();if(p&&p.source!==at){at=p.source;render()}note('Playing · audio ahead · '+Math.round(session.ahead())+' seconds')},500);
  await session.start(session.plan.indexForSource(at)??0);
 }catch(e){if(token===serial){stop();note('Progressive playback unavailable: '+e.message)}}
}
function offer(chunks,first,last){
 const url=URL.createObjectURL(wav(new Blob(chunks)))
 const a=document.createElement('a');a.href=url
 readyLinks.push(url)
 a.download='ScholarListen-'+$('naturalVoice').value+'-'+String(readyLinks.length).padStart(3,'0')+'.wav'
 a.textContent='Save WAV · passages '+(first+1)+'–'+(last+1)
 $('downloads').append(a)
}
async function drive(){
 if(driving){stop();note('Stopped. Completed passages are still saved.');return}
 stop();clearLinks()
 const token=serial,convert=transform
 driving=true;$('drive').textContent='Cancel preparation'
 const bar=$('progress');bar.hidden=false;bar.max=parts.length;bar.value=0
 let chunks=[],size=0,first=0
 try{
  for(let i=0;i<parts.length;i++){
   note('Saving passage '+(i+1)+' of '+parts.length+' · Keep this screen open')
   const pcm=await makePCM(i,convert(parts[i]),token,true)
   if(token!==serial)return
   chunks.push(pcm);size+=pcm.size;bar.value=i+1
   if(size>=24000*2*600||i===parts.length-1){
    offer(chunks,first,i);first=i+1;chunks=[];size=0
   }
  }
  endDrive()
  note('Saved in this browser. Press Play with this voice or save the WAV files below.')
 }catch(error){if(token===serial)naturalFailure(error)}
}
function showEngine(){
 $('voice').hidden=natural();$('natural').hidden=!natural()
}
function prepareCurrent(){
  $('engine').value='kokoro'
  $('progressiveMode').checked=true
  prefs.engine='kokoro';prefs.naturalVoice=$('naturalVoice').value
  rememberVoice();rememberMode();showEngine();showMode()
  return manageAudio('store')
 }
function setupNatural(){
 $('progressiveMode').checked=!!prefs.wholePaper
 $('autoPaper').checked=!!prefs.autoPaper
 $('progressiveMode').onchange=()=>{
  stop();clearLinks()
  if(!$('progressiveMode').checked)$('autoPaper').checked=false
  rememberMode();showMode();queuePaper()
 }
 $('autoPaper').onchange=()=>{
  stop();clearLinks()
  if($('autoPaper').checked)$('progressiveMode').checked=true
  rememberMode();showMode();queuePaper()
 }
 document.addEventListener('visibilitychange',()=>queuePaper())
 showMode()
 if([1,2,3,4].includes(prefs.workers))$('workerLimit').value=String(prefs.workers)
 $('workerLimit').onchange=()=>{
  prefs.workers=+$('workerLimit').value;savePrefs()
  if(progressive)go(at);else queuePaper()
 }
 $('closePaper').onclick=()=>openDoc(demo)
 $('prep').onclick=prepareCurrent
 if(['4','12','25','50','120'].includes(prefs.bufferGoal))$('bufferGoal').value=prefs.bufferGoal
 $('bufferGoal').onchange=()=>{prefs.bufferGoal=$('bufferGoal').value;savePrefs();stream?.update()}
 if(prefs.engine==='kokoro')$('engine').value='kokoro'
 if(Array.from($('naturalVoice').options).some(o=>o.value===prefs.naturalVoice))$('naturalVoice').value=prefs.naturalVoice
 showEngine()
 $('engine').onchange=$('naturalVoice').onchange=e=>{
  stop();clearLinks();forgetRecent();showEngine()
  if(!natural())release()
  prefs.engine=$('engine').value;prefs.naturalVoice=$('naturalVoice').value
  if(e.target===$('naturalVoice'))rememberVoice()
  savePrefs();queuePaper()
 }
 $('listen').onclick=()=>$('preview').click()
 $('drive').onclick=drive
 $('clearAudio').onclick=async()=>{
  stop();clearLinks();forgetRecent()
  try{await clearAudio(current.id);note('Saved audio removed.')}catch{note('Could not clear saved audio.')}
 }
 if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{})
}

setupStudio()
setupNatural()
refresh();speech?.addEventListener('voiceschanged',refresh)
$('play').onclick=()=>{say('');if(previewing)stop();running?stop():read()}
$('prev').onclick=()=>go(sections[Math.max(0,section()-1)].start)
$('next').onclick=()=>go(sections[section()+1].start)
$('seek').onchange=e=>go(+e.target.value)
$('voice').onchange=()=>{const v=voices[+$('voice').value];prefs.voice=v?.voiceURI||v?.name;savePrefs();go(at)}
$('rate').onchange=()=>{prefs.rate=$('rate').value;savePrefs();if(progressive){go(at)}else if(natural()){player.playbackRate=+$('rate').value;stream?.update()}else go(at)}
function skip(dir){
 let words=75*Number($('rate').value),i=at
 while(words>0&&parts[i+dir]){if(dir<0)i--;words-=parts[i].split(/\s+/).length;if(dir>0)i++}
 go(i)
}
$('back').onclick=()=>skip(-1);$('next30').onclick=()=>skip(1)
$('paste').onclick=()=>{$('editor').hidden=!$('editor').hidden;if(!$('editor').hidden)$('text').focus()}
async function add(type,title,text,file,layout){
 if(!text.trim())throw Error('No selectable text. Try a text PDF or paste text.')
 return saveDocument({id:crypto.randomUUID(),type,title,text,file,layout})
}
async function saveDocument(d){
 const {type,file}=d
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

function showMode(){
 const enabled=$('progressiveMode').checked
 $('progressiveOptions').hidden=!enabled
 for(const id of ['standardOptions','drive','driveInfo'])$(id).hidden=enabled
}
function planInput(){
 const voice=$('naturalVoice').value
 return {id:current.id,voice,spoken:spokenParts(),sections,breaks:paragraphBreaks,
  joins:current.recording?.voice===voice?(current.recording.joins||[]):undefined}
}
function spokenParts(){
 const r=current.recording
 return r?.voice===$('naturalVoice').value?r.spoken:parts.map(s=>transform(s))
}
$('vaultActions').onclick=e=>{
 const action=e.target.dataset.action
 if(action==='import')$('bookFile').click()
 else if(action)void manageAudio(action)
}
$('bookFile').onchange=e=>{
 const file=e.target.files[0]
 e.target.value=''
 if(file)void manageAudio('import',file)
}
async function manageAudio(action,file){
 const dialog=$('vaultBusy')
 if(dialog.open)return
 if(action==='delete'&&!confirm('Delete all progressive voices for this title? Your text, sections and reading position will stay.'))return
 stop();clearLinks();release();cancelPaper()
 const token=serial,id=current.id,vault=documentAudio(id),voice=$('naturalVoice').value
 let compiler,cancelled=false
 const cancel=()=>{cancelled=true;compiler?.close();$('vaultStatus').textContent='Stopping…'}
 dialog.oncancel=e=>{e.preventDefault();cancel()}
 $('vaultCancel').onclick=cancel
 $('vaultCancel').disabled=action==='delete'
 const check=()=>{if(cancelled||token!==serial)throw Error('Cancelled')}
 const progress=(n,total)=>{check();$('vaultStatus').textContent=(action==='store'?'Preparing '+current.title:action)+' · '+n+' of '+total}
 $('vaultStatus').textContent='Preparing '+action+'…'
 dialog.showModal()
 try{
  if(action==='store'){
   const {segments}=await planFor(planInput(),()=>!cancelled&&token===serial)
   progress(0,segments.length)
   compiler=createCompiler({vault:documentAudio(id,()=>!cancelled&&token===serial),workers:+$('workerLimit').value,onStorageError:e=>{throw e}})
   await compiler.compile(segments,{voice,onBlock:b=>progress(b.index+1,segments.length)})
   rememberVoice();rememberMode()
   note('Stored on this device. Press Play with this voice.')
  }else if(action==='delete'){
   await vault.clear()
   $('autoPaper').checked=false;rememberMode()
   note('Progressive audio deleted. Your document is still here.')
  }else if(action==='export'){
   const blob=await exportBook({...planInput(),title:current.title,parts,position:at},progress)
   check()
   const a=document.createElement('a')
   a.href=URL.createObjectURL(blob);readyLinks.push(a.href)
   a.download=current.title.replace(/[^a-z0-9 -]/gi,'_').slice(0,70)+'.slisten'
   a.textContent='Save recording · '+(blob.size/1048576).toFixed(1)+' MB'
   $('downloads').append(a)
   note('Ready. Tap Save recording below to keep a copy.')
  }else if(action==='import'){
   if(!db||docs.filter(d=>d.type==='Text').length>=30)throw Error('Text library unavailable or full.')
   const d=await importBook(file,Array.from($('naturalVoice').options,o=>o.value),progress)
   try{
    check();$('vaultCancel').disabled=true;dialog.oncancel=e=>e.preventDefault()
    await saveDocument(d)
   }catch(e){if(!docs.includes(d))await documentAudio(d.id).clear();throw e}
   note('Recording imported. Press Play.')
  }else{
   await vault.convert(action,progress)
   note(action==='archive'?'Archived. Play expands blocks as needed.':'Restored on this device.')
  }
 }catch(e){
  if(token===serial)note(cancelled?'Stopped. Completed blocks for existing titles are kept.':e.name==='QuotaExceededError'?'Storage full. Free space and retry.':'Could not '+action+'. '+e.message)
 }finally{compiler?.close();dialog.close();queuePaper(false)}
}

function rememberMode(){
 prefs.wholePaper=$('progressiveMode').checked
 prefs.autoPaper=$('autoPaper').checked
 savePrefs()
}
function rememberVoice(){
 prefs.paperVoices??={}
 prefs.paperVoices[current.id]=$('naturalVoice').value
 savePrefs()
}
function cancelPaper(){
 idleEpoch++;clearTimeout(idleTimer)
 idleCompiler?.close();idleCompiler=null
 $('paperState').textContent=''
}
function queuePaper(allow=true){
 cancelPaper()
 const epoch=idleEpoch
 const valid=()=>epoch===idleEpoch&&!document.hidden&&!running&&!driving&&!previewing&&
  natural()&&$('progressiveMode').checked&&!$('vaultBusy').open
 if(!current||!valid())return
 const auto=allow&&$('autoPaper').checked&&current!==demo
 const status=msg=>{if(valid())$('paperState').textContent=msg}
 status(auto?'Waiting for a quiet moment…':'Checking saved audio…')
 idleTimer=setTimeout(async()=>{
  if(!valid())return
  let compiler
  try{
   const voice=$('naturalVoice').value,vault=documentAudio(current.id)
   const {segments}=await planFor(planInput(),valid),total=segments.length
   if(!total)return status('No readable passages.')
   const count=await vault.coverage(segments,voice,valid)
   if(!valid())return
   const ready='Whole paper ready · '+total+' of '+total+' audio blocks saved. Press Play.'
   if(count===total)return status(ready)
   if(!auto)return status(count+' of '+total+' audio blocks saved. Tap Prep to finish.')
   release()
   rememberVoice()
   compiler=createCompiler({vault:documentAudio(current.id,valid),workers:+$('workerLimit').value,onStorageError:e=>{throw e}})
   idleCompiler=compiler
   status('Preparing the whole paper · '+count+' of '+total+' already saved')
   await compiler.compile(segments,{voice,onBlock:b=>status('Preparing the whole paper · checked '+(b.index+1)+' of '+total+' blocks')})
   status(ready)
  }catch(e){
   status(e.name==='QuotaExceededError'?'Storage full. Free space and try again.':'Preparation interrupted. Tap Prep to resume.')
  }finally{
   compiler?.close()
   if(idleCompiler===compiler)idleCompiler=null
  }
 },auto?3000:100)
}
