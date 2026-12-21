import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createHmac} from 'node:crypto';
import {sha256} from '../migration/cloudflare/auth-api.mjs';
import {handlePrivateEditorCommand} from '../migration/cloudflare/app/application/private-editor-publication-service.mjs';
import {createCanonicalPrivateLoaders} from '../migration/cloudflare/app/persistence/private-canonical-content.mjs';
import {handleCanonicalMemberPageFile,handleCanonicalPrivatePage,handleCanonicalPrivateListAll} from '../migration/cloudflare/app/application/private-content-read-service.mjs';
import {handlePublicEditorUpload} from '../migration/cloudflare/public-upload-gateway.mjs';
import {publicSnapshot,handleEditorPublication} from '../migration/cloudflare/editor-publication-api.mjs';
import {handleServerDraft} from '../migration/cloudflare/editor-server-draft-api.mjs';
import {EDITOR_SNAPSHOT_KEY} from '../migration/cloudflare/app/ports/editor-snapshot-contract.mjs';
import {routeMemberAdminWorkerRequest} from '../migration/cloudflare/app/security/member-admin-worker-routes.mjs';
const SITE='https://www.ronde-des-archanges-universelle.eu',ADMIN='a'.repeat(64),PART='b'.repeat(64);
const TYPE='member-type:chant',P='person:550e8400-e29b-41d4-a716-446655440000',EMAIL='p@example.org';
const CLAIM='claim:550e8400-e29b-41d4-a716-446655440000';
const policy={mode:'SELECTED_TYPES',typeIds:[TYPE]};
const pubPolicy={mode:'PUBLIC'};
const page=(id,more={})=>({id,name:'PRIVATE_SECRET',blocks:[{kind:'text',text:'PRIVATE_SECRET'}],accessPolicy:policy,...more});
const space=(id='draft-space:1',pid='draft-page:1',more={})=>({id,celebrationId:'41',name:'PRIVATE_SPACE',
 visibility:'PRIVATE',accessPolicy:policy,pages:[page(pid,{spaceId:id,accessPolicy:pubPolicy})],...more});
const request=(b,token=ADMIN,origin=SITE)=>new Request(SITE+'/api/admin/private-editor',{
 method:'POST',headers:{'content-type':'application/json',origin,...(token?{authorization:'Bearer '+token}:{})},
 body:JSON.stringify(b)});
