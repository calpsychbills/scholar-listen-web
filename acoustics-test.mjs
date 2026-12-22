import assert from 'node:assert/strict';
import {analyzePCM,seamMetrics} from './web/acoustics.js';
const pcm=new Int16Array(24000);pcm.fill(1000,2400,21600);
const a=analyzePCM(pcm);assert.equal(a.seconds,1);assert.equal(a.leadingSilence,.1);assert.equal(a.trailingSilence,.1);assert.equal(a.allQuiet,false);assert.ok(Math.abs(a.quietFraction-.2)<.001);
assert.equal(analyzePCM(new Int16Array(100)).allQuiet,true);
assert.equal(seamMetrics(new Int16Array([0,100]),new Int16Array([100,200])).jump,0);
assert.equal(seamMetrics(new Int16Array([0,100]),new Int16Array([-100,0])).jump,200/32768);
console.log('Acoustic diagnostic checks passed');
