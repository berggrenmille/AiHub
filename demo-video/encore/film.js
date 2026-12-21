'use strict';
const teams=[makeOffice(encore.devOffice,false),makeOffice(encore.homeOffice,true)];
const room=by('room'),brand=by('brand'),sign=by('officeName'),msg=by('request'),view=by('case'),mouse=by('mouse'),halo=by('ring'),rev=by('review'),pass=by('pass'),line=by('codeLine');
const fore=by('forecast');
const variants=[encore.sun,encore.rain].map((s,i)=>make(view,i?'page changed':'page',s));
const buttons=variants.map(e=>$(e,'input'));
const icons=['M10 8L2 16L10 24M22 8L30 16L22 24M19 4L13 28','M3 15L16 4L29 15M6 13V28H26V13M13 28V18H19V28'];
const names=['App development','Family life'];
const spouts=[];
const before=make(rev,'',encore.review),after=make(rev,'',encore.merged);
const mergeButton=$(before,'button:not(.ghost)');
window.init=()=>{
  by('lockup').innerHTML=brand.innerHTML=sample.logo+'<div>Kontor</div>';
  for(let i=0;i<12;i++) svgEl(by('beams'),'path',{d:'M222 58V31',transform:rot(30*i,222,171)});
  for(let i=0;i<18;i++)spouts.push(svgEl(by('drops'),'path'));
  const barcode=$(pass,'.barcode');
  for(let i=0;i<45;i++){
    const bar=document.createElement('i');barcode.appendChild(bar);
    bar.style.flex=String(1+((7*i*i+3*i)%11));bar.style.marginRight=(2+(i*3)%4)+'px';
  }
};
function clickAt(t,el,when,dx,dy,fx=.6,fy=.61){
   if(!el||t<when-.92||t>when+.53)return;
   const [x,y]=target(el,fx,fy),a=1-soft(t,when-.89,when-.13),b=soft(t,when+.15,when+.71),push=pulse(t,when-.09,when,when+.03,when+.15);
   const opacity=pulse(t,when-.89,when-.64,when+.21,when+.51);
   pos(mouse,x+a*dx+48*b-4,y+a*dy-39*sin(PI*a)+66*b-5,1-.22*push);alpha(mouse,opacity);
   xy(halo,x,y,.3+out(t,when,when+.39));alpha(halo,.92*pulse(t,when-.02,when+.02,when+.04,when+.4));
   if(t>=when-.23&&t<when+.23)el.classList.add('target');
   pos(el,0,0,1-.038*push);
}