async function fixture(){
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');
 for(const f of ['celebrations-schema.sql','d1-migrations/20261110_007a_contact_directory.sql',
  'd1-migrations/20261110_008b_directory_integrity.sql','d1-migrations/20261110_009b_explicit_identity_links.sql',
  'd1-migrations/20261111_012c_private_release_fences.sql'])
  db.exec(readFileSync(new URL('../migration/cloudflare/'+f,import.meta.url),'utf8'));
 for(const id of [41,42])db.prepare('INSERT INTO celebrations_celebrations(id,archangel) VALUES(?,?)').run(id,'Gabriel');
 db.prepare('INSERT INTO celebrations_admin_sessions(token_hash,admin_email,expires_at) VALUES(?,?,?)')
  .run(await sha256(ADMIN),'admin@example.org',new Date(Date.now()+3600000).toISOString());
 db.prepare('INSERT INTO celebrations_participants(email,password_hash,audience) VALUES(?,?,?)').run(EMAIL,'hash','angel');
 db.prepare('INSERT INTO celebrations_participant_sessions(token_hash,participant_email,expires_at) VALUES(?,?,?)')
  .run(await sha256(PART),EMAIL,new Date(Date.now()+3600000).toISOString());
 db.prepare('INSERT INTO celebrations_directory_people(id,email_normalized) VALUES(?,?)').run(P,EMAIL);
 db.prepare('INSERT INTO celebrations_directory_member_types(id,name) VALUES(?,?)').run(TYPE,'Chant');
 db.prepare('INSERT INTO celebrations_directory_person_types(person_id,type_id) VALUES(?,?)').run(P,TYPE);
 db.prepare('INSERT INTO celebrations_directory_person_celebrations(person_id,celebration_id) VALUES(?,?)').run(P,41);
 db.prepare("INSERT INTO celebrations_directory_identity_claims(claim_id,participant_email,person_id,status,reviewed_at,reviewed_by,verification_method) VALUES(?,?,?,'approved',?,?,?)")
  .run(CLAIM,EMAIL,P,'2026-11-11T00:00:00.000Z','admin@example.org','video_verified');
 db.prepare('INSERT INTO celebrations_directory_identity_links(participant_email,person_id,approved_claim_id) VALUES(?,?,?)').run(EMAIL,P,CLAIM);
 let state={version:1,drafts:{'41':{pages:[{id:'mercredi-41',name:'Public',group:'celebration',visibility:'published',blocks:[{kind:'text',text:'PUBLIC'}]}]}},
  shared:{pages:[],homeId:'',celebrationVisibility:{'41':'published'}},plans:[],mediaCatalogue:[]};
 let etag=1,failD1=false,failCAS=false,batches=0,writes=0;
 const DB={prepare(sql){return {async all(){return {results:db.prepare(sql).all()}},bind(...params){const stmt=db.prepare(sql);
  const run=()=>({meta:{changes:Number(stmt.run(...params).changes)}});
  return {first:async()=>stmt.get(...params)??null,all:async()=>({results:stmt.all(...params)}),run:async()=>run(),_run:run}
 } }},async batch(stmts){
  batches++;if(failD1)throw Error('synthetic D1 fault');
  db.exec('BEGIN');try{const results=stmts.map(s=>s._run());db.exec('COMMIT');return results}
  catch(e){db.exec('ROLLBACK');throw e}
 }};
 const EDITOR_BUCKET={async get(key){assert.equal(key,EDITOR_SNAPSHOT_KEY);
  const snapshot=JSON.stringify(state);return {etag:String(etag),body:true,text:async()=>snapshot}},
  async put(key,value,options){assert.equal(key,EDITOR_SNAPSHOT_KEY);writes++;
   if(failCAS||options.onlyIf?.etagMatches!==String(etag))return null;
   state=JSON.parse(value);etag++;return {etag:String(etag)}
 }};
 const env={DB,EDITOR_BUCKET,ADMIN_PASSWORD_HASH:'c'.repeat(64)};
 const send=async(b,token=ADMIN,origin=SITE)=>{
  const r=await handlePrivateEditorCommand(request({celebration:'41',expectedRevision:state.version,...b},token,origin),env);
  return {status:r.status,...await r.json()}
 };
 const member=id=>handleCanonicalPrivatePage(new Request(SITE+'/private/page',{
  headers:{authorization:'Bearer '+PART}}),env,{pageId:id});
 const create=async()=>{
  const r=await send({action:'save',spaces:[space()],pages:[page('draft-page:root')]});
  assert.equal(r.status,200,JSON.stringify(r));return {sid:r.idMap['draft-space:1'],pid:r.idMap['draft-page:1'],root:r.idMap['draft-page:root']};
 };
 const publish=(kind,id,spaceId)=>send({action:'publish',kind,id,...(spaceId?{spaceId}:{})});
 const enroll=id=>db.prepare('INSERT INTO celebrations_directory_private_space_enrollments(person_id,celebration_id,space_id) VALUES(?,?,?)').run(P,41,id);
 return {db,env,send,member,create,publish,enroll,get state(){return state},get batches(){return batches},get writes(){return writes},
  set failD1(v){failD1=v},set failCAS(v){failCAS=v},close:()=>db.close()};
}
test('M012C: private drafts persist with server IDs; only explicit releases grant content and never enroll',async()=>{
 const f=await fixture();try{
  const ids=await f.create();
  assert.match(ids.sid,/^space:/);assert.match(ids.pid,/^page:/);
  assert.equal(f.state.publishedRevision,undefined);
  assert.deepEqual(f.state.published.privatePageReleases,{});
  assert.equal(await createCanonicalPrivateLoaders(f.env).loadPublishedPage(ids.root),null);
  assert.equal((await f.publish('page',ids.pid,ids.sid)).status,409);
  assert.equal((await f.publish('space',ids.sid)).status,200);
  assert.equal(await createCanonicalPrivateLoaders(f.env).loadPublishedPage(ids.pid),null);
  assert.equal((await f.publish('page',ids.pid,ids.sid)).status,200);
  assert.equal((await f.publish('page',ids.root)).status,200);
  assert.equal(f.db.prepare('SELECT count(*) n FROM celebrations_directory_private_space_enrollments').get().n,0);
  assert.equal((await f.member(ids.pid)).status,404);
  f.enroll(ids.sid);
  assert.equal((await f.member(ids.pid)).status,200);
  assert.equal((await f.member(ids.root)).status,200);
  assert.doesNotMatch(JSON.stringify(publicSnapshot(f.state,'41')),/PRIVATE_SECRET|PRIVATE_SPACE|privateRelease/);
  assert.equal(f.state.published.privatePageReleases[ids.pid].spaceId,ids.sid);
  assert.equal(f.state.published.privateSpaceReleases[ids.sid].celebrationId,'41');
  assert.equal(f.state.published.privateReleaseRevisions['41'].revision,f.state.publishedRevision);
 }finally{f.close()}
});
test('M012C: content changes are drafts; republish, unpublish, hide and delete revoke exact confirmations',async()=>{
 const f=await fixture();try{
  const ids=await f.create();
  assert.equal((await f.publish('space',ids.sid)).status,200);
  assert.equal((await f.publish('page',ids.pid,ids.sid)).status,200);f.enroll(ids.sid);
  const s=structuredClone(f.state.drafts['41'].spaces);
  s[0].pages[0].blocks=[{kind:'text',text:'NEW_DRAFT'}];
  assert.equal((await f.send({action:'save',spaces:s})).status,200);
  assert.match(await (await f.member(ids.pid)).text(),/PRIVATE_SECRET/);
  assert.equal((await f.publish('page',ids.pid,ids.sid)).status,200);
  assert.match(await (await f.member(ids.pid)).text(),/NEW_DRAFT/);
  assert.equal((await f.send({action:'unpublish',kind:'space',id:ids.sid})).status,200);
  assert.equal(f.state.published.privatePageReleases[ids.pid],undefined);
  assert.equal(f.state.published.privateSpaceReleases[ids.sid],undefined);
  assert.equal((await f.member(ids.pid)).status,404);
  assert.equal((await f.publish('space',ids.sid)).status,200);
  assert.equal((await f.member(ids.pid)).status,404,'space republish does not republish child');
  assert.equal((await f.publish('page',ids.root)).status,200);
  assert.equal((await f.send({action:'celebration-visibility',visibility:'hidden'})).status,200);
  assert.equal((await f.send({action:'celebration-visibility',visibility:'published'})).status,200);
  assert.equal((await f.member(ids.root)).status,404);
  assert.equal((await f.send({action:'delete',kind:'page',id:ids.root})).status,200);
  assert.equal(f.state.drafts['41'].pages.some(p=>p.id===ids.root),false);
 }finally{f.close()}
});
test('M012C: D1 failure after R2 commit denies the entire epoch; reconcile is idempotent',async()=>{
 const f=await fixture();try{
  const ids=await f.create();
  assert.equal((await f.publish('page',ids.root)).status,200);
  assert.equal((await f.member(ids.root)).status,200);
  f.failD1=true;
  const r=await f.publish('space',ids.sid);
  assert.equal(r.status,503);assert.equal(r.saved,true);
  assert.equal((await f.member(ids.root)).status,404);
  assert.equal(await createCanonicalPrivateLoaders(f.env).loadPublishedSpace(ids.sid),null);
  f.failD1=false;
  assert.equal((await f.send({action:'reconcile'})).status,200);
  assert.equal((await f.send({action:'reconcile'})).status,200);
  assert.equal((await f.member(ids.root)).status,200);
  f.failCAS=true;
  const prior=f.batches;
  assert.equal((await f.publish('page',ids.pid,ids.sid)).status,409);
  assert.equal(f.batches,prior,'failed CAS must never acknowledge D1');
 }finally{f.close()}
});
test('M012C: refuse cookie, participant, foreign origin, stale revision, forged ACL/IDs or client manifests',async()=>{
 const f=await fixture();try{
  const cmd={action:'save',spaces:[space()]};
  assert.equal((await f.send(cmd,null)).status,401);
  assert.equal((await f.send(cmd,PART)).status,401);
  assert.equal((await f.send(cmd,ADMIN,'https://evil.example')).status,403);
  assert.equal((await f.send({...cmd,expectedRevision:0})).status,409);
  assert.equal((await f.send({...cmd,privatePageReleases:{}})).status,400);
  assert.equal((await f.send({...cmd,spaces:[space('space:forged')]})).status,400);
  assert.equal((await f.send({...cmd,spaces:[space(undefined,undefined,{accessPolicy:{mode:'SELECTED_TYPES',typeIds:['member-type:missing']}})]})).status,400);
  assert.equal((await f.send({...cmd,spaces:[space(undefined,undefined,{celebrationId:'42'})]})).status,400);
  assert.equal(f.writes,0);
  const ids=await f.create();
  const s=structuredClone(f.state.drafts['41'].spaces);
  s[0].visibility='PUBLIC';s[0].accessPolicy=pubPolicy;
  assert.equal((await f.send({action:'save',spaces:s})).status,200);
  assert.equal(f.state.drafts['41'].spaces[0].visibility,'PUBLIC');
  assert.equal((await f.send({action:'save',pages:[{id:ids.root,accessPolicy:pubPolicy}]})).status,400);
 }finally{f.close()}
});
test('M012C: conversion of existing public page revokes public snapshot and policy edits revoke private release',async()=>{
 const f=await fixture();try{
  assert.equal((await f.send({action:'save',pages:[{id:'mercredi-41',accessPolicy:policy}]})).status,200);
  assert.equal(publicSnapshot(f.state,'41').record.pages.some(p=>p.id==='mercredi-41'),false);
  assert.equal((await f.publish('page','mercredi-41')).status,200);
  assert.equal((await f.member('mercredi-41')).status,200);
  assert.equal((await f.send({action:'save',pages:[{id:'mercredi-41',accessPolicy:{mode:'ALL_PRIVATE_TYPES'}}]})).status,200);
  assert.equal((await f.member('mercredi-41')).status,404);
 }finally{f.close()}
});
test('M030: legacy cross-celebration duplication is refused; private releases and enrollments stay untouched',async()=>{
 const f=await fixture();try{
  const ids=await f.create();
  assert.equal((await f.publish('space',ids.sid)).status,200);
  assert.equal((await f.publish('page',ids.pid,ids.sid)).status,200);f.enroll(ids.sid);
  const before=structuredClone(f.state),writes=f.writes;
  // Independent new celebration copies were possible before M030. They are
  // now forbidden, regardless of the target celebration's existence.
  const result=await f.send({action:'duplicate',targetCelebration:'42'});
  assert.equal(result.status,400,JSON.stringify(result));
  assert.equal(f.writes,writes,'Rejected command must not modify R2');
  assert.deepEqual(f.state,before,'Existing private drafts/releases cannot change');
  assert.equal(f.db.prepare('SELECT count(*) n FROM celebrations_directory_private_space_enrollments').get().n,1);
  assert.equal(f.db.prepare('SELECT count(*) n FROM celebrations_directory_private_spaces').get().n,1);
  assert.equal((await f.member(ids.pid)).status,200,'Existing member retains authorized content');
  assert.equal((await f.member('invented-copy')).status,404,'No phantom duplicate becomes readable');
 }finally{f.close()}
});
test('Public and private versions can be prepared without any active member category',async()=>{
 const f=await fixture();try{
  f.db.prepare('UPDATE celebrations_directory_member_types SET disabled=1').run();
  const published=structuredClone(f.state.published);
  for(const [scope,languageId] of [['PUBLIC','en'],['ALL_PRIVATE_TYPES','es']]){
   const result=await f.send({action:'duplicate-version',name:'Gabriel '+languageId,scope,languageId});
   assert.equal(result.status,200,JSON.stringify(result));
   assert.equal(result.createdVersion.key,scope+'|'+languageId);
  }
  assert.deepEqual(f.state.published,published);
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM celebrations_celebrations').get().n,2);
 }finally{f.close()}
});
test('M030 M06: public English variant stays inside one celebration, draft-only, duplicate denied',async()=>{
 const f=await fixture();try{
  const baseline=structuredClone(f.state),beforeD1=f.db.prepare(
   'SELECT count(*) AS n FROM celebrations_celebrations').get().n;
  const first=await f.send({action:'duplicate-version',name:'Gabriel — English',
   scope:'PUBLIC',categoryId:'',languageId:'en'});
  assert.equal(first.status,200,JSON.stringify(first));
  assert.equal(first.createdVersion.key,'PUBLIC|en');
  assert.equal(first.createdVersion.visibility,'draft');
  assert.equal(f.state.celebrationMetadata['41'].versions.length,1);
  assert.ok(f.state.localization.pages['mercredi-41']?.en);
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM celebrations_celebrations').get().n,beforeD1);
  assert.deepEqual(f.state.published?.drafts?.['41']?.pages||[],baseline.published?.drafts?.['41']?.pages||[],
   'Copy cannot publish extra English pages or silently widen access');
  const latest=structuredClone(f.state),writes=f.writes;
  const duplicate=await f.send({action:'duplicate-version',name:'Different English label',
   scope:'PUBLIC',categoryId:'',languageId:'en'});
  assert.equal(duplicate.status,409,JSON.stringify(duplicate));
  assert.equal(f.writes,writes,'Duplicate (audience, language) does not write');
  assert.deepEqual(f.state,latest);
 }finally{f.close()}
});
test('A legacy category cannot be used to create a new version, with no writes',async()=>{
 const f=await fixture();try{
  const before=structuredClone(f.state),writes=f.writes;
  const result=await f.send({action:'duplicate-version',name:'Gabriel — Chant espagnol',
   scope:'SELECTED_TYPES',categoryId:TYPE,languageId:'es'});
  assert.equal(result.status,409,JSON.stringify(result));
  assert.equal(f.writes,writes);
  assert.deepEqual(f.state,before);
 }finally{f.close()}
});
test('M012C: public spaces persist as M005 records, but never leak through the old public projection',async()=>{
 const f=await fixture();try{
  const r=await f.send({action:'save',spaces:[space(undefined,undefined,{visibility:'PUBLIC',accessPolicy:pubPolicy})]});
  assert.equal(r.status,200);const sid=r.idMap['draft-space:1'],pid=r.idMap['draft-page:1'];
  assert.equal((await f.publish('space',sid)).status,200);
  assert.equal((await f.publish('page',pid,sid)).status,200);
  assert.equal(f.state.published.drafts['41'].spaces[0].visibility,'PUBLIC');
  assert.doesNotMatch(JSON.stringify(publicSnapshot(f.state,'41')),/PRIVATE_SECRET|PRIVATE_SPACE/);
  assert.equal(f.db.prepare('SELECT count(*) n FROM celebrations_directory_private_spaces').get().n,0);
 }finally{f.close()}
});
test('M012C: old editor cookie does not disclose managed drafts or overwrite/release them',async()=>{
 const f=await fixture();try{
  const ids=await f.create();
  const stamp=Date.now()+'.'+'d'.repeat(32);
  const sig=createHmac('sha256',f.env.ADMIN_PASSWORD_HASH).update('site-editor-v1:'+stamp).digest('hex');
  const headers={cookie:'celebrations_editor_access='+stamp+'.'+sig,origin:SITE,'content-type':'application/json'};
  let r=await handleServerDraft(new Request(SITE+'/api/editor-open-draft?celebration=41',{headers}),f.env);
  assert.equal(r.status,200);assert.doesNotMatch(await r.text(),/PRIVATE_SECRET|PRIVATE_SPACE/);
  const publicPage={id:'mercredi-41',name:'Public edit',group:'celebration',blocks:[]};
  const save=()=>({celebration:'41',expectedRevision:f.state.version,record:{pages:[publicPage]},plans:[],shared:{pages:[],homeId:''}});
  r=await handleServerDraft(new Request(SITE+'/api/editor-open-draft',{method:'POST',headers,body:JSON.stringify(save())}),f.env);
  assert.equal(r.status,200,await r.clone().text());
  assert.equal(f.state.drafts['41'].spaces[0].id,ids.sid);
  assert.ok(f.state.drafts['41'].pages.some(p=>p.id===ids.root));
  const body=save();body.record.spaces=[];
  r=await handleServerDraft(new Request(SITE+'/api/editor-open-draft',{method:'POST',headers,body:JSON.stringify(body)}),f.env);
  assert.equal(r.status,403);
  r=await handleEditorPublication(new Request(SITE+'/api/editor-publication',{method:'POST',headers,body:JSON.stringify({
   kind:'celebration',celebration:'41',visibility:'hidden',expectedRevision:f.state.version})}),f.env);
  assert.equal(r.status,403);
 }finally{f.close()}
});

