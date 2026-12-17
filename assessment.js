// Compare the low register of the microphone signal with the written bass.
// The generated solo never has a fundamental below A4.
function assess({mic,rate,beat},score){
 const levels=[],rows=[];
 const hop=Math.round(rate*.01),windowSize=Math.round(rate*.15);
 let sum=0,peak=0;
 for(let i=0;i<mic.length;i+=hop){
  let e=0;
  for(let j=i;j<Math.min(i+hop,mic.length);j++){
   e+=mic[j]*mic[j];peak=Math.max(peak,Math.abs(mic[j]));
  }
  sum+=e;levels.push(Math.sqrt(e/hop));
 }
 const rms=Math.sqrt(sum/mic.length);
 const insufficient=reason=>({message:reason+' Оценку не выставляю. Попробуйте записать в проводных наушниках, поставив микрофон ближе к пианино.'});
 if(rms<.00015)return insufficient('Запись слишком тихая.');
 // Hann-windowed Goertzel measurements for each bass note.
 const weights=Float32Array.from({length:windowSize},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/windowSize));
 function power(start,note){
  const c=2*Math.cos(2*Math.PI*440*2**((note-69)/12)/rate);
  let a=0,b=0;
  for(let i=0;i<windowSize;i++){
   let y=mic[start+i]*weights[i]+c*a-b;b=a;a=y;
  }
  return 16*(a*a+b*b-c*a*b)/(windowSize*windowSize);
 }
 let evidence=0;
 for(let [index,bar] of score.entries()){
  const start=index*2*beat,expected=midi(bar.bass);
  let bass=false,heard=false;
  for(let offset of [.055,.17,.30]){
   const p=Math.round(rate*(start+offset));
   let max=0,best=0;
   for(let n=45;n<=58;n++){
    const v=power(p,n);if(v>max){max=v;best=n}
   }
   if(max>rms*rms*.001&&max>1e-10){
    heard=true;if(best===expected)bass=true;
   }
  }
  evidence+=Number(heard);
  rows.push({bass,hits:0,total:index===15?1:4});
 }
 if(evidence<5)return insufficient('В нижнем регистре слишком мало различимых звуков.');
 // Positive changes in short-term energy. Keep one onset per 100 ms.
 const events=[];
 for(let i=0;i<levels.length-2;i++){
  const before=((levels[i-1]||0)+(levels[i-2]||0)+(levels[i-3]||0))/3;
  const after=(levels[i]+levels[i+1]+levels[i+2])/3;
  const rise=after-before;
  if(rise<Math.max(rms*.12,before*.32))continue;
  let time=(i+1)*hop/rate,prev=events.at(-1);
  if(prev&&time-prev.time<.1){if(rise>prev.rise)Object.assign(prev,{time,rise})}
  else events.push({time,rise});
 }
 const attacks=rows.flatMap((r,i)=>Array.from({length:r.total},(_,j)=>({r,time:(2*i+j/2)*beat})));
 const tolerance=Math.min(.10,beat*.14);
 for(const a of attacks)if(events.some(e=>Math.abs(e.time-a.time)<=tolerance))a.r.hits++;
 const hits=rows.reduce((s,r)=>s+r.hits,0),bass=rows.filter(r=>r.bass).length;
 const rhythm=hits/attacks.length;
 const value=Math.round(100*(rhythm+bass/16)/2);
 const review=rows.map((r,i)=>({...r,i:i+1})).sort((a,b)=>(+a.bass+a.hits/a.total)-(+b.bass+b.hits/b.total)).filter(r=>!r.bass||r.hits<r.total).slice(0,3);
 return {value,rows,review,message:(value>=85?'Уверенный дубль':value>=65?'Хорошая основа':'Есть что перепроверить')+' · '+value+'/100',
 detail:'Бас совпал в '+bass+' из 16 тактов. В пределах ±'+Math.round(tolerance*1000)+' мс от пульса услышано '+hits+' из '+attacks.length+' ожидаемых атак.',
 tip:bass/16<rhythm?'Попробуйте сыграть с солистом только бас по половинным.':hits<attacks.length?'Попробуйте пройти фигурацию ровными восьмыми в темпе ♩ 60.':'Попробуйте новый фрагмент в этом темпе.'};
}
