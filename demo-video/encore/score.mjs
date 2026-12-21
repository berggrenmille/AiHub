// Neon Fox · 120 bpm. All music and foley synthesized at 48 kHz.
import fs from 'node:fs';

import os from 'node:os';
import path from 'node:path';
const SR=48000, N=28*SR;
const {sin,cos,PI,pow,exp,abs,tanh,max,min,round,floor,sqrt}=Math;
const tau=PI*2, hz=n=>440*pow(2,(n-69)/12);
let seed=153847;
function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const noise=()=>random()*2-1;
const bus=()=>[new Float32Array(N),new Float32Array(N)];
const music=bus(),fx=bus(),verb=bus(),out=bus();
const env=(t,a,b)=>min(1,t/a)*exp(-t/b);
function put(dst,when,dur,level,pan,send,gen){
  const at=round(when*SR),end=min(N,at+round(dur*SR)),l=level*sqrt((1-pan)*.5),r=level*sqrt((1+pan)*.5);
  for(let i=at;i<end;i++){
    const t=(i-at)/SR;
    const v=gen(t)*min(1,(end-i)/154);
    dst[0][i]+=v*l;dst[1][i]+=v*r;
    if(send){verb[0][i]+=v*l*send;verb[1][i]+=v*r*send}
  }
}
function key(at,n,len,vol,pan=0){
  const f=tau*hz(n), phase=noise()*.2;
  put(music,at,len+.35,vol,pan,.32,t=>{
    const a=f*t,hammer=exp(-19*t),mod=1.38*hammer+.27*exp(-1.6*t);
    const v=.77*sin(a+mod*sin(2.001*a))+.17*sin(a*1.0021+phase)+.13*sin(a*2.002)*exp(-2*t)+.06*hammer*sin(a*4.02);
    return env(t,.004,1.35)*v*exp(-max(0,t-len)*13)
  });
}
function pluck(at,n,len,vol,pan=0,send=.27,dst=music){
  const f=tau*hz(n);
  put(dst,at,len*3,vol,pan,send,t=>{
    const a=f*t+.075*sin(32*t);
    return env(t,.0026,len*.68)*(.93*sin(a+.45*exp(-11*t)*sin(a*2))+.32*sin(2.002*a)*exp(-10*t)+.13*sin(3.99*a)*exp(-21*t)+.09*sin(5.43*a)*exp(-60*t))
  });
}
function glass(at,n,vol,pan=0,len=.42){
  const f=tau*hz(n);
  put(fx,at,len*4,vol,pan,.44,t=>env(t,.002,len)*(.75*sin(f*t)+.22*sin(f*2.007*t)*exp(-4*t)+.085*sin(f*3.89*t)*exp(-9*t)));
}
function pad(at,notes,dur,vol){
  notes.forEach((n,j)=>{
    const f=tau*hz(n),p=(j%2?1:-1)*.52;
    put(music,at,dur+.6,vol,p,.42,t=>{
      const a=f*t+.05*sin(25*t);
      return min(1,t/.35)*exp(-max(0,t-dur+.24)*4)*(.46*sin(a*1.003)+.45*sin(a*.997)+.15*sin(a*2.009)+.14*sin(a*1.999))
    })
  });
}
function bass(at,n,len,vol){
  const f=tau*hz(n);
  put(music,at,len+.19,vol,0,.025,t=>{
    const a=f*t+.19*(1-exp(-t*52));
    return env(t,.008,.64)*exp(-max(0,t-len)*21)*tanh(1.38*sin(a)+.47*sin(a*2)+.4*exp(-t*15)*sin(3*a)+.17*exp(-t*20)*sin(4*a))
  });
}
function kick(at,v=1){
  put(music,at,.39,.45*v,0,.04,t=>{
    const a=tau*(54*t+2.6*(1-exp(-55*t))+.24*(1-exp(-211*t)));
    return (sin(a)*.95+.13*sin(a*2)*exp(-t*12)+.14*noise()*exp(-t*200))*env(t,.0013,.087)
  });
}
function stick(at,v=1,pan=.1){
  let x=0;
  put(music,at,.195,v*.25,pan,.21,t=>{
    x+=.47*(noise()-x);
    const a=tau*(194*t+1.3*(1-exp(-65*t)));
    return (.63*x*env(t,.001,.04)+.35*sin(a)*env(t,.001,.037)+.15*sin(tau*743*t)*exp(-t*100));
  });
  for(let i=0;i<3;i++){
    let hp=0;
    put(music,at+.008*i,.11,.12*v,i===0?-.3:.27,.15,t=>{
      let n=noise();hp+=.33*(n-hp);
      return (n-hp)*env(t,.001,i===2?.025:.007);
    })
  }
}
function hat(at,level,d=.029,pan=-.3){
  let z=0;
  put(music,at,.23,level,pan,.09,t=>{
    const n=noise();z+=.52*(n-z);return (n-z)*env(t,.001,d);
  })
}
function air(at,dur,v=1,p=0){
  let a=0,b=0;
  put(fx,at,dur,.35*v,p,.21,t=>{
    const k=t/dur, n=noise();
    a+=(.015+.092*k)*(n-a);b+=.014*(a-b);
    return (a-b)*pow(sin(k*PI),2.5);
  })
}
function tick(at,v=1,pan=.1,f=940){
  put(fx,at,.084,.32*v,pan,.17,t=>(.62*sin(tau*f*t)+.21*sin(tau*f*1.69*t)+.36*noise())*env(t,.0009,.009));
}
function click(at,v=1){
  tick(at-.012,.89*v,.17,1030);tick(at+.043,.65*v,.24,1340);
  put(fx,at,.125,.23*v,0,.1,t=>sin(tau*249*t)*env(t,.001,.021));
}
function keys(a,b,num,v=.66){
  for(let i=0;i<num;i++){
    const at=a+(b-a)*i/(num-1)+noise()*.009;
    const pan=.3*noise(),f=330+random()*260;
    tick(at,.57*v,pan,f*2.1);
    put(fx,at,.084,.155*v,pan,.07,t=>(sin(tau*f*t)+.51*noise())*env(t,.001,.016));
  }
}
function pop(at,f,g,dur,level,pan=0){
  const slope=Math.log(g/f)/dur;
  put(fx,at,dur,level,pan,.22,t=>{
    const a=tau*f*(exp(t*slope)-1)/slope;
    return (sin(a)+.17*sin(2*a))*min(1,t/.004)*pow(1-t/dur,1.25)
  });
}
function sweep(at,note,v){
  const f=hz(note);
  put(fx,at,.54,v,.07,.17,t=>{
    let x=t/.54;
    const a=tau*f*(t-t*x*.495);
    return (sin(a)+.38*sin(2*a)+.2*sin(3*a))*(1-x)*min(1,t/.022);
  })
}
// Dmaj9 · C#m7 · Bm9 · E13 · Amaj9 · F#m11
const D=[38,54,57,61,64], Cs=[37,52,56,59,64], B=[35,50,54,57,61], E=[40,50,56,61,66], A=[33,52,56,59,61], F=[42,52,57,61,68], G=[43,50,54,57,59];
function groove(at,ch,motif,intensity=1,variant=0){
  const [base,...tones]=ch;
  const swing=.019;
  for(let b=0;b<8;b++){
    if(intensity>.31)hat(at+b*.25+(b%2?swing:0),(b%2?.089:.043)*intensity,b===7?.072:.031,b%2?.3:-.29);
    if(b%2&&intensity>.84)hat(at+b*.25+.133,.034*intensity,.025,-.45);
  }
  if(intensity>.35){
    [0,1.02].forEach((t,i)=>kick(at+t,intensity*(i?.84:1)));
    if(variant%2===0)kick(at+1.765,.56*intensity);
    if(variant===3)kick(at+.755,.5*intensity);
    stick(at+.507,intensity*.84);stick(at+1.511,intensity);
    bass(at+.012,base,.38,.258*intensity);
    bass(at+.774,base+12,.145,.16*intensity);
    bass(at+1.058,base,.35,.226*intensity);
    bass(at+1.538,base+(variant%2?7:12),.18,.16*intensity);
  } else bass(at+.01,base,.69,.142);
  const hits=variant===1?[[0,.46,1],[.78,.18,.72],[1.53,.27,.68]]:variant===2?[[0,1.32,1],[1.52,.25,.49]]:[[0,.55,1],[.77,.25,.61],[1.28,.39,.79]];
  hits.forEach(([off,len,amt])=>tones.forEach((n,j)=>key(at+off+j*.011,n,len,.094*amt*(.61+intensity*.39),-.38+.26*j)));
  motif.forEach(([delay,note,length=.25,gain=1],j)=>{
    pluck(at+delay+(delay%.5===.25?swing:0),note,length,.145*gain,-.19+.13*(j%4));
    if(gain>.7)pluck(at+delay+.375,note,length*.68,.028*gain,.52,.08)
  });
}
const question=[[.25,69,.23],[.5,73,.39],[1.25,71,.52]];
const answer=[[0,69,.4],[.75,68,.22,.85],[1,66,.49],[1.75,64,.18,.71]];
const up=[[.25,66,.24,.8],[.75,69,.34,.92],[1,73,.51,.89],[1.5,76,.22,.78]];
const down=[[0,76,.28,.8],[.5,73,.24,.82],[.75,71,.2,.7],[1.25,68,.42,.84]];
const space=[[.75,64,.31,.76],[1.25,69,.41,.8]];

