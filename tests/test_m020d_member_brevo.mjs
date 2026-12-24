// M020-D: only fictitious identities, local D1 and simulated Brevo.
// Run: node --test tests/test_m020d_member_brevo.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash,pbkdf2Sync} from 'node:crypto';
import {handleMemberAccount,inviteMember,revokeMember,getMemberAccessStatus,resetMemberPassword}
  from '../migration/cloudflare/member-account-api.mjs';
import {authorize,handleAuth,sha256} from '../migration/cloudflare/auth-api.mjs';
import {resolveExplicitMemberIdentity} from '../migration/cloudflare/app/security/member-identity-links.mjs';
import production from '../migration/cloudflare/production-worker.mjs';

const BASE='https://members.example.invalid',MAIL='invented@example.invalid';
const P='person:550e8400-e29b-41d4-a716-446655440000';
const Q='person:550e8400-e29b-41d4-a716-446655440001';
const ADMIN='a'.repeat(64),oldPassword='This_is_a_dummy_strong_password_27!';
const sql=name=>readFileSync(new URL('../migration/cloudflare/'+name,import.meta.url),'utf8');
const hash=value=>createHash('sha256').update(value).digest('hex');
function sqliteD1(sqlite){
 return {prepare(statement){
  let params=[];
  return {
   bind(...values){params=values;return this;},
   async first(){return sqlite.prepare(statement).get(...params)??null;},
   async all(){return {results:sqlite.prepare(statement).all(...params)};},
   async run(){const x=sqlite.prepare(statement).run(...params);return {meta:{changes:Number(x.changes)},success:true};}
  };
 },async batch(statements){
  sqlite.exec('BEGIN IMMEDIATE');
  try{
   const result=[];for(const s of statements)result.push(await s.run());
   sqlite.exec('COMMIT');return result;
  }catch(err){sqlite.exec('ROLLBACK');throw err}
 }};
}
function setup(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');
 for(const path of ['celebrations-schema.sql',
  'd1-migrations/20261110_007a_contact_directory.sql',
  'd1-migrations/20261110_008b_directory_integrity.sql',
  'd1-migrations/20261110_009b_explicit_identity_links.sql',
  'd1-migrations/20261111_010b_member_admin_revisions.sql',
  'd1-migrations/20261111_020d_member_brevo.sql'])sqlite.exec(sql(path));
 sqlite.prepare('INSERT INTO celebrations_celebrations(id,archangel) VALUES(?,?)').run(41,'Gabriel');
 sqlite.prepare('INSERT INTO celebrations_celebrations(id,archangel) VALUES(?,?)').run(42,'Michaël');
 sqlite.prepare('INSERT INTO celebrations_directory_people(id,email_normalized,given_name,family_name) VALUES(?,?,?,?)')
  .run(P,MAIL,'Inventée','Test');
 sqlite.prepare('INSERT INTO celebrations_directory_person_celebrations(person_id,celebration_id) VALUES(?,?)').run(P,41);
 sqlite.prepare('INSERT INTO celebrations_directory_person_celebrations(person_id,celebration_id) VALUES(?,?)').run(P,42);
 sqlite.prepare('INSERT INTO celebrations_admin_sessions(token_hash,admin_email,expires_at) VALUES(?,?,?)')
  .run(hash(ADMIN),'operator@example.invalid',new Date(Date.now()+3600000).toISOString());
 const env={DB:sqliteD1(sqlite),BREVO_API_KEY:'simulation-only-not-a-secret',
  BREVO_SENDER_EMAIL:'fictive@example.invalid',BREVO_SENDER_NAME:'Célébrations',
  MEMBER_PUBLIC_ORIGIN:BASE,MEMBER_DIRECTORY_API_ENABLED:'true',MEMBER_DIRECTORY_API_HOST:'members.example.invalid',
  ASSETS:{fetch:async()=>new Response('ASSET')}};
 async function request(body,{cookie,origin=BASE,envOverride={},target='/api/member-account'}={}){
  const req=new Request(BASE+target,{method:'POST',
   headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},
   body:JSON.stringify(body)});
  return production.fetch(req,{...env,...envOverride});
 }
 return {sqlite,env,request};
}
function proof(password,salt){return pbkdf2Sync(password,salt,180000,32,'sha256').toString('hex')}
function fakeBrevo(){const original=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Unexpected external request')};return {restore:()=>{globalThis.fetch=original}};}
const recovery={question_1:'first_school',question_2:'childhood_book',answer_1_salt:'a'.repeat(64),answer_2_salt:'b'.repeat(64),answer_1_proof:proof('school','a'.repeat(64)),answer_2_proof:proof('book','b'.repeat(64))};
test('M020-D — activation, session cookie, two celebrations, reset and immediate revocation',async()=>{
 const f=setup(),mock=fakeBrevo();
 try{
  const invited=await inviteMember(f.env.DB,f.env,P,'operator@example.invalid',{send:true,language:'en'});
  assert.equal(invited.status,'invited');
  assert.match(invited.activationToken,/^[a-f0-9]{64}$/);
  assert.equal(f.sqlite.prepare('SELECT password_hash FROM celebrations_participants WHERE email=?').get(MAIL).password_hash,null);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM celebrations_directory_person_celebrations WHERE person_id=?').get(P).n,2);
  const activation={token:invited.activationToken,email:invited.email,...recovery};
  assert.equal(activation.email,MAIL);
  assert.equal(f.sqlite.prepare('SELECT token_hash FROM celebrations_member_email_tokens').get().token_hash,hash(activation.token));
  assert.ok(!JSON.stringify(f.sqlite.prepare('SELECT * FROM celebrations_member_email_tokens').get()).includes(activation.token));
  const noQuestion={token:activation.token,email:MAIL,password_salt:'b'.repeat(64),password_proof:proof(oldPassword,'b'.repeat(64))};
  assert.equal((await f.request({action:'finish_activation',...noQuestion})).status,400);
  const {question_1,answer_1_salt,answer_1_proof}=activation;
  let response=await f.request({action:'finish_activation',...noQuestion,question_1,answer_1_salt,answer_1_proof});
  assert.equal(response.status,200,await response.text());
  const saved=f.sqlite.prepare('SELECT question_1,question_2,answer_2_salt,answer_2_hash FROM celebrations_participants WHERE email=?').get(MAIL);
  assert.deepEqual(Object.values(saved),['first_school',null,null,null]);
  assert.equal((await getMemberAccessStatus(f.env.DB,P)).status,'active');
  response=await f.request({action:'finish_activation',...activation,password_salt:'c'.repeat(64),password_proof:proof('otherpassword','c'.repeat(64))});
  assert.equal(response.status,400,'one time activation token cannot be replayed');
  const begin=await f.request({action:'participant_begin',email:MAIL},{target:'/api/auth'});
  assert.equal(begin.status,200);
  const salt=(await begin.json()).salt;
  assert.equal(salt,'b'.repeat(64));
  const login=await f.request({action:'participant_login_derived',email:MAIL,password_proof:proof(oldPassword,salt)},{target:'/api/auth'});
  assert.equal(login.status,200);
  const {token:legacyBearer}=await login.json();
  response=await f.request({action:'adopt_session',participant_token:legacyBearer});
  assert.equal(response.status,200);
  const cookie=response.headers.get('set-cookie');
  assert.match(cookie,/__Host-celebrations_member=/);
  assert.match(cookie,/Secure; SameSite=Lax/);
  assert.match(cookie,/HttpOnly/);
  const cookieRequest=cookie.split(';')[0];
  response=await f.request({action:'session'},{cookie:cookieRequest});
  assert.equal(response.status,200);
  const memberReq=new Request(BASE+'/api/participant/space-pages?celebration=all',{headers:{cookie:cookieRequest}});
  assert.equal((await resolveExplicitMemberIdentity(memberReq,f.env)).id,P);
  // Reset is issued only for the linked active member and invalidates sessions.
  response=await f.request({action:'request_reset',email:MAIL,language:'es'});
  assert.equal(response.status,400);
  const issued=await resetMemberPassword(f.env.DB,P,'operator@example.invalid');
  const reset={token:issued.activationToken,email:issued.email};
  response=await f.request({action:'finish_reset',...reset,password_salt:'d'.repeat(64),password_proof:proof('Another_dummy_strong_password!','d'.repeat(64))});
  assert.equal(response.status,200);
  response=await f.request({action:'finish_reset',...reset,password_salt:'e'.repeat(64),password_proof:proof('This_one_cannot_work','e'.repeat(64))});
  assert.equal(response.status,400,'reset link is one use');
  assert.equal((await f.request({action:'session'},{cookie:cookieRequest})).status,401,'old session invalidated');
  let badLogin=await f.request({action:'participant_login_derived',email:MAIL,password_proof:proof(oldPassword,'d'.repeat(64))},{target:'/api/auth'});
  assert.equal(badLogin.status,401);
  const goodLogin=await f.request({action:'participant_login_derived',email:MAIL,password_proof:proof('Another_dummy_strong_password!','d'.repeat(64))},{target:'/api/auth'});
  assert.equal(goodLogin.status,200);
  const bearer2=(await goodLogin.json()).token;
  assert.equal((await resolveExplicitMemberIdentity(new Request(BASE,{headers:{authorization:'Bearer '+bearer2}}),f.env)).id,P);
  await revokeMember(f.env.DB,P,'operator@example.invalid');
  assert.equal((await getMemberAccessStatus(f.env.DB,P)).status,'revoked');
  assert.equal(await resolveExplicitMemberIdentity(new Request(BASE,{headers:{authorization:'Bearer '+bearer2}}),f.env),null);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM celebrations_participant_sessions WHERE participant_email=?').get(MAIL).n,0);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM celebrations_directory_person_celebrations WHERE person_id=?').get(P).n,2,'historic grants are preserved');
  assert.equal(f.sqlite.prepare('SELECT password_hash FROM celebrations_participants WHERE email=?').get(MAIL).password_hash,hash(proof('Another_dummy_strong_password!','d'.repeat(64))));
  assert.equal(f.sqlite.prepare('PRAGMA foreign_key_check').all().length,0);
 }finally{mock.restore();f.sqlite.close()}
});
test('Member admin explains a historical account conflict without resetting it',async()=>{
 const f=setup(),mock=fakeBrevo();
 const send=(personId,admin=true)=>production.fetch(new Request(BASE+'/api/admin/member-directory',{
  method:'POST',headers:{origin:BASE,'content-type':'application/json',...(admin?{authorization:'Bearer '+ADMIN}:{})},
  body:JSON.stringify({action:'invite_member',personId,verified:true})
 }),f.env);
 try{
  const oldHash='existing-password-hash-fixture';
  f.sqlite.prepare('INSERT INTO celebrations_participants(email,password_hash) VALUES(?,?)').run(MAIL,oldHash);
  const denied=await send(P,false);
  assert.equal(denied.status,401);
  assert.doesNotMatch(await denied.text(),/ancien compte membre/);
  const conflict=await send(P);
  assert.equal(conflict.status,409);
  assert.match((await conflict.json()).error,/déjà utilisée par un ancien compte membre/);
  assert.equal(f.sqlite.prepare('SELECT password_hash FROM celebrations_participants WHERE email=?').get(MAIL).password_hash,oldHash);
  for(const table of ['celebrations_directory_identity_links','celebrations_member_invitation_bindings','celebrations_member_email_tokens'])
   assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM '+table).get().n,0);
  f.sqlite.prepare('INSERT INTO celebrations_directory_people(id,email_normalized) VALUES(?,?)').run(Q,'new@example.invalid');
  f.sqlite.prepare('INSERT INTO celebrations_directory_person_celebrations(person_id,celebration_id) VALUES(?,?)').run(Q,41);
  const fresh=await send(Q);
  assert.equal(fresh.status,200);
  assert.match((await fresh.json()).result.activationToken,/^[a-f0-9]{64}$/);
 }finally{mock.restore();f.sqlite.close()}
});
function adminMember(f,body,{admin=true}={}){
 return production.fetch(new Request(BASE+'/api/admin/member-directory',{
  method:'POST',headers:{origin:BASE,'content-type':'application/json',...(admin?{authorization:'Bearer '+ADMIN}:{})},
  body:JSON.stringify(body)
 }),f.env);
}
test('Deleting a member removes linked access and frees the email, without touching admin login',async()=>{
 const f=setup(),mock=fakeBrevo();
 try{
  // Exercise the same e-mail on both sides: deleting a participant must not touch the admin session.
  f.sqlite.prepare('UPDATE celebrations_admin_sessions SET admin_email=?').run(MAIL);
  const invite=await adminMember(f,{action:'invite_member',personId:P,verified:true});
  assert.equal(invite.status,200);
  const {result:{activationToken:token}}=await invite.json();
  const activate=()=>f.request({action:'finish_activation',token,email:MAIL,...recovery,
   password_salt:'a'.repeat(64),password_proof:proof(oldPassword,'a'.repeat(64))});
  assert.equal((await activate()).status,200);
  const requestReset=await adminMember(f,{action:'reset_member_password',personId:P,verified:true});
  assert.equal(requestReset.status,200);
  const {result:{activationToken:resetToken}}=await requestReset.json();
  f.sqlite.prepare('INSERT INTO celebrations_participant_sessions(token_hash,participant_email,expires_at) VALUES(?,?,?)')
   .run(hash('b'.repeat(64)),MAIL,new Date(Date.now()+3600000).toISOString());
  f.sqlite.prepare('INSERT INTO celebrations_directory_people(id,email_normalized) VALUES(?,?)').run(Q,'other@example.invalid');
  const cmd={action:'delete_person',personId:P,expectedRevision:0,confirmed:true};
  assert.equal((await adminMember(f,cmd,{admin:false})).status,401);
  assert.equal((await adminMember(f,{...cmd,confirmed:false})).status,400);
  assert.equal((await adminMember(f,{...cmd,expectedRevision:1})).status,409);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM celebrations_directory_person_celebrations WHERE person_id=?').get(P).n,2);
  f.sqlite.exec(`CREATE TRIGGER reject_test_delete_audit BEFORE INSERT ON celebrations_directory_admin_audit
   WHEN NEW.action='delete_person' BEGIN SELECT RAISE(ABORT,'test audit failure'); END;`);
  assert.equal((await adminMember(f,cmd)).status,409);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM celebrations_member_invitation_bindings WHERE person_id=?').get(P).n,1);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM celebrations_directory_person_celebrations WHERE person_id=?').get(P).n,2);
  f.sqlite.exec('DROP TRIGGER reject_test_delete_audit');
  const done=await adminMember(f,cmd);
  assert.equal(done.status,200,await done.clone().text());
  assert.deepEqual((await done.json()).result,{deleted:true});
  for(const [table,column,key] of [
   ['celebrations_directory_people','id',P],['celebrations_directory_person_celebrations','person_id',P],
   ['celebrations_participants','email',MAIL],['celebrations_member_invitation_bindings','person_id',P],
   ['celebrations_member_email_tokens','person_id',P],['celebrations_directory_identity_links','person_id',P],
   ['celebrations_directory_identity_claims','person_id',P],['celebrations_participant_sessions','participant_email',MAIL]
  ])assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM '+table+' WHERE '+column+'=?').get(key).n,0,table);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM celebrations_admin_sessions WHERE admin_email=?').get(MAIL).n,1);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM celebrations_directory_people WHERE id=?').get(Q).n,1);
  assert.equal((await f.request({action:'finish_reset',token:resetToken,email:MAIL,password_salt:'a'.repeat(64),
   password_proof:proof(oldPassword,'a'.repeat(64))})).status,400);
  const recreate=await adminMember(f,{action:'create_person',email:MAIL,givenName:'Nouvel',familyName:'Essai',celebrationId:'41'});
  assert.equal(recreate.status,200);
  const {result:{id}}=await recreate.json();
  const newInvite=await adminMember(f,{action:'invite_member',personId:id,verified:true});
  assert.equal(newInvite.status,200);
  assert.match((await newInvite.json()).result.activationToken,/^[a-f0-9]{64}$/);
  const pendingDelete=await adminMember(f,{...cmd,personId:id});
  assert.equal(pendingDelete.status,200);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM celebrations_member_email_tokens WHERE person_id=?').get(id).n,0);

  assert.equal(f.sqlite.prepare('PRAGMA foreign_key_check').all().length,0);
 }finally{mock.restore();f.sqlite.close()}
});
test('Deleting an unlinked historical account by e-mail collision is refused',async()=>{
 const f=setup();
 try{
  f.sqlite.prepare('INSERT INTO celebrations_participants(email,password_hash) VALUES(?,?)').run(MAIL,'old-hash');
  const response=await adminMember(f,{action:'delete_person',personId:P,expectedRevision:0,confirmed:true});
  assert.equal(response.status,409);
  assert.match((await response.json()).error,/rattachement/);
  assert.equal(f.sqlite.prepare('SELECT password_hash FROM celebrations_participants WHERE email=?').get(MAIL).password_hash,'old-hash');
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM celebrations_directory_people WHERE id=?').get(P).n,1);
 }finally{f.sqlite.close()}
});
test('An administrator can renew activation; only the newest link works',async()=>{
 const f=setup(),mock=fakeBrevo();
 try{
  const cmd={action:'invite_member',personId:P,verified:true};
  const get=async()=>{
   const r=await adminMember(f,cmd);
   assert.equal(r.status,200);
   return (await r.json()).result.activationToken;
  };
  const old=await get(),latest=await get();
  assert.notEqual(latest,old);
  assert.equal((await getMemberAccessStatus(f.env.DB,P)).status,'invited');
  const activate=token=>f.request({action:'finish_activation',token,email:MAIL,...recovery,
   password_salt:'b'.repeat(64),password_proof:proof(oldPassword,'b'.repeat(64))});
  assert.equal((await activate(old)).status,400);
  assert.equal((await activate(latest)).status,200);
  assert.equal((await activate(latest)).status,400);
  assert.equal((await getMemberAccessStatus(f.env.DB,P)).status,'active');
 }finally{mock.restore();f.sqlite.close()}
});
test('Independently checked historical recovery creates a reset link without replacing credentials',async()=>{
 const f=setup(),mock=fakeBrevo();
 try{
  const oldHash='existing-password-hash-fixture';
  f.sqlite.prepare('INSERT INTO celebrations_participants(email,password_hash) VALUES(?,?)').run(MAIL,oldHash);
  assert.equal((await getMemberAccessStatus(f.env.DB,P)).status,'historical_unlinked');
  const cmd={action:'restore_historical_member',personId:P,verified:true,
   expectedEmail:MAIL,verificationMethod:'independent_records'};
  assert.equal((await adminMember(f,cmd,{admin:false})).status,401);
  assert.equal((await adminMember(f,{...cmd,verified:false})).status,400);
  assert.equal((await adminMember(f,{...cmd,verificationMethod:'same_email'})).status,400);
  assert.equal((await adminMember(f,{...cmd,expectedEmail:'other@example.invalid'})).status,409);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM celebrations_directory_identity_links').get().n,0);
  const response=await adminMember(f,cmd);
  assert.equal(response.status,200);
  const {result}=await response.json();
  assert.equal(result.status,'active');
  assert.match(result.activationToken,/^[a-f0-9]{64}$/);
  assert.equal(f.sqlite.prepare('SELECT password_hash FROM celebrations_participants WHERE email=?').get(MAIL).password_hash,oldHash);
  assert.equal(f.sqlite.prepare('SELECT purpose FROM celebrations_member_email_tokens').get().purpose,'reset');
  assert.equal(f.sqlite.prepare('SELECT verification_method FROM celebrations_directory_identity_claims').get().verification_method,'independent_records');
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM celebrations_directory_person_celebrations WHERE person_id=?').get(P).n,2);
  assert.equal((await adminMember(f,cmd)).status,409,'cannot reassign an already recovered account');
  const newer=await adminMember(f,{action:'reset_member_password',personId:P,verified:true});
  assert.equal(newer.status,200);
  const {result:{activationToken:latest}}=await newer.json();
  const reset=token=>f.request({action:'finish_reset',token,email:MAIL,
   password_salt:'c'.repeat(64),password_proof:proof(oldPassword,'c'.repeat(64))});
  assert.equal((await reset(result.activationToken)).status,400,'a renewed reset replaces the previous link');
  assert.equal((await reset(latest)).status,200);
  assert.equal((await reset(latest)).status,400);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM celebrations_directory_person_celebrations WHERE person_id=?').get(P).n,2);
  assert.equal(f.sqlite.prepare('PRAGMA foreign_key_check').all().length,0);
 }finally{mock.restore();f.sqlite.close()}
});
test('M020-D — no implicit identity linking, no live mail without configuration',async()=>{
 const f=setup();
 try {
  const oldHash='old-credential-hash-unaltered';
  f.sqlite.prepare('INSERT INTO celebrations_participants(email,password_hash) VALUES(?,?)').run(MAIL,oldHash);
  await assert.rejects(()=>inviteMember(f.env.DB,{...f.env,BREVO_API_KEY:undefined},P,'operator@example.invalid',{send:true}),/historique/);
  assert.equal(f.sqlite.prepare('SELECT password_hash FROM celebrations_participants WHERE email=?').get(MAIL).password_hash,oldHash);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM celebrations_directory_identity_links').get().n,0);
  f.sqlite.prepare('INSERT INTO celebrations_directory_people(id,email_normalized) VALUES(?,?)').run(Q,'another@example.invalid');
  f.sqlite.prepare('INSERT INTO celebrations_directory_person_celebrations(person_id,celebration_id) VALUES(?,?)').run(Q,41);
  const x=await inviteMember(f.env.DB,{...f.env,BREVO_API_KEY:undefined},Q,'operator@example.invalid',{send:true});
  assert.match(x.activationToken,/^[a-f0-9]{64}$/);
  const blockedLegacy=await f.request({action:'participant_register_derived',email:'another@example.invalid',
   password_salt:'a'.repeat(64),password_proof:'b'.repeat(64),
   question_1:'first_school',question_2:'childhood_book',
   answer_1_salt:'a'.repeat(64),answer_2_salt:'b'.repeat(64),
   answer_1_proof:'a'.repeat(64),answer_2_proof:'b'.repeat(64)},{target:'/api/auth'});
  assert.equal(blockedLegacy.status,403,'legacy self-registration cannot steal a new invitation');
  assert.equal(f.sqlite.prepare('SELECT password_hash FROM celebrations_participants WHERE email=?').get('another@example.invalid').password_hash,null);
  const hiddenStatus=await f.request({action:'participant_status',email:'another@example.invalid'},{target:'/api/auth'});
  assert.deepEqual(await hiddenStatus.json(),{ok:true,authorized:false,registered:false});
  for(const value of ['another@example.invalid','unknown@example.invalid']){
   const r=await f.request({action:'request_activation',email:value},{envOverride:{BREVO_API_KEY:undefined}});
   assert.equal(r.status,400);
   assert.match((await r.json()).error,/administrateur/i);
  }
  const uninvited=await f.request({action:'finish_activation',email:MAIL,token:'a'.repeat(64),password_salt:'b'.repeat(64),password_proof:'c'.repeat(64)});
  assert.equal(uninvited.status,400);
  assert.equal(f.sqlite.prepare('SELECT password_hash FROM celebrations_participants WHERE email=?').get(MAIL).password_hash,oldHash);
 }finally{f.sqlite.close()}
});
test('M020-D — default off, origin protection and uniform public lookup',async()=>{
 const f=setup(),mock=fakeBrevo();
 try{
  assert.equal((await f.request({action:'session'},{envOverride:{MEMBER_DIRECTORY_API_ENABLED:'false'}})).status,404);
  assert.equal((await f.request({action:'request_activation',email:MAIL},{origin:'https://evil.example.invalid'})).status,403);
  const issued=await inviteMember(f.env.DB,f.env,P,'operator@example.invalid',{send:true});
  const ok=await f.request({action:'request_activation',email:MAIL});
  const missing=await f.request({action:'request_activation',email:'missing@example.invalid'});
  assert.equal(ok.status,400);assert.equal(missing.status,400);
  assert.deepEqual(await ok.json(),await missing.json(),'existing and unknown emails have identical public response');
  const pending={token:issued.activationToken,email:issued.email,...recovery};
  f.sqlite.prepare('UPDATE celebrations_member_email_tokens SET expires_at=? WHERE participant_email=?').run('2000-01-01T00:00:00.000Z',MAIL);
  assert.equal((await f.request({action:'finish_activation',...pending,password_salt:'a'.repeat(64),password_proof:'b'.repeat(64)})).status,400,'expired link is rejected');
  assert.equal((await f.request({action:'adopt_session',participant_token:'f'.repeat(64)})).status,401);
 }finally{mock.restore();f.sqlite.close()}
});

