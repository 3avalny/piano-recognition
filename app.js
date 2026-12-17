'use strict';
const $=id=>document.getElementById(id);
const ui=Object.fromEntries([...document.querySelectorAll('[id]')].map(e=>[e.id,e]));
const tones=[0,2,4,5,7,9,11];
const midi=d=>60+12*Math.floor(d/7)+tones[(d+70)%7];
// Diatonic steps relative to C4. Upper voices are ordered low to high.
const chords={
 I:[-7,[0,2,4]], I6:[-5,[0,2,4]], IV:[-4,[0,3,5]],
 V6:[-8,[-1,1,4]], V:[-3,[-1,1,4]], vi:[-2,[0,2,5]],
 ii6:[-4,[1,3,5]], K:[-3,[0,2,4]], V7:[-3,[-1,1,3]]
};
const pick=a=>a[Math.floor(Math.random()*a.length)];
let bars=[],width;
// Each group occupies one beat. A pair of pitches means two eighths.
function generate(){
 const [a,b]=pick([
  [[[9,8],[7,8]],[[8,7],[6]]],
  [[[7,8],[9]],[[8,9],[8,6]]],
  [[[9],[10,9]],[[8],[7,6]]],
  [[[7,9],[8,7]],[[6,7],[8]]],
  [[[9,10],[9,8]],[[8,9],[8]]],
  [[[7],[8,9]],[[8,7],[6]]]
 ]);
 const move=(groups,n)=>groups.map(g=>g.map(d=>d+n));
 // A two-bar chain, transposed up one scale step over IV and V6.
 const chain=pick([[[5,6],[7]],[[5],[7,5]],[[5,7],[6,5]],[[7,6],[5,7]]]);
 const lift=pick([[[7,8],[9,10]],[[7],[9,10]],[[9,8],[7,9]]]);
 const close=pick([[[8,7],[6]],[[8],[6]],[[8,9],[8,6]]]);
 const pattern=pick([[0,2,1,2],[0,1,2,1]]);
 const variant=pick([0,1]);
 const plan=[
  ['I',a],['V6',b],
  ['I',lift],['I6',[[11],[9]]],
  ['IV',chain],['V6',move(chain,1)],
  ['K',[[7],[9]]],['V',[[8]]],
  ['I',a],['V6',b],
  [variant?'vi':'I6',lift],['IV',[[10],[9,10]]],
  ['ii6',pick([[[12,11],[10,8]],[[12],[11,10]],[[10,11],[12,10]]])],
  ['K',pick([[[9],[8,9]],[[9,10],[9]]])],['V7',close],['I',[[7]]]
 ];
 bars=plan.map(([key,groups],i)=>{
  const [bass,c]=chords[key],held=i===7||i===15;
  const melody=groups.flatMap((group,j)=>group.map((d,k)=>({
    d,at:j+k/group.length,len:2/groups.length/group.length
  })));
  const order=[6,13,14].includes(i)?[0,1,2,1]:pattern;
  return {key,bass,c,melody,held,rh:order.map(n=>c[n])};
 });
 draw();
}
function draw(){
 width=innerWidth<680?2:4;
 let out='';
 for(let row=0;row<16;row+=width){
 const w=92+width*190;
 let s='',line=(x,y,X,Y,t=1)=>s+='<path stroke="currentColor" stroke-width="'+t+'" d="M'+x+' '+y+'L'+X+' '+Y+'"/>',
 label=(x,y,a,size)=>s+='<text x="'+x+'" y="'+y+'" font-family="Georgia,serif" font-size="'+size+'">'+a+'</text>';
 for(let y of [34,124,209]){
 for(let j=0;j<5;j++)line(9,y+j*9,w-6,y+j*9);
 if(y!==209)s+='<path transform="translate(29 '+(y+27)+')" fill="none" stroke="currentColor" stroke-width="2.5" d="M-4 7C-13 -6 11 -14 11 0C11 15 -14 13 -12 -2C-10 -16 14 -23 3 -39C-7 -31 2 -12 5 13Q8 29 -4 23"/><circle cx="25" cy="'+(y+49)+'" r="3"/>';
 else s+='<path d="M17 240 C38 230 32 203 19 215 C34 214 29 236 17 240" fill="currentColor"/><circle cx="20" cy="219" r="4"/><circle cx="37" cy="213" r="1.7"/><circle cx="37" cy="223" r="1.7"/>';
 if(!row){label(53,y+17,2,21);label(53,y+35,4,21)}
 }
 line(9,34,9,245);line(5,124,5,245,3);
 label(14,19,row+1,13);
 for(let j=0;j<width;j++){
 let i=row+j,x=76+190*j,{bass,c,melody,rh}=bars[i];
 s+='<rect id="bar'+i+'" x="'+x+'" y="24" width="190" height="235" fill="#daa43c" opacity="0"/>';
 const note=(a,y,base,half,dir,len=30)=>{
 for(let l=base-9;l>=y;l-=9)line(a-9,l,a+9,l);
 for(let l=base+45;l<=y;l+=9)line(a-9,l,a+9,l);
 s+='<ellipse cx="'+a+'" cy="'+y+'" rx="5.5" ry="3.7" transform="rotate(-20 '+a+' '+y+')" stroke="currentColor" stroke-width="1.6" fill="'+(half?'white':'currentColor')+'"/>';
 line(a+dir*5,y,a+dir*5,y-dir*len,1.5);
 };
 melody.forEach(({d,at,len},k)=>{
  const a=x+22+at*90,y=79-d*4.5;
  if(len!==.5){note(a,y,34,len===2,d>=6?-1:1);return}
  if(!Number.isInteger(at))return;
  const other=79-melody[k+1].d*4.5,beam=Math.max(y,other)+29;
  note(a,y,34,false,-1,beam-y);note(a+45,other,34,false,-1,beam-other);
  line(a-5,beam,a+40,beam,4);
 });
 if(i===7)label(x+164,32,'’',25);
 if(i===15){line(x+185,34,x+185,70,3);line(x+185,124,x+185,245,3)}
 note(x+22,200-bass*4.5,209,true,bass>=-6?-1:1);
 if(bars[i].held)c.forEach(d=>note(x+22,169-d*4.5,124,true,1));
 else for(let k of [0,2]){
 let a=x+22+k*45,ys=rh.slice(k,k+2).map(d=>169-d*4.5),beam=Math.min(...ys)-30;
 ys.forEach((y,m)=>note(a+45*m,y,124,false,1,y-beam));line(a+5,beam,a+50,beam,4);
 }
 line(x+190,34,x+190,70);line(x+190,124,x+190,245);
 }
 out+='<svg viewBox="0 0 '+w+' 270" aria-label="Такты с '+(row+1)+'">'+s+'</svg>';
 }
 ui.paper.innerHTML=out;
}
generate();onresize=()=>{if(width!==(innerWidth<680?2:4))draw()};
function vocal(rate,beat){
 const data=new Float32Array(Math.ceil(32*beat*rate));
 bars.forEach(({melody},i)=>melody.forEach(({d,at,len},k)=>{
 const breath=k===melody.length-1&&[3,7,11,15].includes(i);
 const arc=[.84,.87,.92,1,.82,.89,.93,.76,.81,.85,.94,1,1.09,.98,.88,.79][i];
 const start=Math.round((2*i+at)*beat*rate),dur=beat*len-(breath ? .15 : .014);
 let freq=440*2**((midi(d)-69)/12),p=0;
 const amp=Array.from({length:10},(_,h)=>{
 const f=(h+1)*freq;
 return (.7+2*Math.exp(-(((f-800)/200)**2))+1.6*Math.exp(-(((f-1200)/220)**2))+.65*Math.exp(-(((f-2850)/360)**2)))/(h+1);
 });
 for(let n=0;n<dur*rate;n++){
 let t=n/rate;p+=2*Math.PI*freq/rate*(1+.006*Math.sin(33*t)*Math.min(1,t*4));
 let a=0;for(let h=0;h<10;h++)a+=amp[h]*Math.sin((h+1)*p);
 data[start+n]=.15*arc*a*Math.min(1,t/.045,(dur-t)/.09)*(1-.2*t/dur);
 }
 }));
 return data;
}
function inputOptions(id){
 const audio={echoCancellation:false,noiseSuppression:false,autoGainControl:false};
 if(id)audio.deviceId={exact:id};
 return {audio};
}
async function openMic(r){
 const id=ui.input.value,devices=navigator.mediaDevices;
 const stream=await devices.getUserMedia(inputOptions(id));
 if(run!==r){stream.getTracks().forEach(t=>t.stop());return}
 r.stream=stream;
 const track=stream.getAudioTracks()[0];
 const identify=()=>{
  const settings=track.getSettings?.()||{};
  const label=track.label||'Название недоступно';
  ui.source.textContent='Вход браузера · '+label+(/airpods|bluetooth/i.test(label)?' · Проверьте выбор микрофона в Пункте управления.':'')+(settings.echoCancellation?' · Эхоподавление активно':'');
 };
 identify();
 track.onended=()=>{if(run===r){finish();ui.status.textContent='Микрофон отключён'}};
 if(devices.enumerateDevices){
  devices.enumerateDevices().then(list=>{
   if(run!==r)return;
   ui.input.replaceChildren(new Option('Системный вход',''));
   for(const d of list.filter(d=>d.kind==='audioinput'&&d.deviceId)){
    ui.input.add(new Option(d.label||'Микрофон '+ui.input.length,d.deviceId));
   }
   ui.input.value=id;
  }).catch(()=>{});
 }
 r.input=r.ctx.createMediaStreamSource(stream);
 const meter=r.ctx.createAnalyser();meter.fftSize=2048;r.input.connect(meter);
 const data=new Float32Array(meter.fftSize);
 let peak=-90;
 ui.level.hidden=false;
 r.watch=setInterval(()=>{
  meter.getFloatTimeDomainData(data);
  let v=0;for(const x of data)v=Math.max(v,Math.abs(x));
  const db=Math.max(-90,Math.round(20*Math.log10(v)));
  peak=Math.max(peak,db);
  ui.level.value=db;
  ui.signal.textContent=(track.muted?'Вход заглушён':db<=-90?'Нет сигнала':db+' дБ')+' · Пик '+peak+' дБ';
  identify();
 },80);
}
let run,take,url;
function finish(done=false){
 let r=run;if(!r)return;run=null;
 clearInterval(r.timer);clearInterval(r.watch);ui.level.hidden=true;r.stream?.getTracks().forEach(t=>t.stop());
 if(r.node){r.node.onaudioprocess=null;r.node.disconnect()}
 r.ctx.close();$('bar'+r.bar)?.setAttribute('opacity',0);
 for(let id of ['go','demo','guide','tempo','next','check','input'])ui[id].disabled=false;
 ui.stop.disabled=true;ui.status.textContent=done?'Готово':'Остановлено';
 if(done&&r.mic){
 take=r;ui.result.hidden=false;ui.mix.value='duet';
 r.analysis=assess(r,bars);
 render();
 const a=r.analysis;
 ui.report.innerHTML='<b>'+a.message+'</b>';
 if(a.rows){
  ui.report.innerHTML+='<p>'+a.detail+' '+a.tip+'</p><aside>Пробная оценка · 50% бас, 50% атаки. Педаль, легато, шум и задержка устройства могут исказить результат. Верхние ноты и выразительность не оцениваются.</aside>';
  if(a.review.length)ui.report.append('Послушать с такта ');
  for(const item of a.review){
   const btn=document.createElement('button');
   btn.textContent=item.i+' · '+(!item.bass?'проверить бас':'атаки '+item.hits+'/'+item.total);
   btn.onclick=()=>{ui.player.currentTime=Math.max(0,(item.i-1)*2*r.beat-.22);ui.player.play()};
   ui.report.append(btn);
  }
 }
 }
 if(done)scrollTo(0,0);
}
function render(){
 if(!take)return;
 const {rate,mic,voice}=take,mode=ui.mix.value;
 ui.player.pause();
 const gain=(samples,target,limit)=>{
  let sum=0,peak=0;
  for(const v of samples){sum+=v*v;peak=Math.max(peak,Math.abs(v))}
  return Math.min(limit,target/Math.max(.00001,Math.sqrt(sum/samples.length)),.95/Math.max(.00001,peak));
 };
 const piano=gain(mic,.16,120),solo=gain(voice,.10,4);
 const bytes=new DataView(new ArrayBuffer(44+mic.length*2));
 const str=(i,s)=>[...s].forEach((c,k)=>bytes.setUint8(i+k,c.charCodeAt(0)));
 str(0,'RIFF');str(8,'WAVEfmt ');str(36,'data');
 for(let [i,v] of [[4,36+mic.length*2],[16,16],[24,rate],[28,2*rate],[40,2*mic.length]])bytes.setUint32(i,v,true);
 for(let [i,v] of [[20,1],[22,1],[32,2],[34,16]])bytes.setUint16(i,v,true);
 for(let i=0;i<mic.length;i++){
 let v=mode==='mic'?mic[i]*piano:mode==='solo'?voice[i]*solo:.75*(mic[i]*piano+voice[i]*solo);
 bytes.setInt16(44+i*2,32767*Math.max(-1,Math.min(1,v)),true);
 }
 const previous=url;
 url=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));
 ui.save.href=url;ui.save.download=mode+'.wav';
 ui.player.src=url;ui.player.load();
 if(previous)URL.revokeObjectURL(previous);
}
// Optional study playback. Never mix the guide into a microphone take.
function pianoGuide(rate,beat){
 const audio=new Float32Array(Math.ceil(32*beat*rate));
 function hit(d,time,length){
  const f=440*2**((midi(d)-69)/12),start=Math.round(time*beat*rate);
  for(let j=0;j<length*beat*rate&&start+j<audio.length;j++){
   const t=j/rate,p=2*Math.PI*f*t;
   audio[start+j]+=.105*Math.min(1,t/.005,(length*beat-t)/.035)*Math.exp(-3*t)*
    (Math.sin(p)+.38*Math.sin(2.001*p)+.18*Math.sin(3.005*p));
  }
 }
 bars.forEach(({bass,c,held,rh},i)=>{
  hit(bass,2*i,2);
  if(held)c.forEach(d=>hit(d,2*i,2));
  else rh.forEach((d,j)=>hit(d,2*i+j/2,.5));
 });
 return audio;
}
async function begin(record,guide=false,testing=false){
 if(run)return;
 ui.player.pause();
 let r;
 try{
 const ctx=new AudioContext(),rate=ctx.sampleRate,beat=60/parseInt(ui.tempo.value.slice(2));
 run=r={ctx,rate,beat,bar:-1};
 for(let id of ['go','demo','guide','tempo','next','check','input'])ui[id].disabled=true;
 ui.stop.disabled=false;ui.status.textContent=record?'Проверка микрофона…':'Подготовка…';
 await ctx.resume();if(run!==r)return;
 if(record){
 await openMic(r);if(run!==r)return;
 if(r.ctx.state==='suspended')await r.ctx.resume();
 if(run!==r)return;
 if(testing){ui.status.textContent='Сыграйте аккорд · затем Стоп';return}
 }
 const voice=r.voice=vocal(rate,beat),buf=ctx.createBuffer(1,voice.length,rate);
 if(guide){
  const piano=pianoGuide(rate,beat);
  buf.copyToChannel(voice.map((v,i)=>.78*v+piano[i]),0);
 }else buf.copyToChannel(voice,0);
 const src=ctx.createBufferSource();src.buffer=buf;src.connect(ctx.destination);
 const count=ctx.currentTime+(guide ? .1 : 20),start=count+beat*4;
 if(record){
 r.mic=new Float32Array(voice.length);
 const node=r.node=ctx.createScriptProcessor(1024,1,1);
 r.input.connect(node);node.connect(ctx.destination);
 let cursor;
 node.onaudioprocess=e=>{
 const pos=cursor??Math.round((ctx.currentTime-start-(ctx.outputLatency||0))*rate)-1024;
 cursor=pos+1024;
 const data=e.inputBuffer.getChannelData(0);
 if(pos+data.length>0&&pos<voice.length)r.mic.set(data.subarray(Math.max(0,-pos),voice.length-pos),Math.max(0,pos));
 };
 }
 for(let k=0;k<4;k++){
 const o=ctx.createOscillator(),g=ctx.createGain(),t=count+beat*k;
 o.frequency.value=k===0?990:660;g.gain.setValueAtTime(.22,t);g.gain.exponentialRampToValueAtTime(.001,t+.07);
 o.connect(g).connect(ctx.destination);o.start(t);o.stop(t+.08);
 }
 src.start(start);
 const show=i=>{
 const el=$('bar'+i);el.setAttribute('opacity','.19');
 const rect=el.getBoundingClientRect(),top=ui.go.parentElement.offsetHeight+12;
 if(rect.bottom>innerHeight||rect.top<top)scrollBy(0,rect.top-top);
 };
 ui.result.hidden=true;show(0);r.bar=0;
 r.timer=setInterval(()=>{
 const t=ctx.currentTime;
 if(t<count)ui.status.textContent='Просмотр · '+Math.ceil(count-t)+' с';
 else if(t<start)ui.status.textContent='Отсчёт · '+(1+Math.floor((t-count)/beat));
 else if(t<start+32*beat){
 const i=Math.floor((t-start)/(2*beat));
 ui.status.textContent=(record?'● ':'')+'Такт '+(i+1)+' / 16';
 if(i!==r.bar){$('bar'+r.bar).setAttribute('opacity',0);show(i);r.bar=i}
 }else if(t>start+32*beat+.35)finish(true);
 },45);
 }catch(e){if(run!==r)return;finish();ui.status.textContent=e.name==='OverconstrainedError'?'Выберите системный вход':'Проверьте доступ к звуку и микрофону';console.error(e)}
}
if(ui.guide)ui.guide.onclick=()=>begin(false,true);
if(ui.check){
 ui.check.onclick=()=>begin(true,false,true);
 ui.input.onchange=()=>{ui.signal.textContent='';ui.source.textContent='Нажмите «Проверить микрофон» для нового входа'};
}
ui.go.onclick=()=>begin(true);ui.demo.onclick=()=>begin(false);ui.stop.onclick=()=>finish();
ui.next.onclick=()=>{ui.player.pause();generate();ui.status.textContent='Новые ноты';ui.result.hidden=true};
ui.mix.onchange=render;
window.onpagehide=()=>finish();

