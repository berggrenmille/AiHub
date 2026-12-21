'use strict';
const by=id=>document.getElementById(id);
const $=(parent,q)=>parent.querySelector(q);
const $$=(parent,q)=>[...parent.querySelectorAll(q)];
const {sin,cos,PI,max,min,exp,abs,pow}=Math;
const clamp=t=>min(1,max(0,t)),mix=(a,b,t)=>a+(b-a)*t;
const step=(t,a,b)=>clamp((t-a)/(b-a));
const S=(t,a,b)=>{let x=step(t,a,b);return x*x*(3-2*x)};
const soft=(t,a,b)=>{let x=step(t,a,b);return x*x*x*(x*(x*6-15)+10)};
const out=(t,a,b)=>1-(1-step(t,a,b))**3;
const pop=(t,a,b)=>{let x=step(t,a,b)-1;return 1+2.35*x*x*x+1.35*x*x};
const pulse=(t,a,b,c,d)=>S(t,a,b)*(1-S(t,c,d));
const easeKeys=(t,keys,fn=soft)=>{
  const n=keys.findIndex(k=>k[0]>t);
  if(n<1)return keys[n===0?0:keys.length-1].slice(1);
  const a=keys[n-1],b=keys[n],v=fn(t,a[0],b[0]);
  return a.slice(1).map((value,i)=>mix(value,b[i+1],v));
};
const alpha=(el,x)=>el.style.opacity=clamp(x);
const pos=(el,x,y,s=1,r=0)=>el.style.transform='translate('+x+'px,'+y+'px) rotate('+r+'deg) scale('+s+')';
const xy=(el,x,y,s=1,r=0)=>el.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-50%) scale('+s+') rotate('+r+'deg)';
const svg=(el,x)=>el.setAttribute('transform',x);
const rot=(a,x,y)=>'rotate('+a+' '+x+' '+y+')';
const shift=(x,y)=>'translate('+x+' '+y+')';
const make=(parent,cls,content)=>{
  let el=document.createElement('div');el.className=cls;el.innerHTML=content;parent.appendChild(el);return el
};
const svgEl=(parent,tag,attributes={})=>{
  const e=document.createElementNS('http://www.w3.org/2000/svg',tag);
  Object.entries(attributes).forEach(([k,v])=>e.setAttribute(k,v));parent.appendChild(e);return e;
};
const blend=(a,b,u)=>'rgb('+a.map((v,i)=>Math.round(mix(v,b[i],u))).join(',')+')';
const prefix=(source,pfx)=>source.replace(/(lamp-|screen-)([a-zA-Z0-9_]+)/g,(_,p,id)=>p+pfx+id);
let counter=0;
function faceSVG(desk){
  return '<svg viewBox="43 0 54 61" xmlns="http://www.w3.org/2000/svg"><g transform="translate(70 92) scale(1.24) translate(-70 -92)">'+$(desk,'[class^="_head_"]').outerHTML+'</g></svg>'
}
const rect=el=>{const b=el.getBoundingClientRect();return [b.x,b.y,b.width,b.height]};
const target=(el,x=.68,y=.63)=>{const [l,t,w,h]=rect(el);return [l+w*x,t+h*y]};
const place=(el,b)=>{let [x,y,w,h]=b;Object.assign(el.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'})};