test('Une même adresse peut être administratrice et inscrite sans fusionner les deux sessions',async()=>{
 const f=setup();
 try{
  f.sqlite.prepare('UPDATE celebrations_admin_sessions SET admin_email=?').run(MAIL);
  const adminReq=new Request(BASE+'/admin',{headers:{authorization:'Bearer '+ADMIN}});
  assert.equal(await authorize(adminReq,f.env,true),MAIL);
  assert.equal(await resolveExplicitMemberIdentity(adminReq,f.env),null,'admin alone is not a member credential');
  const invite=await inviteMember(f.env.DB,f.env,P,MAIL,{send:true});
  const activated=await f.request({action:'finish_activation',token:invite.activationToken,email:MAIL,...recovery,
   password_salt:'c'.repeat(64),password_proof:proof(oldPassword,'c'.repeat(64))});
  assert.equal(activated.status,200,await activated.clone().text());
  const login=await f.request({action:'participant_login_derived',email:MAIL,
   password_proof:proof(oldPassword,'c'.repeat(64))},{target:'/api/auth'});
  assert.equal(login.status,200);
  const {token}=await login.json();
  const memberReq=new Request(BASE+'/api/participant/space-pages',{headers:{authorization:'Bearer '+token}});
  assert.equal((await resolveExplicitMemberIdentity(memberReq,f.env)).id,P);
  assert.equal(await authorize(memberReq,f.env,true),null);
  assert.equal(await authorize(adminReq,f.env,true),MAIL);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM celebrations_directory_person_celebrations WHERE person_id=?').get(P).n,2);
 }finally{f.sqlite.close();}
});

