// Shared drawing code for the Kontor mocks: palette, people, workstation, floor and app frame.
// Every mock in this folder loads it. Add ?t=night to a mock's address for the night palette.
const night = new URLSearchParams(location.search).get('t') === 'night';
const P = night ? {
  bg:'#0E1118', panel:'#11151D', card:'#151A24', line:'#232A38', line2:'#2E3748', chip:'#1D2431', text:'#E8EDF5', muted:'#95A1B6',
  shell:'#070A0F', floor:'#2D2731', plank:'#262029', wall:'#1B2130', trim:'#2C3750', frame:'#3A4764', skyA:'#0B1430', skyB:'#23346A',
  carpet:'#222B47', carpetDot:'#2D3960', tile:'#252B37', tileLine:'#1F242E', glass:'#6FA8D6', deskTop:'#A97F54', deskFront:'#7A5839', chair:'#2F3746', chairHi:'#424C63', wood:'#4D3A2A',
  plate:'#0C0F14', plateSub:'#AEB8CC', tag:'#0C0F14', tagText:'#E8EDF5', vacant:'#39445A', rugA:0.22, rugB:0.6, shadow:0.34, screenOff:'#273142', ink:'#0E1726', label:'#C5CEDD'
} : {
  bg:'#F1F2F5', panel:'#F8F8FA', card:'#FFFFFF', line:'#DFE2E8', line2:'#CBD0D9', chip:'#E6E9EF', text:'#1B202B', muted:'#5E6878',
  shell:'#8F99AA', floor:'#EBDDC6', plank:'#E0CFB4', wall:'#E6EAF1', trim:'#C3CBD8', frame:'#FFFFFF', skyA:'#74BBFF', skyB:'#D8EEFF',
  carpet:'#DCE4F7', carpetDot:'#C9D4EE', tile:'#F4F6F9', tileLine:'#E2E6EC', glass:'#86BCE6', deskTop:'#D7B189', deskFront:'#B88D62', chair:'#566074', chairHi:'#78849B', wood:'#8B6B4D',
  plate:'#1E222B', plateSub:'#C3CAD8', tag:'#1E222B', tagText:'#FFFFFF', vacant:'#B9C2D0', rugA:0.2, rugB:0.5, shadow:0.14, screenOff:'#3A4557', ink:'#0E1726', label:'#5E6878'
};
const ASK = '#FF8A5B', ASK_INK = '#2A1608';   // the one colour that means "this waits for you"
const shade=(c,a)=>{const v=parseInt(c.slice(1),16),ch=s=>Math.round(((v>>s)&255)*(1-a));return '#'+[16,8,0].map(s=>ch(s).toString(16).padStart(2,'0')).join('')};
const L=(skin,hairStyle,hair,outfit,clothing,accessory,accent,mark='none')=>({skin,skinShade:shade(skin,.12),hairStyle,hair,outfit,clothing,clothingShade:shade(clothing,.22),accessory,accent,mark});
const looks={
  Vera:L('#99603c','bun','#b0472a','blazer','#8a63d2','earrings','#ffd166'),
  Elin:L('#fbe0cf','curly','#8c8f96','sweater','#f0a33a','round_glasses','#b388ff','freckles'),
  Oskar:L('#d89a70','long','#3f6e8c','tee','#2bb3a3','headphones','#06d6a0'),
  Saga:L('#f5cfb1','ponytail','#d9b26a','collar','#e07a3f','square_glasses','#ffd166'),
  Nils:L('#5a3720','long','#8c8f96','hoodie','#3c9d4e','none','#9ad16b'),
  Rut:L('#eab48f','ponytail','#5e3b23','collar','#2e8fc7','hairclip','#4cc9f0','mole'),
  Ines:L('#fbe0cf','bob','#1d1a1f','sweater','#c94f9b','round_glasses','#f78fb3'),
  Hugo:L('#f5cfb1','spiky','#b0472a','tee','#4f7cff','none','#ff8a65','freckles'),
  Maja:L('#7a4a2c','afro','#1d1a1f','hoodie','#d4b13a','earrings','#ffd166'),
  Sixten:L('#fbe0cf','short','#8a5a2b','hoodie','#e2566e','beanie','#06d6a0'),
  Linus:L('#b97a50','buzz','#1d1a1f','collar','#5a6b7d','scarf','#ffd166'),
  Helper:L('#eab48f','short','#3b2a20','tee','#5a6b7d','none','#4cc9f0'),
};
// name, mandate, state, what they are doing now
const CAST=[['Elin','Work schedule','working','Checking next week'],['Oskar','Work inbox','working','Reading 12 new messages'],['Saga','Personal inbox','access','Waiting for access'],['Nils','Portfolio','collecting','Fetching prices'],['Rut','Bookkeeping','reviewing','Matching 31 payments'],
  ['Ines','Reading list','idle','Next check 09:00'],['Hugo','News','done','Brief sent 06:58'],['Maja','Research','working','Comparing three quotes'],['Sixten','Side projects','queued','Queued: sync test'],['Linus','Shopping','approval','Asking: 612 kr order']];
const castOf=n=>CAST.find(c=>c[0]===n);
const INK='#2a2230';

// ---------- the people: the 1.0 figures, with a larger head and eyes
function hairBack(k){const f=k.hair;switch(k.hairStyle){
  case 'bob':return `<path d="M51 46 C49 27 60 22.5 70 22.5 C80 22.5 91 27 89 46 L90 61 Q86 64 82 61 L58 61 Q54 64 50 61 Z" fill="${shade(f,.08)}"/>`;
  case 'long':return `<path d="M50 46 C48 25 60 21.5 70 21.5 C80 21.5 92 25 90 46 L94 86 Q70 92 46 86 Z" fill="${shade(f,.1)}"/>`;
  case 'ponytail':return `<path d="M84 34 Q101 40 96 70 Q93 72 91 69 Q94 52 82 42 Z" fill="${shade(f,.06)}"/>`;
  case 'afro':return `<circle cx="70" cy="39" r="24" fill="${f}"/>`;
  case 'bun':return `<circle cx="70" cy="23.5" r="7.5" fill="${f}"/><rect x="64.5" y="28" width="11" height="2.6" rx="1.3" fill="${k.accent}"/>`;
  default:return '';}}
