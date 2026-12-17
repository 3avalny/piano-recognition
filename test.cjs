const fs=require('node:fs'),assert=require('node:assert/strict');
const innerWidth=950,document={querySelectorAll:()=>['go','stop','demo','next','mix','paper','save','player'].map(id=>({id,pause(){},load(){}}))};
let window={},onresize;
eval(fs.readFileSync('app.js','utf8')+fs.readFileSync('assessment.js','utf8')+`
(async()=>{
for(let j=0;j<200;j++){
 generate();
 assert.deepEqual(bars[0].melody,bars[8].melody);
 assert.deepEqual(bars[1].melody,bars[9].melody);
 assert.equal(bars[7].key,'V');
 assert.deepEqual(bars.slice(-4).map(b=>b.key),['ii6','K','V7','I']);
 for(const b of bars){
  let t=0;for(const n of b.melody){assert.equal(t,n.at);t+=n.len}
  assert.equal(t,2);
 }
 assert(!ui.paper.innerHTML.includes('NaN'));
}
const rate=24000,beat=.8,voice=vocal(rate,beat);
assert.equal(pianoGuide(rate,beat).length,voice.length);
function simulate(shift,wrong){
 const mic=new Float32Array(voice.length);
 function add(time,note){
  const f=440*2**((note-69)/12);
  for(let i=0;i<rate*.65;i++){
   const j=Math.round((time+shift)*rate)+i;
   if(j<mic.length)mic[j]+=.005*Math.sin(2*Math.PI*f*i/rate)*Math.exp(-i/rate*6);
  }
 }
 bars.forEach((bar,i)=>{
  add(i*2*beat,midi(bar.bass)+(wrong?2:0));
  if(!bar.held)bar.rh.forEach((d,k)=>add((i*2+k/2)*beat,midi(d)));
  else bar.c.forEach(d=>add(i*2*beat,midi(d)));
 });
 return {mic,voice,rate,beat};
}
take=simulate(0,false);
const good=assess(take,bars),late=assess(simulate(.17,false),bars),wrong=assess(simulate(0,true),bars);
console.log(good.message,late.message,wrong.message);
assert(good.value>=90&&late.value<65&&wrong.value<65);
for(let mic of [voice,new Float32Array(voice.length)])assert(!assess({...take,mic},bars).rows);
const tracks={};
for(const mode of ['duet','mic','solo','duet']){
 ui.mix.value=mode;render();
 const content=await (await fetch(ui.player.src)).arrayBuffer();
 tracks[mode]=new Int16Array(content,44);
}
let errors=0;
for(let i=0;i<voice.length;i++)if(Math.abs(tracks.duet[i]-.75*(tracks.mic[i]+tracks.solo[i]))>2)errors++;
assert(errors<voice.length*.001);
assert(tracks.mic.every((x,i)=>x*take.mic[i]>=0));
assert(tracks.solo.every((x,i)=>x*voice[i]>=0));
console.log('WAV OK');
})();
`)