const CORRECTED='corrected@example.invalid';
const invitation={action:'invite_member',personId:P,verified:true};
const activateAt=(f,email,token)=>f.request({action:'finish_activation',token,email,...recovery,
 password_salt:'a'.repeat(64),password_proof:proof(oldPassword,'a'.repeat(64))});
async function issueFromAdmin(f,command=invitation){
 const response=await adminMember(f,command);
 assert.equal(response.status,200,await response.clone().text());
 return (await response.json()).result;
}
async function correctAddress(f){
 assert.equal((await adminMember(f,{action:'update_person',personId:P,expectedRevision:0,
  changes:{email:CORRECTED}})).status,200);
}
test('An invited member keeps their registrations and can activate at their explicitly confirmed corrected address',async()=>{
 const f=setup(),mock=fakeBrevo();
 try{
  const old=await issueFromAdmin(f);
  await correctAddress(f);
  const stale=await adminMember(f,{...invitation,expectedEmail:MAIL});
  assert.equal(stale.status,409);
  assert.match((await stale.json()).error,/Rouvrez la fiche/);
  const fresh=await issueFromAdmin(f,{...invitation,expectedEmail:CORRECTED});
  assert.equal(fresh.email,CORRECTED);
  assert.equal(fresh.validForHours,120);
  assert.equal(f.sqlite.prepare('select count(*) AS n from celebrations_directory_person_celebrations where person_id=?').get(P).n,2);
  assert.equal((await activateAt(f,MAIL,old.activationToken)).status,400);
  assert.equal((await activateAt(f,CORRECTED,old.activationToken)).status,400);
  assert.equal((await activateAt(f,CORRECTED,fresh.activationToken)).status,200);
  assert.equal((await activateAt(f,CORRECTED,fresh.activationToken)).status,400);
  assert.equal((await getMemberAccessStatus(f.env.DB,P)).status,'active');
  assert.equal(f.sqlite.prepare('PRAGMA foreign_key_check').all().length,0);
 }finally{mock.restore();f.sqlite.close()}
});
test('Renewal refuses a destination that already belongs to an account and leaves the invitation untouched',async()=>{
 const f=setup(),mock=fakeBrevo();
 try{
  await issueFromAdmin(f);
  f.sqlite.prepare('INSERT INTO celebrations_participants(email,password_hash) VALUES(?,?)').run(CORRECTED,'existing-hash');
  await correctAddress(f);
  const denied=await adminMember(f,{...invitation,expectedEmail:CORRECTED});
  assert.equal(denied.status,409);
  assert.equal(f.sqlite.prepare('select participant_email from celebrations_member_invitation_bindings').get().participant_email,MAIL);
  assert.equal(f.sqlite.prepare('select password_hash from celebrations_participants where email=?').get(CORRECTED).password_hash,'existing-hash');
  assert.equal(f.sqlite.prepare('select count(*) AS n from celebrations_member_email_tokens').get().n,1);
 }finally{mock.restore();f.sqlite.close()}
});
test('A previously activated account cannot move through the pending-invitation renewal',async()=>{
 const f=setup(),mock=fakeBrevo();
 try{
  const old=await issueFromAdmin(f);
  assert.equal((await activateAt(f,MAIL,old.activationToken)).status,200);
  await correctAddress(f);
  assert.equal((await adminMember(f,{...invitation,expectedEmail:CORRECTED})).status,409);
  assert.ok(f.sqlite.prepare('select password_hash from celebrations_participants where email=?').get(MAIL).password_hash);
  assert.equal(f.sqlite.prepare('select email from celebrations_participants where email=?').get(CORRECTED),undefined);
 }finally{mock.restore();f.sqlite.close()}
});
test('An invitation with an activation already in progress cannot move addresses',async()=>{
 const f=setup(),mock=fakeBrevo();
 try{
  await issueFromAdmin(f);
  f.sqlite.prepare('UPDATE celebrations_member_email_tokens SET used_at=?').run(new Date().toISOString());
  await correctAddress(f);
  assert.equal((await adminMember(f,{...invitation,expectedEmail:CORRECTED})).status,409);
  assert.equal(f.sqlite.prepare('select participant_email from celebrations_member_invitation_bindings').get().participant_email,MAIL);
 }finally{mock.restore();f.sqlite.close()}
});
test('Existing expiry is not extended; new invitations last 120 hours and resets last 24',async()=>{
 const f=setup(),mock=fakeBrevo();
 try{
  const first=await issueFromAdmin(f);
  assert.equal(first.validForHours,120);
  const duration=purpose=>{
   const row=f.sqlite.prepare('select expires_at, created_at from celebrations_member_email_tokens where purpose=?').get(purpose);
   return (Date.parse(row.expires_at)-Date.parse(row.created_at))/3600000;
  };
  assert.ok(Math.abs(120-duration('activate'))<0.001);
  // A pre-release token retains its previously recorded expiry.
  f.sqlite.prepare('UPDATE celebrations_member_email_tokens SET expires_at=?').run(new Date(Date.now()-1000).toISOString());
  assert.equal((await activateAt(f,MAIL,first.activationToken)).status,400);
  const next=await issueFromAdmin(f);
  assert.equal((await activateAt(f,MAIL,next.activationToken)).status,200);
  const reset=await issueFromAdmin(f,{action:'reset_member_password',personId:P,verified:true});
  assert.equal(reset.validForHours,24);
  assert.ok(Math.abs(24-duration('reset'))<0.001);
 }finally{mock.restore();f.sqlite.close()}
});
test('A failure issuing the replacement rolls back the address reassignment and preserves the old token record',async()=>{
 const f=setup(),mock=fakeBrevo();
 try{
  const old=await issueFromAdmin(f);
  await correctAddress(f);
  f.sqlite.exec(`CREATE TRIGGER simulated_token_error BEFORE INSERT ON celebrations_member_email_tokens
   WHEN NEW.participant_email='corrected@example.invalid' BEGIN SELECT RAISE(ABORT,'simulated'); END`);
  assert.equal((await adminMember(f,{...invitation,expectedEmail:CORRECTED})).status,409);
  assert.equal(f.sqlite.prepare('select participant_email from celebrations_member_invitation_bindings').get().participant_email,MAIL);
  assert.equal(f.sqlite.prepare('select token_hash from celebrations_member_email_tokens').get().token_hash,hash(old.activationToken));
  assert.equal(f.sqlite.prepare("select id from celebrations_directory_admin_audit where action='member-invitation-email-corrected'").get(),undefined);
 }finally{mock.restore();f.sqlite.close()}
});

