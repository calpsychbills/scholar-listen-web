import assert from 'node:assert/strict';
import {buildSpeechPlan} from './web/speech-plan.js';
const text='Dr. Smith measured 5 mg of protein. '.repeat(20).trim();
const p=buildSpeechPlan([{start:4,text},{start:9,text:'Next section.'}],{maxChars:100});
assert.equal(p.segments.slice(0,-1).join(' '),text);
assert.equal(p.indexForSource(4),0);assert.equal(p.sourceForIndex(p.segments.length-1),9);
assert.equal(p.indexForSource(10),null);assert.ok(p.segments.every(s=>s.length<=100));
console.log('Speech plan mapping checks passed');

const pair=buildSpeechPlan(['Alpha.','Beta.','Results','Gamma.'],{joins:[0]})
assert.deepEqual(pair.segments,['Alpha. Beta.','Results','Gamma.'])
assert.equal(pair.indexForSource(1),0)
assert.equal(pair.indexForSource(2),1)
assert.throws(()=>buildSpeechPlan(['Foo.','Bar.'],{joins:[1]}))
