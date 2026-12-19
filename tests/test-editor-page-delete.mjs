import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleServerDraft} from '../migration/cloudflare/editor-server-draft-api.mjs';
import {CELEBRATION_ROUTABLE_STAGES,missingCelebrationPages} from '../migration/cloudflare/app/domain/celebration-standard-pages.mjs';
import {loadSevenStageContent} from '../migration/cloudflare/editor-demo-preparation-page.mjs';
import {handleTrialSite} from '../migration/cloudflare/editor-trial-site-page.mjs';
import {publicSnapshot} from '../migration/cloudflare/editor-publication-api.mjs';
import {fixture,testCookie,host,ids} from './fixtures/shared-page-order.mjs';

const extra={id:'extra-'+('a'.repeat(36))+'-102',group:'celebration',name:'Brouillon libre',visibility:'draft',blocks:[]};

async function command(e,pageId,{revision=e.get().version,authenticated=true,origin=host}={}){
 return handleServerDraft(new Request(host+'/api/editor-open-draft',{method:'POST',
  headers:{origin,'content-type':'application/json',...(authenticated?{cookie:await testCookie(e.env)}:{})},
  body:JSON.stringify({action:'delete-page',celebration:'102',expectedRevision:revision,pageId})}),e.env);
}

test('published general page leaves the site and editor in one write',async()=>{
 const e=fixture([extra]),before=e.get(),r=await command(e,ids.a);
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,revision:9,deletedPageId:ids.a});
 const after=e.get();
 assert.deepEqual(after.shared.pages,before.shared.pages.filter(p=>p.id!==ids.a));
 assert.deepEqual(after.published.shared.pages,before.published.shared.pages.filter(p=>p.id!==ids.a));
 assert.deepEqual(after.drafts,before.drafts);
 assert.deepEqual(after.published.privatePageReleases,before.published.privatePageReleases);
 assert.equal(publicSnapshot(after,'102').shared.pages.some(p=>p.id===ids.a),false);
 assert.equal(after.shared.homeId,ids.home);
});

test('footer and custom celebration pages use the same command',async()=>{
 const e=fixture([extra]);
 for(const id of [ids.c,extra.id]){
  const r=await command(e,id);assert.equal(r.status,200,await r.text());
 }
 assert.equal(e.get().drafts['102'].pages.some(p=>p.id===extra.id),false);
 assert.equal(e.get().shared.pages.some(p=>p.id===ids.c),false);
});

test('private and general home pages are protected; old revision and concurrent write change nothing',async()=>{
 const e=fixture([extra]),before=e.get();
 for(const [id,options,status] of [
  [ids.home,{},409],[ids.private,{},404],
  [ids.a,{revision:7},409],[ids.a,{authenticated:false},401],
  [ids.a,{origin:'https://example.com'},403]
 ]){
  assert.equal((await command(e,id,options)).status,status);
  assert.deepEqual(e.get(),before);
 }
 e.conflict();assert.equal((await command(e,ids.a)).status,409);
 assert.deepEqual(e.get(),before);
});

test('all standard celebration pages are deletable, including its last page',async()=>{
 const stages=CELEBRATION_ROUTABLE_STAGES.map(({slug,label})=>({
  id:slug+'-102',group:'celebration',name:label,visibility:'published',blocks:[]
 }));
 const e=fixture(stages.slice(1));
 const drafts=new Request(host+'/api/editor-open-draft?celebration=102',{headers:{cookie:await testCookie(e.env)}});
 for(const stage of stages){
  const r=await command(e,stage.id);
  assert.equal(r.status,200,await r.text());
 }
 const snapshot=e.get(),admin=await (await handleServerDraft(drafts,e.env)).json();
 assert.deepEqual(admin.record.pages,[]);
 assert.deepEqual(admin.deletedStageIds,stages.map(p=>p.id));
 assert.deepEqual(publicSnapshot(snapshot,'102').record.pages,[]);
 assert.deepEqual(missingCelebrationPages('102',{deletedStageIds:snapshot.deletedCelebrationStageIds}),[]);
 assert.equal(missingCelebrationPages('103',{deletedStageIds:snapshot.deletedCelebrationStageIds}).length,8);
 assert.equal(snapshot.shared.homeId,ids.home);
});

test('historic data cannot revive a deleted stage in either site view',async()=>{
 const e=fixture([{id:'mercredi-102',group:'celebration',name:'Mercredi',visibility:'published',blocks:[]}]);
 e.env.DB={prepare(sql){return {bind(){return this},async all(){
  return {results:sql.includes('FROM celebrations_celebrations')?
   [{id:102,archangel:'Gabriel',year:'2026–2027',status:'active'}]:
   sql.includes('FROM celebrations_steps')?[{step_key:'mercredi-102',label:'Mercredi'}]:[]};
 }}}};
 const url=host+'/__editor/voir-le-site?celebration=102&page=mercredi';
 const before=await handleTrialSite(new Request(url),e.env);
 assert.equal(before.status,200);
 assert.equal((await command(e,'mercredi-102')).status,200);
 assert.equal((await handleTrialSite(new Request(url),e.env)).status,404);
 for(const publicOnly of [false,true]){
  const {seed}=await loadSevenStageContent(e.env,'102',{publicOnly,publishedState:e.get()});
  assert.equal(seed.pages.some(p=>p.id==='mercredi-102'),false);
  assert.equal(seed.pages.some(p=>p.id==='jeudi-102'),true);
 }
 const state=e.get();
 const resurrection=await handleServerDraft(new Request(host+'/api/editor-open-draft',{
  method:'POST',headers:{origin:host,cookie:await testCookie(e.env),'content-type':'application/json'},
  body:JSON.stringify({celebration:'102',expectedRevision:state.version,plans:state.plans,
   shared:{...state.shared,pages:state.shared.pages.filter(p=>p.id!==ids.private)},
   record:{pages:[{id:'mercredi-102',group:'celebration',name:'Ancien onglet',blocks:[]}]}})
 }),e.env);
 assert.equal(resurrection.status,409);
 assert.deepEqual(e.get(),state);
});