test('M019 ordinary shared page transitions revoke public snapshots and require live membership',async()=>{
 const f=await fixture();try{
  const id='neutral-550e8400-e29b-41d4-a716-446655440022';
  const normal={id,group:'page',name:'Ordinaire M019',visibility:'published',blocks:[{kind:'text',text:'ORDINARY_M019_SECRET'}]};
  f.state.shared.pages.push(normal);
  // Make a genuine public baseline, then revoke it via the authenticated ACL command.
  const changed=await f.send({action:'page-access',id,accessPolicy:{mode:'ALL_PRIVATE_TYPES'}});
  assert.equal(changed.status,200,JSON.stringify(changed));
  assert.equal(f.state.shared.pages.some(p=>p.id===id),false);
  assert.doesNotMatch(JSON.stringify(publicSnapshot(f.state,'41')),/ORDINARY_M019_SECRET/);
  assert.equal((await f.member(id)).status,404,'private draft is not a release');
  assert.equal((await f.publish('page',id)).status,200);
  assert.equal((await f.member(id)).status,200);
  f.db.prepare('DELETE FROM celebrations_directory_person_celebrations WHERE person_id=? AND celebration_id=41').run(P);
  assert.equal((await f.member(id)).status,404,'revocation takes effect without changing the session');
  const restored=await f.send({action:'page-access',id,accessPolicy:{mode:'PUBLIC'}});
  assert.equal(restored.status,200,JSON.stringify(restored));
  assert.equal(f.state.shared.pages.find(p=>p.id===id).visibility,'draft');
  assert.equal((await f.member(id)).status,404);
  assert.doesNotMatch(JSON.stringify(publicSnapshot(f.state,'41')),/ORDINARY_M019_SECRET/);
 }finally{f.close()}
});

test('M030 one planned yearly slot has one unique D1 identity and NO obligatory Wednesday date',async()=>{
 const f=await fixture();try{
  await f.create();
  const slot={action:'create-celebration',archangel:'Michaël',cycleYear:2026};
  assert.equal((await f.send(slot)).status,409,
   'Never create arbitrary identities before protected UNIQUE migration');
  f.db.exec('CREATE UNIQUE INDEX idx_celebrations_archangel_year_unique ON celebrations_celebrations(archangel,year)');
  assert.equal((await f.send({action:'create-celebration',archangel:'Gabriel',date:'2026-10-07',title:'Copie',copy:true})).status,400,
   'Old free-copy command must no longer exist');
  const created=await f.send(slot);assert.equal(created.status,200,JSON.stringify(created));
  const id=created.targetCelebration;assert.match(id,/^\d+$/);
  assert.equal(f.db.prepare('SELECT year FROM celebrations_celebrations WHERE id=?').get(Number(id)).year,'2026');
  assert.deepEqual(f.state.drafts[id].celebrationDates,{});
  assert.equal(created.record.pages.length,8);
  assert.equal(created.record.pages.find(p=>p.id==='accueil-celebration-'+id).accessPolicy,undefined);
  assert.deepEqual(created.record.pages.map(p=>p.id.slice(0,-id.length-1)),[
   'accueil-celebration','preparation','mercredi','jeudi','vendredi','samedi','dimanche','apres-celebration'
  ]);
  assert.equal(created.record.pages.filter(p=>p.privateManaged&&p.visibility==='draft').length,7);

  assert.equal(f.state.published.celebrationVisibility[id],'hidden');
  assert.equal(f.db.prepare('SELECT count(*) n FROM celebrations_directory_person_celebrations WHERE celebration_id=?').get(Number(id)).n,0);
  const retry=await f.send(slot);assert.equal(retry.status,200,JSON.stringify(retry));
  assert.equal(retry.targetCelebration,id,'Retry must reuse canonical ID');
  assert.equal(f.db.prepare('SELECT count(*) n FROM celebrations_celebrations').get().n,3);
  f.failCAS=true;
  const another={action:'create-celebration',archangel:'Gabriel',cycleYear:2026};
  assert.equal((await f.send(another)).status,409);
  f.failCAS=false;
  const recovered=await f.send(another);assert.equal(recovered.status,200,JSON.stringify(recovered));
  assert.equal(f.state.drafts[recovered.targetCelebration].celebrationDates.wednesday,undefined);
  assert.equal(f.db.prepare('SELECT count(*) n FROM celebrations_celebrations').get().n,4);
 }finally{f.close()}
});

