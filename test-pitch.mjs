import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const src=await readFile(new URL('./pitch.js',import.meta.url),'utf8');
const {detect}=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
let total=0,yin=0,mpm=0,failures=[];
for(const rate of [44100,48000])for(const harmonics of [false,true]){
  for(let m=21;m<=108;m++){
    const hz=440*2**((m-69)/12),raw=new Float32Array(8192);
    for(let i=0;i<raw.length;i++){const t=i/rate;raw[i]=.25*Math.sin(2*Math.PI*hz*t)+(harmonics?.09*Math.sin(4*Math.PI*hz*t)+.035*Math.sin(6*Math.PI*hz*t):0)}
    const d=detect(raw,rate);total++;yin+=Number(d.yin?.midi===m);mpm+=Number(d.mpm?.midi===m);
    if(d.yin?.midi!==m||d.mpm?.midi!==m)failures.push({rate,harmonics,m,yin:d.yin?.midi,mpm:d.mpm?.midi});
  }
}
const silent=detect(new Float32Array(8192),48000);
assert.equal(silent.yin,null);assert.equal(silent.mpm,null);
console.log(JSON.stringify({total,yin,mpm,failures,silence:'pass'},null,2));
// Regression thresholds for this synthetic smoke test, not real-world acceptance criteria.
assert.ok(yin>=350 && mpm>=350);
