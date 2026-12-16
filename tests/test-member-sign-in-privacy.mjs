import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {pbkdf2Sync} from 'node:crypto';
import {handleAuth,sha256} from '../migration/cloudflare/auth-api.mjs';

const schema=await readFile(new URL('../migration/cloudflare/celebrations-schema.sql',import.meta.url),'utf8');

test('official member sign-in is uniform for fictional invalid credentials and preserves valid sign-in',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
  db.exec(schema);
  const active='active@member.example',pending='pending@member.example',unknown='unknown@member.example';
  const realSalt='a'.repeat(64),password='local-fictional-credential';
  const proof=await sha256(pbkdf2Sync(password,realSalt,180000,32,'sha256').toString('hex'));
  db.prepare('INSERT INTO celebrations_participants(email,password_salt,password_hash) VALUES(?,?,?)').run(active,'client180:'+realSalt,proof);
  db.prepare('INSERT INTO celebrations_participants(email) VALUES(?)').run(pending);
  const env={EDITOR_D1_CHALLENGE_SECRET:'x'.repeat(64),DB:{prepare(sql){return {bind(...args){return {
   first:async()=>db.prepare(sql).get(...args)||null,
   run:async()=>({meta:{changes:db.prepare(sql).run(...args).changes}})
  }}}}}};
  const call=async(action,email,password_proof)=>{
   const response=await handleAuth(new Request('https://ronde-des-archanges-universelle.eu/api/auth',{
    method:'POST',body:JSON.stringify({action,email,password_proof})
   }),env);
   return {status:response.status,body:await response.json()};
  };
  const expected={status:401,body:{ok:false,error:'Identifiants incorrects'}};
  for(const address of [active,pending,unknown]){
   const prep=await call('participant_begin',address);
   assert.equal(prep.status,200);
   assert.deepEqual(Object.keys(prep.body),['ok','salt']);
   assert.match(prep.body.salt,/^[a-f0-9]{64}$/);
   assert.deepEqual(await call('participant_begin',address.toUpperCase()),prep);
   for(let i=0;i<5;i++)assert.deepEqual(await call('participant_login_derived',address,'f'.repeat(64)),expected);
   assert.deepEqual(await call('participant_begin',address),expected);
   for(const action of ['participant_status','participant_register','participant_register_derived','recovery_questions','recover_password','recover_password_derived']){
    assert.deepEqual(await call(action,address),{status:400,body:{ok:false,error:'Contactez votre administrateur pour obtenir un lien personnel.'}});
   }
  }
  db.exec('DELETE FROM celebrations_login_attempts');
  assert.notEqual((await call('participant_begin',pending)).body.salt,
   (await call('participant_begin',unknown)).body.salt);
  const signin=await call('participant_login_derived',active,pbkdf2Sync(password,realSalt,180000,32,'sha256').toString('hex'));
  assert.equal(signin.status,200);
  assert.equal(signin.body.email,active);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM celebrations_participant_sessions').get().n,1);
 }finally{db.close()}
});