test('M020-B changing language preserves page and legacy access and is atomic, revokes releases, rejects collision and stale edits',async()=>{
 const f=await fixture();try{
  f.state.localization={registry:{version:1,defaultLanguageId:'fr',languages:[{id:'fr',name:'Français',flag:'',active:true},{id:'en',name:'Anglais',flag:'',active:true}]},pages:{}};
  const ids=await f.create();
  await f.publish('space',ids.sid);await f.publish('page',ids.pid,ids.sid);
  const oldRevision=f.state.version;
  const oldSpace=structuredClone(f.state.drafts['41'].spaces.find(s=>s.id===ids.sid));
  const move={action:'change-version',spaceId:ids.sid,pageId:ids.pid,languageId:'fr',targetLanguageId:'en'};
  const before=structuredClone(f.state);
  assert.equal((await f.send({...move,typeIds:[]})).status,400);
  assert.deepEqual(f.state,before);
  const result=await f.send(move);assert.equal(result.status,200,JSON.stringify(result));
  const moved=f.state.drafts['41'].spaces.find(s=>s.id===ids.sid);
  assert.deepEqual(moved.accessPolicy,oldSpace.accessPolicy);
  assert.equal(moved.pages[0].id,ids.pid);
  assert.deepEqual(moved.pages[0].accessPolicy,oldSpace.pages[0].accessPolicy);
  assert.equal(moved.pages[0].translations.en.blocks[0].text,'PRIVATE_SECRET');
  assert.equal(f.state.published.privatePageReleases[ids.pid],undefined);
  assert.equal((await f.member(ids.pid)).status,404);
  assert.equal((await f.send({...move,expectedRevision:oldRevision})).status,409);
  const saved=structuredClone(f.state);
  const duplicate={...moved.pages[0],id:'draft-page:duplicate'};delete duplicate.spaceId;
  const collision=await f.send({action:'save',spaces:f.state.drafts['41'].spaces.map(s=>s.id===moved.id?{...s,pages:[...s.pages,duplicate]}:s)});
  assert.equal(collision.status,409);assert.deepEqual(f.state,saved);
  const denied=await f.send({...move,pageId:moved.pages[0].id,spaceId:moved.id,languageId:'en',targetLanguageId:'fr'},PART);
  assert.equal(denied.status,401);
 }finally{f.close()}
});

test('M030 invalid calendar years and second identical version are refused server-side',async()=>{
 const f=await fixture();try{
  for(const year of [2025,2040,'2026-01-01',null]){
   const r=await f.send({action:'create-celebration',archangel:'Gabriel',cycleYear:year});
   assert.ok([400,409].includes(r.status),JSON.stringify(r));
  }
  const publicFrench=await f.send({action:'duplicate-version',
   name:'Gabriel 2026 — another French',scope:'PUBLIC',categoryId:'',languageId:'fr'});
  assert.equal(publicFrench.status,409,'Cannot duplicate original public French');
  const invalid=await f.send({action:'duplicate-version',name:'No category',
   scope:'SELECTED_TYPES',categoryId:'not-real',languageId:'fr'});
  assert.equal(invalid.status,409,'Cannot invent an absent category');
 }finally{f.close()}
});
test('M030 one celebration has public EN plus private FR/EN versions, never new D1 IDs or publication grants',async()=>{
 const f=await fixture();try{
  const beforeIds=f.db.prepare('SELECT count(*) n FROM celebrations_celebrations').get().n;
  const en={action:'duplicate-version',name:'Gabriel — English public',
   scope:'PUBLIC',categoryId:'',languageId:'en'};
  const a=await f.send(en);assert.equal(a.status,200,JSON.stringify(a));
  assert.equal(a.createdVersion.key,'PUBLIC|en');
  assert.equal(a.createdVersion.visibility,'draft');
  assert.ok(f.state.localization.pages['mercredi-41']?.en);
  assert.equal((await f.send({...en,name:'Different English'})).status,409,
   'Same audience/language is reserved even when name differs');
  const fr={action:'duplicate-version',name:'Gabriel — chant français',
   scope:'ALL_PRIVATE_TYPES',languageId:'fr'};
  const b=await f.send(fr);assert.equal(b.status,200,JSON.stringify(b));
  assert.equal(b.createdVersion.key,'ALL_PRIVATE_TYPES|fr');
  assert.equal(f.state.drafts['41'].spaces.length,1);
  const privateSpace=f.state.drafts['41'].spaces[0];
  assert.deepEqual(privateSpace.accessPolicy,{mode:'ALL_PRIVATE_TYPES'});
  assert.equal(privateSpace.pages[0].publicationStatus,'draft');
  assert.equal((await f.send({...fr,name:'Second chant français'})).status,409);
  const enPrivate=await f.send({...fr,name:'Gabriel — chant English',languageId:'en'});
  assert.equal(enPrivate.status,200,JSON.stringify(enPrivate));
  assert.equal(f.state.drafts['41'].spaces.length,1,'Reuse the enrolled-only space');
  assert.ok(f.state.drafts['41'].spaces[0].pages[0].translations.en);
  assert.equal(f.db.prepare('SELECT count(*) n FROM celebrations_celebrations').get().n,beforeIds);
  assert.equal(f.db.prepare('SELECT count(*) n FROM celebrations_directory_person_celebrations WHERE celebration_id=41').get().n,1);
  assert.equal(f.state.published?.privatePageReleases?.[privateSpace.pages[0].id],undefined);
  assert.equal(f.state.published?.privateTranslationReleases?.[privateSpace.pages[0].id],undefined);
  assert.equal((await f.send({...en,name:'Unauthorized'},PART)).status,401);
 }finally{f.close()}
});

test('M020-B hidden and draft remain distinct from private access after reload',async()=>{
 const f=await fixture();try{
  const ids=await f.create();await f.publish('space',ids.sid);await f.publish('page',ids.pid,ids.sid);
  const result=await f.send({action:'unpublish',kind:'page',id:ids.pid,spaceId:ids.sid,visibility:'hidden'});
  assert.equal(result.status,200);const page=result.record.spaces.find(s=>s.id===ids.sid).pages.find(p=>p.id===ids.pid);
  assert.equal(page.visibility,'hidden');assert.equal(page.accessPolicy.mode,'PUBLIC');
  assert.equal((await f.member(ids.pid)).status,404);
  assert.equal((await f.publish('page',ids.pid,ids.sid)).status,200);
  const draft=await f.send({action:'unpublish',kind:'page',id:ids.pid,spaceId:ids.sid,visibility:'draft'});
  assert.equal(draft.record.spaces.find(s=>s.id===ids.sid).pages.find(p=>p.id===ids.pid).visibility,'draft');
 }finally{f.close()}
});

test('Complete existing standard pages without changing the existing draft or public release',async()=>{
 const f=await fixture();try{
  const wednesday=structuredClone(f.state.drafts['41'].pages[0]);
  const before=structuredClone(f.state.published),writes=f.writes;
  f.db.prepare('INSERT INTO celebrations_steps(id,celebration_id,step_key,label,body_text) VALUES(1,41,?,?,?)')
   .run('ancien‒apres','Après préparation','ARCHIVE À CONSERVER');
  const r=await f.send({action:'ensure-standard-pages'});
  assert.equal(r.status,200,JSON.stringify(r));
  assert.equal(r.record.pages.length,8);
  assert.deepEqual(r.record.pages.find(p=>p.id===wednesday.id),wednesday);
  const oldAfter=r.record.pages.find(p=>p.id==='apres-celebration-41');
  assert.match(JSON.stringify(oldAfter.blocks),/ARCHIVE À CONSERVER/);
  assert.equal(oldAfter.accessPolicy,undefined);
  assert.equal(r.record.pages.some(p=>p.id==='programme-41'),false);
  const preparation=r.record.pages.find(p=>p.id==='preparation-41');
  assert.deepEqual(preparation.accessPolicy,{mode:'ALL_PRIVATE_TYPES'});
  assert.equal(preparation.visibility,'draft');
  assert.deepEqual(f.state.published,before);
  assert.equal(f.writes,writes+1);
  assert.equal((await f.send({action:'ensure-standard-pages'})).addedStandardPages.length,0);
  assert.equal(f.writes,writes+1);
 }finally{f.close()}
});

test('Changing access keeps hidden pages hidden, and saving private content does not unhide them',async()=>{
 const f=await fixture();try{
  const prior=f.state.drafts['41'].pages[0];
  prior.visibility='hidden';
  const converted=await f.send({action:'page-access',id:prior.id,accessPolicy:{mode:'ALL_PRIVATE_TYPES'}});
  assert.equal(converted.status,200);
  const hidden=converted.record.pages.find(p=>p.id===prior.id);
  assert.equal(hidden.visibility,'hidden');
  const saved=await f.send({action:'save',pages:[{...hidden,name:'Nom modifié'}]});
  assert.equal(saved.record.pages.find(p=>p.id===prior.id).visibility,'hidden');
  const publicDraft=await f.send({action:'page-access',id:prior.id,accessPolicy:{mode:'PUBLIC'}});
  assert.equal(publicDraft.record.pages.find(p=>p.id===prior.id).visibility,'hidden');
  assert.equal((await f.send({action:'page-access',id:prior.id,accessPolicy:policy})).status,400);
 }finally{f.close()}
});


test('Completing standard pages preserves a manually curated Programme',async()=>{
 const f=await fixture();try{
  const programme={id:'programme-41',name:'Programme',group:'celebration',visibility:'published',
   blocks:[{id:'one',kind:'text',text:'Programme à conserver'}]};
  f.state.drafts['41'].pages.push(programme);
  const completed=await f.send({action:'ensure-standard-pages'});
  assert.equal(completed.status,200);
  assert.equal(completed.record.pages.length,9);
  assert.deepEqual(completed.record.pages.find(p=>p.id===programme.id),programme);
  assert.ok(completed.addedStandardPages.every(p=>p.id!==programme.id));
 }finally{f.close()}
});

