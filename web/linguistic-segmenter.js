// Preserve source text and prefer sentence/clause boundaries near a duration target.
const abbreviation=/(?:\b(?:Dr|Prof|Mr|Mrs|Ms|Fig|Figs|Eq|Ref|Refs|No|vs|et al|e\.g|i\.e|U\.S|cf|approx|al))\.$/i;
export function segmentSpeech(input,{targetSeconds=15,wordsPerMinute=150,maxChars=300}={}){
 if(!Number.isFinite(maxChars)||maxChars<32||!Number.isFinite(targetSeconds)||targetSeconds<=0||!Number.isFinite(wordsPerMinute)||wordsPerMinute<=0)throw Error('Invalid segmentation settings');
 const result=[];let rest=input.trim();
 const duration=s=>s.trim().split(/\s+/u).length*60/wordsPerMinute;
 while(rest.length>maxChars){
  const candidates=[];
  for(const m of rest.matchAll(/\s+/gu)){
   const end=m.index;if(end>maxChars)break;if(end<1)continue;
   const prefix=rest.slice(0,end),tail=rest.slice(end+m[0].length);
   const bare=prefix.replace(/["'”’)\]]+$/u,'');
   const protectedEnd=abbreviation.test(bare)||/\b[A-Z]\.$/.test(bare)||/\b(?:p|n|r|t|F|z)\s*=$/i.test(bare)||/^(?:[=±<>]|\d+(?:\.\d+)?\s*(?:mg|kg|Hz|ms)\b)/u.test(tail);
   if(protectedEnd)continue;
   const weight=/\n\s*\n/u.test(m[0])?95:/[.!?…。]$/u.test(bare)?90:/[;:]$/u.test(bare)?70:/[,—]$/u.test(bare)?40:10;
   const seconds=duration(prefix);
   candidates.push({end,score:weight-4*Math.abs(seconds-targetSeconds)-(end<maxChars*.35?60:0)});
  }
  candidates.sort((a,b)=>b.score-a.score||b.end-a.end);
  let end=candidates[0]?.end;
  if(!end){const space=rest.slice(0,maxChars+1).lastIndexOf(' ');end=space>0?space:Array.from(rest.slice(0,maxChars)).join('').length;if(/[\uD800-\uDBFF]$/.test(rest.slice(0,end)))end--;}
  result.push(rest.slice(0,end).trim());rest=rest.slice(end).trim();
 }
 if(rest)result.push(rest);return result;
}
