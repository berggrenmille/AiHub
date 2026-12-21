'use strict';
function makeOffice(source,home){
const mount=document.createElement('div');
mount.innerHTML=source;
const office=$(mount,'[class^="_world_"]');
office.id='office';
const plan=$(office,'svg');
const desks=$$(office,'[data-presence]');

const all=desks;
const vera=desks.find(d=>d.title.startsWith('Vera'));
$(vera,'[class^="_plateLine"]').textContent='Chief of Staff';
for (const el of $$(office,'[class^="_pop_"]'))el.remove();
desks.forEach((d,i)=>d.style.transform=i?'translate(0,-14px) scale(1.51)':'translate(0,-7px) scale(1.24)');
if(home){
  office.classList.add('home');
  for(const path of $$(plan,'[class^="_star"]'))alpha(path,0);
  $$(plan,'#k-sky stop').forEach((el,i)=>el.style.stopColor=i?'#ffa77c':'#b599f3');
  $(plan,'circle[cx="320"]').setAttribute('fill','#ffe98d');
  $(plan,'circle[cx="320"]').setAttribute('r','11');
}
const emblems=(home?[
 'M7 6H25Q28 6 28 9V25Q28 28 25 28H7Q4 28 4 25V9Q4 6 7 6ZM10 3V9M22 3V9M4 13H28M11 20l4 4 7-7',
 'M5 26V15H27V26H5ZM3 29H29M5 19q3 6 7 1q4 5 8 0q4 5 7-1M10 15V9M16 15V7M22 15V9M10 5V4M16 3V2M22 5V4'
]:[
 'M10 8L2 16L10 24M22 8L30 16L22 24M19 4L13 28',
 'M11 3h10M13 3v9L5 25Q3 29 8 29H24Q29 29 27 25L19 12V3M10 18H22M14 23l2 2 4-4'
]).map((d,i)=>{
 const tag=make(office,'emblem','<svg viewBox="0 0 32 32"><path d="'+d+'"/></svg>');
 tag.style.color=home?['#ffd590','#ffabc5'][i]:['#93d1ff','#87eec9'][i];return tag;
});
function delegate(t){
 emblems.forEach((el,i)=>{
   const delay=i*.235,v=soft(t,1.58+delay,2.24+delay),p=pop(t,1.58+delay,1.9+delay);
   xy(el,mix(211,637+365*i,v),152-40*sin(v*PI)+4*sin(t*4.8+i),.33+.67*p,-21*(1-v)+3*sin(4*t+i));
   alpha(el,p);
 });
}
// Animate the actual SVG components rendered by Kontor. All joints are in desk coordinates.
const actors=all.map((d,i)=>{
  const station=$(d,'svg'), body=$(d,'[data-pose]'), head=$(d,'[class^="_head_"]'), eyes=$(d,'[class^="_eyes_"]');
  const mouth=$(d,'path[stroke="#6b3a3a"]');
  const brows=$$(eyes.parentNode,'path').slice(0,2);
  const mug=$(station,'rect[x="36"][y="81"]');
  const handle=mug.nextElementSibling, steam=handle.nextElementSibling;
  const cup=svgEl(station,'g');
  const arms=$(body,'path[d^="M54 73"]').parentElement;
  const color=arms.firstElementChild.getAttribute('stroke');
  const skin=$(body,'circle[r="16"]').getAttribute('fill');
  arms.style.display='none';
  const arm=()=>svgEl(station,'path',{stroke:color,'stroke-width':8.6,'stroke-linecap':'round',fill:'none'});
  const armL=arm(),armR=arm();
  const hand=()=>svgEl(station,'circle',{r:5.25,fill:skin});
  const l=hand(),r=hand();
  const screen=$(station,'rect[x="102.5"][fill]');
  const display=screen.nextElementSibling;
  display.replaceChildren();
  const terminal=svgEl(display,'g',{stroke:'#10344e','stroke-opacity':.53,'stroke-width':1.5,'stroke-linecap':'round'});
  for(let n=0;n<12;n++)svgEl(terminal,'path',{d:'M'+(105+3*(n%3))+' '+(60+n*4)+'h'+(11+(7*n)%15)});
  const bang=svgEl(display,'g',{fill:'#52250d'});
  svgEl(bang,'rect',{x:118,y:60,width:3.6,height:10.8,rx:1.6});svgEl(bang,'circle',{cx:119.8,cy:74.5,r:2});
  const done=svgEl(display,'path',{d:'M112 68l5 4 10-10',stroke:'#173e34','stroke-width':2.6,'stroke-linecap':'round',fill:'none'});
  const talk=svgEl(eyes.parentNode,'ellipse',{cx:70,cy:53.7,rx:2.9,ry:1.8,fill:'#702e34'});
  alpha(talk,0);
  // The cup sits in front of the hand. Its small highlights catch the morning sun.
  station.insertBefore(cup,screen.parentNode);
  cup.append(mug,handle,steam);
  svgEl(cup,'rect',{x:37.5,y:82.3,width:1.5,height:7.4,rx:.7,fill:'#fff','fill-opacity':.32});
  station.insertBefore(armL,cup);station.insertBefore(l,cup);
  station.insertBefore(armR,cup);station.insertBefore(r,cup);
  const marks=svgEl(station,'g',{stroke:'#ffb67f','stroke-width':2.8,'stroke-linecap':'round',fill:'none'});
  ['M115 15l4-7','M121 22l8-2','M119 30l7 5'].forEach(d=>svgEl(marks,'path',{d}));
  const makeHand=(arm,palm,x,y,viaX,viaY,right)=>{
    arm.setAttribute('d','M'+(right?'89':'51')+' 70 Q'+viaX+' '+viaY+' '+x+' '+y);
    palm.setAttribute('cx',x);palm.setAttribute('cy',y);
  };
  return function pose(t) {

    const isV=d===vera, isN=false, isE=false;
    const start=isV?1.38:i===1?1.88:2.17;
    const talking=isV?pulse(t,1.35,1.48,2.01,2.1)*(.67+.33*sin(t*24)):0;
    const raised=!isV?pop(t,start,start+.35)*(1-S(t,start+.93,start+1.23)):0;
    const surprise=isV?pulse(t,.47,.74,.92,1.3):0;
    const coffee=0;
    const work=1-clamp(raised+surprise+talking);
    const breathe=sin(3.43*t+i*1.6);
    const stepIn=0;
    const hop=abs(sin(stepIn*4*PI));
    svg(body,shift(-105*stepIn,-hop*7-1.6*sin(stepIn*PI)));
    const nod=isV?pulse(t,1.12,1.38,1.52,1.79):0;
    const jerk=isE?pulse(t,53.25,53.48,53.55,53.92):0;
    const gaze=isE?1.4*work-1.7*coffee-1.3*surprise:1.55*work;
    const headAngle=1.6*sin(t*2+i)+5*work-5.7*surprise+nod*8+9*jerk;
    svg(head,shift(0,.8*breathe-3*surprise+2.6*nod-3*jerk)+rot(headAngle,70,62));
    const blink=1-.96*(pulse(((t+.38*i)%3.27),1.25,1.327,1.365,1.455));
    svg(eyes,shift(gaze,46+(work*.65)-jerk*1.4)+' scale(1 '+blink+') translate(0 -46)');
    brows.forEach((b,j)=>svg(b,shift(0,-surprise*(j?1.25:2.5))+rot((j?7:-10)*surprise,j?76:64,41)));
    if(mouth) {mouth.setAttribute('d','M66.3 52.3 Q70 '+(56-5*surprise)+' 73.7 52.3'); alpha(mouth,talking>.3?0:1)}
    alpha(talk,talking>.3?1:0);talk.setAttribute('ry',1.25+1.6*abs(sin(t*16)));
    const hide=isN&&t>49;
    for(const part of [body,armL,armR,l,r])part.style.display=hide?'none':'';
    const wave=sin(t*16)*3.3;
    const ly=94.4-(2+2*sin(t*25+i))*work;
    const lx=56+1.5*sin(t*10+i)*work;
    const rx=mix(84.5+sin(t*12+i),105+wave,raised);
    const ry=mix(94.4-(2+2*cos(t*25+i))*work,24+wave*.5,raised);
    const cupX=23*coffee, cupY=-37*coffee+sin(coffee*PI)*-2.7;
    svg(cup,shift(cupX,cupY)+rot(11*coffee,41,86));
    const reach=0;
    makeHand(armL,l,mix(lx,48+cupX,reach),mix(ly,86+cupY,reach),42-7*coffee,85+coffee*2,false);
    makeHand(armR,r,rx,ry,mix(99,113,raised),mix(85,59,raised),true);
    for(const limb of [armL,l,armR,r])svg(limb,shift(-105*stepIn,-hop*7));
    alpha(marks,raised*(1-stepIn));svg(marks,shift(3*sin(t*8),1.6*cos(t*12)));
    if(steam && steam.tagName==='g'){
      for(const [j,p] of [...steam.children].entries()){
        const a=(t*1.05+i*.13+j*.4)%1;
        svg(p,shift(sin(a*6.28+j)*1.3,-9*a));alpha(p,sin(a*PI)*.88*(1-coffee))
      }
    }
    const isDone=S(t,start+.66,start+.85);
    const on=1;
    screen.setAttribute('fill',on<.5?'#263248':surprise>.25?'#ffab69':isDone>.5?'#86e8c1':'#93cffc');
    alpha(bang,surprise*on);alpha(done,isDone*(1-surprise));alpha(terminal,(1-surprise)*(1-isDone)*on);
    svg(terminal,shift(0,-((t*12+i*7)%20)));
  };
});
return {office,desks,actors,plan,delegate};
}