function bookends(t){
 const end=by('end'),mark=by('lockup'),copy=by('tagline'),footer=by('credits'),more=by('more'),ask=by('ask');
 const closing=t>20;
 const go=soft(t,0,.4),inLogo=pop(t,25.39,25.98);
 alpha(end,closing?S(t,25.33,25.65):1-S(t,1.8,2.1));
 alpha(copy,1-go);alpha(footer,1-go);alpha(mark,closing?inLogo:1-go);
 xy(mark,960,closing?435+62*(1-inLogo):402-180*go,closing?.73+.29*inLogo:1.02-.17*go);
 xy(copy,960,606-180*go);xy(footer,960,863-180*go);
 const a=out(t,.13,.51),b=out(t,.43,.85);
 alpha(more,a*(1-S(t,1.78,2.04)));xy(more,960,536+97*(1-a)-90*S(t,1.79,2.1),.96+.037*clamp(t/2));
 alpha($(more,'span'),b);
 const q=out(t,25.74,26.26);alpha(ask,q);xy(ask,960,640+65*(1-q));
}
function floor(t,k){
 const team=teams[k],{office,actors}=team;
 if(room.firstElementChild!==office){
  room.replaceChildren(office);
  sign.innerHTML='<svg viewBox="0 0 32 32"><path d="'+icons[k]+'"/></svg>'+names[k];
 }
 const arrive=out(t,-.21,.33),exit=soft(t,3.54,4.13),u=arrive*(1-S(t,3.57,3.87));
 const sc=1.48+.064*S(t,.06,3.65)+.13*exit;
 alpha(room,u);pos(office,960-sc*540,511-196*sc+122*(1-arrive)-90*exit,sc);
 actors.forEach(f=>f(t+.1));
 team.delegate(t);
 alpha(sign,u);xy(sign,960,117-44*(1-u),.96+.04*arrive);
 const show=pop(t,.16,.56),sent=pop(t,1.68,1.96);
 alpha(msg,show*(1-S(t,3.42,3.86)));
 xy(msg,960,919+78*(1-show)-119*exit,.96+.04*show+.011*sin(PI*clamp(sent)));
 let sentence=k?encore.home:encore.dev;
 $(msg,'span').textContent=sentence.slice(0,Math.floor(sentence.length*step(t,.34,1.49)));
 alpha($(msg,'i'),pulse(t,.23,.31,1.6,1.71));
 pos($(msg,'b'),0,0,1-.16*pulse(t,1.51,1.63,1.69,1.82));
 $(msg,'b').style.background=t>1.66?'#83e3bc':'var(--peach)';
 $(msg,'path').setAttribute('d',t>1.66?'M6 16l7 7 14-15':'M16 26V6M7 15l9-9 9 9');
}
function software(t){
 const show=out(t,5.77,6.27),exit=soft(t,11.55,11.93),u=show*(1-exit),a=S(t,8.95,9.3),b=pop(t,9.21,9.9);
 const ok=t>=9.18;
 alpha(pass,u);xy(pass,354-(1-show)*420-190*exit,568,1.01+.034*b,-3+3*b);
 alpha(by('fault'),1-a);
 alpha(by('ticket'),b);pos(by('ticket'),0,461*(1-b),.87+.13*b);
 alpha(rev,u);xy(rev,1240+(1-show)*310+146*exit,ok?583-12*b:578-25*a,1.02+.023*S(t,6.15,8.85));
 before.style.display=ok?'none':'block';after.style.display=ok?'block':'none';
 alpha(before,1-S(t,9.03,9.18));alpha(after,out(t,9.18,9.44));
 alpha(line,u*(ok?out(t,9.3,9.73):1-S(t,8.94,9.18)));
 line.innerHTML=ok?'No signal. <span>No problem.</span>':'Rut wrote the fix. <span>You review it.</span>';
 xy(line,1240+(1-show)*220+147*exit,ok?314+46*(1-b):133,.91+.045*a);
 mergeButton.classList.remove('target');pos(mergeButton,0,0);
 if(!ok)clickAt(t,mergeButton,8.9,327,-315,.63,.54);
 else {xy(halo,1377,861,1.26);alpha(halo,0)}
}
function privateLife(t){
 const show=out(t,15.71,16.21),rain=soft(t,16.99,17.92);
 const tap=19,checked=t>=tap,flip=S(t,18.96,19.28);
 const next=soft(t,21.91,22.02),big=soft(t,20.18,21.68);
 const u=show*(1-next);
 alpha(fore,u*(1-S(t,20.18,20.98)));
 xy(fore,350-300*(1-show)-284*big,562+6*sin(3*t),.98);
 svg(by('beams'),rot(t*19,222,171));
 svg(by('sunshine'),shift(-84*rain,-32*rain)+' translate(222 171) scale('+(1-.38*rain)+') translate(-222 -171)');
 alpha(by('sunshine'),1-.83*rain);
 svg(by('cloud'),shift(425*(1-rain)+8*sin(3*t),4*sin(2*t)));
 alpha(by('cloud'),rain);alpha(by('drops'),S(t,17.55,17.9));
 spouts.forEach((p,i)=>{
    const x=111+39*(i%7),v=(t*1.48+i*.379)%1,y=249+94*v;
    p.setAttribute('d','M'+(x-23*v)+' '+y+'l-10 21');alpha(p,.87*sin(v*PI));
 });
 by('outlook').textContent=rain<.5?'Sunny':'Heavy rain';
 by('outlook').style.color=rain<.5?'#ffcd70':'#a7d6ff';
 alpha(by('outlook'),1-sin(rain*PI));
 alpha(view,u);xy(view,1251+290*(1-show)-289*big,552-17*big,2.38+.06*S(t,16,19)+.51*big);
 variants.forEach((variant,i)=>{
   variant.style.display=i===Number(checked)?'block':'none';
   const sw=buttons[i];sw.style.setProperty('--x',(16*flip)+'px');
   sw.classList.remove('target');pos(sw,0,0,1);
   $$(variant,'.view-timeline-title').forEach((el,j)=>{
     if(j===1)return;
     const r=j===2?pulse(t,20.2,20.67,22.33,22.46):0;
     el.style.transformOrigin='0 50%';
     pos(el,(1-flip)*11*i,0,1+.12*r);
     alpha(el,i?.35+.65*flip:1);
   });
 });
 clickAt(t,buttons[+checked],tap,530,334,.45,.6);
}
window.seek=t=>{
 for(const el of [by('end'),sign,msg,room,brand,rev,pass,line,view,fore,mouse,halo,by('party')])alpha(el,0);
 alpha(by('peach'),pulse(t,11.59,12.21,16.75,17.99));
 alpha(brand,pulse(t,1.9,2.27,20.48,21.07));pos(brand,68,51);
 if(t<2.2||t>25.29)bookends(t);
 if(t>1.78&&t<6.2)floor(t-2,0);
 if(t>=5.74&&t<12.15)software(t);
 if(t>11.78&&t<16.2)floor(t-12,1);
 if(t>15.7&&t<22.21)privateLife(t);
 if(t>=22&&t<25.72)party(t-22);
};