function hairFront(k){const f=k.hair,shine=`<path d="M60 31 Q66 27.5 73 28" stroke="#fff" stroke-opacity="0.22" stroke-width="1.6" fill="none" stroke-linecap="round"/>`;switch(k.hairStyle){
  case 'short':return `<path d="M54 46 C52 30 62 25 71 25 C81 25 89 31 86 46 C84 39 80 35 74 34 C68 37 60 37 56.5 40.5 C55.4 42 54.6 44 54 46 Z" fill="${f}"/>${shine}`;
  case 'buzz':return `<path d="M54.5 42 C55 31 63 27 70 27 C78 27 85 31 85.5 42 C80 36.5 75 34.5 70 34.5 C65 34.5 59.5 36.5 54.5 42 Z" fill="${f}" opacity="0.85"/>`;
  case 'bob':return `<path d="M54 44 C53 31 61 26 70 26 C79 26 87 31 86 44 C83 38.5 78 36.5 73 36.5 L70 33.5 L67 36.5 C62 36.5 57 38.5 54 44 Z" fill="${f}"/><path d="M54.5 40 Q52 52 54.5 60 L58 60 Q56.5 50 57.5 42 Z" fill="${f}"/><path d="M85.5 40 Q88 52 85.5 60 L82 60 Q83.5 50 82.5 42 Z" fill="${f}"/>${shine}`;
  case 'long':return `<path d="M54 44 C53 30 61 25 70 25 C79 25 87 30 86 44 C80 36 74 32.5 70 31.5 C66 32.5 60 36 54 44 Z" fill="${f}"/><path d="M54.5 40 Q50 60 53 82 L59 82 Q56.5 60 57.5 44 Z" fill="${f}"/><path d="M85.5 40 Q90 60 87 82 L81 82 Q83.5 60 82.5 44 Z" fill="${f}"/>${shine}`;
  case 'bun':return `<path d="M54.5 43 C54.5 31 62 27 70 27 C78 27 85.5 31 85.5 43 C81 37 76 35 70 35 C64 35 59 37 54.5 43 Z" fill="${f}"/>`;
  case 'curly':return [[55,40,5.4],[58,33,5.8],[64,28.5,6],[71,27,6.2],[78,29,6],[83.5,34,5.8],[86,41,5.2],[61,36,4.2],[70,34,4.4],[79,36,4.2]].map(([x,y,r])=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"/>`).join('');
  case 'ponytail':return `<path d="M54 44 C53 30 61 25.5 70 25.5 C79 25.5 87 30 86 44 C83 37.5 78 34.5 70 34.5 C62 34.5 57 37.5 54 44 Z" fill="${f}"/><circle cx="86.5" cy="38" r="2" fill="${k.accent}"/>${shine}`;
  case 'spiky':return `<path d="M54 44 L54.5 33 L59 36 L60.5 25.5 L65 31.5 L69 22.5 L72.5 31 L77.5 24.5 L79 33 L84.5 28.5 L85 37 L86 44 C82 38 76 35 70 35 C63 35 58 38 54 44 Z" fill="${f}"/>`;
  case 'afro':return `<path d="M54 42 C56 33 63 30 70 30 C77 30 84 33 86 42 C80 37.5 75 36.5 70 36.5 C65 36.5 60 37.5 54 42 Z" fill="${shade(f,.1)}"/>`;
  default:return '';}}
function headAcc(k){switch(k.accessory){
  case 'round_glasses':return `<g stroke="#1f2430" stroke-width="1.25" fill="#fff" fill-opacity="0.14"><circle cx="64" cy="46" r="4.6"/><circle cx="76" cy="46" r="4.6"/><path d="M68.6 45.6 Q70 44.6 71.4 45.6" fill="none"/></g>`;
  case 'square_glasses':return `<g stroke="#1f2430" stroke-width="1.3" fill="#fff" fill-opacity="0.14"><rect x="59" y="42.3" width="9.6" height="7.4" rx="1.8"/><rect x="71.4" y="42.3" width="9.6" height="7.4" rx="1.8"/><path d="M68.6 45.4 H71.4" fill="none"/></g>`;
  case 'headphones':return `<path d="M52.5 46 C50 22 90 22 87.5 46" stroke="#2d3340" stroke-width="3.2" fill="none" stroke-linecap="round"/><rect x="48.5" y="40" width="7" height="12" rx="2.6" fill="${k.accent}"/><rect x="84.5" y="40" width="7" height="12" rx="2.6" fill="${k.accent}"/>`;
  case 'beanie':return `<path d="M53 40 C52.5 22 87.5 22 87 40 Z" fill="${k.accent}"/><rect x="52" y="35.5" width="36" height="6.5" rx="3.2" fill="${shade(k.accent,.2)}"/><circle cx="70" cy="22.5" r="3.6" fill="${shade(k.accent,.1)}"/>`;
  case 'hairclip':return `<rect x="77" y="30" width="7" height="3" rx="1.5" fill="${k.accent}" transform="rotate(-20 80.5 31.5)"/>`;
  default:return '';}}
function neckAcc(k){switch(k.accessory){
  case 'tie':return `<path d="M68 68 L72 68 L73.2 72 L71.4 88 L70 90.5 L68.6 88 L66.8 72 Z" fill="${k.accent}"/>`;
  case 'scarf':return `<path d="M57.5 65.5 Q70 74 82.5 65.5 L83.5 71 Q70 80 56.5 71 Z" fill="${k.accent}"/><path d="M74.5 72.5 L79.5 88 L74 88.5 L71.5 74 Z" fill="${shade(k.accent,.12)}"/>`;
  default:return '';}}
function torso(k){const {clothing:c,clothingShade:s,skin,accent}=k;let d='';switch(k.outfit){
  case 'tee':d=`<path d="M63 67 Q70 74.5 77 67 Z" fill="${skin}"/>`;break;
  case 'collar':d=`<path d="M63 67 Q70 73 77 67 Z" fill="${skin}"/><path d="M61.5 66.5 L70 74 L65 78.5 Z" fill="#f6f7fb"/><path d="M78.5 66.5 L70 74 L75 78.5 Z" fill="#f6f7fb"/><circle cx="70" cy="84" r="0.9" fill="${s}"/>`;break;
  case 'hoodie':d=`<path d="M57 69 Q70 61 83 69 Q78 75.5 70 75.5 Q62 75.5 57 69 Z" fill="${s}"/><path d="M66.5 75 L66 86 M73.5 75 L74 86" stroke="#f1f1f1" stroke-width="1" stroke-linecap="round"/>`;break;
  case 'blazer':d=`<path d="M63.5 67 L70 80 L76.5 67 Z" fill="#f4f4f6"/><path d="M62 66.5 L70 83 L61 102 L55 80 Z" fill="${s}"/><path d="M78 66.5 L70 83 L79 102 L85 80 Z" fill="${s}"/><rect x="80" y="84" width="6" height="1.6" rx="0.8" fill="${accent}" opacity="0.9"/>`;break;
  case 'sweater':d=`<path d="M62 67 Q70 73 78 67" stroke="${s}" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M51 88 L89 88" stroke="${accent}" stroke-width="3" opacity="0.75"/>`;break;}
  return `<path d="M47 106 L49.5 80 Q51 68.5 62 67 L78 67 Q89 68.5 90.5 80 L93 106 Z" fill="${c}"/>${d}`;}
function arms(k,pose){const sl=`stroke="${k.clothingShade}" stroke-width="7" fill="none" stroke-linecap="round"`,h=(x,y)=>`<circle cx="${x}" cy="${y}" r="4.2" fill="${k.skin}"/>`;switch(pose){
  case 'typing':return `<path d="M54 73 Q46 87 59 94" ${sl}/><path d="M86 73 Q94 87 81 94" ${sl}/>`;
  case 'holding':case 'clipboard':return `<path d="M54 73 Q45 86 58 86" ${sl}/><path d="M86 73 Q95 86 82 86" ${sl}/>${h(58.5,85.5)}${h(81.5,85.5)}`;
  case 'raised':return `<path d="M54 73 Q46 87 57 95" ${sl}/>${h(58,95.5)}<path d="M86 73 Q98 60 97 38" ${sl}/>${h(97,33)}`;
  default:return `<path d="M54 73 Q47 88 55 96" ${sl}/><path d="M86 73 Q93 88 85 96" ${sl}/>${h(55.5,96.5)}${h(84.5,96.5)}`;}}
// A person from the waist up, in the workstation's frame (head near 70,41; desk edge at y 90).
function figure(k,pose,o={}){
  const face=`<circle cx="60" cy="50.5" r="2.8" fill="#ff7a8a" opacity="0.3"/><circle cx="80" cy="50.5" r="2.8" fill="#ff7a8a" opacity="0.3"/>`+
    `<path d="M61.3 41 Q64 39.6 66.7 41" stroke="${shade(k.hair,.1)}" stroke-width="1.3" fill="none" stroke-linecap="round"/><path d="M73.3 41 Q76 39.6 78.7 41" stroke="${shade(k.hair,.1)}" stroke-width="1.3" fill="none" stroke-linecap="round"/>`+
    `<ellipse cx="64" cy="46" rx="2.1" ry="2.6" fill="${INK}"/><ellipse cx="76" cy="46" rx="2.1" ry="2.6" fill="${INK}"/><circle cx="64.7" cy="45.1" r="0.75" fill="#fff"/><circle cx="76.7" cy="45.1" r="0.75" fill="#fff"/>`+
    (k.mark==='freckles'?[[60,48.6],[62,49.8],[59.4,50.6],[80,48.6],[78,49.8],[80.6,50.6]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="0.55" fill="${shade(k.skin,.3)}" opacity="0.7"/>`).join(''):'')+
    (k.mark==='mole'?`<circle cx="76.5" cy="53.5" r="0.8" fill="${shade(k.skin,.45)}"/>`:'')+
    (o.talking?`<ellipse cx="70" cy="53.6" rx="2.7" ry="2" fill="#6b2f3a"/>`:o.frown?`<path d="M66.5 54.5 Q70 51.8 73.5 54.5" stroke="#6b3a3a" stroke-width="1.3" fill="none" stroke-linecap="round"/>`:`<path d="M66.3 52.2 Q70 56 73.7 52.2" stroke="#6b3a3a" stroke-width="1.4" fill="none" stroke-linecap="round"/>`);
  const head=`<g transform="translate(70 60) scale(1.16) translate(-70 -60)">${hairBack(k)}<circle cx="54" cy="46" r="3.6" fill="${k.skinShade}"/><circle cx="86" cy="46" r="3.6" fill="${k.skinShade}"/>`+
    (k.accessory==='earrings'?`<circle cx="54" cy="51" r="1.6" fill="${k.accent}"/><circle cx="86" cy="51" r="1.6" fill="${k.accent}"/>`:'')+
    `<circle cx="70" cy="44" r="16" fill="${k.skin}"/>${face}${hairFront(k)}${headAcc(k)}</g>`;
  const held=pose==='holding'?`<rect x="56" y="68" width="28" height="20" rx="1.5" fill="#fbfbf7" stroke="#d6d3c4" stroke-width="0.6"/><path d="M60 73 H80 M60 76.5 H78 M60 80 H80 M60 83.5 H72" stroke="#9aa3b2" stroke-width="0.9"/>`
    :pose==='clipboard'?`<rect x="57" y="67" width="26" height="21" rx="2" fill="#9a6b40"/><rect x="59" y="69.5" width="22" height="17" rx="1" fill="#fbfbf7"/><rect x="66" y="65.5" width="8" height="4" rx="1" fill="#6b7280"/><path d="M61 73.5 l1.5 1.5 l3 -3 M61 79 l1.5 1.5 l3 -3" stroke="#22a35a" stroke-width="1.1" fill="none"/><path d="M68 74 H78 M68 79.5 H76" stroke="#9aa3b2" stroke-width="0.9"/>`:'';
  const lan=o.lanyard?`<path d="M62.5 67.5 L67 79 M77.5 67.5 L73 79" stroke="${o.lanyard}" stroke-width="1.7" stroke-linecap="round" fill="none"/><rect x="65" y="78" width="10" height="11.5" rx="1.6" fill="#f8fafc" stroke="${o.lanyard}" stroke-width="0.9"/><rect x="65" y="78" width="10" height="3.2" rx="1.2" fill="${o.lanyard}"/>`:'';
  return `<g>${torso(k)}<rect x="65" y="56" width="10" height="12" rx="3" fill="${k.skinShade}"/>${neckAcc(k)}${lan}${held}${head}${arms(k,pose)}</g>`;
}
// The same person on their feet. Draw it in a viewBox of "30 4 80 134".
function standing(k,pose,o={}){ const legs=o.legs||'#3B4252';
  return `<ellipse cx="70" cy="133.5" rx="21" ry="4" fill="#000" opacity="${P.shadow}"/><rect x="56.5" y="98" width="12" height="33" rx="5" fill="${legs}"/><rect x="71.5" y="98" width="12" height="33" rx="5" fill="${legs}"/><ellipse cx="61.5" cy="131.5" rx="8" ry="3.8" fill="${INK}"/><ellipse cx="78.5" cy="131.5" rx="8" ry="3.8" fill="${INK}"/>${figure(k,pose,o)}`; }
const standingSvg=(name,pose,h,o={})=>`<svg width="${h*80/134}" height="${h}" viewBox="30 4 80 134" style="display:block;overflow:visible">${standing(looks[name],pose,o)}</svg>`;
// Head and shoulders, for lists and headers.
const portrait=(name,size,o={})=>`<svg width="${size}" height="${size}" viewBox="43 13 54 54" style="display:block;border-radius:${Math.round(size*0.28)}px;background:${looks[name].clothing}${night?'55':'33'};flex:none">${figure(looks[name],'rest',o)}</svg>`;

// ---------- a workstation, in the 1.0 frame of 160 x 150, redrawn
const POSE={idle:'rest',queued:'rest',collecting:'holding',working:'typing',reviewing:'clipboard',access:'rest',approval:'raised',done:'rest'};
const SCREEN={idle:P.screenOff,queued:'#5B6E8C',collecting:'#9EE6B8',working:'#8FD3FF',reviewing:'#C9B8FF',access:'#FFCF70',approval:'#FFB36B',done:'#8FF0B0'};
let uid=0;
function station(name,state,sub,o={}){
  const k=looks[name], id='s'+(uid++), sc=SCREEN[state], lit=state!=='idle'&&state!=='access', pose=POSE[state];
  let scr='';
  if(state==='working') scr=[0,1,2,3,4].map(i=>`<path d="M${105+(i%3)*3} ${61+i*4} h${12+((i*7)%15)}" stroke="${P.ink}" stroke-opacity="0.55" stroke-width="1.4" stroke-linecap="round"/>`).join('');
  else if(state==='collecting') scr=`<rect x="105" y="60" width="12" height="8" rx="1" fill="${P.ink}" opacity="0.45"/><rect x="120" y="60" width="14" height="2" rx="1" fill="${P.ink}" opacity="0.45"/><rect x="105" y="72" width="29" height="2.4" rx="1.2" fill="${P.ink}" opacity="0.45"/>`;
  else if(state==='reviewing') scr=`<path d="M106 62 l1.6 1.6 l3 -3 M106 68 l1.6 1.6 l3 -3 M106 74 l1.6 1.6 l3 -3 M114 62.5 h17 M114 68.5 h13 M114 74.5 h15" stroke="${P.ink}" stroke-opacity="0.6" stroke-width="1.3" fill="none" stroke-linecap="round"/>`;
  else if(state==='access') scr=`<rect x="115" y="66" width="10" height="8" rx="1.4" fill="${P.ink}" opacity="0.6"/><path d="M116.8 66 v-2.5 a3.2 3.2 0 0 1 6.4 0 v2.5" stroke="${P.ink}" stroke-opacity="0.6" stroke-width="1.4" fill="none"/>`;
  else if(state==='approval') scr=`<rect x="118.6" y="60" width="2.8" height="10" rx="1.2" fill="${P.ink}" opacity="0.65"/><circle cx="120" cy="74" r="1.6" fill="${P.ink}" opacity="0.65"/>`;
  else if(state==='done') scr=`<path d="M113 68 l4.5 4.5 l9 -9" stroke="${P.ink}" stroke-opacity="0.6" stroke-width="2.2" fill="none" stroke-linecap="round"/>`;
  else if(state==='queued') scr=`<circle cx="114" cy="68" r="1.6" fill="${P.ink}" opacity="0.5"/><circle cx="120" cy="68" r="1.6" fill="${P.ink}" opacity="0.5"/><circle cx="126" cy="68" r="1.6" fill="${P.ink}" opacity="0.5"/>`;
  let badge='';
  if(state==='queued') badge=`<circle cx="92" cy="22" r="2" fill="#f8fafc"/><circle cx="98" cy="15" r="3" fill="#f8fafc"/><ellipse cx="114" cy="6" rx="15" ry="10" fill="#f8fafc"/><circle cx="108" cy="6" r="1.8" fill="#64748b"/><circle cx="114" cy="6" r="1.8" fill="#64748b"/><circle cx="120" cy="6" r="1.8" fill="#64748b"/>`;
  if(state==='access') badge=`<circle cx="106" cy="16" r="11" fill="${ASK}" stroke="#fff" stroke-width="1.6"/><path d="M102.4 15.5 v-2.8 a3.6 3.6 0 0 1 7.2 0 v2.8" stroke="#fff" stroke-width="1.9" fill="none"/><rect x="100.4" y="15" width="11.2" height="8" rx="1.8" fill="#fff"/>`;
  if(state==='done') badge=`<circle cx="106" cy="16" r="11" fill="#22C55E" stroke="#fff" stroke-width="1.6"/><path d="M100.6 16.2 l3.7 3.7 l6.4 -7" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  if(state==='reviewing') badge=`<circle cx="108" cy="14" r="6.5" fill="none" stroke="#8B5CF6" stroke-width="2.6"/><path d="M112.6 18.6 l5.4 5.4" stroke="#8B5CF6" stroke-width="3.2" stroke-linecap="round"/>`;
  const nm=o.plate??name, plate=o.noPlate?'':`<rect x="20" y="106.5" width="120" height="30.5" rx="9" fill="${P.plate}"/><text x="80" y="120" text-anchor="middle" font-size="12.5" font-weight="700" fill="#fff">${nm}</text><text x="80" y="131.5" text-anchor="middle" font-size="9.4" font-weight="500" fill="${state==='access'||state==='approval'?'#FFA47E':P.plateSub}">${sub}</text>`;
  return `<defs><radialGradient id="g${id}"><stop offset="0%" stop-color="${sc}" stop-opacity="${night?0.6:0.32}"/><stop offset="100%" stop-color="${sc}" stop-opacity="0"/></radialGradient><radialGradient id="l${id}"><stop offset="0%" stop-color="#FFD98A" stop-opacity="0.6"/><stop offset="100%" stop-color="#FFD98A" stop-opacity="0"/></radialGradient><clipPath id="c${id}"><rect x="102.5" y="56.5" width="35" height="23" rx="2"/></clipPath></defs>
  <ellipse cx="80" cy="143" rx="76" ry="7" fill="#000" opacity="${P.shadow}"/>
  ${night?`<ellipse cx="38" cy="94" rx="52" ry="30" fill="url(#l${id})"/>`:''}${lit?`<ellipse cx="114" cy="68" rx="50" ry="42" fill="url(#g${id})"/>`:''}
  <rect x="43" y="40" width="54" height="64" rx="17" fill="${P.chair}"/><rect x="48" y="45" width="44" height="52" rx="13" fill="${P.chairHi}" opacity="0.55"/>
  ${o.empty?'':`<g transform="translate(70 92) scale(1.24) translate(-70 -92)">${figure(k,pose,o)}</g>`}
  <rect x="2" y="89" width="156" height="16" rx="8" fill="${P.deskTop}"/><rect x="6" y="90.5" width="148" height="3" rx="1.5" fill="#fff" opacity="0.22"/>
  <rect x="9" y="103" width="142" height="37" rx="7" fill="${P.deskFront}"/>
  ${pose==='typing'&&!o.empty?`<circle cx="56.4" cy="94.6" r="5.2" fill="${k.skin}"/><circle cx="83.6" cy="94.6" r="5.2" fill="${k.skin}"/>`:''}
  <rect x="55" y="93.5" width="30" height="5.5" rx="1.6" fill="#EEF1F6" stroke="#B4BCC9" stroke-width="0.5"/>
  <rect x="12" y="87.5" width="13" height="3.4" rx="1.7" fill="#5B6472"/><path d="M18.5 88 L22.5 73 L31 69" stroke="#5B6472" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M26.5 64.5 L37.5 69 L32 75 Z" fill="${night?'#FFD98A':'#8A93A3'}"/>
  <rect x="36" y="81" width="10.5" height="10.5" rx="2.4" fill="${k.accent}"/><path d="M46.5 83.5 Q51 86 46.5 89" stroke="${k.accent}" stroke-width="1.9" fill="none"/>
  ${state==='idle'?`<path d="M39.4 78 q-1.6 -3 0 -5.5 q1.6 -2.5 0 -5 M43.6 78 q-1.6 -3 0 -5.5 q1.6 -2.5 0 -5" stroke="${night?'#fff':'#8A93A3'}" stroke-width="1" fill="none" stroke-linecap="round" opacity="0.7"/>`:''}
  ${o.grand?`<rect x="140" y="79" width="11" height="12" rx="2.5" fill="#B0643F"/><path d="M145.5 79 Q138 69 141 62 M145.5 79 Q146.5 66 151 60 M145.5 79 Q153 71 155.5 68" stroke="#3F9A5A" stroke-width="2.6" fill="none" stroke-linecap="round"/>`:''}
  <g transform="translate(0 16.9) skewY(-8)"><rect x="116" y="78" width="6" height="12" fill="#596273"/><ellipse cx="119" cy="90.5" rx="9.5" ry="2" fill="#596273"/><rect x="99" y="53" width="42" height="30" rx="4" fill="#232833"/><rect x="102.5" y="56.5" width="35" height="23" rx="2" fill="${o.empty?P.screenOff:sc}"/>${o.empty?'':`<g clip-path="url(#c${id})">${scr}</g>`}</g>
  ${plate}
  ${o.empty?'':badge}`;
}
// Put a workstation on a drawing: w is the box width; the desk is drawn about 0.89 w wide.
const place=(inner,x,y,w)=>`<svg x="${x}" y="${y}" width="${w}" height="${w*150/160}" viewBox="0 -18 160 168" overflow="visible">${inner}</svg>`;
function bubble(cx,y,text,tail='down'){const w=text.length*6.6+34,l=cx-w/2;const t=tail==='down'?`<path d="M${cx-6} ${y+25} l6 7 l6 -7 Z" fill="${ASK}"/>`:tail==='left'?`<path d="M${l+1} ${y+7} l-8 6 l8 6 Z" fill="${ASK}"/>`:tail==='right'?`<path d="M${l+w-1} ${y+7} l8 6 l-8 6 Z" fill="${ASK}"/>`:'';
  return `<g><rect x="${l}" y="${y}" width="${w}" height="26" rx="13" fill="${ASK}"/>${t}<circle cx="${l+14}" cy="${y+13}" r="7" fill="#fff"/><rect x="${l+13}" y="${y+8.5}" width="2" height="6" rx="1" fill="${ASK}"/><circle cx="${l+14}" cy="${y+17}" r="1.1" fill="${ASK}"/><text x="${cx+8}" y="${y+17.5}" text-anchor="middle" font-size="12.5" font-weight="700" fill="${ASK_INK}">${text}</text></g>`;}
const plant=(x,y,s=1)=>`<g transform="translate(${x} ${y}) scale(${s})"><ellipse cx="16" cy="41" rx="16" ry="4" fill="#000" opacity="${P.shadow}"/><path d="M4 22 L28 22 L25 40 L7 40 Z" fill="#C7663F"/><rect x="3" y="19.5" width="26" height="5.5" rx="2.5" fill="#D97A50"/><ellipse cx="9" cy="10" rx="5.2" ry="11.5" transform="rotate(-32 9 10)" fill="#3F9A5A"/><ellipse cx="23" cy="10" rx="5.2" ry="11.5" transform="rotate(32 23 10)" fill="#3F9A5A"/><ellipse cx="16" cy="4.5" rx="4.8" ry="12.5" fill="#55B870"/></g>`;
const skyDefs=()=>`<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${P.skyA}"/><stop offset="100%" stop-color="${P.skyB}"/></linearGradient>`;
// One supervisor's pod: tinted floor in their colour, the mandate's name, the workstation.
function pod(x,y,w,h,[n,resp,st,sub],o={}){ const c=looks[n].clothing; let s='';
  s+=`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="18" fill="${c}" opacity="${P.rugA}"/><rect x="${x+1}" y="${y+1}" width="${w-2}" height="${h-2}" rx="17" fill="none" stroke="${c}" stroke-opacity="${P.rugB}" stroke-width="2"/>`;
  const tw=resp.length*6.9+22; s+=`<rect x="${x+10}" y="${y+10}" width="${tw}" height="24" rx="12" fill="${P.tag}"/><text x="${x+10+tw/2}" y="${y+26.5}" text-anchor="middle" font-size="12.5" font-weight="700" fill="${P.tagText}">${resp}</text>`;
  s+=place(station(n,st,sub,o),x+(w-164)/2,y+h-196,164);
  if(o.ring) s+=`<rect x="${x-4}" y="${y-4}" width="${w+8}" height="${h+8}" rx="21" fill="none" stroke="${P.text}" stroke-width="3"/>`;
  return s; }

// ---------- the floor: the same rooms as 1.0
function office(o={}){
  const W=1216,H=760,wall=70; let s='';
  s+=`<defs><pattern id="planks" width="128" height="30" patternUnits="userSpaceOnUse"><rect width="128" height="30" fill="${P.floor}"/><path d="M0 29.5 H128 M64 0 V15 M22 15 V30 M106 15 V30 M0 15 H128" stroke="${P.plank}" stroke-width="1"/></pattern>
  <pattern id="carpet" width="16" height="16" patternUnits="userSpaceOnUse"><rect width="16" height="16" fill="${P.carpet}"/><circle cx="4" cy="4" r="1" fill="${P.carpetDot}"/><circle cx="12" cy="12" r="1" fill="${P.carpetDot}"/></pattern>
  <pattern id="tiles" width="38" height="38" patternUnits="userSpaceOnUse"><rect width="38" height="38" fill="${P.tile}"/><path d="M0 37.5 H38 M37.5 0 V38" stroke="${P.tileLine}" stroke-width="1"/></pattern>
  ${skyDefs()}
  <linearGradient id="beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#FFF6D6" stop-opacity="${night?0:0.42}"/><stop offset="100%" stop-color="#FFF6D6" stop-opacity="0"/></linearGradient><clipPath id="room"><rect x="9" y="9" width="${W-18}" height="${H-18}" rx="14"/></clipPath></defs>`;
  s+=`<rect width="${W}" height="${H}" rx="22" fill="${P.shell}"/><rect x="9" y="9" width="${W-18}" height="${H-18}" rx="14" fill="url(#planks)"/>`;
  // top wall, windows, clock, whiteboard
  s+=`<rect x="9" y="9" width="${W-18}" height="${wall-9}" rx="12" fill="${P.wall}"/><rect x="9" y="${wall-7}" width="${W-18}" height="7" fill="${P.trim}"/><g clip-path="url(#room)">`;
  [64,236,408,752,1072].forEach((x,i)=>{ s+=`<path d="M${x} ${wall-12} L${x-34} ${wall+150} L${x+146} ${wall+150} L${x+112} ${wall-12} Z" fill="url(#beam)"/><rect x="${x}" y="17" width="112" height="${wall-30}" rx="6" fill="url(#sky)" stroke="${P.frame}" stroke-width="4"/><path d="M${x+56} 19 V${wall-15}" stroke="${P.frame}" stroke-width="3"/>`;
    if(night) s+=[0,1,2].map(q=>`<circle cx="${x+14+((i*23+q*31)%84)}" cy="${24+((i*7+q*11)%26)}" r="${1+(q%2)*0.5}" fill="#fff" opacity="0.85"/>`).join('')+(i===1?`<circle cx="${x+84}" cy="31" r="7" fill="#F4F1DE"/>`:'');
    else s+=(i===2?`<circle cx="${x+28}" cy="31" r="8" fill="#FFF1A8"/>`:'')+(i%2===0?`<ellipse cx="${x+74}" cy="37" rx="16" ry="5" fill="#fff" opacity="0.85"/>`:''); });
  s+=`</g><rect x="570" y="15" width="136" height="42" rx="4" fill="#F8FAFC" stroke="#94A3B8" stroke-width="2"/><path d="M582 30 q13 -7 26 0 t26 0" stroke="#3B82F6" stroke-width="1.8" fill="none"/><path d="M648 26 h44 M648 34 h34 M582 44 h58" stroke="#EF4444" stroke-width="1.5"/><rect x="674" y="40" width="20" height="10" rx="2" fill="#FDE68A"/>`;
  const hr=night?22:8, mn=night?40:12, ma=mn*6, ha=(hr%12)*30+mn*0.5;
  s+=`<circle cx="960" cy="38" r="19" fill="#F8FAFC" stroke="${P.frame}" stroke-width="3.5"/><path d="M960 38 V28" stroke="#1E293B" stroke-width="2.4" stroke-linecap="round" transform="rotate(${ha} 960 38)"/><path d="M960 38 V24" stroke="#1E293B" stroke-width="1.5" stroke-linecap="round" transform="rotate(${ma} 960 38)"/><circle cx="960" cy="38" r="1.8" fill="#EF4444"/>`;
  // the chief of staff's glass office
  const V={x:20,y:82,w:262,h:306};
  s+=`<rect x="${V.x}" y="${V.y}" width="${V.w}" height="${V.h}" rx="12" fill="url(#carpet)"/><ellipse cx="${V.x+V.w/2}" cy="${V.y+222}" rx="118" ry="44" fill="${looks.Vera.clothing}" opacity="${night?0.34:0.26}"/>`;
  const spines=['#e2566e','#4f7cff','#f0a33a','#2bb3a3','#8a63d2','#d4b13a','#3c9d4e','#e07a3f','#5a6b7d','#c94f9b','#2e8fc7'];
  s+=`<rect x="${V.x+16}" y="${V.y+10}" width="150" height="46" rx="5" fill="${P.wood}"/><rect x="${V.x+20}" y="${V.y+14}" width="142" height="18" fill="#000" opacity="0.22"/><rect x="${V.x+20}" y="${V.y+35}" width="142" height="17" fill="#000" opacity="0.22"/>`+spines.map((c,i)=>`<rect x="${V.x+23+i*12.5}" y="${V.y+16+(i%3)}" width="9" height="${16-(i%3)}" rx="1.2" fill="${c}"/>`).join('')+spines.slice(0,7).map((c,i)=>`<rect x="${V.x+25+i*19}" y="${V.y+37+(i%2)*2}" width="12" height="${13-(i%2)*2}" rx="1.2" fill="${c}" opacity="0.9"/>`).join('');
  s+=plant(V.x+V.w-52,V.y+12,1.15);
  s+=`<rect x="${V.x+16}" y="${V.y+V.h-58}" width="60" height="48" rx="14" fill="#7A5C99"/><rect x="${V.x+24}" y="${V.y+V.h-48}" width="44" height="32" rx="10" fill="#9576B8"/><circle cx="${V.x+104}" cy="${V.y+V.h-30}" r="15" fill="${P.wood}"/><rect x="${V.x+99}" y="${V.y+V.h-36}" width="10" height="10" rx="2.2" fill="#F8FAFC"/>`;
  s+=place(station('Vera','working','Chief of Staff',{grand:true,talking:true}),V.x+41,V.y+86,180);
  s+=`<path d="M${V.x+V.w} ${V.y} V${V.y+V.h} M${V.x} ${V.y+V.h} H${V.x+70} M${V.x+142} ${V.y+V.h} H${V.x+V.w}" stroke="${P.glass}" stroke-width="5" stroke-linecap="round" fill="none"/>`;
  s+=bubble(V.x+V.w/2,V.y+66,'2 things need you');
  // lounge and entrance
  const Lg={x:20,y:404,w:262,h:340};
  s+=`<rect x="${Lg.x}" y="${Lg.y}" width="${Lg.w}" height="${Lg.h}" rx="12" fill="url(#tiles)"/>`;
  s+=`<rect x="${Lg.x+12}" y="${Lg.y+12}" width="${Lg.w-24}" height="36" rx="8" fill="${P.wood}"/><rect x="${Lg.x+26}" y="${Lg.y+2}" width="36" height="38" rx="6" fill="#3F4654"/><rect x="${Lg.x+31}" y="${Lg.y+8}" width="26" height="10" rx="2.5" fill="#7DD3FC" opacity="0.85"/><rect x="${Lg.x+37}" y="${Lg.y+25}" width="14" height="10" rx="2.5" fill="#F8FAFC"/><rect x="${Lg.x+78}" y="${Lg.y+19}" width="12" height="15" rx="2.5" fill="#FF8A65"/><rect x="${Lg.x+96}" y="${Lg.y+19}" width="12" height="15" rx="2.5" fill="#4CC9F0"/>`;
  s+=`<rect x="${Lg.x+Lg.w-66}" y="${Lg.y+5}" width="28" height="40" rx="5" fill="#E2E8F0"/><rect x="${Lg.x+Lg.w-61}" y="${Lg.y-13}" width="18" height="21" rx="7" fill="#7DD3FC" opacity="0.8"/>`;
  s+=`<rect x="${Lg.x+16}" y="${Lg.y+78}" width="${Lg.w-32}" height="132" rx="26" fill="#7A5C99" opacity="${night?0.3:0.2}"/><rect x="${Lg.x+28}" y="${Lg.y+90}" width="176" height="60" rx="18" fill="#3E7C8C"/><rect x="${Lg.x+40}" y="${Lg.y+101}" width="72" height="40" rx="12" fill="#56A2B3"/><rect x="${Lg.x+120}" y="${Lg.y+101}" width="72" height="40" rx="12" fill="#56A2B3"/><rect x="${Lg.x+58}" y="${Lg.y+160}" width="116" height="28" rx="10" fill="${P.wood}"/><circle cx="${Lg.x+90}" cy="${Lg.y+174}" r="5.5" fill="#F8FAFC"/><rect x="${Lg.x+122}" y="${Lg.y+167}" width="24" height="15" rx="2.5" fill="#FDE68A" transform="rotate(-8 ${Lg.x+134} ${Lg.y+174})"/>`;
  s+=`<ellipse cx="${Lg.x+Lg.w-56}" cy="${Lg.y+236}" rx="24" ry="18" fill="#E2566E"/><ellipse cx="${Lg.x+Lg.w-61}" cy="${Lg.y+230}" rx="13" ry="8" fill="#fff" opacity="0.18"/><ellipse cx="${Lg.x+Lg.w-26}" cy="${Lg.y+262}" rx="19" ry="15" fill="#F0A33A"/>`+plant(Lg.x+Lg.w-54,Lg.y+92,1.05);
  s+=`<text x="${Lg.x+Lg.w-14}" y="${Lg.y+Lg.h-14}" text-anchor="end" font-size="12" font-weight="600" fill="${P.label}">Lounge</text>`;
  s+=`<rect x="62" y="${H-11}" width="86" height="12" fill="${P.floor}"/><rect x="72" y="${H-42}" width="66" height="24" rx="6" fill="#A3541F" opacity="0.78"/><path d="M62 ${H-9} V${H-92}" stroke="${P.trim}" stroke-width="5" stroke-linecap="round"/><text x="105" y="${H-52}" text-anchor="middle" font-size="12" font-weight="600" fill="${P.label}">Entrance</text>`;
  // pods
  CAST.forEach((c,i)=>{ const [n,,st]=c, x=300+(i%5)*182, y=82+Math.floor(i/5)*270, w=172, h=260;
    s+=pod(x,y,w,h,c,{ring:o.focus===n});
    if(n==='Maja'){ s+=`<svg x="${x+104}" y="${y+196}" width="60" height="56" viewBox="38 16 64 60">${figure(looks.Helper,'rest',{lanyard:looks[n].clothing})}</svg><text x="${x+98}" y="${y+240}" text-anchor="end" font-size="11.5" font-weight="600" fill="${P.label}">helper</text>`; }
    if(st==='approval') s+=bubble(x+w/2+6,y+40,'Order for 612 kr?');
  });
  // meeting room
  const M={x:300,y:628,w:900,h:120};
  s+=`<rect x="${M.x}" y="${M.y}" width="${M.w}" height="${M.h}" rx="14" fill="url(#carpet)"/>`;
  s+=`<rect x="${M.x+18}" y="${M.y+20}" width="104" height="60" rx="6" fill="#1B2130" stroke="${P.frame}" stroke-width="3"/><text x="${M.x+70}" y="${M.y+55}" text-anchor="middle" font-size="11.5" font-weight="500" fill="#95A1B6">No meeting</text>`;
  for(let i=0;i<8;i++) s+=`<rect x="${M.x+168+i*84}" y="${M.y+26}" width="40" height="44" rx="12" fill="${P.chair}"/>`;
  s+=`<ellipse cx="${M.x+490}" cy="${M.y+104}" rx="330" ry="6" fill="#000" opacity="${P.shadow}"/><rect x="${M.x+146}" y="${M.y+66}" width="690" height="16" rx="8" fill="${P.deskTop}"/><rect x="${M.x+152}" y="${M.y+80}" width="678" height="22" rx="6" fill="${P.deskFront}"/><rect x="${M.x+440}" y="${M.y+69}" width="16" height="8" rx="1.5" fill="#F8FAFC" transform="rotate(-6 ${M.x+448} ${M.y+73})"/>`;
  s+=plant(M.x+M.w-52,M.y+62,1.05);
  s+=`<path d="M${M.x} ${M.y} H${M.x+M.w-150} M${M.x+M.w-78} ${M.y} H${M.x+M.w}" stroke="${P.glass}" stroke-width="5" stroke-linecap="round"/><path d="M${M.x} ${M.y} V${M.y+M.h} M${M.x+M.w} ${M.y} V${M.y+M.h}" stroke="${P.glass}" stroke-width="5" stroke-linecap="round" opacity="0.7"/><text x="${M.x+20}" y="${M.y+M.h-14}" font-size="12" font-weight="600" fill="${P.label}">Meeting room</text>`;
  if(night) s+=`<rect width="${W}" height="${H}" rx="22" fill="#0A0D18" opacity="0.18" pointer-events="none"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;max-height:100%;display:block">${s}</svg>`;
}

// ---------- the app frame: rail, top bar, ledger line
const ic=(d)=>`<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const NOW=night?'22:40':'08:12';
const LOGO=`<svg width="30" height="30" viewBox="0 0 30 30"><rect x="1" y="5" width="28" height="24" rx="7" fill="${ASK}"/><path d="M6 6 L15 1 L24 6 Z" fill="${ASK}"/><rect x="7" y="12" width="6" height="6" rx="1.6" fill="#fff"/><rect x="17" y="12" width="6" height="6" rx="1.6" fill="#fff"/><rect x="12" y="21" width="6" height="8" rx="1.6" fill="${ASK_INK}"/></svg>`;
function chrome(active,stage){
  const nav=(name,icon,extra='',style='')=>`<div class="nav${active===name?' on':''}"${style}>${icon}${name}${extra}</div>`;
  const t=night?['22:38','22:31','22:20','21:55']:['08:09','06:58','06:41','02:13'];
  return `<div class="rail"><div class="brand">${LOGO}Kontor</div>
  ${nav('Office',ic('<path d="M4 20V9l8-5 8 5v11"/><path d="M9 20v-6h6v6"/>'))}
  ${nav('Today',ic('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>'),'<span class="n">2</span>')}
  ${nav('Vera',`<svg width="22" height="22" viewBox="46 24 48 48">${figure(looks.Vera,'rest')}</svg>`)}
  <div class="sep"></div>${nav('More',ic('<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'))}
  ${nav('Settings',ic('<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>'),'',' style="margin-top:auto"')}</div>
  <div class="main"><div class="top"><span><b>10</b> supervisors, 1 helper</span><span><b>5</b> working</span><span class="need">2 need you</span>
  <span class="sp">Spent today <b>$1.84</b> / 5.00 <span class="meter"><i></i></span> <b style="margin-left:14px">${NOW}</b></span></div>
  <div class="stage">${stage}</div>
  <div class="tick"><span class="lg">Ledger</span><span>${t[0]} <b>Vera</b> gave Rut the domain renewals</span><span>${t[1]} <b>Hugo</b> sent the morning brief</span><span>${t[2]} <b>Oskar</b> filed 23 newsletters and drafted four replies</span><span>${t[3]} <b>Sixten</b> fixed the failing sync test</span></div></div>`;
}
document.documentElement.style.cssText=`--bg:${P.bg};--panel:${P.panel};--card:${P.card};--line:${P.line};--line2:${P.line2};--chip:${P.chip};--text:${P.text};--muted:${P.muted};--ask:${ASK};--ask-ink:${ASK_INK}`;
document.head.insertAdjacentHTML('beforeend',`<style>
*{box-sizing:border-box}
body{margin:0;font-family:'Familjen Grotesk',system-ui,sans-serif;font-size:15px;line-height:1.35;font-variant-numeric:tabular-nums;background:var(--bg);color:var(--text)}
.app{display:flex;width:1440px;height:900px;background:var(--bg);color:var(--text);overflow:hidden}
.rail{flex:0 0 196px;padding:18px 12px;display:flex;flex-direction:column;gap:4px;border-right:1px solid var(--line);background:var(--panel)}
.brand{display:flex;align-items:center;gap:10px;font-weight:700;font-size:21px;letter-spacing:-0.02em;padding:2px 8px 16px}
.nav{display:flex;align-items:center;gap:11px;height:42px;padding:0 10px;border-radius:10px;font-size:16px;font-weight:500;color:var(--muted)}
.nav.on{background:var(--chip);color:var(--text);font-weight:600}
.nav .n{margin-left:auto;background:var(--ask);color:var(--ask-ink);font-size:12px;font-weight:700;border-radius:999px;padding:1px 8px}
.sep{height:1px;background:var(--line);margin:10px 4px}
.main{flex:1 1 0;min-width:0;display:flex;flex-direction:column}
.top{flex:none;height:54px;display:flex;align-items:center;gap:22px;padding:0 20px;font-size:14.5px;color:var(--muted)}
.top b{color:var(--text);font-weight:600}
.top .sp{margin-left:auto;display:flex;align-items:center;gap:10px}
.meter{width:92px;height:6px;border-radius:3px;background:var(--line)}.meter i{display:block;width:37%;height:6px;border-radius:3px;background:var(--text)}
.need{background:var(--ask);color:var(--ask-ink);font-weight:700;border-radius:999px;padding:4px 12px;font-size:13.5px}
.stage{flex:1 1 0;min-height:0;padding:0 14px;display:flex;align-items:center;justify-content:center;position:relative}
.tick{flex:none;height:42px;display:flex;align-items:center;gap:22px;padding:0 20px;font-size:13.5px;color:var(--muted);white-space:nowrap;overflow:hidden}
.tick b{color:var(--text);font-weight:600}.tick .lg{border:1px solid var(--line);border-radius:8px;padding:4px 10px;color:var(--text);font-weight:600}
.btn{display:inline-flex;align-items:center;height:36px;padding:0 14px;border-radius:9px;border:1px solid var(--line2);background:var(--card);font-size:14.5px;font-weight:600;color:var(--text);white-space:nowrap}
.btn.pri{background:var(--text);border-color:var(--text);color:var(--bg)}
.tag{display:inline-flex;align-items:center;height:24px;padding:0 11px;border-radius:12px;background:${P.tag};color:${P.tagText};font-size:12.5px;font-weight:700}
svg text{font-family:'Familjen Grotesk',system-ui,sans-serif}
</style>`);