test('An explicitly verified re-invitation replaces a revoked unused invitation at the corrected address',async()=>{
 const f=setup(),mock=fakeBrevo();
 try{
  const old=await issueFromAdmin(f);
  await revokeMember(f.env.DB,P,'operator@example.invalid');
  await correctAddress(f);
  for(const command of [invitation,{...invitation,expectedEmail:CORRECTED},{...invitation,expectedEmail:MAIL,reactivate:true},{...invitation,expectedEmail:CORRECTED,reactivate:true,send:false}]){
   assert.equal((await adminMember(f,command)).status,409);
   assert.equal((await getMemberAccessStatus(f.env.DB,P)).status,'revoked');
  }
  assert.equal((await adminMember(f,{...invitation,expectedEmail:CORRECTED,reactivate:true},{admin:false})).status,401);
  const fresh=await issueFromAdmin(f,{...invitation,expectedEmail:CORRECTED,reactivate:true});
  assert.equal(fresh.email,CORRECTED);
  assert.equal(fresh.validForHours,120);
  assert.equal((await getMemberAccessStatus(f.env.DB,P)).status,'invited');
  assert.equal(f.sqlite.prepare('select count(*) AS n from celebrations_directory_person_celebrations where person_id=?').get(P).n,2);
  assert.equal((await activateAt(f,MAIL,old.activationToken)).status,400);
  assert.equal((await activateAt(f,CORRECTED,old.activationToken)).status,400);
  assert.equal((await activateAt(f,CORRECTED,fresh.activationToken)).status,200);
  assert.equal((await activateAt(f,CORRECTED,fresh.activationToken)).status,400);
 }finally{mock.restore();f.sqlite.close();}
});