test('Switching page access keeps the celebration page in the same position',async()=>{
 const f=await fixture();try{
  const ordered=['accueil-celebration-41','preparation-41','mercredi-41'];
  f.state.drafts['41'].pages=ordered.map(id=>({id,name:id,group:'celebration',visibility:'draft',blocks:[]}));
  for(const mode of ['ALL_PRIVATE_TYPES','PUBLIC']){
   const res=await f.send({action:'page-access',id:'preparation-41',accessPolicy:{mode}});
   assert.equal(res.status,200,JSON.stringify(res));
   assert.deepEqual(res.record.pages.map(p=>p.id),ordered);
  }
 }finally{f.close()}
});

test('A private menu label updates only that label, without releasing content or rewriting rights',async()=>{
 const f=await fixture();try{
  const {root}=await f.create();
  assert.equal((await f.publish('page',root)).status,200);
  const old=structuredClone(f.state);
  const reply=await f.send({action:'rename-menu',id:root,menuLabel:'Préparation du jour'});
  assert.equal(reply.status,200,JSON.stringify(reply));
  for(const a of [['drafts'],['published','drafts']]){
   const get=s=>a.reduce((o,k)=>o[k],s)['41'].pages.find(p=>p.id===root);
   const p=get(f.state),prior=get(old);
   assert.equal(p.menuLabel,'Préparation du jour');
   const {menuLabel,...rest}=p;assert.deepEqual(rest,prior);
  }
  assert.deepEqual(f.state.published.privateReleaseRevisions,old.published.privateReleaseRevisions);
  assert.equal((await f.send({action:'rename-menu',id:root,menuLabel:'Invalid\nMenu'})).status,400);
  assert.equal((await f.send({action:'rename-menu',id:root,menuLabel:'Denied'},PART)).status,401);
 }finally{f.close()}
});

test('moving default and extra pages is order-only for public visitors and entitled members',async()=>{
 const f=await fixture();try{
  const {root}=await f.create();
  assert.equal((await f.publish('page',root)).status,200);
  const extra='extra-01234567-89ab-4cde-8f01-123456789abc-41';
  const after=structuredClone(f.state);
  const record=after.drafts['41'];
  record.pages.splice(0,0,{id:'accueil-celebration-41',name:'Accueil',group:'celebration',
   visibility:'published',blocks:[{kind:'text',text:'WELCOME'}]});
  record.pages.push({id:extra,name:'Infos',group:'celebration',visibility:'published',blocks:[{kind:'text',text:'EXTRA'}]},
   {id:'samedi-41',name:'Masqué',group:'celebration',visibility:'hidden',blocks:[{kind:'text',text:'HIDDEN'}]});
  after.published.drafts['41'].pages=record.pages.map(p=>p.id===root
   ?after.published.drafts['41'].pages.find(x=>x.id===p.id):p);
  const old=await f.env.EDITOR_BUCKET.get(EDITOR_SNAPSHOT_KEY);
  await f.env.EDITOR_BUCKET.put(EDITOR_SNAPSHOT_KEY,JSON.stringify(after),{onlyIf:{etagMatches:old.etag}});
  const before=structuredClone(f.state),batches=f.batches;
  const move={action:'move-celebration-page',id:extra,neighborId:root,direction:-1};
  assert.equal((await f.send(move,PART)).status,401);
  assert.equal((await f.send({...move,expectedRevision:0})).status,409);
  assert.equal((await f.send({...move,neighborId:'accueil-celebration-41'})).status,409);
  assert.equal((await f.send({...move,neighborId:'samedi-41',direction:1,visibility:'published'})).status,400);
  const moved=await f.send(move);
  assert.equal(moved.status,200,JSON.stringify(moved));
  assert.deepEqual(moved.record.pages.map(p=>p.id),['accueil-celebration-41','mercredi-41',extra,root,'samedi-41']);
  const home=await f.send({action:'move-celebration-page',id:'accueil-celebration-41',neighborId:'mercredi-41',direction:1});
  assert.equal(home.status,200,JSON.stringify(home));
  assert.deepEqual(publicSnapshot(f.state,'41').record.pages.map(p=>p.id),['mercredi-41','accueil-celebration-41',extra]);
  assert.deepEqual(f.state.drafts,before.drafts);
  assert.deepEqual(f.state.published.drafts,before.published.drafts);
  assert.deepEqual(f.state.published.privateReleaseRevisions,before.published.privateReleaseRevisions);
  assert.equal(f.batches,batches);
  assert.equal((await f.member(root)).status,200);
  const list=async token=>handleCanonicalPrivateListAll(new Request(SITE+'/list',{
   headers:token?{authorization:'Bearer '+token}:{}}),f.env);
  assert.equal((await list(null)).status,404);
  const visible=await (await list(PART)).json();
  assert.deepEqual(visible.menuPageOrder['41'],['mercredi-41','accueil-celebration-41',extra,root]);
  assert.doesNotMatch(JSON.stringify(visible),/samedi-41/);
  assert.deepEqual(await createCanonicalPrivateLoaders(f.env).authorizedCelebrationMenuOrder('41',[]),
   ['mercredi-41','accueil-celebration-41',extra]);
  const expectedOrder=home.record.pages.map(p=>p.id);
  const drag={action:'move-celebration-page',id:extra,neighborId:'mercredi-41',before:true,expectedOrder};
  assert.equal((await f.send(drag,PART)).status,401);
  assert.equal((await f.send({...drag,expectedOrder:expectedOrder.slice().reverse()})).status,409);
  assert.equal((await f.send({...drag,visibility:'published'})).status,400);
  const dropped=await f.send(drag);
  assert.equal(dropped.status,200,JSON.stringify(dropped));
  assert.deepEqual(publicSnapshot(f.state,'41').record.pages.map(p=>p.id),[extra,'mercredi-41','accueil-celebration-41']);
  assert.deepEqual(f.state.drafts,before.drafts);
  assert.deepEqual(f.state.published.drafts,before.published.drafts);
  assert.equal(f.batches,batches);
  await f.send({action:'save',pages:[page('draft-page:new')]});
  assert.deepEqual(publicSnapshot(f.state,'41').record.pages.map(p=>p.id),[extra,'mercredi-41','accueil-celebration-41']);
 }finally{f.close()}
});

test('Duplicating a private weekday page copies its content and policy, but never its release',async()=>{
 const f=await fixture();try{
  const fixed='mercredi-41';
  assert.equal((await f.send({action:'save',pages:[{id:fixed,
   name:'Mercredi',menuLabel:'Mercredi (original)',accessPolicy:policy,
   blocks:[{id:'src-section',kind:'section',columns:[[{id:'src-text',kind:'text',text:'AVANT'},{id:'src-audio',kind:'audio',src:'/media/original.mp3'}],[{id:'src-text2',kind:'text',text:'APRÈS'}]]}]}]})).status,200);
  assert.equal((await f.publish('page',fixed)).status,200);
  const old=structuredClone(f.state.drafts['41'].pages.find(x=>x.id===fixed));
  const published=structuredClone(f.state.published),batches=f.batches;
  const command={action:'duplicate-page',id:fixed,name:'Nouvelle journée'};
  assert.equal((await f.send(command,PART)).status,401);
  assert.equal((await f.send({...command,expectedRevision:0})).status,409);
  assert.equal((await f.send({...command,name:'mercredi (original)'})).status,409);
  assert.equal((await f.send({...command,accessPolicy:pubPolicy})).status,400);
  const copied=await f.send(command);
  assert.equal(copied.status,200,JSON.stringify(copied));
  const id=copied.createdPageId,copy=f.state.drafts['41'].pages.find(p=>p.id===id);
  assert.match(id,/^page:/);
  assert.equal(copy.name,command.name);assert.equal(copy.menuLabel,undefined);
  assert.equal(copy.visibility,'draft');assert.equal(copy.publicationStatus,'draft');
  assert.deepEqual(copy.accessPolicy,policy);
  const withoutIds=x=>JSON.parse(JSON.stringify(x,(key,v)=>key==='id'?undefined:v));
  assert.deepEqual(withoutIds(copy.blocks),withoutIds(old.blocks));
  assert.match(copy.blocks[0].id,/^block-/);
  assert.notEqual(copy.blocks[0].columns[0][1].id,old.blocks[0].columns[0][1].id);
  assert.deepEqual(f.state.drafts['41'].pages.find(p=>p.id===fixed),old);
  assert.deepEqual(f.state.published,published);
  assert.equal(f.batches,batches);
  assert.equal((await f.member(id)).status,404);
  assert.equal((await f.member(fixed)).status,200);
  assert.equal((await f.send({action:'rename-menu',id,menuLabel:'Nouvelle journée renommée'})).status,200);
  assert.equal(f.state.drafts['41'].pages.find(p=>p.id===id).menuLabel,'Nouvelle journée renommée');
  assert.equal((await f.member(id)).status,404);
 }finally{f.close()}
});

