import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {planEnrollmentMigration} from '../migration/cloudflare/app/domain/enrollment-migration-plan.mjs';

const [phase,dir]=process.argv.slice(2);
const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN;
assert.match(account??'',/^[a-f0-9]{32}$/);
assert.ok(token?.length>=16);
assert.equal(process.env.GITHUB_REF,'refs/heads/fix/celebration-enrollment-only');
assert.equal(process.env.CELEBRATIONS_ENROLLMENT_RELEASE,'owner-approved-20261203');
const site='celebrations-exit-production', dbid='28736d2a-479b-472b-bf82-703ad0affe10';
const previous='799f991f-9843-4d15-b1e7-9f80bab87c84';
const previousDeployment='5b66a019-d20a-405c-a8e5-811a2239b14b';
const worker='/workers/scripts/'+site;
const targets=['101','102'];
const fences='celebrations_private_release_fences';
const apiRoot='https://api.cloudflare.com/client/v4/accounts/'+account;
const read=name=>JSON.parse(readFileSync(join(dir,name),'utf8'));
const save=(name,data)=>writeFileSync(join(dir,name),JSON.stringify(data),{mode:0o600});
const r2=action=>execFileSync('python',['scripts/enrollment-release-r2.py',action,dir],{stdio:['ignore','ignore','pipe']});
function scrub(m){return String(m||'').replace(/[^a-z0-9 _.-]/gi,'?').slice(0,100)}
async function cf(path,method='GET',body){
 const res=await fetch(apiRoot+path,{method,headers:{authorization:'Bearer '+token,'content-type':'application/json'},
  ...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(35000)});
 if(!res.ok)throw Error(method+' Cloudflare HTTP '+res.status+' ('+scrub(path.split('/').at(-1))+')');
 const data=await res.json();assert.equal(data.success,true,'Cloudflare rejected the operation');
 return data.result;
}
const sql=(sql,params=[])=>({sql,params:params.map(String)});
async function query(q){
 const r=await cf('/d1/database/'+dbid+'/query','POST',q);
 assert.ok(r.every(x=>x.success),'D1 rejected statement');
 return r;
}
async function rows(statement){return (await query(statement))[0].results;}
const emptyGuard=sql('SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM celebrations_directory_person_celebrations) AND NOT EXISTS (SELECT 1 FROM celebrations_directory_private_space_enrollments) THEN 1 ELSE abs(-9223372036854775808) END AS scope_matches');
async function snapshotFences(){return rows(sql('SELECT celebration_id,revision,token FROM '+fences+' WHERE celebration_id IN (101,102) ORDER BY celebration_id'));}
async function current(){
 const d=(await cf(worker+'/deployments')).deployments[0];
 assert.equal(d.versions.length,1);assert.equal(d.versions[0].percentage,100);
 return {id:d.id,version:d.versions[0].version_id};
}
async function original(){
 assert.deepEqual(await current(),{id:previousDeployment,version:previous},'Production version changed; no release');
 const [domains,sub]=await Promise.all([cf('/workers/domains'),cf(worker+'/subdomain')]);
 for(const host of ['ronde-des-archanges-universelle.eu','www.ronde-des-archanges-universelle.eu'])
  assert.equal(domains.find(d=>d.hostname===host)?.service,site);
 assert.equal(sub.enabled,false);assert.equal(sub.previews_enabled,false);
}
async function setVersion(version){
 await cf(worker+'/deployments','POST',{strategy:'percentage',versions:[{version_id:version,percentage:100}],
  annotations:{'workers/message':'Célébrations: inscriptions et pages'}});
 assert.equal((await current()).version,version);
}
async function smoke(migrated){
 const siteUrl='https://www.ronde-des-archanges-universelle.eu';
 async function get(path){return fetch(siteUrl+path,{cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(22000)});}
 for(const path of ['/','/mercredi/','/admin.html']){
  const r=await get(path);assert.equal(r.status,200,'Route unavailable: '+path);
  const html=await r.text();
  if(path==='/admin.html')assert.match(html,/Code d’accès/);
 }
 assert.equal((await get('/api/editor-open-draft?celebration=101')).status,401,'Private draft route must remain authenticated');
 const publicPage=await get('/api/editor-publication?celebration=101');assert.equal(publicPage.status,200);
 if(migrated){
  const c=read('after.json'),pageIds=targets.map(cid=>Object.values(c.published.privatePageReleases).filter(x=>x.celebrationId===cid).map(x=>x.pageId)).flat();
  const pub=await publicPage.text();
  for(const id of pageIds)assert.ok(!pub.includes(id),'Reserved page escaped public snapshot');
  const g=await get('/?celebration=102&page=accueil-celebration');
  assert.equal(g.status,200,'Public Gabriel landing unavailable');
  const p=await get('/api/editor-publication?celebration=102');assert.equal(p.status,200);
  const body=await p.text();for(const id of pageIds)assert.ok(!body.includes(id),'Reserved page escaped Gabriel snapshot');
  assert.equal((await get('/api/participant/space-page?pageId='+encodeURIComponent(pageIds.at(-1)))).status,404);
 }
}
async function validateCandidate(id){
 assert.match(id??'',/^[0-9a-f-]{36}$/);
 const [old,ready]=await Promise.all([cf(worker+'/versions/'+previous),cf(worker+'/versions/'+id)]);
 assert.notEqual(old.resources.script.etag,ready.resources.script.etag);
 const normalize=b=>[b.name,b.type,b.id??b.database_id??b.bucket_name??null,b.type==='plain_text'?b.text:null].join('|');
 assert.deepEqual(ready.resources.bindings.map(normalize).sort(),old.resources.bindings.map(normalize).sort(),'Worker bindings changed');
}
if(phase==='prepare'){
 mkdirSync(dir,{recursive:true,mode:0o700});
 await original();await smoke(false);await rows(emptyGuard);
 r2('backup');const snapshot=read('before.json');assert.equal(snapshot.version,527);
 save('d1-before.json',await snapshotFences());
 const [ids,stages]=await Promise.all([
  rows(sql('SELECT CAST(id AS TEXT) AS id FROM celebrations_celebrations ORDER BY id')),
  rows(sql('SELECT CAST(celebration_id AS TEXT) AS cid,step_key,label FROM celebrations_steps'))
 ]);
 const {candidate,report}=planEnrollmentMigration(snapshot,{
  completeMembershipExport:true,celebrations:ids.map(({id})=>({id,members:[],legacySteps:stages.filter(s=>s.cid===id)})),
  resolutions:{expectedVersion:527,
   moves:[{celebrationId:'101',sourcePageId:'preparation-101',sourceBlockId:'block-131e8c24-1bea-4461-a940-cfba30884597',privatePageId:'page:942c2cea-dee0-4bdb-b7c7-81ff321143a9',title:'Préparation réservée',afterEnrollmentReset:true}],
   openings:[{celebrationId:'102',privatePageId:'page:a4f84ad6-e8d6-4680-844c-7f99259fa910',title:'Accueil réservé',afterEnrollmentReset:true}]}
 });
 assert.equal(report.readyForStaging,true,'Migration plan has unresolved items');
 assert.deepEqual([...report.requiredReleaseFences].sort(),targets);
 candidate.version=snapshot.version+1;
 candidate.publishedRevision=snapshot.publishedRevision+1;
 candidate.publishedAt=new Date().toISOString();
 candidate.published.privateReleaseRevisions??={};
 assert.deepEqual(candidate.published.privateMedia,snapshot.published.privateMedia);
 for(const id of targets)candidate.published.privateReleaseRevisions[id]={revision:candidate.publishedRevision,token:randomUUID()};
 save('after.json',candidate);r2('seal');
 console.log('ENROLLMENT_BACKUP_VERIFIED_NO_PRODUCTION_WRITES');
}else if(phase==='activate'){
 const version=process.env.NEW_VERSION;
 await original();await validateCandidate(version);await rows(emptyGuard);
 assert.deepEqual(await snapshotFences(),read('d1-before.json'),'D1 release state changed');
 save('activation.json',{version});
 await setVersion(version);await smoke(false);
 await rows(emptyGuard);r2('activate');r2('verify');
 const after=read('after.json'),before=read('d1-before.json');
 const commands=[emptyGuard];
 for(const id of targets){
  const e=after.published.privateReleaseRevisions[id],old=before.find(r=>String(r.celebration_id)===id);
  if(old)commands.push(sql('UPDATE '+fences+' SET revision=?,token=? WHERE celebration_id=? AND revision=? AND token=?',[e.revision,e.token,id,old.revision,old.token]));
  else commands.push(sql('INSERT INTO '+fences+'(celebration_id,revision,token) VALUES(?,?,?)',[id,e.revision,e.token]));
 }
 const r=await query({batch:commands});assert.ok(r.slice(1).every(x=>x.meta.changes===1),'D1 fencing changed concurrently');
 await smoke(true);
 console.log('ENROLLMENT_RELEASE_VERIFIED');
}else if(phase==='rollback'){
 let activation;try{activation=read('activation.json')}catch{console.log('NO_PRODUCTION_ACTIVATION');process.exit(0)}
 const runtime=await current();
 assert.ok([previous,activation.version].includes(runtime.version),'Unrelated Worker release detected; manual review');
 r2('restore');
 const after=read('after.json'),before=read('d1-before.json');
 const revert=targets.map(id=>{
  const e=after.published.privateReleaseRevisions[id],old=before.find(r=>String(r.celebration_id)===id);
  return old?sql('UPDATE '+fences+' SET revision=?,token=? WHERE celebration_id=? AND revision=? AND token=?',[old.revision,old.token,id,e.revision,e.token]):
   sql('DELETE FROM '+fences+' WHERE celebration_id=? AND revision=? AND token=?',[id,e.revision,e.token]);
 });
 await query({batch:revert});
 if(runtime.version===activation.version)await setVersion(previous);
 await smoke(false);console.log('ENROLLMENT_ROLLBACK_VERIFIED');
}else throw Error('Unknown release phase');
