'use strict';
const pages={},brand=by('brand'), alarm=by('alarm'), promptBox=by('prompt'),roomEnd=by('end'),stage=by('stage'),detail=by('detail'),ledger=by('ledger');
const clockFace=by('digits');
const glyphs=[];
const logo=sample.logo+'<div>Kontor</div>';
const q='What needs me?';
const pageKeys=['clash','looksFree','late','fits','edited','saved','erik','erikSaved','brief'];
window.init=()=>{
  by('lockup').innerHTML=brand.innerHTML=logo;
  by('picture').innerHTML=faceSVG(vera);
  for (const [j,n] of [...'0700'].entries()){
    if(j===2)clockFace.insertAdjacentHTML('beforeend','<b></b>');
    const div=make(clockFace,'digit','<span>'+('0659'[j])+'</span><span>'+n+'</span>');
    glyphs.push([...div.children]);
  }
  for(const key of pageKeys) {
    const p=make(by('frame'),'page',sample[key]);p.dataset.key=key;
    pages[key]=p;
  }
  detail.innerHTML=$(pages.late,'blockquote').outerHTML.replace('I have to leave by noon.','<span>I have to leave by noon.</span><br>');
  const scratch=document.createElement('div');scratch.innerHTML=sample.receipt;
  ledger.innerHTML='<div class="ledgerName"><svg viewBox="0 0 24 24"><path d="M5 4Q5 2 7 2H20V22H7Q5 22 5 20ZM5 18H20M9 7H16M9 11H14"/></svg>Ledger</div><div class="ledgerRow"><div class="portrait">'+faceSVG(vera)+'</div>'+$(scratch,'summary').outerHTML+$(scratch,'button[aria-label^="Undo"]').outerHTML+'</div>';
  for(const p of Object.values(pages))p.style.display='none';
  window.seek(0);
};
function opening(t) {
  const chime=sin(t*57)*pulse(t,.55,.63,1.1,1.3);
  alpha(alarm,S(t,0,.24)*(1-S(t,1.58,2.13)));
  xy(alarm,960+chime*2,512-60*S(t,1.52,2.15),.95+.12*step(t,0,2.15)+.045*chime,chime*.55);
  glyphs.forEach((els,j)=>els.forEach(el=>pos(el,0,-208*(j?soft(t,.34+(3-j)*.05,.64+(3-j)*.05):0))));
  alpha(by('shade'),1);
  const a=.92*(1-S(t,1.36,2.26))+.09*pulse(t,6.18,6.95,8.85,9.12);
  room.style.opacity=1-a;
  const into=S(t,8.94,9.52);
  const late=t>30;
  const p=late?(pulse(t,39.12,39.62,40.93,41.52)+pulse(t,45.97,46.47,47.23,47.83)):pulse(t,6.76,7.23,8.97,9.43);
  alpha(promptBox,p);
  const enter=late?(t<44?39.12:45.97):6.76;
  const send=late?(t<44?40.97:47.27):8.77;
  const type=late?step(t,enter+.25,send-.25):step(t,7.18,8.42);
  by('question').textContent=q.slice(0,Math.floor(type*q.length+.01));
  alpha(by('caret'),t<send && (type<1||cos(t*14)>.03)?1:0);
  const tap=pulse(t,send-.11,send,send+.05,send+.16);
  pos(by('send'),0,0,1-tap*.16);
  const x=late?960:960+into*328;
  const y=late?540+90*(1-p):867+100*(1-pop(t,6.76,7.22))-230*into;
  xy(promptBox,x,y,(late?1.27:1.04)*(.91+.09*p));
}
window.seek=t=>{
  const officeOn=t<9.65||t>=50.25;
  room.style.display=officeOn?'block':'none';
  if(officeOn)arrangeOffice(t);
  opening(t);
  const show=pulse(t,8.93,9.51,50.25,50.95);
  // An iris opens from the send control and closes on the office at the end.
  const iris=t<30?step(t,8.93,9.4):1-step(t,50.37,50.95);
  stage.style.clipPath=iris>=1?'none':'circle('+(iris*1710)+'px at '+(t<30?'68% 71%':'50% 50%')+')';
  alpha(stage,show*3);alpha(brand,pulse(t,1.77,2.33,51.25,52));
  pos(brand,74,53);
  for (const id of ['mouse','over','ring','ledger','end','detail']) alpha(by(id),0);
  if(typeof performanceShot==='function')performanceShot(t,show);
};