test('A published member page plays its own uploaded MP3 without making it public',async()=>{
 const f=await fixture();try{
  const {root}=await f.create();
  assert.equal((await f.publish('page',root)).status,200);
  const old=structuredClone(f.state.drafts['41'].pages.find(p=>p.id===root));
  const filename='00000000-0000-4000-8000-000000000022.mp3';
  const src='/media/new/'+filename;
  const drive='https://drive.google.com/file/d/FictionalAudioKey1234/view';
  const audios=[{id:'audio-a',kind:'audio',text:'Chant fictif',src},
   {id:'audio-b',kind:'audio',text:'Méditation fictive',src:drive}];
  const otherContent=[
   {id:'text',kind:'text',text:'Texte de test'},
   {id:'image',kind:'image',src:'/media/new/00000000-0000-4000-8000-000000000033.jpg'},
   {id:'video',kind:'video',href:'https://www.youtube.com/watch?v=Qwerty12345'},
   {id:'link',kind:'button',text:'Document de test',href:'/media/new/00000000-0000-4000-8000-000000000044.pdf',download:true}
  ];
  let reads=0;
  const get=f.env.EDITOR_BUCKET.get;
  f.env.EDITOR_BUCKET.get=async(key,options)=>{
   if(key===EDITOR_SNAPSHOT_KEY)return get(key,options);
   assert.equal(key,'editor-trials/uploads/'+filename);
   reads++;
   assert.deepEqual(options?.range,{offset:0,length:4});
   return {size:4,body:Uint8Array.of(73,68,51,0),httpMetadata:{contentType:'audio/mpeg'}};
  };
  f.env.EDITOR_BUCKET.head=async key=>{
   assert.equal(key,'editor-trials/uploads/'+filename);return {size:8};
  };
  const path='/api/participant/page-file/'+filename;
  const asset=(pageId=root,token=PART)=>handleCanonicalMemberPageFile(new Request(SITE+path+'?pageId='+pageId,{
   headers:{range:'bytes=0-3',...(token?{cookie:'__Host-celebrations_member='+token}:{})}
  }),f.env,{pageId,filename,languageId:'fr'});
  assert.equal((await f.send({action:'save',pages:[{...old,blocks:[...audios,...otherContent]}]})).status,200);
  assert.doesNotMatch(await (await f.member(root)).text(),/Chant fictif/);
  assert.equal((await asset()).status,404);
  assert.equal(reads,0);
  assert.equal((await f.publish('page',root)).status,200);
  const view=await (await f.member(root)).json();
  assert.equal(view.blocks[0].src,path+'?pageId='+encodeURIComponent(root)+'&lang=fr');
  assert.equal(view.blocks[1].src,drive);
  assert.equal(view.blocks[2].text,otherContent[0].text);
  assert.match(view.blocks[3].src,/page-file\/.*\.jpg/);
  assert.equal(view.blocks[4].href,otherContent[2].href);
  assert.match(view.blocks[5].href,/page-file\/.*\.pdf/);
  assert.equal(view.blocks[5].download,true);
  assert.doesNotMatch(JSON.stringify(publicSnapshot(f.state,'41')),/Chant fictif/);
  assert.equal((await handlePublicEditorUpload(new Request(SITE+src),f.env)).status,404);
  assert.equal((await asset(root,null)).status,404);
  assert.equal((await asset('mercredi-41')).status,404);
  assert.equal(reads,0);
  const audio=await asset();
  assert.equal(audio.status,206);
  assert.equal(audio.headers.get('content-type'),'audio/mpeg');
  assert.equal(audio.headers.get('content-disposition'),'inline');
  assert.equal(audio.headers.get('content-range'),'bytes 0-3/8');
  assert.match(audio.headers.get('cache-control'),/no-store/);
  assert.deepEqual([...new Uint8Array(await audio.arrayBuffer())],[73,68,51,0]);
  assert.equal(reads,1);
  assert.equal((await f.send({action:'unpublish',kind:'page',id:root})).status,200);
  assert.equal((await asset()).status,404);
  assert.equal(reads,1);
 }finally{f.close();}
});

test('deleted private standard days are removed for members and not regenerated by completing the standard pages',async()=>{
 const f=await fixture();try{
  const completed=await f.send({action:'ensure-standard-pages'});
  assert.equal(completed.status,200);
  const day='jeudi-41';
  const acl={mode:'ALL_PRIVATE_TYPES'};
  const initial=completed.record.pages.find(p=>p.id===day);
  assert.equal(initial.privateManaged,true);
  assert.deepEqual(initial.accessPolicy,acl);
  assert.equal((await f.publish('page',day)).status,200);
  assert.equal((await f.member(day)).status,200);
  const deleted=await f.send({action:'delete',kind:'page',id:day});
  assert.equal(deleted.status,200);
  assert.equal(deleted.record.pages.some(p=>p.id===day),false);
  assert.equal((await f.member(day)).status,404);
  assert.equal(f.state.published.privatePageReleases[day],undefined);
  assert.equal(f.state.drafts['41'].pages.some(p=>p.id==='mercredi-41'),true);
  assert.equal((await f.send({action:'ensure-standard-pages'})).record.pages.some(p=>p.id===day),false);
  assert.equal((await f.send({action:'save',pages:[initial]})).status,409);
 }finally{f.close()}
});

test('private MP4 links stream only for a member authorized to view the published video',async()=>{
 const f=await fixture();try{
  const {root}=await f.create();
  const old=f.state.drafts['41'].pages.find(p=>p.id===root);
  const filename='00000000-0000-4000-8000-000000000077.mp4',src='/media/new/'+filename;
  const get=f.env.EDITOR_BUCKET.get;
  let reads=0;
  f.env.EDITOR_BUCKET.get=async(key,options)=>{
   if(key===EDITOR_SNAPSHOT_KEY)return get(key,options);
   assert.equal(key,'editor-trials/uploads/'+filename);
   assert.deepEqual(options?.range,{offset:0,length:4});
   reads++;
   return {size:4,body:Uint8Array.of(0,0,0,24),httpMetadata:{contentType:'video/mp4'}};
  };
  f.env.EDITOR_BUCKET.head=async()=>({size:48000});
  const path='/api/participant/page-file/'+filename;
  const asset=(pageId=root,token=PART)=>handleCanonicalMemberPageFile(new Request(SITE+path+'?pageId='+pageId,{
   headers:{range:'bytes=0-3',...(token?{cookie:'__Host-celebrations_member='+token}:{})}
  }),f.env,{pageId,filename,languageId:'fr'});
  assert.equal((await f.send({action:'save',pages:[{...old,blocks:[{kind:'video',text:'film privé',href:src}]}]})).status,200);
  assert.equal((await asset()).status,404);
  assert.equal((await f.publish('page',root)).status,200);
  assert.match((await (await f.member(root)).json()).blocks[0].href,/^\/api\/participant\/page-file\/.*\.mp4\?pageId=/);
  assert.equal((await asset(root,null)).status,404);
  assert.equal((await asset('mercredi-41')).status,404);
  assert.equal((await handlePublicEditorUpload(new Request(SITE+src),f.env)).status,404);
  assert.equal(reads,0);
  const video=await asset();
  assert.equal(video.status,206);
  assert.equal(video.headers.get('content-type'),'video/mp4');
  assert.equal(video.headers.get('content-disposition'),'inline');
  assert.equal(video.headers.get('content-range'),'bytes 0-3/48000');
  assert.match(video.headers.get('cache-control'),/no-store/);
  assert.equal(reads,1);
 }finally{f.close()}
});

test('place duplication builds independent drafts and keeps Gabriel membership and releases intact',async()=>{
 const f=await fixture();
 const before=f.state;
 const out=await f.send({action:'duplicate-place',originalName:'Québec',name:'France'});
 assert.equal(out.status,200,JSON.stringify(out));
 const place=out.record.spaces.find(s=>s.id===out.createdPlaceId);
 assert.equal(place.celebrationId,'41');
 assert.equal(place.publicationStatus,'draft');
 assert.equal(place.pages[0].publicationStatus,'draft');
 assert.notEqual(place.pages[0].id,'mercredi-41');
 assert.equal(place.pages[0].blocks[0].text,'PUBLIC');
 assert.notEqual(place.pages[0].blocks[0].id,before.drafts['41'].pages[0].blocks[0].id);
 assert.deepEqual(f.state.drafts['41'].pages,before.drafts['41'].pages);
 assert.deepEqual(f.state.published,before.published);
 const twin=await f.send({action:'duplicate-place',sourceSpaceId:place.id,name:'Belgique'});
 assert.equal(twin.status,200,JSON.stringify(twin));
 assert.equal(twin.places.length,3);
 assert.notEqual(twin.record.spaces.find(s=>s.id===twin.createdPlaceId).pages[0].id,place.pages[0].id);
 const collision=await f.send({action:'duplicate-place',name:'quebec'});
 assert.equal(collision.status,409);
});

