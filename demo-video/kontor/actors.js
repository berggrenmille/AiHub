'use strict';
const room=by('room');
room.innerHTML=sample.office;
const office=$(room,'[class^="_world_"]');
office.id='office';room.replaceChildren(office);
const plan=$(office,'svg');
const desks=$$(office,'[data-presence]');
const vera=desks.find(d=>d.title.startsWith('Vera')), elin=desks.find(d=>d.title.startsWith('Elin'));
const skyStars=$(plan,'[class^="_star"]').parentNode;
const sun=svgEl(skyStars.parentNode,'circle',{r:9,fill:'#fff6ca',cx:319,cy:40});
const rays=$$(plan,'path[fill="url(#k-beam)"]');
$(plan,'#k-beam stop').style.stopOpacity=.44;
$$(plan,'path[d^="M853 38"]').forEach((p,i)=>svg(p,rot(i?0:210,853,38)));
const focusActors=[vera,elin].map((d,i)=>{const a=make(by('actor'),'person',prefix(d.outerHTML,'s'+i));return a.firstElementChild});
const all=[...desks,...focusActors];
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
    const isE=d.title.startsWith('Elin'), isV=d.title.startsWith('Vera');
    const talking=isE?(pulse(t,4.12,4.17,5.08,5.13)+pulse(t,55,55.06,55.72,55.77)):0;
    const raised=isE?(pop(t,3.8,4.26)*(1-S(t,5.98,6.42))+pop(t,54.53,54.98)):0;
    const surprise=isE?(pulse(t,3.65,4.08,5.92,6.45)+pulse(t,19.5,20,28.17,28.7)+S(t,53.35,53.68)):0;
    const coffee=isE?pulse(t,49.5,51.58,53.52,54.39):0;
    const work= S(t,2.1+.18*(i%5),2.52+.18*(i%5))*(1-clamp(raised+coffee+surprise))*(1-pulse(t,34.8,35,39.8,40.5))*(i>=5?1:1-S(t,49.8,50.9));
    const breathe=sin(3.43*t+i*1.6);
    const stepIn=isV&&i<5?1-S(t,1.94,2.88):0;
    const hop=abs(sin(stepIn*4*PI));
    svg(body,shift(-105*stepIn,-hop*7-1.6*sin(stepIn*PI)));
    const nod=isV?pulse(t,7.88,8.2,8.29,8.62)+pulse(t,47.42,47.65,47.75,48.06):0;
    const jerk=isE?pulse(t,53.25,53.48,53.55,53.92):0;
    const gaze=isE?1.4*work-1.7*coffee-1.3*surprise:1.55*work;
    const headAngle=1.6*sin(t*2+i)+5*work-5.7*surprise+nod*8+9*jerk;
    svg(head,shift(0,.8*breathe-3*surprise+2.6*nod-3*jerk)+rot(headAngle,70,62));
    const blink=1-.96*(pulse(((t+.38*i)%3.27),1.25,1.327,1.365,1.455));
    svg(eyes,shift(gaze,46+(work*.65)-jerk*1.4)+' scale(1 '+blink+') translate(0 -46)');
    brows.forEach((b,j)=>svg(b,shift(0,-surprise*(j?1.25:2.5))+rot((j?7:-10)*surprise,j?76:64,41)));
    if(mouth) {mouth.setAttribute('d','M66.3 52.3 Q70 '+(56-5*surprise)+' 73.7 52.3'); alpha(mouth,1-talking)}
    alpha(talk,talking);talk.setAttribute('ry',1.25+1.6*abs(sin(t*16)));
    const wave=sin(t*16)*3.3;
    const ly=94.4-(2+2*sin(t*25+i))*work;
    const lx=56+1.5*sin(t*10+i)*work;
    const rx=mix(84.5+sin(t*12+i),105+wave,raised);
    const ry=mix(94.4-(2+2*cos(t*25+i))*work,24+wave*.5,raised);
    const cupX=23*coffee, cupY=-37*coffee+sin(coffee*PI)*-2.7;
    svg(cup,shift(cupX,cupY)+rot(11*coffee,41,86));
    const reach=isE?pulse(t,49.2,49.51,54.38,54.66):0;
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
    const isDone=pulse(t,34.9,35,39.85,40.24)+pulse(t,45.55,45.63,53.3,53.54);
    const on=S(t,1.96+(i%5)*.2,2.12+(i%5)*.2);
    screen.setAttribute('fill',on<.5?'#263248':surprise>.25?'#ffab69':isDone>.5?'#86e8c1':'#93cffc');
    alpha(bang,surprise*on);alpha(done,isDone*(1-surprise));alpha(terminal,(1-surprise)*(1-isDone)*on);
    svg(terminal,shift(0,-((t*12+i*7)%20)));
  };
});
function arrangeOffice(t){
  const u=S(t,1.24,3.75), morning=S(t,2.35,4.15);
  office.style.setProperty('--k-sky-a',blend([11,20,48],[117,166,234],u));
  office.style.setProperty('--k-sky-b',blend([35,52,106],[255,205,158],u));
  office.style.setProperty('--k-desk-top',blend([144,98,70],[207,159,115],u));
  office.style.setProperty('--k-desk-front',blend([102,68,49],[151,100,64],u));
  office.style.setProperty('--k-sunbeam',.86*u);
  alpha(skyStars,1-u);
  sun.setAttribute('cy',45-morning*17);alpha(sun,u);
  alpha(by('dawn'),u*(1-.69*S(t,3.5,4.45)));
  actors.slice(0,5).forEach(f=>f(t));
  let [x,y,z]=easeKeys(t,[
    [0,525,206,2.35],[1.22,526,220,2.24],[3.57,540,374,1.38],[4.3,519,218,4.76],[5.75,518,218,4.98],
    [6.79,181,241,4.55],[8.95,179,241,4.32],[9.85,166,231,5.8],
    [49.5,550,278,1.89],[51.67,531,255,2.26],[53.32,523,237,2.7],[53.78,517,236,6.24],[54.48,517,236,6.13],[54.99,517,218,4.8],[56.66,517,218,4.98]
  ],S);
  pos(office,960-z*x,540-z*y,z);
  const say=by('speech');
  say.textContent=t<45?'We have a problem.':'Seriously?';
  const start=t<45?4.12:54.99, stop=t<45?5.86:56.73;
  const v=pop(t,start,start+.35)*(1-S(t,stop,stop+.23));
  alpha(say,v*2);
  xy(say,960+(511-x)*z,540+(148-y)*z-24,.65+.35*v,(1-v)*-5);
}
