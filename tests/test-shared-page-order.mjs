import test from 'node:test';
import assert from 'node:assert/strict';
import {handleServerDraft} from '../migration/cloudflare/editor-server-draft-api.mjs';
import {publicSnapshot} from '../migration/cloudflare/editor-publication-api.mjs';

import {host,ids,fixture,testCookie,hidden} from './fixtures/shared-page-order.mjs';

async function request(e,body,options={}){
 const headers={cookie:await testCookie(e.env),origin:options.origin??host,'content-type':'application/json'};
 if(options.anonymous)delete headers.cookie;
 return handleServerDraft(new Request(host+'/api/editor-open-draft?celebration=102',{
  method:body?'POST':'GET',headers,...(body?{body:JSON.stringify(body)}:{})
 }),e.env);
}
const move=(pageId,neighborId,direction,expectedRevision=8)=>({
 action:'move-shared-page',expectedRevision,pageId,neighborId,direction
});
const list=pages=>pages.map(p=>p.id);

test('general/footer moves take effect immediately without publishing draft edits or changing the homepage',async()=>{
 const e=fixture(),before=e.get();
 assert.equal((await request(e,move(ids.a,ids.b,1))).status,200);
 assert.equal((await request(e,move(ids.d,ids.c,-1,9))).status,200);
 const draft=await (await request(e)).json();
 assert.deepEqual(list(draft.shared.pages),[ids.home,ids.b,ids.d,ids.c,ids.a,ids.hidden]);
 const after=e.get();
 for(const field of ['shared','drafts','plans','published'])assert.deepEqual(after[field],before[field]);
 const published=publicSnapshot(after,'102');
 assert.equal(published.shared.homeId,ids.home);
 assert.deepEqual(list(published.shared.pages),[ids.home,ids.b,ids.d,ids.c,ids.a]);
 assert.equal(published.shared.pages.find(p=>p.id===ids.a).blocks[0].text,'Page A');
 assert.deepEqual(published.record,publicSnapshot(before,'102').record);
 assert.equal(Object.hasOwn(published,'sharedPageOrder'),false);
});
test('a draft can move without becoming public, and takes its saved slot on eventual publication',async()=>{
 const e=fixture();
 assert.equal((await request(e,move(ids.hidden,ids.b,-1))).status,200);
 const next=e.get();
 assert.deepEqual(list(publicSnapshot(next,'102').shared.pages),[ids.home,ids.a,ids.c,ids.d,ids.b]);
 next.published.shared.pages.push({...hidden,visibility:'published'});
 assert.deepEqual(publicSnapshot(next,'102').shared.pages.filter(p=>!p.placement).map(p=>p.id),
  [ids.home,ids.a,ids.hidden,ids.b]);
});
test('different groups, stale tabs, non-adjacent pages and managed pages never trigger a write',async()=>{
 const e=fixture(),before=e.get();
 for(const payload of [move(ids.a,ids.b,1,7),move(ids.a,ids.c,1),
  move(ids.home,ids.b,1),move(ids.hidden,ids.private,1),move(ids.private,ids.hidden,-1)])
  assert.equal((await request(e,payload)).status,409);
 assert.equal((await request(e,move(ids.a,ids.b,1),{anonymous:true})).status,401);
 assert.equal((await request(e,move(ids.a,ids.b,1),{origin:'https://example.test'})).status,403);
 assert.equal((await request(e,{...move(ids.a,ids.b,1),record:{}})).status,400);
 e.conflict();assert.equal((await request(e,move(ids.a,ids.b,1))).status,409);
 assert.deepEqual(e.get(),before);
});