test('places require explicit publication and the same enrolment protects both sets of member pages',async()=>{
 const f=await fixture();try{
  const createMember=await f.send({action:'save',pages:[page('draft-page:gabriel',{
   name:'Réservée au Québec',accessPolicy:{mode:'ALL_PRIVATE_TYPES'},group:'celebration',
   blocks:[{kind:'text',text:'CONTENU MEMBRE ORIGINE'}]
  })]});
  assert.equal(createMember.status,200);
  const oldMemberId=createMember.idMap['draft-page:gabriel'];
  assert.equal((await f.publish('page',oldMemberId)).status,200);
  const copy=await f.send({action:'duplicate-place',originalName:'Québec',name:'France'});
  assert.equal(copy.status,200,JSON.stringify(copy));
  const other=copy.record.spaces.find(s=>s.id===copy.createdPlaceId);
  const publicId=other.pages.find(p=>p.accessPolicy.mode==='PUBLIC').id;
  const privateId=other.pages.find(p=>p.accessPolicy.mode==='ALL_PRIVATE_TYPES').id;
  const site=async()=>await (await handleEditorPublication(new Request(SITE+'/api/editor-publication?celebration=41'),f.env)).json();
  assert.equal((await site()).celebrationPlaces['41'].main,'Québec');
  assert.deepEqual((await site()).celebrationPlaces['41'].places,[]);
  assert.equal((await f.member(privateId)).status,404);
  assert.equal((await f.member(oldMemberId)).status,200);
  assert.equal((await f.publish('space',other.id)).status,200);
  assert.deepEqual((await site()).celebrationPlaces['41'].places,[]);
  assert.equal((await f.publish('page',publicId,other.id)).status,200);
  assert.equal((await f.publish('page',privateId,other.id)).status,200);
  const visible=await site();
  assert.deepEqual(visible.celebrationPlaces['41'].places,[{id:other.id,name:'France',pageId:publicId}]);
  assert.ok(visible.record.spaces[0].pages.some(p=>p.id===publicId));
  assert.ok(!JSON.stringify(visible).includes('CONTENU MEMBRE ORIGINE'));
  assert.ok(!JSON.stringify(visible).includes(privateId));
  assert.equal((await f.member(privateId)).status,200);
  assert.equal(f.db.prepare('select count(*) n from celebrations_directory_private_space_enrollments').get().n,0);
  assert.equal(f.db.prepare('select count(*) n from celebrations_directory_person_celebrations').get().n,1);
  assert.equal((await f.send({action:'place-visibility',spaceId:null,hidden:true})).status,200);
  assert.equal((await site()).celebrationPlaces['41'].mainHidden,true);
  assert.deepEqual((await site()).record.pages,[]);
  assert.equal((await f.member(oldMemberId)).status,404);
  assert.equal((await f.member(privateId)).status,200);
  assert.equal((await f.send({action:'place-visibility',spaceId:null,hidden:false})).status,200);
  assert.equal((await f.member(oldMemberId)).status,200);
  assert.equal((await f.send({action:'place-visibility',spaceId:other.id,hidden:true})).status,200);
  assert.deepEqual((await site()).celebrationPlaces['41'].places,[]);
  assert.equal((await f.member(privateId)).status,404);
  assert.equal((await f.member(oldMemberId)).status,200);
  assert.equal((await f.send({action:'place-visibility',spaceId:other.id,hidden:false})).status,200);
  assert.equal((await f.member(privateId)).status,200);
  assert.equal((await f.send({action:'rename-place',spaceId:other.id,name:'France métropolitaine'})).status,200);
  assert.equal((await site()).celebrationPlaces['41'].places[0].name,'France métropolitaine');
  assert.equal((await f.send({action:'unpublish',kind:'space',id:other.id})).status,200);
  assert.deepEqual((await site()).celebrationPlaces['41'].places,[]);
  assert.equal((await f.member(privateId)).status,404);
  assert.equal((await f.member(oldMemberId)).status,200);
 }finally{f.close()}
});

test('a location’s uploaded MP4 is available only through a released public page at a visible place',async()=>{
 const f=await fixture();try{
  const c=await f.send({action:'duplicate-place',originalName:'Québec',name:'France'});
  assert.equal(c.status,200);
  const target=c.record.spaces[0];
  const p=target.pages[0];
  const filename='00000000-0000-4000-8000-000000000075.mp4',src='/media/new/'+filename;
  p.blocks=[{id:'vid',kind:'video',text:'Vidéo publique',href:src}];
  const get=f.env.EDITOR_BUCKET.get;
  let reads=0;
  f.env.EDITOR_BUCKET.get=async(key,options)=>{
   if(key===EDITOR_SNAPSHOT_KEY)return get(key,options);
   assert.equal(key,'editor-trials/uploads/'+filename);
   reads++;
   return {size:4,body:Uint8Array.of(0,0,0,24),httpMetadata:{contentType:'video/mp4'}};
  };
  f.env.EDITOR_BUCKET.head=async()=>({size:48000});
  const getMedia=()=>handlePublicEditorUpload(new Request(SITE+src,{headers:{range:'bytes=0-3'}}),f.env);
  assert.equal((await f.send({action:'save',spaces:[target]})).status,200);
  assert.equal((await getMedia()).status,404);
  assert.equal((await f.publish('space',target.id)).status,200);
  assert.equal((await getMedia()).status,404);
  assert.equal(reads,0);
  assert.equal((await f.publish('page',p.id,target.id)).status,200);
  const live=await getMedia();assert.equal(live.status,206,await live.clone().text());
  assert.equal(live.headers.get('content-type'),'video/mp4');
  assert.equal(reads,1);
  assert.equal((await f.send({action:'place-visibility',spaceId:target.id,hidden:true})).status,200);
  assert.equal((await getMedia()).status,404);
  assert.equal(reads,1);
 }finally{f.close()}
});

test('existing download buttons deliver all supported private file types through the published member page',async()=>{
 const f=await fixture();try{
  const {root}=await f.create();
  const old=f.state.drafts['41'].pages.find(p=>p.id===root);
  const supported=[
   ['mp3','audio/mpeg'],['wav','audio/wav'],['mp4','video/mp4'],
   ['pdf','application/pdf'],['jpg','image/jpeg'],['png','image/png'],['webp','image/webp'],
   ['txt','text/plain'],['docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document']
  ];
  const filename=ext=>'00000000-0000-4000-8000-000000000022.'+ext;
  const src=ext=>'/media/new/'+filename(ext);
  const external='https://drive.google.com/file/d/FictionalAudioKey1234/view';
  const foreign='https://files.example.org'+src('mp3');
  const buttons=supported.map(([ext],i)=>({id:'download-'+ext,kind:'button',text:'Télécharger : '+ext,
   download:true,href:(i===1?'https://ronde-des-archanges-universelle.eu':'')+src(ext)}));
  const get=f.env.EDITOR_BUCKET.get;
  let reads=0;
  f.env.EDITOR_BUCKET.get=async(key,options)=>{
   if(key===EDITOR_SNAPSHOT_KEY)return get(key,options);
   assert.ok(supported.some(([ext])=>key==='editor-trials/uploads/'+filename(ext)));
   reads++;return {size:4,body:Uint8Array.of(1,2,3,4)};
  };
  f.env.EDITOR_BUCKET.head=async()=>({size:4});
  Object.assign(f.env,{MEMBER_DIRECTORY_API_ENABLED:'true',MEMBER_DIRECTORY_OFFICIAL_ENABLED:'true',
   MEMBER_DIRECTORY_API_HOST:'ronde-des-archanges-universelle.eu',MEMBER_PAGE_READ_API_ENABLED:'true'});
  const requestFile=(ext,{token=PART,id=root}={})=>routeMemberAdminWorkerRequest(new Request(
   SITE+'/api/participant/page-file/'+filename(ext)+'?pageId='+encodeURIComponent(id)+'&lang=fr&download=1',
   {headers:token?{cookie:'__Host-celebrations_member='+token}:{}}),f.env);
  const blocks=[{kind:'section',columns:[buttons,[
   {kind:'button',text:'Drive',href:external,download:true},
   {kind:'button',text:'Externe',href:foreign,download:true}]]}];
  assert.equal((await f.send({action:'save',pages:[{...old,blocks}]})).status,200);
  assert.equal((await requestFile('mp3')).status,404,'a draft does not grant access');
  assert.equal((await f.publish('page',root)).status,200);
  const view=await (await f.member(root)).json();
  assert.deepEqual(view.blocks[0].columns[1].map(b=>b.href),[external,foreign]);
  for(const [i,[ext,mime]] of supported.entries()){
   const button=view.blocks[0].columns[0][i];
   assert.equal(button.href,'/api/participant/page-file/'+filename(ext)+'?pageId='+encodeURIComponent(root)+'&lang=fr');
   assert.equal(button.download,true);
   assert.equal((await requestFile(ext,{token:null})).status,404);
   assert.equal((await handlePublicEditorUpload(new Request(SITE+src(ext)),f.env)).status,404);
   const response=await requestFile(ext);
   assert.equal(response.status,200,ext);
   assert.equal(response.headers.get('content-type'),mime);
   assert.match(response.headers.get('content-disposition'),/^attachment;/);
   assert.match(response.headers.get('cache-control'),/no-store/);
   assert.deepEqual([...new Uint8Array(await response.arrayBuffer())],[1,2,3,4]);
  }
  assert.equal((await requestFile('mp3',{id:'mercredi-41'})).status,404);
  assert.equal(reads,supported.length);
  assert.equal((await f.send({action:'unpublish',kind:'page',id:root})).status,200);
  assert.equal((await requestFile('mp3')).status,404);
  assert.equal(reads,supported.length);
 }finally{f.close()}
});

