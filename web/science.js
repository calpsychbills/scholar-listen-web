// Speech transformations only. Keep the paper and its displayed passages intact.
const comparisons = {
 '<':'less than','>':'greater than','≤':'less than or equal to','≥':'greater than or equal to',
 '<=':'less than or equal to','>=':'greater than or equal to','=':'equals','±':'plus or minus'
}
const units = {mg:'milligrams',kg:'kilograms',mL:'milliliters',mm:'millimeters',ms:'milliseconds',Hz:'hertz',kHz:'kilohertz','μg':'micrograms','µg':'micrograms','°C':'degrees Celsius'}
function science(s){
 return s
  .replace(/\b(?:DNA|RNA|mRNA|MRI|fMRI|EEG|ECG|ADHD|PTSD|CBT|RCT|CNS|BDNF|HPA|HRV|SSRI|IQ|ANOVA|SD|SEM)\b/g,x=>x==='ANOVA'?'uh NOH vuh':x.toUpperCase().split('').join(' '))
  .replace(/(\d+(?:\.\d+)?)\s*%\s*CI\b/g,'$1 percent confidence interval')
  .replace(/(\b[pPrRnN]|\d)\s*(<=|>=|[<>=≤≥±])\s*(?=[−+-]?(?:\d|\.\d))/g,(_,a,op)=>a+' '+comparisons[op]+' ')
  .replace(/(^|[\s(])([−-])(?=\d|\.\d)/g,'$1minus ')
  .replace(/(^|[\s(])\.(?=\d)/g,(_,space)=>space+'0.')
  .replace(/(\d)\s*(mg|kg|mL|mm|ms|Hz|kHz|μg|µg|°C)\b/g,(_,n,u)=>n+' '+units[u])
  .replace(/\b(\d+)\.(\d+)\b/g,(_,a,b)=>a+' point '+b.split('').join(' '))
  .replace(/(\d)\s*%/g,'$1 percent')
}
export function pronunciation(entries,enabled){
 const terms=new Map(entries.map(([term,value])=>[term.toLowerCase(),value]))
 const keys=[...terms.keys()].sort((a,b)=>b.length-a.length).map(k=>k.replace(/[.*+?^$()|[\]\\]/g,'\\$&'))
 const pattern=keys.length?new RegExp('(?<![\\p{L}\\p{N}_])('+keys.join('|')+')(?![\\p{L}\\p{N}_])','giu'):null
 const convert=enabled?science:s=>s
 return passage=>pattern?passage.split(pattern).map((s,i)=>i%2?terms.get(s.toLowerCase())??s:convert(s)).join(''):convert(passage)
}
