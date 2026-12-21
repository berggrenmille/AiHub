// Collect the product layers by operating the real, disposable demo office.
// Run from the repository root with apps/web/dist built.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = path.dirname(fileURLToPath(import.meta.url));
const port = '18463';
const child = spawn(process.execPath,['--import','tsx','scripts/demo.mjs','--replay=apps/daemon/fixtures/2026-12-12/claude-rehearsal.json'],{env:{...process.env,KONTOR_DEMO_PORT:port},stdio:['ignore','pipe','inherit']});
const exited = once(child,'exit');
const art = {};
let browser,page;
try {
  await new Promise((ok,fail)=>{
    child.stdout.on('data',data=>{if(data.toString().includes('Sample data in')) ok()});
    child.once('exit',()=>fail(Error('Demo stopped')));
  });
  browser = await chromium.launch();
  page = await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
  page.setDefaultTimeout(5800);
  const btn = name=>page.getByRole('button',{name,exact:typeof name==='string'});
  const el = (selector)=>page.locator(selector);
  const grab = async (id,locator)=> {
    art[id]=await locator.evaluate(e=>{
      const clone=e.cloneNode(true);
      e.querySelectorAll('textarea').forEach((a,i)=>clone.querySelectorAll('textarea')[i].textContent=a.value);
      return clone.outerHTML
    });
    console.log(id,art[id].length)
  };
  await page.goto('http://127.0.0.1:'+port);
  await btn(/Elin: Planning overlaps/).waitFor();
  await page.evaluate(()=>document.fonts.ready);
  await grab('logo',el('svg[viewBox="0 0 30 30"]').first());
  const world = el('section[aria-label="Office floor"]');
  await grab('office',world);
  await btn(/Elin: Planning overlaps/).click();
  const ask = async()=>{
    const input=page.getByRole('textbox',{name:/Message Vera/}).last();
    await input.fill('What needs me?'); await input.press('Enter');
  }
  await btn('What needs me?').click();
  await ask();
  await page.waitForFunction(()=>document.querySelectorAll('section[aria-label="Schedule comparison"]').length>1,null,{timeout:8000});
  await page.waitForTimeout(400);
  const card = (s)=>el('.view-frame').filter({hasText:s}).last();
  await grab('clash',card('Read reply from Mia'));
  await btn('11:30').last().click();
  await grab('looksFree',card('Fits the schedule'));
  await btn(/Read reply from Mia/).last().click();
  await grab('late',card('Ends 15 min after'));
  assert.ok(await btn('Save draft').last().isDisabled());
  await btn('11:00').last().click();
  await grab('fits',card('Fits the schedule'));
  const box=page.getByRole('textbox',{name:'Reply to Mia'}).last();
  const edited='Hi Mia, does 11:00 work? We’ll finish by 11:45.';
  await box.fill(edited);
  await grab('edited',card('Fits the schedule'));
  await btn('Save draft').last().click();
  await page.getByText(edited,{exact:true}).last().waitFor();
  await grab('saved',card('Draft saved for Mia'));
  console.log('textareas',await el('textarea').evaluateAll(a=>a.map(e=>e.placeholder)));
  await ask();
  await page.waitForTimeout(1000);
  await grab('erik',card('Reply to Erik'));
  await btn('Save draft').last().click();
  await page.getByText('Draft saved for Erik').last().waitFor();
  await grab('erikSaved',card('Draft saved for Erik'));
  await ask();
  await page.waitForTimeout(1000);
  await grab('brief',card('Nothing needs a decision'));
  await page.keyboard.press('Escape');
  await btn('Ledger').click();
  const receipt=el('li').filter({hasText:/Mia/}).filter({hasText:'Undo'}).first();
  await grab('receipt',receipt);
  await receipt.getByRole('button',{name:/Undo/}).click();
  await btn('Office').click();
  await btn(/Elin: Planning overlaps/).waitFor();
  console.log('Undo restored the decision.');
} catch(e) { if(page) console.log((await page.locator('body').innerText()).slice(-1800));throw e }
finally{
  fs.writeFileSync(path.join(dir,'sample.js'),'window.sample='+JSON.stringify(art)+';\n');
  await browser?.close();
  child.kill(); await exited;
}