test('a members-only download on an otherwise public page stays invisible and inaccessible to guests',async()=>{
 const f=await fixture();try{
  const id='mercredi-41';
  const filename='00000000-0000-4000-8000-000000000022.mp3',src='/media/new/'+filename;
  Object.assign(f.env,{MEMBER_DIRECTORY_API_ENABLED:'true',MEMBER_DIRECTORY_OFFICIAL_ENABLED:'true',
   MEMBER_DIRECTORY_API_HOST:'ronde-des-archanges-universelle.eu',MEMBER_PAGE_READ_API_ENABLED:'true'});
  const cookie='__Host-celebrations_member='+PART;
  const get=f.env.EDITOR_BUCKET.get;
  f.env.EDITOR_BUCKET.get=async(key,options)=>key===EDITOR_SNAPSHOT_KEY?get(key,options):
   key==='editor-trials/uploads/'+filename?{size:4,body:Uint8Array.of(1,2,3,4)}:null;
  f.env.EDITOR_BUCKET.head=async()=>({size:4});
  // The snapshot is synthetic; it represents a live public page whose
  // download block is subject to the existing category policy.
  const current=f.state.drafts['41'].pages[0];
  current.blocks.push({id:'play-salama',kind:'button',text:'Chant privé',
   href:src,download:true,accessPolicy:policy});
  f.state.published={shared:{pages:[]},drafts:structuredClone(f.state.drafts),
   celebrationVisibility:{'41':'published'},plans:[]};
  assert.doesNotMatch(JSON.stringify(publicSnapshot(f.state,'41')),/Chant privé|000000000022/);
  const call=(path,session)=>routeMemberAdminWorkerRequest(new Request(SITE+path,
   {headers:session?{cookie:session}:{}}),f.env);
  const projection=await (await call('/api/participant/celebration-blocks?celebration=41',cookie)).json();
  const button=projection.pages.find(page=>page.id===id).blocks.find(block=>block.id==='play-salama');
  assert.match(button.href,/^\/api\/participant\/page-file\/.*&celebration=41$/);
  assert.equal((await call(button.href+'&download=1')).status,404);
  assert.equal((await handlePublicEditorUpload(new Request(SITE+src),f.env)).status,404);
  const result=await call(button.href+'&download=1',cookie);
  assert.equal(result.status,200);
  assert.match(result.headers.get('content-disposition'),/^attachment;/);
 }finally{f.close()}
});

test('stable sharing serves the same catalogue file anonymously without releasing its member page or listing',async()=>{
 const f=await fixture();try{
  const {root}=await f.create();
  const old=f.state.drafts['41'].pages.find(p=>p.id===root);
  const marker='00000000-0000-4000-8000-0000000000';
  const src=(suffix,ext)=>'/media/new/'+marker+suffix+'.'+ext;
  const audio=src('11','mp3'),pdf=src('12','pdf'),unused=src('13','mp4'),
   privateDoc=src('14','pdf'),orphan=src('15','mp3');
  const get=f.env.EDITOR_BUCKET.get;
  let reads=0;
  f.env.EDITOR_BUCKET.get=async(key,options)=>{
   if(key===EDITOR_SNAPSHOT_KEY)return get(key,options);
   assert.ok([audio,pdf,unused,privateDoc,orphan].some(p=>key==='editor-trials/uploads/'+p.split('/').at(-1)));
   reads++;return {size:4,body:Uint8Array.of(1,2,3,4),httpMetadata:{
    contentType:key.endsWith('.mp3')?'audio/mpeg':key.endsWith('.mp4')?'video/mp4':'application/pdf'
   }};
  };
  f.env.EDITOR_BUCKET.head=async()=>({size:4});
  Object.assign(f.env,{EDITOR_MEDIA_LINK_ACCESS:'all-by-link',MEMBER_DIRECTORY_API_ENABLED:'true',
   MEMBER_DIRECTORY_OFFICIAL_ENABLED:'true',MEMBER_DIRECTORY_API_HOST:'ronde-des-archanges-universelle.eu',
   MEMBER_PAGE_READ_API_ENABLED:'true'});
  const lecture='https://youtube.com/watch?v=abcDEF01234',legacy='https://youtu.be/defABC01234';
  const drive='https://drive.google.com/file/d/syntheticDrive2026/view';
  const hidden='https://youtu.be/hidABC01234';
  const srcRows=[[audio,'audio'],[pdf,'pdf'],[unused,'video'],[privateDoc,'pdf']];
  const catalogue=()=>{f.state.mediaCatalogue=srcRows.map(([src,type])=>({id:type+'|'+src,type,src,
   name:'Fichier '+src.at(-6),source:'uploaded',...(src===privateDoc?{private:true}:{})}));};
  catalogue();
  const response=(path,session,method='GET',headers={})=>routeMemberAdminWorkerRequest(new Request(SITE+path,
   {method,headers:{...headers,...(session?{cookie:'__Host-celebrations_member='+session}:{})}}),f.env);
  const raw=(path,headers={})=>handlePublicEditorUpload(new Request(SITE+path,{headers}),f.env);
  const saved=await f.send({action:'save',pages:[{...old,blocks:[
   {id:'a',kind:'button',text:'Chant réservé',href:audio,download:true},
   {id:'d',kind:'button',text:'Document réservé',href:pdf,download:true},
   {id:'v',kind:'video',text:'Conférence réservée',href:lecture},
   {id:'l',kind:'button',text:'Ancien lien vidéo',href:legacy,displayAsButton:true},
   {id:'g',kind:'video',text:'Vidéo Drive',href:drive},
   {id:'h',kind:'video',text:'Bloc masqué',href:hidden,hideOnSite:true}
  ]}]});
  assert.equal(saved.status,200,JSON.stringify(saved));
  assert.equal((await f.publish('page',root)).status,200);
  assert.equal((await response('/api/participant/space-page?pageId='+encodeURIComponent(root))).status,404);
  assert.equal((await response('/api/participant/page-documents?celebration=41')).status,404);
  const snapshot=JSON.stringify(publicSnapshot(f.state,'41'));
  for(const src of [audio,pdf,unused,privateDoc,lecture,legacy,drive,hidden])assert.equal(snapshot.includes(src),false);
  assert.equal(snapshot.includes('Chant réservé'),false);
  const view=await (await f.member(root)).json();
  assert.deepEqual(view.blocks.map(b=>b.href),[audio,pdf,lecture,legacy,drive]);
  const files=await (await response('/api/participant/page-documents?celebration=41',PART)).json();
  assert.deepEqual(files.documents.map(x=>x.src),[pdf]);
  assert.deepEqual(new Set(files.media.map(x=>x.src)),new Set([audio,lecture,legacy,drive]));
  assert.equal(files.media.filter(x=>x.type==='video').length,3);
  assert.equal((await raw(privateDoc)).status,404);
  assert.equal((await raw(orphan)).status,404);
  assert.equal(reads,0);
  for(const p of [audio,pdf,unused]){
   const file=await raw(p+'?download=1',{range:'bytes=0-3'});
   assert.equal(file.status,206,p);
   assert.match(file.headers.get('content-disposition'),/^attachment;/);
   assert.match(file.headers.get('x-robots-tag'),/noindex/);
   assert.deepEqual([...new Uint8Array(await file.arrayBuffer())],[1,2,3,4]);
  }
  assert.equal((await f.send({action:'unpublish',kind:'page',id:root})).status,200);
  const after=await (await response('/api/participant/page-documents?celebration=41',PART)).json();
  assert.deepEqual(after,{documents:[],media:[]});
  assert.equal((await raw(audio)).status,200,'a shared link is independent of page visibility');
  f.env.EDITOR_MEDIA_LINK_ACCESS='';
  assert.equal((await raw(audio)).status,404,'switching the mode off restores the current policy');
 }finally{f.close()}
});
