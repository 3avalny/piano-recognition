// Run with node patterns.cjs /path/to/mozart_piano_sonatas/notes
const fs=require('node:fs'),freq={};let total=0;
function count(str){
 const [head,...rows]=str.trim().split('\n'),fields=head.split('\t'),notes=new Map;
 for(const row of rows){
 const a=Object.fromEntries(row.split('\t').map((x,i)=>[fields[i],x]));
 if(+a.mn>8||a.staff!='1'||a.voice!='1'||a.gracenote||!a.name||a.tied==='-1'||a.tied==='0'||!a.quarterbeats)continue;
 const ratio=x=>x.split("/").reduce((p,v)=>p/v*1),t=Number(ratio(a.quarterbeats)),d='CDEFGAB'.indexOf(a.name[0])+7*a.octave;
 if(!notes.has(t)||notes.get(t).d<d)notes.set(t,{t,d,len:Number(ratio(a.duration_qb))});
 }
 const z=[...notes.values()].sort((a,b)=>a.t-b.t);
 for(let i=2;i<z.length;i++){
 const [a,b,c]=z.slice(i-2,i+1);
 if(Math.abs(a.t+a.len-b.t)>.001||Math.abs(b.t+b.len-c.t)>.001)continue;
 const key=[b.d-a.d,c.d-b.d];freq[key]=(freq[key]||0)+1;total++;
 }
}
for(const k of [279,280,281,282,283,284,309,310,311,330,331,332,333,457,533,545,570,576]){
 for(const movement of [1,2]){
  const tsv=fs.readFileSync(process.argv[2]+'/K'+k+'-'+movement+'.notes.tsv','utf8');
  count(tsv.split('\n').slice(0,300).join('\n'));
 }
}
console.log(total,Object.entries(freq).sort((a,b)=>b[1]-a[1]).slice(0,12));
