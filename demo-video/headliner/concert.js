'use strict';
// A three-plane stage, independently articulated audience and two banks of moving heads.
const gig=by('concert'), back=by('venue').getContext('2d'), front=by('fans').getContext('2d');
const nils=desks.find(d=>d.title.startsWith('Nils')),saga=desks.find(d=>d.title.startsWith('Saga')),oskar=desks.find(d=>d.title.startsWith('Oskar'));
const dj=by('dj');
const DJhead=$(nils,'[class^="_head_"]').innerHTML;
dj.innerHTML='<svg viewBox="0 0 220 157"><defs><linearGradient id="hood" x1="0" x2="1" y1="0" y2="1"><stop stop-color="#3358ab"/><stop offset="1" stop-color="#242655"/></linearGradient></defs>'+
 '<path d="M75 143Q68 86 91 78Q110 69 129 78Q150 83 145 140" fill="url(#hood)" stroke="#d59cff" stroke-width="2"/>'+
 '<g fill="none" stroke="#394882" stroke-width="15" stroke-linecap="round"><path id="djArm"/><path d="M137 91Q158 99 154 126"/></g>'+
 '<circle id="djHand" fill="#613d26" r="9"/><circle cx="153" cy="126" fill="#613d26" r="10"/>'+
 '<g id="djHead"><g transform="translate(-2 -15) scale(1.6)">'+DJhead+'</g>'+
 '<path d="M76 58C69 3 151 3 144 58" stroke="#241845" fill="none" stroke-width="7"/><path d="M76 58C69 3 151 3 144 58" stroke="#ff9f66" fill="none" stroke-width="3"/>'+
 '<rect x="71" y="46" width="13" height="24" rx="6" fill="#ff956b" stroke="#2d1941" stroke-width="2"/><rect x="136" y="46" width="13" height="24" rx="6" fill="#ff956b" stroke="#2d1941" stroke-width="2"/>'+
 '<path d="M86 50h20l4 2 4-2h20l-4 12q-10 5-15-1l-5-6-5 6q-5 6-15 1Z" fill="#110d21" stroke="#fff0bc" stroke-width="1"/><path d="M94 58l5-6m19 6 5-6" stroke="#7ae7ff" stroke-width="2"/></g>'+
 '<rect x="12" y="126" width="196" height="29" rx="6" fill="#100f2b" stroke="#ac9fff" stroke-width="2"/><path d="M14 135H206" stroke="#ff9175" stroke-width="3"/>'+
 '<g id="knobs"></g></svg>';
