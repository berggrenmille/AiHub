// Film-specific fictional festival, isolated from the user's office.
// The event brief drives the actual OpenUI renderer, editable proposal and local save.
import fs from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {buildServer} from '@aihub/server/server';
import {Office} from '@aihub/core/office';
import {Store} from '@aihub/core/store/store';
import {installToken} from '@aihub/core/security';
import {NO_PLATFORM} from '@aihub/core/platform';
import {SAMPLE_STAFF} from '@aihub/core/briefing/samples';
import {FakeRuntime} from '@aihub/runtimes/fake-runtime';
import {checkView} from '@aihub/views';
const first = 'Vera, find a headliner for 9 PM. We have $5,000.';
const second = 'Draft an offer to Neon Fox.';
const programs = [
`root = Stack([heading, options, costs, summary, next])
$travel = false
heading = Heading("Tonight’s headliner", 2)
options = Toggle($travel, "Include travel")
costs = Stack([jet, fox], "row")
jet = Stat("Jet Set", $travel ? "$5,500" : "$3,200", $travel ? "Includes $2,300 travel" : "Artist fee", $travel ? "bad" : "neutral")
fox = Stat("Neon Fox", "$4,600", $travel ? "Local · No travel fee" : "Artist fee", $travel ? "good" : "neutral")
summary = Callout($travel ? "Only Neon Fox fits. You have $400 left." : "Both acts are free at 9 PM. Your limit is $5,000.", $travel ? "good" : "neutral")
next = $travel ? Button("Draft offer to Neon Fox", @ToAssistant("Draft an offer to Neon Fox.")) : Button("Draft offer to Jet Set", @ToAssistant("Draft an offer to Jet Set."))`,
`root = Stack([note, offer])
note = SourceMessage("Neon Fox", "We’re ten minutes away. Still need us tonight?")
offer = ReplyDraft("Neon Fox", "Can you headline tonight at 9 PM for $4,600?")`
];
for(const program of programs){
  const check=checkView(program,{fetches:false});console.log(check);assert.deepEqual(check.problems,[]);
}
const tmp=fs.mkdtempSync(join(tmpdir(),'kontor-headliner-'));
const store=new Store(':memory:'), runtime=new FakeRuntime();
const office=new Office({store,runtime,vaultDir:join(tmp,'notes'),workDir:join(tmp,'work'),platform:NO_PLATFORM});
const site=await buildServer({office,version:'2.0.0',token:installToken(store),webRoot:resolve('apps/web/dist'),sampleOffice:true,logger:false});
const captured={first,second};
let page,browser;
try{
  office.start();
  for(const s of SAMPLE_STAFF)store.upsertAgent({...s,title:({'work-schedule':'Schedule','work-inbox':'Inbox','personal-inbox':'Budget',portfolio:'Operations'})[s.id]});
  await office.refreshRuntimeStatus();
  runtime.respond=async(input,opts)=>{
    const choice=input.trim().endsWith(second)?1:0;
    const r=await opts.onToolCall({name:'aihub_show_view',arguments:{title:choice?'Offer to Neon Fox':'Tonight’s headliner',program:programs[choice]}});
    if(!r.ok)throw Error(JSON.stringify(r));
    return {status:'completed',text:choice?'Ready for review.':'I found two options.',error:null,usage:{inputTokens:0,outputTokens:0}};
  };
  const url=await site.listen({host:'127.0.0.1',port:0});
  browser=await chromium.launch();
  page=await browser.newPage({viewport:{width:1540,height:1000},reducedMotion:'reduce'});
  page.setDefaultTimeout(4000);
  const el=q=>page.locator(q);
  const button=n=>page.getByRole('button',{name:n,exact:typeof n==='string'});
  const grab=async (key,loc)=>{
    captured[key]=await loc.evaluate(e=>{
      const c=e.cloneNode(true);
      e.querySelectorAll('input').forEach((a,i)=>c.querySelectorAll('input')[i].toggleAttribute('checked',a.checked));
      e.querySelectorAll('textarea').forEach((a,i)=>c.querySelectorAll('textarea')[i].textContent=a.value);
      return c.outerHTML;
    });console.log(key,captured[key].length);
  };
  await page.goto(url);
  await grab('logo',el('svg[viewBox="0 0 30 30"]').first());
  await page.waitForFunction(()=>document.querySelectorAll('[data-presence]').length===5);
  await grab('office',el('section[aria-label="Office floor"]'));
  await button(/^Today/).click();
  await button('What needs me?').click();
  const field=page.getByRole('textbox',{name:/Message Vera/});
  await field.fill(first);await field.press('Enter');
  const ctrl=page.getByRole('switch',{name:'Include travel'});
  await ctrl.waitFor();await page.waitForTimeout(300);
  const view=el('.view-frame').filter({has:ctrl});
  await button('Draft offer to Jet Set').waitFor();
  await grab('fees',view);
  await ctrl.click();
  await page.getByText('$5,500',{exact:true}).waitFor();
  await grab('allIn',view);
  await button('Draft offer to Neon Fox').click();
  assert.equal(await field.inputValue(),second);
  await field.press('Enter');
  const offer=el('.view-frame').filter({hasText:'Reply to Neon Fox'});
  await offer.waitFor();await page.waitForTimeout(260);
  await grab('offer',offer);
  const box=offer.getByRole('textbox');
  await box.fill('You’re on! Can you headline tonight at 9 PM for $4,600?');
  await grab('edit',offer);
  await offer.getByRole('button',{name:'Save draft'}).click();
  const saved=el('.view-frame').filter({hasText:'Draft saved for Neon Fox'});
  await grab('saved',saved);
  await saved.getByRole('button',{name:'Undo'}).click();
  await offer.waitFor();
  console.log('Fee toggle, follow-up, draft edit, save and undo passed.');
} catch(e){if(page)console.log((await page.locator('body').innerText()).slice(-1500));throw e}
finally{
  if(captured.saved)fs.writeFileSync(new URL('./cast.js',import.meta.url),'window.sample='+JSON.stringify(captured)+';\n');
  await browser?.close();await site.close();office.notebook.close();await runtime.close();store.close();
}
