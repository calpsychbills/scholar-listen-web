// Trim only long edge silence; retain a natural pause and protect quiet consonants.
export function trimEdges(pcm,keep=2400){
 let first=0,last=pcm.length-1
 while(first<pcm.length&&Math.abs(pcm[first])<80)first++
 while(last>first&&Math.abs(pcm[last])<80)last--
 if(first>=last)return pcm
 return pcm.slice(Math.max(0,first-keep),Math.min(pcm.length,last+1+keep))
}
