// Monday in A · 120 bpm. All music and foley synthesized at 48 kHz.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
import path from 'node:path';
const SR=48000, N=60*SR;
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
// Split-flap clock, a light wooden alarm, then the office wakes up.
tick(.03,.6,-.23,536);
for(let i=0;i<3;i++)tick(.48+.069*i,.86,.27-i*.22,415+i*88);
[.68,.78,.96,1.06].forEach((at,i)=>glass(at,i%2?88:85,.104,i%2?.24:-.24,.099));
air(1.34,.9,.72,-.2);
pad(1.53,[54,57,61,64],2.42,.066);
groove(2,D,question,.28,2);
[2.26,2.44,2.64,2.83].forEach((at,i)=>pop(at,194+39*i,340+65*i,.112,.087,-.6+.31*i));
air(3.55,.74,.77,.3);
groove(4,Cs,[],.49,2);
pop(4.09,440,995,.15,.23,.09);pluck(4.32,81,.16,.12,.17,.22,fx);
groove(6,B,space,.66,1);
air(5.98,.88,.86,-.42);pop(6.88,215,432,.15,.127,-.19);
keys(7.22,8.42,13,.83);
groove(8,E,[],.73,3);
click(8.79);air(8.71,.82,.84,.14);
[9.22,9.47,9.69].forEach((a,i)=>pluck(a,[64,68,71][i],.23,.12,.28,.28,fx));
groove(10,A,question,.93);
groove(12,F,answer,.88,1);
groove(14,D,space,.89,2);
click(15.91);pop(16,354,665,.16,.127,.21);
groove(16,B,up,.96,3);groove(18,E,down,.84,0);
click(19.8);sweep(19.82,71,.194);
// Almost silence as the client's words come forward. Four ticks, then pizzicato.
air(20.08,.72,.56,-.11);
[20.77,21.52,22.27,23.02].forEach((at,i)=>tick(at,.51,i%2?.22:-.22,i%2?613:854));
pad(20.65,[47,54,62],2.4,.035);
air(23.43,.68,.59,.13);
for(const [at,n] of [[24,47],[24.25,54],[24.75,62],[25.5,61],[26,44],[26.5,56],[26.75,59],[27.5,64]]){
  pluck(at,n,.23,.19,.09);if(n<50)bass(at,n-12,.4,.19)
}
pop(24.34,370,198,.34,.13,-.29);
air(27.29,.85,.66,.19);
click(27.96);glass(28.08,76,.12,.11,.29);glass(28.24,81,.112,.23,.41);
groove(28,A,question,1,1);groove(30,Cs,answer,.93,3);
groove(32,D,space,.89,2);groove(34,E,[],.82,0);
click(31.52,.81);keys(31.94,33.68,25,.75);click(34.98);
[69,73,76,81].forEach((n,i)=>glass(35.04+i*.102,n,.113,-.27+.18*i,.36));
groove(36,A,up,.98,1);
pop(36.05,172,349,.25,.109,.21);
groove(38,F,[],.65,2);air(39.02,.52,.65,-.16);
keys(39.44,40.71,12,.87);click(40.97);
groove(40,D,question,.63,2);groove(42,Cs,answer,.93,3);
groove(44,B,space,.85,0);click(45.46);
glass(45.54,76,.111,-.1,.26);glass(45.67,81,.094,.1,.32);
air(45.88,.62,.51,-.14);keys(46.26,47.02,11,.77);
groove(46,E,[],.63,2);click(47.27);air(47.12,.62,.46,.14);
[64,69,73].forEach((n,i)=>pluck(47.45+i*.213,n,.43,.134,-.27+.19*i));
groove(48,A,question,.7,2);pad(49.17,[49,56,59,64],1.61,.045);
groove(50,D,answer,.38,2);air(50.33,.68,.64,.18);
pop(51.5,190,374,.16,.1);
key(52,52,.83,.082);key(52.04,59,.83,.091);key(52.08,64,.76,.08);
pluck(52.34,69,.48,.12,.13);
click(53.33,1.25);sweep(53.36,74,.225);air(53.28,.47,.86);
tick(54.39,1.15,.06,467);tick(54.43,.55,.09,1282);
glass(54.39,87,.09,.13,.1);pop(54.4,243,133,.11,.14);
pop(54.99,300,692,.135,.188,.09);
[55.18,55.37,55.62].forEach((a,i)=>pluck(a,[69,73,70][i],.23,.169,-.11,.22,fx));
// Logo signature, lifting the question's final note onto the tonic.
air(56.56,.56,.59);
pad(56.85,[45,52,56,61,64],2.11,.075);
bass(56.92,33,1.27,.23);
[52,57,61,64,71].forEach((n,i)=>key(56.92+.027*i,n,1.9,.127,-.31+.15*i));
[69,73,71,76,81].forEach((n,i)=>pluck(57.16+[0,.24,.58,1.06,1.34][i],n,i>2?.69:.36,.159-i*.009,.25-i*.11,.43));
glass(58.5,81,.064,.14,.53);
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
  const cut=t>=19.8&&t<20.6?max(0,1-(t-19.8)*11):t>=53.33&&t<56.8?max(0,1-(t-53.33)*12):1;
  for(let j=0;j<2;j++){
    const v=music[j][i]*cut+fx[j][i]+out[j][i];
    out[j][i]=tanh(v*1.63)*min(1,(60-t)*1.48,t*50);
    peak=max(abs(out[j][i]),peak);
  }
}
const wav=Buffer.alloc(44+N*4);
wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(2,22);
wav.writeUInt32LE(SR,24);wav.writeUInt32LE(SR*4,28);wav.writeUInt16LE(4,32);wav.writeUInt16LE(16,34);
wav.write('data',36);wav.writeUInt32LE(N*4,40);
for(let i=0;i<N;i++)for(let j=0;j<2;j++)wav.writeInt16LE(round(27800*out[j][i]/peak),44+4*i+2*j);
fs.writeFileSync(path.join(os.tmpdir(),'kontor-film1','monday.wav'),wav);
console.log('Stereo 48 kHz · 60 s');
