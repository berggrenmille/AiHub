// Capture the two additional offices in isolation. Only the temporary fixture is edited.
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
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
import {proposeSupervisor,approveProposal} from '../../packages/core/src/staff/proposals.ts';
import {CHIEF_OF_STAFF_ID as chief} from '../../packages/core/src/staff/chief-of-staff.ts';
import {FakeRuntime} from '@aihub/runtimes/fake-runtime';
import {checkView} from '@aihub/views';

const program=`root = Stack([heading, choice, schedule])
$rain = false
heading = Heading("Dad’s 60th birthday", 2)
choice = Toggle($rain, "Rain plan")
schedule = Timeline([lunch, cake, music])
lunch = TimelineEvent("2 PM", $rain ? "Pizza in the kitchen" : "Picnic in the park")
cake = TimelineEvent("3 PM", "Surprise Dad with cake")
music = TimelineEvent("4 PM", $rain ? "Living room disco" : "Games on the lawn")`;
assert.deepEqual(checkView(program,{fetches:false}).problems,[]);
const captured={dev:'Vera, make our tickets work offline.',home:'Vera, plan Dad’s surprise party.'};
const browser=await chromium.launch();
async function capture(which,team){
  const dev=which==='dev';
  const prompt=captured[which];
  const tmp=fs.mkdtempSync(join(tmpdir(),'kontor-encore-'));
  const repo=join(tmp,'festival');
  const before='export function getTicket(online, savedPass) {\n  if (online) return fetchTicket();\n  return null;\n}\n';
  const after=before.replace('return null','return savedPass');
  const read=()=>fs.readFileSync(join(repo,'ticket.mjs'),'utf8');
  const testOffline=async folder=>{
    const {getTicket}=await import(pathToFileURL(join(folder,'ticket.mjs')));
    assert.equal(getTicket(false,'A-014'),'A-014');
  };
  const store=new Store(':memory:'), runtime=new FakeRuntime();
const office=new Office({store,runtime,vaultDir:join(tmp,'notes'),workDir:join(tmp,'work'),platform:NO_PLATFORM});
const site=await buildServer({office,version:'2.0.0',token:installToken(store),webRoot:resolve('apps/web/dist'),sampleOffice:true,logger:false});

  let page;
  try {
    office.start();
    for (const [id,name,title] of team){
      const run=store.createRun({agentId:chief,kind:'chat',title:'Hire '+name});
      const proposal=proposeSupervisor(office,{agentId:chief,runId:run.id,profile:'conversation'},{
        profile:{name,title,description:name+' handles '+title+'.',workingStyle:'Brief.'},
        responsibility:{title,scope:dev?'Festival ticket app.':'Family plans and birthdays.',standingInstructions:'',expiresAt:null},
        source:null,reason:'Set up the office'
      });
      await approveProposal(office,proposal.id,{});
      store.setRunState(run.id,'done');assert.ok(store.getAgent(id));
    }
    await office.refreshRuntimeStatus();
    if(dev){
      fs.mkdirSync(repo);
      const git=(...args)=>execFileSync('git',args,{cwd:repo,encoding:'utf8'});
      git('init','--quiet','--initial-branch=main');
      git('config','user.name','Festival');git('config','user.email','film@example.test');
      git('config','core.autocrlf','false');
      fs.writeFileSync(join(repo,'ticket.mjs'),before);
      git('add','ticket.mjs');git('commit','--quiet','-m','Festival tickets');
      const p=await office.projects.add({name:'Ticket app',path:repo});
      office.projects.grant(p.id,'rut','edit');
    }
    runtime.respond=async(input,opts)=>{
      let text='The offline fix is ready to review.';
      if(!dev){
        const r=await opts.onToolCall({name:'aihub_show_view',arguments:{title:'Dad’s 60th birthday',program}});
        assert.ok(r.ok,r.text);text='I included a rain plan.';
      } else if(runtime.turnContext?.profile==='workspace'){
        const copy=runtime.turnContext.cwd;
        assert.notEqual(copy,repo);assert.equal(fs.readFileSync(join(copy,'ticket.mjs'),'utf8'),before);
        fs.writeFileSync(join(copy,'ticket.mjs'),after);
        await testOffline(copy);
        text='Tickets now open offline.';
      } else if(input.trim().endsWith(prompt)){
        const r=await opts.onToolCall({name:'aihub_assign_task',arguments:{colleague:'Rut',title:'Open tickets offline',deliverable:'Show the saved pass when the phone is offline.',project:'Ticket app'}});
        assert.ok(r.ok,r.text);text='Rut is on it.';
      }
      return {status:'completed',text,error:null,usage:{inputTokens:0,outputTokens:0}};
    };
    const url=await site.listen({host:'127.0.0.1',port:0});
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

    await page.waitForFunction(()=>document.querySelectorAll('[data-presence]').length===3);
    await grab(which+'Office',el('section[aria-label="Office floor"]'));
    await button(/^Today/).click();
    await button('What needs me?').click();
    const field=page.getByRole('textbox',{name:/Message Vera/});
    await field.fill(prompt);await field.press('Enter');
    if(dev){
      await page.waitForTimeout(500);await office.queue.idle();await office.delegation.idle();
      const task=store.listAssignments().find(a=>a.title==='Open tickets offline');
      assert.equal(task?.projectWork?.state,'review');
      assert.equal(read(),before);
      await button('Close the chat').click();
      await el('button[title^="More:"]').click();
      await button(/^Assignments/).click();
      await button('Show changes').click();
      await el('.project-diff').waitFor();
      await grab('review',el('.project-work'));
      await button('Merge into the project').click();
      await el('.project-work.state-merged').waitFor();
      await grab('merged',el('.project-work'));
      assert.equal(read(),after);await testOffline(repo);
      console.log('Offline ticket test passed in the temporary copy and after the approved merge.');
    } else {
      const ctrl=page.getByRole('switch',{name:'Rain plan'});
      const view=el('.view-frame').filter({has:ctrl});
      await ctrl.waitFor();await page.waitForTimeout(300);
      await grab('sun',view);
      await ctrl.click();await page.getByText('Living room disco',{exact:true}).waitFor();
      await grab('rain',view);
      console.log('Birthday itinerary updated.');
    }
  } catch(e){if(page)console.log((await page.locator('body').innerText()).slice(-1400));throw e}
  finally{await page?.close();await site.close();office.notebook.close();await runtime.close();store.close()}
}
try {
  await capture('dev',[['rut','Rut','Developer'],['max','Max','Testing']]);
  await capture('home',[['ines','Ines','Family calendar'],['leo','Leo','Party planning']]);
  fs.writeFileSync(new URL('./cast.js',import.meta.url),'window.encore='+JSON.stringify(captured)+';\n');
} finally {await browser.close()}
