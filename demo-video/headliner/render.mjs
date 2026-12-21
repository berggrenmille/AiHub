// node demo-video/headliner/render.mjs preview 1,4,8  |  node demo-video/headliner/render.mjs frames [fromSecond,toSecond]
import {chromium} from 'playwright';
import fs from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import os from 'node:os';
import path from 'node:path';
const dir=path.dirname(fileURLToPath(import.meta.url));
const tmp=path.join(os.tmpdir(),'kontor-film2');
const full=process.argv[2]==='frames';
const folder=path.join(tmp,full?'frames':'preview');
fs.mkdirSync(folder,{recursive:true});
const browser=await chromium.launch({args:['--disable-gpu','--disable-dev-shm-usage','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
const fps=30;
const framelist=[];
if (full) {
  const ranges=(process.argv[3]||'0,60').split(';');
  for(const range of ranges) {
    const [a,b]=range.split(',').map(Number);
    for(let i=Math.round(a*fps);i<Math.round(b*fps);i++)framelist.push(i)
  }
} else framelist.push(...process.argv[3].split(',').map(n=>Number(n)*fps));
const files=framelist.map(i=>path.join(folder,(full?String(i).padStart(5,'0'):String(Number((i/fps).toFixed(4))))+'.jpg'));
let completed=0,errors=[];
const start=Date.now();
let W=Math.min(full?6:3,framelist.length);
try{
  await Promise.all(Array.from({length:W},async(_,w)=>{
    const page=await browser.newPage({viewport:{width:1920,height:1080}});
    page.on('pageerror',e=>{errors.push(e);console.error(e)});
    await page.goto(pathToFileURL(path.join(dir,'film.html')).href);
    if(errors.length) throw errors[0];
    await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([400,450,500,550,600,650,700].map(n=>document.fonts.load(n+' 48px Familjen')));window.init()});
    const client=await page.context().newCDPSession(page);
    for(let j=Math.floor(framelist.length*w/W);j<Math.floor(framelist.length*(w+1)/W);j++){
      const i=framelist[j];
      await page.evaluate(t=>window.seek(t),i/fps);
      const {data}=await client.send('Page.captureScreenshot',{format:'jpeg',quality:full?98:94,fromSurface:true,optimizeForSpeed:true,clip:{x:0,y:0,width:1920,height:1080,scale:full?1:Number(process.env.REVIEW_SCALE||.5)}});
      fs.writeFileSync(files[j],Buffer.from(data,'base64'));
      if(++completed%180===0) console.log(completed,'/',framelist.length,(Date.now()-start)/1000);
    }
    await page.close();
  }));
}finally{await browser.close()}
console.log(completed,'shots in',(Date.now()-start)/1000,'seconds');