// Concert sound. Slight detuning, ducked chords, FM hook and band-limited crowd.
function lead(at,n,len,v,p=.01){
 const f=tau*hz(n);
 put(music,at,len+.35,v,p,.39,t=>{
   let a=t*f+.08*sin(31*t),phase=1.36*exp(-9*t)*sin(a*1.998);
   return env(t,.004,1.05)*exp(-max(0,t-len)*13)*tanh(1.37*(.62*sin(a+phase)+.27*sin(a*.997-.3)+.3*sin(a*1.006+.17)+.18*sin(a*2.008)+.105*sin(a*3.01)));
 })
}
function stack(at,notes,dur,vol){
 notes.forEach((n,j)=>{
   const f=tau*hz(n),pan=[-.51,.44,-.44,.56][j%4];
   put(music,at,dur+.18,vol,pan,.32,t=>{
     let a=f*t,duck=1-.86*exp(-((t%.5)*21));
     return duck*min(1,t/.016)*exp(-max(0,t-dur)*13)*(.53*sin(a*1.004)+.52*sin(a*.995)+.24*sin(2*a)+.17*sin(a*3.009)+.105*sin(4*a));
   })
 })
}
function crowd(at,len,v){
 for(let side of [-1,1]){
  let x=0,y=0,z=0;
  put(fx,at,len,v,side*.88,.65,t=>{
    const a=noise();x+=.32*(a-x);y+=.038*(x-y);z+=.18*(x-y-z);
    return (z+(x-y)*.57)*min(1,t/.15,(len-t)/.33)*(.62+.16*cos(3*t)+.18*sin(t*4.11))
  });
  for(let i=0;i<36;i++){
    const f=tau*(335+random()*585),start=at+.71*len*random(),dur=.36+random()*.91;
    const rise=.22+noise()*.18;
    put(fx,start,dur,v*.053,side*random(),.77,t=>{
      const a=f*t*(1+rise*(.5-t/dur*.39))+.43*sin(t*(41+i*.53));
      return (sin(a)+.21*sin(a*2))*pow(sin(PI*t/dur),1.2)
    })
  }
 }
}
function mainstage(at,harmony,notes,amp){
 const [base,...tones]=harmony;
 stack(at,tones,1.89,.093*amp);
 for(let i=0;i<4;i++){
   const off=i*.5;
   kick(at+off,1.27*amp);
   bass(at+off+.118,base,.323,.32*amp);
   hat(at+off+.25,.153*amp,.064,i%2?-.37:.37);
   hat(at+off+.392,.056*amp,.035,.28);
   if(i%2)stick(at+off,1.04*amp);
 }
 for(let [off,n,len=.125] of notes){
   lead(at+off,n,len,.212*amp);
   pluck(at+off+.015,n-12,len,.115*amp,-.2);
   if(off<1.6)lead(at+off+.36,n,len*.91,.038*amp,.53);
 }
}
function radio(at,pan,notes){
 notes.forEach((n,i)=>pop(at+i*.1,hz(n),hz(n+(i%2?-4:5)),.13,.098,pan))
}
function buzz(t0){
 for(let i=0;i<2;i++){
  put(fx,t0+i*.204,.168,.184,.01,.063,t=>tanh(1.8*sin(151*t*tau))*(.62+.36*sin(t*33))*sin(t*PI/.168))
 }
}
function reverse(at,len,v){
 let f1=0,f2=0;
 put(fx,at,len,v,0,.2,t=>{
   const k=t/len;
   f1+=(noise()-f1)*(.04+.37*k);f2+=(f1-f2)*.012;
   return (f1-f2)*k*k
 })
}
const hook=[[0,73,.18],[.25,69],[.5,73,.31],[1,76,.23],[1.37,73],[1.62,71,.18]];
const lastHook=[[0,69,.19],[.25,73,.12],[.5,76,.37],[1,78,.14],[1.25,76,.13],[1.5,73,.29]];
// Pick the melody up again after the credits.
air(.01,.43,.75,-.16);pop(.17,271,588,.19,.156);
[69,73,76].forEach((n,i)=>pluck(.25+.23*i,n,.34,.175,-.3+.3*i));
glass(1.09,71,.091,.47,.29);reverse(1.38,.63,.156);
groove(2,D,up,.85,1);groove(4,Cs,down,.83);
groove(6,B,question,.83,2);groove(8,E,[],.66,1);
for(const s of [2,12]){
 air(s-.38,.59,.78);
 keys(s+.33,s+1.5,17,.6);
 click(s+1.66,.84);
 pop(s+1.82,322,660,.174,.124,-.24);
 pop(s+2.17,504,785,.18,.124,.38);
 tick(s+2.56,.63,.5,1190);
 air(s+3.51,.64,.78,.26);
}
tick(6.11,.69,-.32,632);tick(6.37,.78,-.32,476);
click(8.9,1);
air(9.03,.66,.65,-.25);
[69,73,76,81].forEach((n,i)=>glass(9.25+i*.098,n,.125,-.4+.2*i,.42));
groove(10,A,answer,.99,3);
groove(12,F,space,.83,1);groove(14,D,[[0,73],[.25,69],[.75,73],[1.27,76,.32]],.86);
groove(16,B,[],.64,1);groove(18,E,[],.34,2);
glass(16.24,78,.101,.21,.53);
sweep(17.16,67,.12);
// Distant rain behind the glass and drops close to the window.
for(let j of [-.6,.6]){
 let z=0;
 put(fx,17.4,3.54,.092,j,.15,t=>{
  z+=.29*(noise()-z);
  return min(1,t*1.52,(3.54-t)*1.95)*z
 });
}
for(let i=0;i<32;i++){
 const h=583+random()*785;
 pop(17.67+random()*2.9,h,h*1.3,.049,.024+.012*random(),noise()*.72);
}
click(19);pop(19.09,437,720,.114,.095,.34);
[73,76,78].forEach((n,i)=>glass(19.22+i*.119,n,.11,.21,.38));
key(20,54,.43,.15);key(20,61,.38,.14);
tick(20.64,.42,.13,748);tick(20.92,.52,.13,875);
reverse(21.1,.92,.308);
// Bring the hook home for the birthday.
mainstage(22,F,hook,1.02);
mainstage(24,D,lastHook.slice(0,5),.9);
air(21.8,.52,.81);
air(25.24,.57,.79);
kick(25.54,.85);bass(25.54,33,1.26,.227);
pad(25.5,[45,52,56,61,64],1.67,.071);
[52,57,61,64,71].forEach((n,i)=>key(25.54+.024*i,n,1.32,.128,-.31+.15*i));
[73,76,81].forEach((n,i)=>pluck(25.76+[0,.24,.53][i],n,i===2?.86:.33,.164-i*.009,.25-i*.18,.43));
glass(26.29,81,.08,.14,.56);
// Stereo early reflections and short, damped room tails.
for(const [j,delay] of [.0297,.0351,.0423,.0486,.0577,.0633,.0777,.0921].entries()){
  const d=round(delay*SR),buf=new Float32Array(d);
  let z=0;
  for(let i=0;i<N;i++){
    let k=i%d, x=buf[k];
    z+=.47*(x-z);
    buf[k]=verb[j%2][i]+z*(.69-.018*j);
    out[j%2][i]+=z*.189;out[1-j%2][i]+=z*.061
  }
}
let peak=0;
for(let i=0;i<N;i++){
  const t=i/SR;
  const cut=1;
  for(let j=0;j<2;j++){
    const v=music[j][i]*cut+fx[j][i]+out[j][i];
    out[j][i]=tanh(v*1.63)*min(1,(28-t)*1.48,t*50);
    peak=max(abs(out[j][i]),peak);
  }
}
const wav=Buffer.alloc(44+N*4);
wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(2,22);
wav.writeUInt32LE(SR,24);wav.writeUInt32LE(SR*4,28);wav.writeUInt16LE(4,32);wav.writeUInt16LE(16,34);
wav.write('data',36);wav.writeUInt32LE(N*4,40);
for(let i=0;i<N;i++)for(let j=0;j<2;j++)wav.writeInt16LE(round(27800*out[j][i]/peak),44+4*i+2*j);
fs.writeFileSync(path.join(os.tmpdir(),'kontor-film3','showtime.wav'),wav);
console.log('Stereo 48 kHz · 28 s');
