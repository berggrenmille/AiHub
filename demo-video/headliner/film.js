'use strict';
const sky=by('sky'),brand=by('brand'),alarm=by('sos'),inbox=by('inbox'),intro=by('introduce'),note=by('speech'),header=by('instruction'),staff=by('team'),linker=by('links'),composer=by('command'),phone=by('phone'),panel=by('case'),brief=by('brief'),actor=by('actor'),mouse=by('mouse'),halo=by('ring');
const logo=sample.logo+'<div>Kontor</div>';
const badge=(icon,color)=>'<div class="symbol" style="'+(color?'background:'+color:'')+'"><svg viewBox="0 0 32 32"><path d="'+icon+'"/></svg></div>';
const icons=[
'M4 5H28V23H14L7 28V23H4ZM10 14h.1M16 14h.1M22 14h.1',
'M4 6H28V26H4ZM4 7L16 17L28 7',
'M4 8H28V27H4ZM4 14H28M10 4V10M22 4V10M11 20l3 3 6-6',
'M16 3 30 27H2ZM16 11V18M16 22v1',
'M5 19V15a11 11 0 1 1 22 0V19M4 17h5v9H4ZM23 17H28v9H23Z',
'M7 28V13L3 5l11 6h5L29 5l-4 9v8l-9 7-9-7ZM12 17l1 1m6 0 1-1'
];
const chaos=[
  [5.51,353,184,-6,0,'Stage crew','Who’s playing at nine?','#eb576e','4'],
  [5.76,1536,868,5,1,'Box office','Are we issuing refunds?','#925ad2','19'],
  [6.05,364,870,4,2,'Venue','We need a name. Now.','#396ac2','7'],
  [6.23,1487,177,-5,4,'Sound desk','Should we pack up?','#368278','3'],
  [6.66,945,154,2,1,'Mum','Have you eaten?','#cb7240',''],
  [6.98,940,920,-4,3,'Group chat','Anyone have a guitar?','#b94564','84']
];
const notes=[],roles=[],views={};
const planePaths=[];
const timeOf=(d)=>[parseFloat(d.style.left)+parseFloat(d.style.width)*.46,parseFloat(d.style.top)+37];
const bubbleAt=(d,txt,t,start,finish,x,y,z)=>{
  const [a,b]=timeOf(d),v=pop(t,start,start+.29)*(1-S(t,finish-.19,finish));
  note.textContent=txt;
  xy(note,960+z*(a-x),540+z*(b-y)-z*47-79,.7+.3*v,(1-v)*-5);
  alpha(note,v*1.6);
};
function writeBox(t,txt,a,b,send,x,y,scale=1){
  const u=out(t,a-.27,a+.1),v=S(t,send+.1,send+.47);
  by('entry').innerHTML=txt.slice(0,Math.floor(txt.length*step(t,a,b)))+'<i></i>';
  alpha($(composer,'i'),(t<b||sin(t*16)>0)?1:0);
  pos($(composer,'.send'),0,0,1-.16*pulse(t,send-.1,send,send+.03,send+.15));
  xy(composer,x,y+65*(1-u)-105*v,scale*(.95+.05*u-.06*v));
  alpha(composer,u*(1-v));
}
window.init=()=>{
   by('lockup').innerHTML=brand.innerHTML=logo;
   intro.innerHTML='<div class="mark">'+logo+'</div>Your own<br><span>AI office.</span>';
   alarm.innerHTML=badge(icons[4])+'<small>TONIGHT’S HEADLINER<span>now</span></small><div>Flight cancelled.<br>We can’t play tonight.</div>';
   chaos.forEach(([a,x,y,r,ico,from,txt,color,count])=>{
     const node=make(inbox,'notice'+(count?' count':''),badge(icons[ico],color)+'<strong>'+from+'</strong><div>'+txt+'</div>');
     node.dataset.count=count;notes.push(node)
   });
   composer.innerHTML='<div class="recipient">'+faceSVG(vera)+' Message Vera</div><div id="entry"></div><div class="send"><svg viewBox="0 0 32 32"><path d="M16 27V5M5 16L16 5L27 16"/></svg></div>';
   for(const [d,job,src] of [[oskar,'Oskar','Booking inbox'],[elin,'Elin','Stage schedule'],[saga,'Saga','Festival budget']]){
     roles.push(make(staff,'assignment',faceSVG(d)+'<div><strong>'+job+'</strong><span>'+src+'</span></div><b>Read only</b>'));
     const path=svgEl(linker,'path',{stroke:'#ffb58c','stroke-width':4,'stroke-dasharray':'9 13','stroke-linecap':'round',fill:'none'});
     const g=svgEl(linker,'g');svgEl(g,'path',{d:'M-24 -20 L32 0 L-24 20 L-12 0Z',fill:'#ffe0bd'});svgEl(g,'path',{d:'M-12 0 L32 0 L-24 20Z',fill:'#ff926a'});
     planePaths.push({d,path,g});
   }
   for(const key of ['fees','allIn','offer','edit','saved']){
     const v=make(panel,'page',sample[key]);v.dataset.key=key;views[key]=v;
   }
   phone.innerHTML='<div class="contact">'+badge(icons[5])+'Neon Fox</div><div class="chat out">'+$(views.saved,'p').textContent+'</div><small>Delivered</small><div class="typing"><span></span><span></span><span></span></div><div class="chat in">We’re in!<br>Who’s opening for us?</div>';
   for(const d of desks) d.dataset.name=d.title.split(':')[0];
   window.seek(0);
};
function opener(t){
   alpha(gig,1-S(t,3.14,3.64));
   if(t<3.66)concert(t);
   const v=pop(t,3.18,3.59),s=soft(t,5.27,5.96);
   const shake=sin(93*t)*pulse(t,3.19,3.27,3.52,3.65);
   alpha(alarm,clamp(v*2)*(1-s));
   xy(alarm,960+shake*7,519+139*(1-v)-290*s,.72+.35*v+.04*S(t,3.5,5.25)-.48*s,shake*.69-9*s);
   const gone=soft(t,8.26,8.82);
   notes.forEach((n,j)=>{
     let [a,x,y,r]=chaos[j];const u=pop(t,a,a+.38);
     const sw=sin(t*2+j);
     xy(n,mix(x,960,gone),mix(y,540,gone)+sw*10+80*(1-u),(.66+.34*u)*(1-gone*.87),r+sw*1.4+gone*r*4);
     alpha(n,2*u*(1-gone))
   });
   const solo=out(t,5.62,6.17);
   alpha(by('alone'),solo*(1-gone));xy(by('alone'),960,513+104*(1-solo),.9+.12*solo+.03*S(t,6.35,8.19)-.39*gone);
}
function shootOffice(t){
  const [vx,vy]=timeOf(vera);
  const screens=[[oskar,19.97,21.5,'Two acts replied.'],[elin,21.92,23.44,'Both are free at nine.'],[saga,23.88,25.39,'Did you count travel?'],[nils,25.88,27.56,'I can DJ.']];
  let k=[[8.39,540,374,.39],[9.26,540,374,1.15],[11.52,540,374,1.18],[12.35,vx+111,254,3.85],[15.49,vx+111,254,3.94],[16.19,vx+15,223,4.73],[16.96,vx+15,223,4.8],[17.64,540,374,1.09],[19.37,540,374,1.09]];
  for(const [d,a,b] of screens){const [x,y]=timeOf(d);k.push([a-.1,x+7,y+6,4.68],[b-.1,x+7,y+6,4.83])}
  const [nx,ny]=timeOf(nils);
  k.push([28.1,540,374,1.26],[50.87,nx,ny+23,3.66],[52.15,nx,ny+22,4.38],[52.93,nx,ny+5,4.64]);
  const [x,y,z]=easeKeys(t,k,S);
  const offset=t<20?(1-S(t,11.44,12.41))*295+S(t,16.98,17.64)*(1-S(t,19.39,19.89))*343:0;
  const X=x-offset/z,Y=y-(t<20?S(t,16.86,17.54)*(1-S(t,19.39,19.9))*50/z:0);
  pos(office,960-z*X,540-z*Y,z);
  for(let i=0;i<5;i++)actors[i](t);
  alpha(room,t<40?S(t,8.74,9.06)*(1-S(t,27.48,27.91)):S(t,51.07,51.31));
  alpha(by('shade'),.95);
  if(t<12.5){
    const it=out(t,8.86,9.53),leave=S(t,11.33,11.76);
    alpha(intro,it*(1-leave));pos(intro,116-165*(1-it)-420*leave,318);
  }
  if(t>=11.98&&t<16.6){
    header.innerHTML='Meet <b>Vera</b>, your chief of staff.';
    xy(header,1314,303,.79);
    alpha(header,pulse(t,12.19,12.58,15.49,15.86));
    writeBox(t,sample.first,12.67,14.58,15.49,1304,543,.99);
  }
  if(t>=15.82&&t<17.15)bubbleAt(vera,'I’ll ask the team.',t,15.82,17.13,X,Y+6,z);
  if(t>=16.96&&t<20.1){
    const a=out(t,16.99,17.58),b=S(t,19.31,19.85);
    alpha(staff,a*(1-b));xy(staff,398,593,.975);
    roles.forEach((r,j)=>{let show=out(t,17.3+.23*j,17.78+.23*j);alpha(r,show);pos(r,-133*(1-show)-b*355,0)});
    header.innerHTML='You choose who sees what. <b>Vera assigns the work.</b>';
    xy(header,960,90-85*(1-a),.89);alpha(header,S(t,17.29,17.58)*(1-b));
    alpha(linker,a*(1-b));
    planePaths.forEach(({d,path,g},i)=>{
      const [ax,ay]=timeOf(d);
      const ox=960+(vx-X+83)*z,oy=540+(vy-Y+5)*z,ex=960+(ax-X-45)*z,ey=540+(ay-Y-38)*z;
      const midX=ox+(ex-ox)*.45,midY=min(oy,ey)-115;
      path.setAttribute('d','M'+ox+' '+oy+' Q'+midX+' '+midY+' '+ex+' '+ey);
      const v=S(t,17.54+.28*i,18.48+.28*i);
      const posAt=u=>[(1-u)**2*ox+2*(1-u)*u*midX+u*u*ex,(1-u)**2*oy+2*(1-u)*u*midY+u*u*ey];
      const [a,b]=posAt(v),[aa,bb]=posAt(v+.01);
      svg(g,shift(a,b)+rot(Math.atan2(bb-b,aa-a)*180/PI,0,0));
      alpha(g,v===0?0:1);alpha(path,v*.52)
    });
  }
  for(const [d,a,b,txt] of screens)if(t>=a&&t<b)bubbleAt(d,txt,t,a,b,X,Y,z);
  if(t>=51.1)bubbleAt(nils,'Nils?',t,51.37,53,X,Y,z);
}
function showView(t,key,x,y,scale,appear){
   const el=views[key];
   for(const [k,v] of Object.entries(views))v.style.display=k===key?'block':'none';
   xy(panel,x,y+78*(1-appear),scale*(.935+.065*appear));alpha(panel,appear);
   $$(el,'button,input').forEach(v=>{v.classList.remove('target');pos(v,0,0)});
   return el;
}
function clickAt(t,el,when,dx,dy,fx=.6,fy=.61){
   if(!el||t<when-.92||t>when+.53)return;
   const [x,y]=target(el,fx,fy),a=1-soft(t,when-.89,when-.13),b=soft(t,when+.15,when+.71),push=pulse(t,when-.09,when,when+.03,when+.15);
   const opacity=pulse(t,when-.89,when-.64,when+.21,when+.51);
   pos(mouse,x+a*dx+48*b-4,y+a*dy-39*sin(PI*a)+66*b-5,1-.22*push);alpha(mouse,opacity);
   xy(halo,x,y,.3+out(t,when,when+.39));alpha(halo,.92*pulse(t,when-.02,when+.02,when+.04,when+.4));
   if(t>=when-.23&&t<when+.23)el.classList.add('target');
   pos(el,0,0,1-.038*push);
}
function compare(t){
   const tog=33.5, tap=37.91, reveal=S(t,27.87,28.4),away=S(t,37.96,38.23);
   const u=soft(t,30.42,31.12),shake=pulse(t,33.48,33.53,33.62,33.83);
   const x=mix(960,1161,u)+sin(t*64)*5*shake;
   const card=showView(t,t<tog?'fees':'allIn',x,mix(610,557,u)-110*away,mix(2.06,2.24,u),reveal*(1-away));
   const toggle=$(card,'input');
   toggle.style.setProperty('--x',16*S(t,tog,tog+.21)+'px');
   const pieces=$$(card,'.view-frame>div>div>.view-stack>*');
   pieces.forEach((el,i)=>{
     const v=out(t,27.93+i*.16,28.37+i*.16);alpha(el,v);pos(el,0,26*(1-v));
   });
   const money=$$(card,'.view-stat-value');
   const price=3200+Math.round(23*soft(t,tog,tog+.57))*100;
   money[0].textContent='$'+price.toLocaleString('en-US');
   pos(money[0],0,0,1+.11*pulse(t,33.51,33.81,33.91,34.21));
   header.innerHTML='Kontor puts your options <b>side by side.</b>';
   alpha(header,pulse(t,27.9,28.22,30.33,30.89));xy(header,960,124+35*(1-reveal),.94);
   const aft=t>=tog;
   const left=out(t,30.59,31.19)*(1-away);
   focusActors[0].style.display='none';focusActors[1].style.display='block';actors[6](t);
   xy(actor,260,457+98*(1-left),2.73);alpha(actor,left);
   brief.innerHTML=aft?'Jet Set is<br><b>$500 over.</b>':'Jet Set looks<br><em>cheaper.</em>';
   alpha(brief,left*(1-pulse(t,33.35,33.49,33.51,33.83)));xy(brief,273,761,.81);
   clickAt(t,toggle,tog,402,242,.5,.5);
   clickAt(t,$(card,'button'),tap,204,-174,.63,.54);
}
function offer(t){
  const a=out(t,38.19,38.5),v=S(t,39.58,39.83);
  if(t<40.16){
    header.innerHTML='Vera prepares the <b>offer.</b>';
    xy(header,960,270);alpha(header,a*(1-v));
    writeBox(t,sample.second,38.46,38.56,39.49,960,579,1.29);
  }
  if(t<39.74)return;
  const ready=S(t,39.88,40.24),leave=S(t,46.55,46.83),saved=t>=44.18;
  focusActors[0].style.display='block';focusActors[1].style.display='none';actors[5](t);
  xy(actor,342,424+94*(1-ready),3.12);alpha(actor,ready*(1-leave));
  brief.innerHTML=saved?'Saved here.<br><em>Nothing sent.</em>':'You choose<br><b>what to send.</b>';
  xy(brief,344,777,.88);alpha(brief,ready*(1-leave)*(1-pulse(t,44,44.17,44.18,44.39)));
  const key=saved?'saved':t<42.1?'offer':'edit';
  const p=showView(t,key,1255+430*leave,539,2.04+.045*S(t,40,44),ready*(1-leave)*(saved?out(t,44.18,44.46):1));
  if(!saved){
    const edit=$(p,'textarea'),suggestion=$(views.offer,'textarea').textContent,changed=$(views.edit,'textarea').textContent;
    const prefix=changed.slice(0,changed.length-suggestion.length);
    const v=Math.floor(step(t,41.45,42.09)*prefix.length);
    edit.value=prefix.slice(0,v)+(t>=41.34&&t<42.65?'│':'')+suggestion;
    edit.className=t>41.29&&t<42.99?'active':'';
    clickAt(t,edit,41.34,218,87,.045,.29);
    clickAt(t,$(p,'button'),44.18,-220,-148,.6,.66);
  }else clickAt(t,$(p,'button'),46.51,276,131);
}
function outside(t){
  const a=out(t,46.8,47.26),v=S(t,50.82,51.12),reply=pop(t,49.05,49.35);
  xy(phone,1301+480*(1-a)+280*v,726+69*(1-a),1,5*(1-a));
  alpha(phone,a*(1-v));
  const msg=$(phone,'.out'),inc=$(phone,'.in'),dots=$(phone,'.typing');
  const sent=pop(t,47.15,47.51);alpha(msg,sent);pos(msg,0,88*(1-sent),.96+.04*sent);
  alpha($(phone,'small'),S(t,47.49,47.83));
  alpha(dots,pulse(t,47.85,48.09,48.87,49.08));pos(dots,0,40);
  $$(dots,'span').forEach((el,i)=>pos(el,0,8*sin(10*t-i)));
  alpha(inc,reply);pos(inc,0,-80+25*(1-reply),.85+.15*reply);
  brief.innerHTML=t<49.2?'You send<br><b>the offer.</b>':'Show saved.<br><em>Almost.</em>';
  xy(brief,435,496,1.4);
  alpha(brief,a*(1-v)*(1-pulse(t,49,49.19,49.2,49.47)));
}
function close(t){
  const v=S(t,56.84,57.15);alpha(by('end'),v);
  const b=pop(t,56.88,57.46),tag=out(t,57.12,57.65),slug=out(t,57.43,57.96);
  xy(by('lockup'),960,402+80*(1-b),.77+.25*b);alpha(by('lockup'),b);
  xy(by('tagline'),960,606+60*(1-tag));alpha(by('tagline'),tag);
  xy(by('credits'),960,863+30*(1-slug));alpha(by('credits'),slug);
}
window.seek=t=>{
  alpha(by('mask'),pulse(t,11.51,12.37,15.47,16.12));
  for(const el of [by('alone'),inbox,alarm,gig,room,by('shade'),intro,header,note,staff,composer,linker,brand,panel,brief,actor,phone,mouse,halo,by('end')])alpha(el,0);
  if(t<9.21){alpha(inbox,1);opener(t)}
  if((t>8.34&&t<28.37)||(t>50.86&&t<53.1))shootOffice(t);
  alpha(brand,pulse(t,11.68,12.33,46.69,47.02)*(1-pulse(t,16.9,17.27,19.44,19.78))*(1-pulse(t,27.4,27.8,30.45,31.02)));
  pos(brand,68,51);
  if(t>=27.7&&t<38.58)compare(t);
  if(t>=37.92&&t<47.3)offer(t);
  if(t>=46.8&&t<51.34)outside(t);
  if(t>=53){alpha(gig,1);concert(t)}
  if(t>56.81)close(t);
  alpha(by('flash'),.32*pulse(t,52.95,53,53.01,53.26)+.2*pulse(t,56.84,56.92,56.93,57.09));
};
