'use strict';
// A single timeline for the filmed interactions, music sync points and the office cutaway.
const line=by('line'),actor=by('actor'),frame=by('frame'),pointer=by('mouse'),halo=by('ring'),veil=by('over');
const captions=[
  [9.18,12.85,'OpenUI builds<br><em>a screen for each task.</em>',64],
  [12.85,15.92,'Planning overlaps<br><span>Mia’s review.</span>',70],
  [15.92,19.84,'11:30<br><b>looks free.</b>',86],
  [19.84,23.68,'One detail<br><span>in Mia’s reply.</span>',72],
  [23.68,27.78,'That’s <span>15 minutes</span><br>too late.',74],
  [27.78,31.25,'11:00 works.<br><b>Done by 11:45.</b>',73],
  [31.25,34.99,'Edit the reply<br><em>right here.</em>',73],
  [34.99,39.16,'Saved locally.<br><b>You can undo it.</b>',72],
  [41.09,45.98,'For Erik, all I need<br><em>is a reply.</em>',70],
  [47.34,50.83,'All clear.<br><b>Just the brief.</b>',75]
];
const scenes=[
  [9.05,'clash'],[15.91,'looksFree'],[19.8,'late'],[27.96,'fits'],[33.72,'edited'],[34.98,'saved'],
  [41.05,'erik'],[45.45,'erikSaved'],[47.32,'brief']
];
function pageAt(t){
  const [a,key]=scenes.filter(k=>k[0]<=t).at(-1)||scenes[0];
  const p=pages[key];
  for(const [k,v] of Object.entries(pages))v.style.display=k===key?'block':'none';
  const swap=key==='saved'||key==='erik'||key==='erikSaved'||key==='brief'||key==='clash';
  const appear=swap?out(t,a,a+.48):1;
  const leave=key==='saved'?S(t,39.05,39.6):key==='erikSaved'?S(t,46,46.47):0;
  let [x,y,z]=easeKeys(t,[
    [9,1300,541,1.79],[11.3,1297,541,1.9],[13,1297,541,1.9],
    [13.95,1283,552,2.04],[15.9,1283,552,2.04],[17.04,1297,541,1.91],
    [18.38,1297,541,1.91],[19.69,1285,572,1.98],[20.41,1285,541,1.85],
    [24.12,1285,541,1.85],[25.18,1282,541,2.02],[27.15,1282,541,2.02],
    [27.79,1283,541,1.85],[30.72,1283,541,1.85],[31.45,1273,374,2.1],[34.979,1273,374,2.1],
    [34.98,1276,433,1.96],[36,1276,395,2.02],[39.44,1276,391,2.02],
    [41.05,1283,541,1.95],[44.86,1282,541,2.03],[45.45,1282,541,2],
    [47.32,1283,541,1.99],[50.8,1285,541,2.09]
  ],S);
  // Pin the time rail as the expanded client message replaces its button.
  let quoteChange=key==='late'?1-S(t,19.8,20.13):0;
  const quote=$(p,'blockquote');
  const dp=quote?quote.offsetHeight-42:0;
  y+=dp*z*.5*quoteChange;
  z*=1-.09*(1-appear)-.06*leave;
  const h=p.offsetHeight;
  pos(frame,x-z*274,y-z*h/2+92*(1-appear)-70*leave,z);
  alpha(frame,appear*(1-leave));
  const controls=$$(p,'.view-stack > *');
  controls.forEach((v,j)=>{
    const s=swap?out(t,a+.1+j*.21,a+.55+j*.21):1;
    alpha(v,s);
    pos(v,0,(1-s)*18);
  });
  const bar=$(p,'i[data-conflict]');
  if(bar) {
    const offset=key==='clash'?22.2222:key==='looksFree'?mix(22.2222,66.6667,soft(t,15.91,16.28)):key==='late'?66.6667:mix(66.6667,44.4444,soft(t,27.96,28.33));
    bar.style.marginLeft=offset+'%';
    if(key==='clash'){
      const u=out(t,9.78,10.48);bar.style.width=(33.3333*u)+'%';
      $(p,'i').style.width=(44.4444*out(t,9.56,10.17))+'%';
    }
  }
  const input=$(p,'textarea');
  if(input) {
    const amending=t>=31.49&&t<34.3;
    input.className=amending?(t<31.91?'selected':'active'):'';
    if(key==='fits') {
      const phrase=$(pages.edited,'textarea').textContent;
      const i=Math.round(step(t,31.91,33.72)*phrase.length);
      input.value=t<31.91?input.textContent:phrase.slice(0,i)+(t<33.7?'│':'');
    }
  }
  // Focus the evidence, then the editable reply, in the same captured screen.
  const emphasis=pulse(t,13.07,13.8,16.22,17.04);
  const edit=pulse(t,30.82,31.45,34.73,34.98);
  if(controls.length===3&&bar) {
    alpha(controls[0],Number(controls[0].style.opacity)*(1-.68*emphasis)*(1-.74*edit));
    alpha(controls[1],Number(controls[1].style.opacity)*(1-.7*edit));
    alpha(controls[2],Number(controls[2].style.opacity)*(1-.68*emphasis));
  }
  if(key==='late') {
    p.style.setProperty('--flash',pulse(t,24.2,24.78,27.34,27.8)*(.82+.18*cos(t*6)));
    const emph=pulse(t,20.07,20.76,23.33,24.07);
    const [l,top,w,h]=rect(quote);
    const k=soft(t,20.07,20.78)*(1-soft(t,23.36,24.07));
    detail.style.width='804px';
    xy(detail,mix(l+w/2,960,k),mix(top+h/2,532,k),mix(w/804,1.66+.08*S(t,20.78,23.4),k));
    detail.style.setProperty('--u',100*S(t,20.88,21.94)+'%');
    alpha(veil,.87*emph);
    alpha(detail,clamp(emph*4));
  }
  return p;
}
function characterShot(t) {
  const who=t<12.88||t>34.94?0:1;
  const transition=pulse(t,12.68,12.88,12.88,13.11)+pulse(t,34.75,34.94,34.94,35.18);
  focusActors.forEach((a,i)=>a.style.display=i===who?'block':'none');
  actors[5+who](t);
  const exit=pulse(t,39.05,39.55,41,41.47)+pulse(t,45.88,46.3,47.26,47.78);
  const enter=out(t,9.03,9.61);
  const z=2.94+.04*sin(t*1.6)+.17*pulse(t,23.93,24.47,26.79,27.85);
  xy(actor,392-130*(1-enter)-90*exit+12*sin(t*.71),397+7*cos(t*.81)+60*transition,z*(1-.09*transition));
  alpha(actor,(1-transition)*(1-exit)*enter);
  xy(by('aura'),385+94*sin(t*.7),413+.9*sin(t*2),1);
  pos(by('stamp'),78,983);
  by('remind').textContent=t<44?'Same question. New screen.':'One more time.';
  alpha(by('remind'),pulse(t,39.46,39.81,40.86,41.08)+pulse(t,46.19,46.53,47.17,47.39));
  alpha(by('stamp'),S(t,9.28,9.77));
  const current=captions.find(([a,b])=>a<=t&&t<b);
  if(current){
    const [a,b,copy,size]=current;
    if(line.innerHTML!==copy)line.innerHTML=copy;
    line.style.fontSize=size+'px';
    const u=out(t,a,a+.4),v=S(t,b-.17,b);
    xy(line,393,750+48*(1-u)-26*v,.96+.04*u);
    alpha(line,clamp(u*1.65)*(1-v));
  } else alpha(line,0);
}
function ledgerShot(t){
  const on=pulse(t,35.81,36.42,39.1,39.44);
  const undo=pulse(t,51.25,51.88,53.35,53.71);
  const u=t<45?on:undo;
  xy(ledger,t<45?1275:960,(t<45?754:862)+97*(1-u),t<45?.998:1.16);
  alpha(ledger,u);
  const r=$(ledger,'button');
  r.style.borderColor=t>52.5?'#ff9b72':'#5e6f8c';
  r.style.color=t>52.5?'#ffaf86':'#edf1ff';
  return r;
}
function mouseShot(t,p,undo){
  let x=0,y=0,a=0,hit=0;
  // Approach the actual control at a slight arc, click and coast away.
  const tracks=[];
  const point=(el,at,dx,dy,fx=.67,fy=.68,life=1.45)=>{
    if(!el||abs(t-at)>life)return;
    const [tx,ty]=target(el,fx,fy),u=soft(t,at-.87,at-.1),v=S(t,at+.19,at+.87);
    x=tx+(1-u)*dx+v*54;y=ty+(1-u)*dy-26*sin(PI*u)+62*v;
    a=pulse(t,at-.94,at-.66,at+.27,at+.66);
    hit=t-at;tracks.push(at);
    if(el.tagName==='BUTTON'){
      const over=pulse(t,at-.28,at-.12,at+.17,at+.37);
      el.style.boxShadow='0 0 0 2px rgba(255,154,100,'+(over*.73)+')';
      pos(el,0,0,1-.045*pulse(t,at-.075,at,at+.05,at+.15));
    }
  };
  if(p){
    $$(p,'button').forEach(b=>{b.style.boxShadow='none';b.style.transform='none'});
    const buttons=$$(p,'[role=group] button');
    point(buttons[2],15.91,63,175);
    point($(p,'[class^="_read_"]')||$(p,'blockquote'),19.8,270,131,.59,.56);
    point(buttons[1],27.96,296,115);
    point($(p,'textarea'),31.52,215,-139,.46,.36);
    point($(p,'[class^="_primary_"]'),34.98,-248,-86);
    point($(p,'[class^="_primary_"]'),45.45,-225,-124);
  }
  point(undo,53.33,227,96,.62,.56);
  if(!tracks.length)return;
  alpha(pointer,a);pos(pointer,x-4,y-5,1-.24*pulse(hit,-.12,0,.03,.17));
  xy(halo,x,y,.32+out(hit,0,.45)*1.13);
  alpha(halo,hit<0?0:.97*(1-S(hit,0,.43)));
}
function outro(t){
  let v=S(t,56.67,56.97);
  alpha(roomEnd,v);
  const b=pop(t,56.72,57.22);
  xy(by('lockup'),960,418+62*(1-b),.8+.2*b);
  alpha(by('lockup'),b);
  const w=out(t,57.04,57.52);
  xy(by('tagline'),960,617+36*(1-w));
  alpha(by('tagline'),w);
  const k=out(t,57.36,57.92);
  xy(by('credits'),960,864+24*(1-k));
  alpha(by('credits'),k);alpha(by('endglow'),S(t,56.8,57.83));
}
function performanceShot(t,show){
  let p=null;
  alpha(by('remind'),0);
  if(show>.0001){
    characterShot(t);
    p=pageAt(t);
  }
  const r=ledgerShot(t);
  mouseShot(t,p,r);
  outro(t);
}