for(let i=0;i<18;i++)svgEl(by('knobs'),'rect',{x:26+i*9.5,y:119+i%3*1.5,width:6,height:8,rx:1,fill:['#fdb259','#fb6b96','#50f7ed','#998cff'][i%4]});
let seedShow=37987;
const roll=()=>((seedShow=(Math.imul(seedShow,1664525)+1013904223)>>>0)/4294967296);
const people=[];
for(let row=0;row<5;row++){
  let count=[59,46,34,25,17][row];
  for(let j=0;j<count;j++)people.push({row,x:-80+(j+roll()*.6)*2110/(count-1),y:828+row*58+roll()*67,r:(18+row*9)*(.78+roll()*.44),d:roll()*6.28,hand:roll(),phone:roll()>.62,band:roll(),hair:roll()});
}
const paper=Array.from({length:148},()=>[roll()*2050,roll()*1310,roll()*8,roll()]);
function glow(c,x,y,r,color,strength){
  c.save();c.globalAlpha=strength;
  const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,color+'00');
  c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);c.restore();
}
function dot(c,x,y,r,color){c.beginPath();c.arc(x,y,r,0,PI*2);c.fillStyle=color;c.fill()}
function box(c,x,y,w,h,r,color){c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=color;c.fill()}
function stroke(c,x,y,a,b,w,col){c.beginPath();c.lineWidth=w;c.strokeStyle=col;c.moveTo(x,y);c.lineTo(a,b);c.stroke()}
function paintCrowd(t,final){
 const c=front;c.clearRect(0,0,1920,1080);c.lineCap='round';
 for(const f of people){
   const {row,r,d,hand,phone,band,hair}=f, pulse=sin(PI*4*t+d*.5);
   const x=f.x+sin(4*t+d)*r*.23,y=f.y-(final?1:.6)*r*(.53+.49*pulse);
   const col=['#23183b','#1c1539','#130f29','#0c0a1f','#07061a'][row];
   const edge=band>.5?'#865eb2':'#47489b';
   c.save();c.translate(x,y);
   if((hand>.39||phone)&&!(final&&abs(x-960)<270)){
     const side=hand>.5?1:-1,ang=sin(t*4.4+d)*.35;
     let ax=side*r*1.2,ay=r*1.98;
     const len=r*2.15;
     let ex=ax+side*len*sin(.35+ang*.35),ey=ay-len*cos(.35+ang*.35);
     let hx=ex+side*len*sin(ang+.11),hy=ey-len*cos(ang+.11);
     stroke(c,ax,ay,ex,ey,r*.65,col);stroke(c,ex,ey,hx,hy,r*.53,col);
     stroke(c,hx*.85+ex*.15,hy*.85+ey*.15,hx*.77+ex*.23,hy*.77+ey*.23,r*.53,band>.5?'#ff8b71':'#7469fe');
     dot(c,hx,hy,r*.36,col);
     if(phone){
       c.translate(hx,hy);c.rotate(side*ang*.47);
       box(c,-r*.36,-r*1.08,r*.72,r*1.23,r*.11,col);
       box(c,-r*.295,-r*.98,r*.59,r*.95,r*.05,band>.53?'#bf92ff':'#8de1ff');
       box(c,-r*.235,-r*.87,r*.47,r*.48,r*.03,'#5536a5');
       dot(c,0,-r*.17,.08*r,'#fff');c.rotate(-side*ang*.47);c.translate(-hx,-hy);
     }else{
       for(let j=-1;j<2;j++)stroke(c,hx+j*r*.18,hy,hx+r*(j*.43+ang),hy-r*(.67+(j===0?.34:.12)),r*.16,col)
     }
   }
   box(c,-r*1.86,r*.89,3.72*r,r*5,1.19*r,col);
   dot(c,0,-1,r*1.04,edge);dot(c,0,2,r*1.04,col);
   if(hair>.8)dot(c,.36*r,-r*.95,.5*r,col);
   c.restore();
 }
 if(final)for(const [x,y,a,m] of paper){
   const v=t-53;c.save();c.translate(x+90*sin(v*1.9+a),((y+v*(176+m*155))%1310)-160);c.rotate(a+v*5);
   box(c,-6,-2,15*abs(cos(a+v*5))+.1,6,1,['#ff946d','#b594ff','#ffc468','#49e6f3'][Math.floor(m*4)]);c.restore()
 }
}
function concert(t){
 const final=t>40;
 const c=back,beat=pow(max(0,cos(4*PI*t)),4);
 c.fillStyle='#0a0720';c.fillRect(0,0,1920,1080);
 glow(c,960,188,1065,'#5c39c7',.58);glow(c,100,620,666,'#c54291',.57);glow(c,1700,701,803,'#226de0',.72);
 c.save();c.translate(960,442);const zoom=final?1.02+.037*S(t,53,56.9):1.005+.065*S(t,0,3.35);
 c.scale(zoom,zoom);c.translate(-960,-442);
 // Black steel trusses with lit braces and line array speakers.
 for(const x of [234,1664]){
   for(let j=0;j<12;j++){
     const y=70+j*71;
     stroke(c,x,y,x+46,y+70,7,'#403575');stroke(c,x+46,y,x,y+70,7,'#403575');
   }
   [x-2,x+48].forEach(b=>stroke(c,b,56,b,895,12,'#171332'));
   for(let j=0;j<7;j++){
     const k=(x<900?x-125:x+75);box(c,k,158+j*66,94,62,7,'#0f1026');
     stroke(c,k+6,163+j*66,k+87,163+j*66,3,'#574778');
     for(let q=0;q<7;q++)stroke(c,k+10,176+5*q+j*66,k+84,176+5*q+j*66,1,'#2c274f');
   }
 }
 box(c,301,107,1318,674,27,'#0c0921');
 const panel=c.createLinearGradient(380,0,1490,780);panel.addColorStop(0,'#2f165b');panel.addColorStop(.51,'#19163e');panel.addColorStop(1,'#342883');
 box(c,326,126,1268,626,13,panel);
 for(let j=0;j<93;j++){
   const h=12+abs(sin(t*4+j*.21)*sin(j*.37+t*2))*84+beat*31;
   box(c,335+j*13.5,746-h,9,h,3,j%4?'#654bea':'#ff8483');
 }
 c.save();c.beginPath();c.rect(327,127,1264,619);c.clip();c.lineWidth=7;
 for(let j=0;j<6;j++){
   c.strokeStyle=j%2?'#fa70bd36':'#825eff36';c.beginPath();
   c.ellipse(950,440,630+j*70,150+j*63,-.3+.14*sin(t*1.9+j*.16),0,PI*2);c.stroke();
 }
 c.restore();
 for(let j=0;j<15;j++){
   const x=156+j*115,y=58+6*sin(3*t+j*.71);
   box(c,x-30,y-23,60,55,9,'#17142c');
   let col=j%3===0?'#ff7562':j%3===1?'#77f1ff':'#aa92ff';
   const dx=525*sin(t*1.6+j*.62);
   const g=c.createLinearGradient(x,y,x+dx,776);g.addColorStop(0,col+'77');g.addColorStop(.66,col+'0e');g.addColorStop(1,col+'00');
   c.fillStyle=g;c.beginPath();c.moveTo(x-15,y+16);c.lineTo(x+dx-130,781);c.lineTo(x+dx+130,781);c.lineTo(x+15,y+16);c.fill();
   glow(c,x,y+15,87,col,.65+beat*.31);dot(c,x,y+15,16,col);dot(c,x,y+15,10,'#fff');
 }
 for(let y=139;y<742;y+=7)stroke(c,333,y,1585,y,1,'#0506114d');
 c.textAlign='center';c.textBaseline='middle';
 const label=(txt,cy,sz,col,stretch=1)=>{
   c.save();c.translate(960,cy);c.scale(stretch,1);c.font='700 '+sz+'px Familjen';c.fillStyle=col;c.fillText(txt,0,0);c.restore();
 };
 if(!final){
   const a=S(t,1.28,1.58);
   c.save();c.globalAlpha=1-a;label('2,400 FANS',382-a*123,190,'#fff6ee',1+.035*beat);
   label('S O L D   O U T',537-a*91,60,'#ffb193');c.restore();
   c.save();c.globalAlpha=a;label('60 MINUTES',386+(1-a)*95,180,'#fff8ed',1+.019*beat);
   label('T O   S H O W T I M E',537+(1-a)*100,55,'#ffb193');c.restore()
 }else{
   label('DJ NILS',283,196,'#fff8eb',1+.06*beat);
 }
 for(let i=0;i<2;i++){
   const x=i?1723:197;
   for(let j=0;j<6;j++){
     let lx=x+(i?-1:1)*(300+j*289+129*cos(t*2.6+j));
     stroke(c,x,771,lx,0,2.4,i?'#6acbff65':'#fc849b55');
   }
   glow(c,x,777,220,i?'#55bfff':'#ff5666',.72);
 }
 c.restore();
 if(final){
   const x=45+sin(t*6)*10, y=44+12*sin(t*9);
   svg(by('djHead'),shift(sin(t*6)*2,3*beat)+rot(8*sin(t*6.28),110,72));
   by('djArm').setAttribute('d','M85 90 Q52 99 '+x+' '+y);
   by('djHand').setAttribute('cx',x);by('djHand').setAttribute('cy',y);
   xy(dj,960,624,1.04+.012*beat);
 }
 alpha(dj,final?1:0);
 paintCrowd(t,final);
}
