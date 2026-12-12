// Piano Recognition Lab v0.1 — monophonic pitch detector, no dependencies.
export function detect(raw,rate,gate=-55){
  let sum=0;for(const v of raw)sum+=v*v;const rms=Math.sqrt(sum/raw.length),db=20*Math.log10(rms+1e-12);
  if(db<gate)return {db,yin:null,mpm:null};
  const dec=Math.max(1,Math.floor(rate/22000)),sr=rate/dec,n=Math.floor(raw.length/dec);
  const x=new Float32Array(n);let mean=0;
  for(let i=0;i<n;i++){let v=0;for(let k=0;k<dec;k++)v+=raw[i*dec+k];x[i]=v/dec;mean+=x[i]}
  mean/=n;for(let i=0;i<n;i++)x[i]-=mean;
  const lo=Math.max(2,Math.floor(sr/4500)),hi=Math.min(Math.ceil(sr/24),Math.floor(n/2)),w=n-hi;
  if(hi<=lo+2)return {db,yin:null,mpm:null};
  const d=new Float64Array(hi+2),ns=new Float64Array(hi+2),cm=new Float64Array(hi+2);cm[0]=1;ns[0]=1;
  let cumulative=0;
  for(let lag=1;lag<=hi;lag++){
    let dd=0,cross=0,power=0;
    for(let i=0;i<n-lag;i++){const a=x[i],b=x[i+lag],z=a-b;if(i<w)dd+=z*z;cross+=a*b;power+=a*a+b*b}
    d[lag]=dd;cumulative+=dd;cm[lag]=cumulative?dd*lag/cumulative:1;ns[lag]=power?2*cross/power:0;
  }
  function interp(a,i){if(i<=0||i>=hi)return i;const l=a[i-1],c=a[i],r=a[i+1],den=l-2*c+r;return i+(Math.abs(den)>1e-12?Math.max(-.5,Math.min(.5,.5*(l-r)/den)):0)}
  function result(a,i,score,algorithm){
    if(!i)return null;
    let tau=interp(a,i)*dec;
    const first=Math.max(2,Math.floor(tau-dec-1)),last=Math.min(raw.length/4,Math.ceil(tau+dec+1));
    let best=-Infinity,idx=0;const values=[];
    const start=Math.max(0,raw.length-4096),end=raw.length-Math.ceil(last)-1;
    for(let k=first;k<=last;k++){let p=0,c=0;for(let j=start;j<end;j++){let u=raw[j],v=raw[j+k];p+=u*u+v*v;c+=2*u*v}const s=p?c/p:0;values[k]=s;if(s>best){best=s;idx=k}}
    if(idx>first&&idx<last){const l=values[idx-1],c=values[idx],r=values[idx+1],den=l-2*c+r;tau=idx+(Math.abs(den)>1e-12?Math.max(-.5,Math.min(.5,.5*(l-r)/den)):0)}
    const hz=rate/tau,m=69+12*Math.log2(hz/440),midi=Math.round(m);
    return midi>=21&&midi<=108?{hz,midi,cents:100*(m-midi),score,algorithm}:null;
  }
  let yi=0;for(let i=lo;i<hi;i++){if(cm[i]<.18&&cm[i]<=cm[i-1]&&cm[i]<cm[i+1]){yi=i;break}}
  if(!yi){let b=lo;for(let i=lo+1;i<hi;i++)if(cm[i]<cm[b])b=i;if(cm[b]<.25)yi=b}
  let peaks=[],positive=false,seenNegative=false;
  for(let i=1;i<hi;i++){if(ns[i]<=0){seenNegative=true;positive=false}else if(seenNegative){if(!positive)positive=true;if(i>=lo&&ns[i]>=ns[i-1]&&ns[i]>ns[i+1])peaks.push(i)}}
  let max=0;for(const i of peaks)max=Math.max(max,ns[i]);const mi=peaks.find(i=>ns[i]>=Math.max(.65,max*.88))||0;
  return {db,yin:result(cm,yi,yi?1-cm[yi]:0,"YIN"),mpm:result(ns,mi,mi?ns[mi]:0,"MPM")};
}
