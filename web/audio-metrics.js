// Measurements distinguish cache retrieval from actual inference.
export class AudioMetrics {
 constructor(clock=()=>performance.now()){this.clock=clock;this.reset()}
 reset(){this.started=this.clock();this.jobs=[];this.underruns=0;this.firstPlayback=null}
 record({kind,seconds,elapsedMs}) {
  if(!['inference','cache','decode'].includes(kind)||!Number.isFinite(seconds)||seconds<0||!Number.isFinite(elapsedMs)||elapsedMs<0)throw Error('Invalid audio measurement');
  this.jobs.push({kind,seconds,elapsedMs});if(this.jobs.length>256)this.jobs.shift()
 }
 playback(){if(this.firstPlayback===null)this.firstPlayback=this.clock()-this.started}
 underrun(){this.underruns++}
 snapshot(){
  const kinds={};for(const kind of ['inference','cache','decode']){
   const jobs=this.jobs.filter(j=>j.kind===kind),seconds=jobs.reduce((s,j)=>s+j.seconds,0),ms=jobs.reduce((s,j)=>s+j.elapsedMs,0);
   kinds[kind]={count:jobs.length,seconds,elapsedMs:ms,perJobRate:ms?seconds*1000/ms:null}
  }
  return {startupMs:this.firstPlayback,underruns:this.underruns,...kinds}
 }
}
