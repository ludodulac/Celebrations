import assert from 'node:assert/strict';
import {writeFileSync,readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

const previous='59da5aaf-41a1-403b-af96-962bd3abe66a',deployment='4304ae75-4d56-43fe-9070-4cab068f626e';
const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN;
assert.match(account??'',/^[a-f0-9]{32}$/);
assert.ok(token?.length>=16);
assert.equal(process.env.GITHUB_REF,'refs/heads/fix/celebration-enrollment-only');
const marker=join(process.env.RUNNER_TEMP,'member-recovery-published.json');
const worker='celebrations-exit-production',script='/workers/scripts/'+worker;
const domains=['www.ronde-des-archanges-universelle.eu','ronde-des-archanges-universelle.eu'];
const host='https://'+domains[0];
async function cf(path,method='GET',body){
 const res=await fetch('https://api.cloudflare.com/client/v4/accounts/'+account+path,{
  method,headers:{authorization:'Bearer '+token,'content-type':'application/json'},
  ...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(35000)});
 if(!res.ok)throw Error('Cloudflare '+method+' HTTP '+res.status);
 const data=await res.json();assert.equal(data.success,true);return data.result;
}
async function live(){
 const item=(await cf(script+'/deployments')).deployments[0];
 assert.equal(item.versions.length,1);assert.equal(item.versions[0].percentage,100);
 return {id:item.id,version:item.versions[0].version_id};
}
async function preflight(){
 assert.deepEqual(await live(),{id:deployment,version:previous},'Production version changed; no release');
 const [remote,sub]=await Promise.all([cf('/workers/domains'),cf(script+'/subdomain')]);
 assert.ok(domains.every(d=>remote.find(x=>x.hostname===d)?.service===worker));
 assert.equal(sub.enabled,false);assert.equal(sub.previews_enabled,false);
}
async function get(path){
 return fetch(host+path,{cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(22000)});
}
async function smoke(){
 const page=await get('/');assert.equal(page.status,200);await page.body?.cancel();
 const admin=await get('/admin.html');assert.equal(admin.status,200);assert.match(await admin.text(),/Code d’accès/);
 const protectedDraft=await get('/api/editor-open-draft?celebration=101');
 assert.equal(protectedDraft.status,401);await protectedDraft.body?.cancel();
 const directory=await get('/api/admin/member-directory?action=snapshot');
 assert.equal(directory.status,401,'The member directory must stay protected');
 const denied=await directory.json();assert.equal(denied.ok,false);
 const programme=await get('/programme/?celebration=101');assert.equal(programme.status,200);await programme.body?.cancel();
 const snapshot=await get('/api/editor-publication?celebration=101');assert.equal(snapshot.status,200);
 const data=await snapshot.json(),record=data.record?.pages?.find(p=>p.id==='programme-101');
 assert.ok(record?.blocks?.length,'Existing Programme not in the published snapshot');
 return createHash('sha256').update(JSON.stringify(record)).digest('hex');
}
async function setVersion(version){
 await cf(script+'/deployments','POST',{strategy:'percentage',versions:[{version_id:version,percentage:100}],
  annotations:{'workers/message':'Célébrations : activation et récupération des membres (code uniquement)'}});
 assert.equal((await live()).version,version);
}
const phase=process.argv[2];
if(phase==='preflight'){
 await preflight();await smoke();console.log('MEMBER_RECOVERY_PREFLIGHT_OK');
}else if(phase==='publish'){
 assert.equal(process.env.OWNER_APPROVED,'yes');
 await preflight();
 const candidate=process.env.NEW_VERSION;
 assert.match(candidate??'',/^[0-9a-f-]{36}$/);
 assert.notEqual(candidate,previous);
 const [old,next]=await Promise.all([cf(script+'/versions/'+previous),cf(script+'/versions/'+candidate)]);
 assert.ok(old.resources.script.etag&&next.resources.script.etag);
 assert.notEqual(old.resources.script.etag,next.resources.script.etag);
 const bindings=v=>v.resources.bindings.map(b=>[b.name,b.type,b.id??b.database_id??b.bucket_name??null,
   b.type==='plain_text'?b.text:null].join('|')).sort();
 assert.deepEqual(bindings(next),bindings(old),'Worker bindings changed');
 const before=await smoke();
 await preflight();
 writeFileSync(marker,JSON.stringify({candidate,before}),{mode:0o600});
 await setVersion(candidate);
 assert.equal(await smoke(),before,'Existing Programme changed during rollout');
 console.log('MEMBER_RECOVERY_CODE_ONLY_PUBLISHED');
}else if(phase==='verify'){
 assert.deepEqual(await live(),{id:'8adf0db6-3b8e-4c91-8738-080e5c2e8871',version:'cb3e91b7-cb35-410e-933e-d68eae22c11b'});
 await smoke();
 console.log('MEMBER_RECOVERY_ACTIVE_AND_SMOKE_VERIFIED');
}else if(phase==='rollback'){
 if(!existsSync(marker)){console.log('NO_PRODUCTION_ACTIVATION');process.exit(0);}
 const {candidate}=JSON.parse(readFileSync(marker,'utf8'));
 const actual=(await live()).version;
 assert.ok([candidate,previous].includes(actual),'Unrelated deployment detected; manual review');
 if(actual===candidate)await setVersion(previous);
 await smoke();
 console.log('MEMBER_RECOVERY_ROLLBACK_VERIFIED');
}else throw Error('Unknown phase');
