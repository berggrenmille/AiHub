'use strict';
const wall=by('wall').getContext('2d'),front=by('confetti').getContext('2d');
const palette=['#ff9271','#ffbc47','#64edd8','#aea3ff','#f77bc0'];
let seedShow=37987;
const roll=()=>((seedShow=(Math.imul(seedShow,1664525)+1013904223)>>>0)/4294967296);

const paper=Array.from({length:132},()=>[roll()*2050,roll()*1310,roll()*8,roll()]);
function glow(c,x,y,r,color,strength){
  c.save();c.globalAlpha=strength;
  const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,color+'00');
  c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);c.restore();
}
function dot(c,x,y,r,color){c.beginPath();c.arc(x,y,r,0,PI*2);c.fillStyle=color;c.fill()}
function box(c,x,y,w,h,r,color){c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=color;c.fill()}
function stroke(c,x,y,a,b,w,col){c.beginPath();c.lineWidth=w;c.strokeStyle=col;c.moveTo(x,y);c.lineTo(a,b);c.stroke()}

function balloon(c,t,x,y,j){
 c.save();c.translate(x+sin(t*3+j)*8,y+6*cos(t*3+j));c.rotate(sin(t*3+j)*.11);
 const color=palette[j%5];c.strokeStyle='#ffedde96';c.lineWidth=3;
 c.beginPath();c.moveTo(0,84);c.bezierCurveTo(-40,180,69,235,0,391);c.stroke();
 c.fillStyle=color;c.beginPath();c.ellipse(0,0,69,87,0,0,PI*2);c.fill();
 c.beginPath();c.moveTo(0,80);c.lineTo(-9,100);c.lineTo(9,100);c.fill();
 c.beginPath();c.ellipse(-31,-41,10,23,.57,0,PI*2);c.fillStyle='#fffa';c.fill();c.restore();
}
function cake(c,t){
 c.save();c.translate(352,828);
 box(c,-211,148,422,24,12,'#201e45');
 box(c,-192,140,385,22,10,'#81faf0');
 box(c,-160,6,320,135,18,'#ffa778');
 box(c,-160,80,320,21,0,'#fff0c8');
 box(c,-160,-7,320,50,21,'#ffd9df');
 for(let i=0;i<8;i++){
   dot(c,-140+i*40,35+sin(i*1.5)*9,20,'#ffd9df');
   dot(c,-139+i*40,-4,12,'#e34969');
 }
 for(let i=-1;i<=1;i++){
   const y=i===0?-102:-84;
   box(c,88*i-9,y,18,-y+10,5,'#ffec99');
   for(let j=0;j<4;j++)stroke(c,i*88-9,y+8+j*20,i*88+9,y+19+j*20,7,'#eb5380');
   glow(c,88*i,y-22,82,'#ffc752',.56);
   c.beginPath();c.ellipse(88*i,y-24,12,20+4*sin(14*t+i),.13*sin(13*t+i),0,PI*2);
   c.fillStyle='#fff9b7';c.fill();
 }
 c.restore();
}
function party(t){
 const beat=.5+.5*cos(t*4*PI);
 alpha(by('party'),1);const c=wall;
 const grad=c.createLinearGradient(0,0,0,1080);grad.addColorStop(0,'#1c1644');grad.addColorStop(.7,'#54295c');grad.addColorStop(1,'#29162c');
 c.fillStyle=grad;c.fillRect(0,0,1920,1080);
 for(let i=0;i<1920;i+=90)box(c,i,0,3,830,0,'#ffd8e00c');
 // A rainy window, a sofa, a turntable and two party speakers.
 box(c,1312,244,385,402,18,'#a25d73');box(c,1326,257,357,371,9,'#171c46');
 c.save();c.clip(new Path2D('M1327 257H1680V627H1327Z'));
 for(let i=0;i<60;i++){
  const y=(i*174+t*391)%425+233,x=1336+i*83%371;
  stroke(c,x,y,x-9,y+20,3,'#7894de84');
 }
 for(let i=0;i<7;i++){
  let h=92+47*sin(i*8);
  box(c,1325+56*i,637-h,52,h,3,'#0a1030');
  box(c,1338+56*i,652-h,9,13,1,'#ffdd9e');
 }
 c.restore();
 box(c,1496,252,15,374,3,'#99576e');box(c,1326,433,360,14,3,'#99576e');
 for(let i=0;i<2;i++){
   box(c,284+177*i,308+60*i,148,155,8,'#ca8774');box(c,296+177*i,320+60*i,124,131,5,'#311d46');
   dot(c,358+177*i,386+60*i,50,'#110e2a');dot(c,358+177*i,386+60*i,21,palette[i]);
   dot(c,358+177*i,386+60*i,5,'#ffdfb6');
 }
 glow(c,960,603,792,'#f878ba',.44+.14*beat);
 box(c,360,616,1200,353,98,'#30194e');
 for(let i=0;i<3;i++)box(c,374+392*i,635,385,276,51,'#60408b');
 for(let i=0;i<2;i++){
   c.save();c.translate(510+i*900,774);c.rotate(i?.23:-.23);
   box(c,-90,-85,180,170,22,i?'#3899a4':'#e57868');dot(c,0,0,12,i?'#71d4ce':'#ffb188');c.restore();
   box(c,310+i*1085,790,214,177,55,'#9063a4');
 }
 // Bunting, balloon strings and pools of coloured light.
 for(let j=0;j<2;j++){
   c.save();if(j){c.translate(1920,0);c.scale(-1,1)}
   for(let i=0;i<7;i++){
     const x=i*102,y=118*sin((i+.55)*.48);
     c.save();c.translate(x,y);c.rotate(.45*cos((i+.55)*.48)+.09*sin(t*4+i));
     c.beginPath();c.moveTo(0,0);c.lineTo(90,0);c.lineTo(45,99);c.closePath();
     c.fillStyle=palette[(i+j*2)%5];c.fill();c.restore();
   }
   for(let i=0;i<3;i++)balloon(c,t,[82,207,146][i],[385,446,297][i],i+2*j);
   c.restore();
 }
 for(let j=0;j<23;j++){
   const x=(j*344+sin(t*3)*230+2100)%2160-120,y=350+244*sin(j*.95+3*t);
   glow(c,x,y,69,palette[j%5],.17);dot(c,x,y,15,palette[j%5]+'44');
 }
 for(let i=0;i<2;i++){
   let x=100+i*1720;
   box(c,x-100,647,200,343,18,'#120e2d');dot(c,x,718,43,'#383268');dot(c,x,718,32,'#161028');
   dot(c,x,880,86,'#56408b');dot(c,x,880,74+5*beat,'#100d23');dot(c,x,880,35+5*beat,'#342c60');
 }
 box(c,0,941,1920,139,0,'#321635');box(c,0,950,1920,21,4,'#ad5770');
 box(c,0,974,1920,106,0,'#401b3b');
 const b=pop(t,-.04,.45);
 xy(by('birthday'),960,146-90*(1-b),.75+.25*b+.017*beat,-3);alpha(by('birthday'),b);
 dance(t);
 front.clearRect(0,0,1920,1080);cake(front,t);
 // Two wrapped presents.
 for(let i=0;i<2;i++){
   const x=1503+i*144,y=754+89*i,w=182-36*i;
   box(front,x,y,w,208-i*74,9,i?'#fe9467':'#448cbe');box(front,x-11,y-13,w+22,48,7,i?'#ffbf6d':'#72cad9');
   box(front,x+w*.42,y-13,w*.16,221-i*74,2,i?'#ab315b':'#ebbd7a');
   for(let k=-1;k<=1;k+=2){
    front.strokeStyle=i?'#fc7797':'#ffdf71';front.lineWidth=11;
    front.beginPath();front.ellipse(x+w*.5+k*26,y-28,32,14,k*-.48,0,PI*2);front.stroke();
   }
 }
 for(const [x0,y0,j,a] of paper){
   const x=x0-61+59*sin(j+t*3),y=(y0+max(0,t+.21)*(234+147*a))%1310-127;
   if(abs(x-960)<406&&y<715)continue;
   front.save();front.translate(x,y);front.rotate(j+t*(2+j));front.scale(cos(t*6+j),1);
   box(front,-6,-12,12,24,3,palette[Math.floor(5*a)]);front.restore();
 }
}
