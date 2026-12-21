'use strict';
const oldCast=document.createElement('div');oldCast.innerHTML=sample.office;
const nils=$(oldCast,'[data-presence][title^="Nils"]');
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

by('djHead').insertAdjacentHTML('beforeend','<g transform="rotate(13 113 22)"><path d="M92 23L113 -16L132 23Q112 32 92 23" fill="#ff9568" stroke="#351846" stroke-width="2"/><path d="M97 14L122 6L126 14L94 21ZM104 1L117 -5L119 0L101 7Z" fill="#ffe38d"/><circle cx="113" cy="-16" r="5" fill="#83ffe1"/></g>');
function dance(t){
 const beat=cos(t*4*PI);
 const x=45+sin(t*6)*10, y=46+16*sin(t*12);
 svg(by('djHead'),shift(sin(t*6)*2,3*beat)+rot(8*sin(t*6.28),110,72));
 by('djArm').setAttribute('d','M85 90 Q52 99 '+x+' '+y);
 by('djHand').setAttribute('cx',x);by('djHand').setAttribute('cy',y);
 const scale=1.24+.022*beat+.10*t/3;
 xy(dj,960,960-scale*215,scale);
}
