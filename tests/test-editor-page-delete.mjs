import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleServerDraft} from '../migration/cloudflare/editor-server-draft-api.mjs';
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

test('private, historical and home pages are protected; old revision and concurrent write change nothing',async()=>{
 const e=fixture([extra]),before=e.get();
 for(const [id,options,status] of [
  [ids.home,{},409],['accueil-celebration-102',{},409],[ids.private,{},404],
  [ids.a,{revision:7},409],[ids.a,{authenticated:false},401],
  [ids.a,{origin:'https://example.com'},403]
 ]){
  assert.equal((await command(e,id,options)).status,status);
  assert.deepEqual(e.get(),before);
 }
 e.conflict();assert.equal((await command(e,ids.a)).status,409);
 assert.deepEqual(e.get(),before);
});