test('A revoked account with a password cannot be transferred through re-invitation',async()=>{
 const f=setup(),mock=fakeBrevo();
 try{
  const initial=await issueFromAdmin(f);
  assert.equal((await activateAt(f,MAIL,initial.activationToken)).status,200);
  await revokeMember(f.env.DB,P,'operator@example.invalid');
  await correctAddress(f);
  assert.equal((await adminMember(f,{...invitation,expectedEmail:CORRECTED,reactivate:true})).status,409);
  assert.equal((await getMemberAccessStatus(f.env.DB,P)).status,'revoked');
  assert.equal(f.sqlite.prepare('select email from celebrations_participants where email=?').get(CORRECTED),undefined);
 }finally{mock.restore();f.sqlite.close();}
});

const correctionCommand=(access,revision=1)=>({action:'reconcile_activated_email',personId:P,verified:true,
 expectedEmail:CORRECTED,previousEmail:MAIL,expectedStatus:access.status,
 expectedRevision:revision,expectedBindingUpdatedAt:access.updatedAt,verificationMethod:'independent_records'});
async function activatedCorrectionFixture(f,{revoked=true}={}){
 const old=await issueFromAdmin(f);
 assert.equal((await activateAt(f,MAIL,old.activationToken)).status,200);
 const login=await f.request({action:'participant_login_derived',email:MAIL,
  password_proof:proof(oldPassword,'a'.repeat(64))},{target:'/api/auth'});
 assert.equal(login.status,200);
 const token=(await login.json()).token;
 const reset=await issueFromAdmin(f,{action:'reset_member_password',personId:P,verified:true});
 if(revoked)await revokeMember(f.env.DB,P,'operator@example.invalid');
 await correctAddress(f);
 const access=await getMemberAccessStatus(f.env.DB,P);
 assert.equal(access.addressChangeRequired,true);
 assert.equal(access.previousEmail,MAIL);
 return {token,reset,command:correctionCommand(access)};
}
for(const revoked of [false,true])test('Explicit activated address correction: '+(revoked?'revoked':'active')+' account, fresh activation, no inherited credentials or sessions',async()=>{
 const f=setup(),mock=fakeBrevo();
 try{
  const {token,reset,command}=await activatedCorrectionFixture(f,{revoked});
  assert.equal((await adminMember(f,{...command,verified:false})).status,400);
  assert.equal((await adminMember(f,{...command,expectedRevision:0})).status,409);
  assert.equal((await adminMember(f,{...command,expectedBindingUpdatedAt:'2020-01-01T00:00:00Z'})).status,409);
  assert.equal((await adminMember(f,command,{admin:false})).status,401);
  assert.equal((await adminMember(f,{...command,verificationMethod:'email_only'})).status,400);
  assert.equal((await adminMember(f,{...command,expectedStatus:revoked?'active':'revoked'})).status,409);
  const fresh=await issueFromAdmin(f,command);
  assert.equal(fresh.email,CORRECTED);assert.equal(fresh.validForHours,120);
  assert.equal((await getMemberAccessStatus(f.env.DB,P)).status,'invited');
  const former=f.sqlite.prepare('select password_hash,password_salt,answer_1_hash,answer_2_hash,registered_at from celebrations_participants where email=?').get(MAIL);
  assert.deepEqual(Object.values(former).slice(0,4),[null,null,null,null]);
  assert.ok(former.registered_at);
  assert.equal(f.sqlite.prepare('select count(*) n from celebrations_directory_person_celebrations where person_id=?').get(P).n,2);
  assert.equal(f.sqlite.prepare('select revision from celebrations_directory_admin_revisions where resource_key=?').get(P).revision,2);
  assert.equal(f.sqlite.prepare('select count(*) n from celebrations_directory_identity_claims where person_id=?').get(P).n,2);
  assert.equal(await resolveExplicitMemberIdentity(new Request(BASE,{headers:{authorization:'Bearer '+token}}),f.env),null);
  assert.equal((await f.request({action:'participant_login_derived',email:MAIL,password_proof:proof(oldPassword,'a'.repeat(64))},{target:'/api/auth'})).status,401);
  assert.equal((await f.request({action:'finish_reset',email:MAIL,token:reset.activationToken,password_salt:'a'.repeat(64),password_proof:proof(oldPassword,'a'.repeat(64))})).status,400);
  assert.equal((await f.request({action:'participant_register_derived',email:MAIL,...recovery,password_salt:'a'.repeat(64),password_proof:proof(oldPassword,'a'.repeat(64))},{target:'/api/auth'})).status,403);
  assert.equal((await activateAt(f,MAIL,fresh.activationToken)).status,400);
  assert.equal((await activateAt(f,CORRECTED,fresh.activationToken)).status,200);
  assert.equal((await activateAt(f,CORRECTED,fresh.activationToken)).status,400);
  assert.equal((await adminMember(f,command)).status,409);
  assert.equal(f.sqlite.prepare('select count(*) n from celebrations_directory_admin_audit where action=\'member-activated-email-reconciled\'').get().n,1);
  assert.equal(f.sqlite.prepare('PRAGMA foreign_key_check').all().length,0);
 }finally{mock.restore();f.sqlite.close()}
});
test('Missing celebrations causes actionable conflict and no changes; renewed after enrollment',async()=>{
 const f=setup(),mock=fakeBrevo();
 try{
  const {command}=await activatedCorrectionFixture(f);
  f.sqlite.prepare('delete from celebrations_directory_person_celebrations where person_id=?').run(P);
  const denied=await adminMember(f,command);
  assert.equal(denied.status,409);
  assert.match((await denied.json()).error,/Ajoutez d’abord une inscription/);
  assert.equal(f.sqlite.prepare('select email from celebrations_participants where email=?').get(CORRECTED),undefined);
  assert.equal(f.sqlite.prepare('select participant_email from celebrations_directory_identity_links where person_id=?').get(P).participant_email,MAIL);
  f.sqlite.prepare('insert into celebrations_directory_person_celebrations(person_id,celebration_id) values(?,41)').run(P);
  await issueFromAdmin(f,command);
 }finally{mock.restore();f.sqlite.close()}
});
test('Activated address correction refuses an existing participant, competing old fiche, pending review and rolls back all writes on a token error',async()=>{
 const f=setup(),mock=fakeBrevo();
 try{
  const {command}=await activatedCorrectionFixture(f);
  f.sqlite.prepare('insert into celebrations_participants(email,password_hash) values(?,?)').run(CORRECTED,'existing');
  assert.equal((await adminMember(f,command)).status,409);
  f.sqlite.prepare('delete from celebrations_participants where email=?').run(CORRECTED);
  f.sqlite.prepare('insert into celebrations_directory_people(id,email_normalized) values(?,?)').run(Q,MAIL);
  assert.equal((await adminMember(f,command)).status,409);
  f.sqlite.prepare('delete from celebrations_directory_people where id=?').run(Q);
  f.sqlite.prepare('insert into celebrations_directory_identity_claims(claim_id,participant_email,person_id) values(?,?,?)')
   .run('claim:550e8400-e29b-41d4-a716-446655440077',MAIL,P);
  assert.equal((await adminMember(f,command)).status,409);
  f.sqlite.prepare('delete from celebrations_directory_identity_claims where status=\'pending\'').run();
  f.sqlite.exec(`CREATE TRIGGER simulated_token_error BEFORE INSERT ON celebrations_member_email_tokens
   WHEN NEW.participant_email='corrected@example.invalid' BEGIN SELECT RAISE(ABORT,'simulated'); END`);
  assert.equal((await adminMember(f,command)).status,409);
  assert.equal(f.sqlite.prepare('select email from celebrations_participants where email=?').get(CORRECTED),undefined);
  assert.ok(f.sqlite.prepare('select password_hash from celebrations_participants where email=?').get(MAIL).password_hash);
  assert.equal(f.sqlite.prepare('select participant_email from celebrations_directory_identity_links where person_id=?').get(P).participant_email,MAIL);
  assert.equal(f.sqlite.prepare('select revision from celebrations_directory_admin_revisions where resource_key=?').get(P).revision,1);
 }finally{mock.restore();f.sqlite.close()}
});
