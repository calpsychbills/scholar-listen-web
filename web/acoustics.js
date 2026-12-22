// Trim only long edge silence; retain a natural pause and protect quiet consonants.
export function trimEdges(pcm,keep=2400){
 let first=0,last=pcm.length-1
 while(first<pcm.length&&Math.abs(pcm[first])<80)first++
 while(last>first&&Math.abs(pcm[last])<80)last--
 if(first>=last)return pcm
 return pcm.slice(Math.max(0,first-keep),Math.min(pcm.length,last+1+keep))
}

// Diagnostic measurements only; do not modify speech based on these estimates.
export function analyzePCM(pcm,{sampleRate=24000,threshold=80}={}){
 if(!(pcm instanceof Int16Array)||!pcm.length||sampleRate<=0)throw Error('Invalid PCM');
 let sum=0,peak=0,first=pcm.length,last=-1,clipped=0;
 for(let i=0;i<pcm.length;i++){const x=pcm[i],a=Math.abs(x);sum+=x*x;peak=Math.max(peak,a);if(a>=32767)clipped++;if(a>=threshold){first=Math.min(first,i);last=i}}
 const frame=Math.max(1,Math.round(sampleRate*.02));let quiet=0,frames=0;
 for(let i=0;i<pcm.length;i+=frame){let e=0;const end=Math.min(i+frame,pcm.length);for(let j=i;j<end;j++)e+=pcm[j]**2;if(Math.sqrt(e/(end-i))<threshold)quiet++;frames++}
 return {seconds:pcm.length/sampleRate,rms:Math.sqrt(sum/pcm.length)/32768,peak:peak/32768,clipped,
 leadingSilence:first/sampleRate,trailingSilence:(last<0?pcm.length:pcm.length-1-last)/sampleRate,quietFraction:quiet/frames,allQuiet:last<0};
}
export function seamMetrics(left,right){
 if(!left.length||!right.length)throw Error('Empty seam');
 return {jump:Math.abs(right[0]-left[left.length-1])/32768,
 slopeJump:Math.abs((right[1]??right[0])-right[0]-(left[left.length-1]-(left[left.length-2]??left[0])))/32768};
}
