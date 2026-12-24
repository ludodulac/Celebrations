// Invitations explicites et activation manuelle sans prestataire externe.
// Aucun mot de passe, jeton brut ou secret n'est conservé dans D1.
import {authorize,sha256} from './auth-api.mjs';
import {isDirectoryPersonId,normalizeDirectoryEmail} from './app/domain/contact-directory.mjs';

const COOKIE='__Host-celebrations_member';
const HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'private, no-store, max-age=0','x-content-type-options':'nosniff','referrer-policy':'no-referrer','vary':'Cookie, Authorization, Origin','x-robots-tag':'noindex, nofollow, noarchive'};
const reply=(body,status=200,extra={})=>Response.json(body,{status,headers:{...HEADERS,...extra}});
const query=(db,sql,...args)=>db.prepare(sql).bind(...args);
const now=()=>new Date().toISOString();
const linkHours=purpose=>purpose==='activate'?120:24;
const expiresFor=purpose=>new Date(Date.now()+linkHours(purpose)*3600000).toISOString();
const linkResult=(purpose,activationToken,email)=>({
 status:purpose==='activate'?'invited':'active',activationToken,email,validForHours:linkHours(purpose)
});
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
const email=value=>{try{return normalizeDirectoryEmail(value)}catch{return null}};
const tokenOk=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const saltOk=value=>typeof value==='string'&&/^[a-f0-9]{32,128}$/.test(value);
const allowedOrigin=(request,env)=>{
 const origin=new URL(request.url).origin;
 return request.headers.get('origin')===origin &&
  request.headers.get('sec-fetch-site')!=='cross-site' &&
  new URL(request.url).protocol==='https:' &&
  (env.MEMBER_PUBLIC_ORIGIN||origin)===origin;
};
function eligibleBindingSql(purpose){
 if(!['activate','reset'].includes(purpose))throw new TypeError('Invalid token purpose');
 return 'SELECT b.person_id,b.status,p.password_hash,d.email_normalized FROM celebrations_member_invitation_bindings b '+
  'JOIN celebrations_directory_people d ON d.id=b.person_id AND d.email_normalized=b.participant_email '+
  'JOIN celebrations_participants p ON p.email=b.participant_email '+
  'JOIN celebrations_directory_identity_links l ON l.person_id=b.person_id AND l.participant_email=b.participant_email '+
  "JOIN celebrations_directory_identity_claims c ON c.claim_id=l.approved_claim_id AND c.status='approved' "+
  'WHERE b.participant_email=? AND '+(purpose==='activate'?"b.status='invited' AND (p.password_hash IS NULL OR p.password_hash='')":
   "b.status='active' AND p.password_hash IS NOT NULL AND p.password_hash<>''");
}
const activeBinding=(db,e,purpose)=>query(db,eligibleBindingSql(purpose)+' LIMIT 1',e).first();
const cookieValue=request=>{
 const found=(request.headers.get('cookie')||'').split(';').map(x=>x.trim())
  .find(x=>x.startsWith(COOKIE+'='));
 const value=found?.slice(COOKIE.length+1);
 return tokenOk(value)?value:null;
};
const setCookie=(token,maxAge)=>COOKIE+'='+token+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+maxAge;
const deleteCookie=()=>setCookie('',0);
export async function getMemberAccessStatus(db,personId){
 if(!isDirectoryPersonId(personId))throw new TypeError('Invalid member');
 let row;
 try{row=await query(db,`SELECT b.status,b.participant_email AS email,b.updated_at,d.email_normalized AS current_email,
  CASE WHEN p.password_hash IS NOT NULL AND p.password_hash<>'' THEN 1 ELSE 0 END AS activated
  FROM celebrations_member_invitation_bindings b JOIN celebrations_directory_people d ON d.id=b.person_id
  JOIN celebrations_participants p ON p.email=b.participant_email WHERE b.person_id=?`,personId).first();}
 catch(err){if(!/no such table: celebrations_member_invitation_bindings/.test(String(err?.message||'')))throw err;return {status:'not_invited'};}
 if(!row){
  const legacy=await query(db,`SELECT 1 AS found FROM celebrations_directory_people d
   JOIN celebrations_participants p ON p.email=d.email_normalized
   WHERE d.id=? AND p.password_hash IS NOT NULL AND p.password_hash<>''
   AND NOT EXISTS (SELECT 1 FROM celebrations_directory_identity_links l
    WHERE l.person_id=d.id OR l.participant_email=p.email)`,personId).first();
  return {status:legacy?'historical_unlinked':'not_invited'};
 }
 return {status:row.status,updatedAt:row.updated_at,
  ...(row.email!==row.current_email&&row.activated?{previousEmail:row.email,addressChangeRequired:true}:{})};
}
const audit=(db,actor,action,id)=>query(db,
 'INSERT INTO celebrations_directory_admin_audit(id,actor_email,action,target_id) VALUES(?,?,?,?)',
 'audit:'+crypto.randomUUID(),actor,action,id);
export class HistoricalMemberAccountError extends Error {}
export class HistoricalMemberRecoveryConflict extends Error {}
export class InvitationAddressChangeConflict extends Error {}
export class ActivatedAddressChangeConflict extends Error {}
export class MemberRegistrationRequired extends Error {}

// A verified renewal or re-invitation may replace an unused invitation, never move an existing account.
// The audit marker guards the entire D1 transaction, including concurrent edits or renewal.
async function renewAtCorrectedAddress(db,{personId,previousEmail,correctedEmail,expectedEmail,previousStatus,actor}){
 if(expectedEmail!==correctedEmail)throw new InvitationAddressChangeConflict();
 const activationToken=random(),tokenHash=await sha256(activationToken);
 const claimId='claim:'+crypto.randomUUID(),auditId='audit:'+crypto.randomUUID(),reviewedAt=now();
 const marked=(sql,...args)=>query(db,sql.replace('/*verified*/',
  'EXISTS(SELECT 1 FROM celebrations_directory_admin_audit WHERE id=?)'),...args,auditId);
 const results=await db.batch([
  query(db,`INSERT INTO celebrations_directory_admin_audit(id,actor_email,action,target_id)
   SELECT ?,?,'member-invitation-email-corrected',d.id FROM celebrations_directory_people d
   JOIN celebrations_member_invitation_bindings b ON b.person_id=d.id
   JOIN celebrations_participants p ON p.email=b.participant_email
   JOIN celebrations_directory_identity_links l ON l.person_id=d.id AND l.participant_email=p.email
   JOIN celebrations_directory_identity_claims c ON c.claim_id=l.approved_claim_id
    AND c.person_id=d.id AND c.participant_email=p.email AND c.status='approved'
   WHERE d.id=? AND d.email_normalized=? AND p.email=? AND b.status=?
    AND p.password_hash IS NULL AND p.registered_at IS NULL
    AND EXISTS (SELECT 1 FROM celebrations_directory_person_celebrations x WHERE x.person_id=d.id)
    AND NOT EXISTS (SELECT 1 FROM celebrations_participants x WHERE x.email=d.email_normalized COLLATE NOCASE)
    AND NOT EXISTS (SELECT 1 FROM celebrations_participant_sessions x WHERE x.participant_email=p.email)
    AND NOT EXISTS (SELECT 1 FROM celebrations_member_email_tokens x WHERE x.person_id=d.id
      AND (x.participant_email<>p.email OR x.purpose<>'activate' OR x.used_at IS NOT NULL))`,
   auditId,actor,personId,correctedEmail,previousEmail,previousStatus),
  marked(`INSERT INTO celebrations_participants(email) SELECT ? WHERE /*verified*/`,correctedEmail),
  marked(`INSERT INTO celebrations_directory_identity_claims
   (claim_id,participant_email,person_id,status,reviewed_at,reviewed_by,verification_method)
   SELECT ?,?,?,'approved',?,?,'independent_records' WHERE /*verified*/`,
   claimId,correctedEmail,personId,reviewedAt,actor),
  marked(`DELETE FROM celebrations_member_email_tokens WHERE person_id=? AND /*verified*/`,personId),
  marked(`DELETE FROM celebrations_directory_identity_links WHERE person_id=? AND /*verified*/`,personId),
  marked(`INSERT INTO celebrations_directory_identity_links(participant_email,person_id,approved_claim_id)
   SELECT ?,?,? WHERE /*verified*/`,correctedEmail,personId,claimId),
  marked(`UPDATE celebrations_member_invitation_bindings SET participant_email=?,status='invited',reviewed_by=?,updated_at=?
   WHERE person_id=? AND /*verified*/`,correctedEmail,actor,reviewedAt,personId),
  marked(`INSERT INTO celebrations_member_email_tokens(token_hash,participant_email,person_id,purpose,expires_at)
   SELECT ?,?,?,'activate',? WHERE /*verified*/`,tokenHash,correctedEmail,personId,expiresFor('activate'))
 ]);
 if(Number(results?.[0]?.meta?.changes)!==1)throw new InvitationAddressChangeConflict();
 return linkResult('activate',activationToken,correctedEmail);
}
const historicalVerificationMethods=new Set(['in_person','independent_records','video_verified']);
// An activated account is never silently transferred by ordinary re-invitation.
// Explicit independent verification + current fiche and binding versions authorize
// a fresh activation at the corrected address, not a transfer of credentials.
// Retain the former participant and historical claims for audit/FK integrity,
// but remove credentials, sessions and all old personal links.
export async function reconcileActivatedMemberAddress(db,personId,actor,{
 expectedEmail,previousEmail,expectedRevision,expectedStatus,expectedBindingUpdatedAt,verificationMethod
}={}){
 if(!isDirectoryPersonId(personId)||!actor||!expectedEmail||email(expectedEmail)!==expectedEmail||
    !previousEmail||email(previousEmail)!==previousEmail||previousEmail===expectedEmail||
    !Number.isSafeInteger(expectedRevision)||expectedRevision<0||
    !['active','revoked'].includes(expectedStatus)||
    typeof expectedBindingUpdatedAt!=='string'||!Number.isFinite(Date.parse(expectedBindingUpdatedAt))||
    !historicalVerificationMethods.has(verificationMethod))throw new TypeError('Invalid account address reconciliation');
 const assigned=await query(db,'SELECT 1 AS yes FROM celebrations_directory_person_celebrations WHERE person_id=? LIMIT 1',personId).first();
 if(!assigned)throw new MemberRegistrationRequired();
 const activationToken=random(),tokenHash=await sha256(activationToken);
 const claimId='claim:'+crypto.randomUUID(),auditId='audit:'+crypto.randomUUID(),reviewedAt=now();
 const marked=(sql,...args)=>query(db,sql.replace('/*verified*/',
  'EXISTS(SELECT 1 FROM celebrations_directory_admin_audit WHERE id=?)'),...args,auditId);
 const results=await db.batch([
  query(db,`INSERT INTO celebrations_directory_admin_audit(id,actor_email,action,target_id)
   SELECT ?,?,'member-activated-email-reconciled',d.id FROM celebrations_directory_people d
   JOIN celebrations_member_invitation_bindings b ON b.person_id=d.id
   JOIN celebrations_participants p ON p.email=b.participant_email
   JOIN celebrations_directory_identity_links l ON l.person_id=d.id AND l.participant_email=p.email
   JOIN celebrations_directory_identity_claims c ON c.claim_id=l.approved_claim_id
    AND c.person_id=d.id AND c.participant_email=p.email AND c.status='approved'
    AND c.verification_method IN ('in_person','independent_records','video_verified')
    AND c.reviewed_at IS NOT NULL AND LENGTH(TRIM(c.reviewed_by))>0
   WHERE d.id=? AND d.email_normalized=? AND p.email=? AND b.status=? AND b.updated_at=?
    AND COALESCE((SELECT v.revision FROM celebrations_directory_admin_revisions v WHERE v.resource_key=d.id),0)=?
    AND p.password_hash IS NOT NULL AND p.password_hash<>'' AND p.registered_at IS NOT NULL
    AND EXISTS (SELECT 1 FROM celebrations_directory_person_celebrations x WHERE x.person_id=d.id)
    AND NOT EXISTS (SELECT 1 FROM celebrations_directory_people x WHERE x.id<>d.id
      AND x.email_normalized=p.email COLLATE NOCASE)
    AND NOT EXISTS (SELECT 1 FROM celebrations_participants x WHERE x.email=d.email_normalized COLLATE NOCASE)
    AND NOT EXISTS (SELECT 1 FROM celebrations_directory_identity_claims x WHERE x.status='pending'
      AND (x.person_id=d.id OR x.participant_email=p.email COLLATE NOCASE OR x.participant_email=d.email_normalized COLLATE NOCASE))
    AND NOT EXISTS (SELECT 1 FROM celebrations_member_email_tokens x WHERE x.person_id=d.id AND x.participant_email<>p.email)`,
   auditId,actor,personId,expectedEmail,previousEmail,expectedStatus,expectedBindingUpdatedAt,expectedRevision),
  marked(`INSERT INTO celebrations_participants(email) SELECT ? WHERE /*verified*/`,expectedEmail),
  marked(`INSERT INTO celebrations_directory_identity_claims
   (claim_id,participant_email,person_id,status,reviewed_at,reviewed_by,verification_method)
   SELECT ?,?,?,'approved',?,?,? WHERE /*verified*/`,
   claimId,expectedEmail,personId,reviewedAt,actor,verificationMethod),
  marked(`DELETE FROM celebrations_member_email_tokens WHERE person_id=? AND /*verified*/`,personId),
  marked(`DELETE FROM celebrations_participant_sessions WHERE participant_email=? AND /*verified*/`,previousEmail),
  marked(`UPDATE celebrations_participants SET password_salt=NULL,password_hash=NULL,
   question_1=NULL,answer_1_salt=NULL,answer_1_hash=NULL,question_2=NULL,answer_2_salt=NULL,answer_2_hash=NULL,
   recovery_failed_count=0,recovery_locked_until=NULL,updated_at=? WHERE email=? AND /*verified*/`,reviewedAt,previousEmail),
  marked(`DELETE FROM celebrations_directory_identity_links WHERE person_id=? AND /*verified*/`,personId),
  marked(`INSERT INTO celebrations_directory_identity_links(participant_email,person_id,approved_claim_id)
   SELECT ?,?,? WHERE /*verified*/`,expectedEmail,personId,claimId),
  marked(`UPDATE celebrations_member_invitation_bindings SET participant_email=?,status='invited',reviewed_by=?,updated_at=?
   WHERE person_id=? AND /*verified*/`,expectedEmail,actor,reviewedAt,personId),
  marked(`INSERT INTO celebrations_member_email_tokens(token_hash,participant_email,person_id,purpose,expires_at)
   SELECT ?,?,?,'activate',? WHERE /*verified*/`,tokenHash,expectedEmail,personId,expiresFor('activate')),
  marked(`INSERT INTO celebrations_directory_admin_revisions(resource_key,revision,mutation_id)
   SELECT ?,1,? WHERE /*verified*/ ON CONFLICT(resource_key) DO UPDATE SET revision=revision+1,mutation_id=excluded.mutation_id`,personId,crypto.randomUUID())
 ]);
 if(Number(results?.[0]?.meta?.changes)!==1)throw new ActivatedAddressChangeConflict();
 return linkResult('activate',activationToken,expectedEmail);
}
export async function inviteMember(db,env,personId,actor,{send=true,expectedEmail,reactivate=false}={}){
 if(!isDirectoryPersonId(personId)||!actor)throw new TypeError('Invalid invitation');
 const person=await query(db,'SELECT email_normalized AS email FROM celebrations_directory_people WHERE id=?',personId).first();
 if(!person)throw new RangeError('Membre inconnu');
 const assigned=await query(db,'SELECT 1 AS yes FROM celebrations_directory_person_celebrations WHERE person_id=? LIMIT 1',personId).first();
 if(!assigned)throw new MemberRegistrationRequired();
 const e=person.email;
 const participant=await query(db,'SELECT password_hash FROM celebrations_participants WHERE email=?',e).first();
 const linked=await query(db,'SELECT person_id,participant_email FROM celebrations_directory_identity_links WHERE participant_email=? OR person_id=? LIMIT 1',e,personId).first();
 const binding=await query(db,'SELECT status,participant_email FROM celebrations_member_invitation_bindings WHERE person_id=?',personId).first();
 if((binding?.status==='revoked')!==reactivate||reactivate&&(!send||expectedEmail!==e))throw new InvitationAddressChangeConflict();
 if(binding&&binding.participant_email!==e){
  if(!['invited','revoked'].includes(binding.status)||!send)throw new InvitationAddressChangeConflict();
  return renewAtCorrectedAddress(db,{personId,previousEmail:binding.participant_email,
   correctedEmail:e,expectedEmail,previousStatus:binding.status,actor});
 }
 // A pending invitation can be activated only through its administrator-issued one-time token.
 if(binding?.status==='invited'&&participant?.password_hash)
  throw new RangeError('Invitation à vérifier : un mot de passe existe déjà sans activation');
 // Never silently attach an EXISTING password-protected historical account.
 if(participant?.password_hash&&!linked)throw new HistoricalMemberAccountError('Compte historique déjà protégé par un mot de passe');
 if(linked&&(linked.person_id!==personId||linked.participant_email!==e))throw new RangeError('Compte déjà associé à une autre identité : vérification indépendante nécessaire');
 const claimId='claim:'+crypto.randomUUID();
 const changes=[
  ...(participant?[]:[query(db,'INSERT INTO celebrations_participants(email) VALUES(?)',e)]),
  ...(linked?[]:[
   query(db,'INSERT INTO celebrations_directory_identity_claims '+
    '(claim_id,participant_email,person_id,status,reviewed_at,reviewed_by,verification_method) VALUES(?,?,?,\'approved\',?,?,\'independent_records\')',
    claimId,e,personId,now(),actor),
   query(db,'INSERT INTO celebrations_directory_identity_links(participant_email,person_id,approved_claim_id) VALUES(?,?,?)',e,personId,claimId)
  ]),
  query(db,'INSERT INTO celebrations_member_invitation_bindings(person_id,participant_email,status,reviewed_by) '+
   'VALUES(?,?,?,?) ON CONFLICT(person_id) DO UPDATE SET status=excluded.status,reviewed_by=excluded.reviewed_by,updated_at=strftime(\'%Y-%m-%dT%H:%M:%fZ\',\'now\')',
   personId,e,participant?.password_hash?'active':'invited',actor),
  audit(db,actor,'member-invited',personId)
 ];
 await db.batch(changes);
 if(!send)return {status:participant?.password_hash?'active':'invited',mail:'not_requested'};
 if(participant?.password_hash)return {status:'active',mail:'not_required'};
 const activationToken=await issueManualToken(db,e,'activate');
 if(!activationToken)throw new RangeError('Activation indisponible');
 return linkResult('activate',activationToken,e);
}
// A deliberate, independently verified administrative recovery only. Never
// generate an activation for an existing password or replace a competing link.
export async function restoreHistoricalMember(db,personId,actor,{expectedEmail,verificationMethod}={}){
 if(!isDirectoryPersonId(personId)||!actor||!expectedEmail||email(expectedEmail)!==expectedEmail||
    !historicalVerificationMethods.has(verificationMethod))throw new TypeError('Invalid historical recovery');
 const claimId='claim:'+crypto.randomUUID(),reviewedAt=now();
 const activationToken=random(),tokenHash=await sha256(activationToken);
 const expiresAt=expiresFor('reset');
 const created=await db.batch([
  query(db,`INSERT INTO celebrations_directory_identity_claims
   (claim_id,participant_email,person_id,status,reviewed_at,reviewed_by,verification_method)
   SELECT ?,p.email,d.id,'approved',?,?,? FROM celebrations_directory_people d
   JOIN celebrations_participants p ON p.email=d.email_normalized
   WHERE d.id=? AND d.email_normalized=? AND p.password_hash IS NOT NULL AND p.password_hash<>''
   AND EXISTS (SELECT 1 FROM celebrations_directory_person_celebrations x WHERE x.person_id=d.id)
   AND NOT EXISTS (SELECT 1 FROM celebrations_directory_identity_links l
    WHERE l.person_id=d.id OR l.participant_email=p.email)
   AND NOT EXISTS (SELECT 1 FROM celebrations_member_invitation_bindings b
    WHERE b.person_id=d.id OR b.participant_email=p.email)
   AND NOT EXISTS (SELECT 1 FROM celebrations_directory_identity_claims c
    WHERE c.status='pending' AND (c.person_id=d.id OR c.participant_email=p.email))`,
   claimId,reviewedAt,actor,verificationMethod,personId,expectedEmail),
  query(db,`INSERT INTO celebrations_directory_identity_links(participant_email,person_id,approved_claim_id)
   SELECT participant_email,person_id,claim_id FROM celebrations_directory_identity_claims WHERE claim_id=?`,claimId),
  query(db,`INSERT INTO celebrations_member_invitation_bindings(person_id,participant_email,status,reviewed_by)
   SELECT person_id,participant_email,'active',? FROM celebrations_directory_identity_links WHERE approved_claim_id=?`,actor,claimId),
  query(db,`INSERT INTO celebrations_member_email_tokens(token_hash,participant_email,person_id,purpose,expires_at)
   SELECT ?,participant_email,person_id,'reset',? FROM celebrations_directory_identity_links WHERE approved_claim_id=?`,
   tokenHash,expiresAt,claimId),
  query(db,`INSERT INTO celebrations_directory_admin_audit(id,actor_email,action,target_id)
   SELECT ?,?,'historical-member-restored',person_id FROM celebrations_directory_identity_links WHERE approved_claim_id=?`,
   'audit:'+crypto.randomUUID(),actor,claimId)
 ]);
 if(Number(created?.[0]?.meta?.changes)!==1)throw new HistoricalMemberRecoveryConflict('Historical recovery state changed');
 return linkResult('reset',activationToken,expectedEmail);
}
export async function resetMemberPassword(db,personId,actor){
 if(!isDirectoryPersonId(personId)||!actor)throw new TypeError('Invalid reset');
 const row=await query(db,`SELECT b.participant_email,d.email_normalized FROM celebrations_member_invitation_bindings b
  JOIN celebrations_directory_people d ON d.id=b.person_id WHERE b.person_id=? AND b.status='active'`,personId).first();
 if(!row)throw new RangeError('Compte actif introuvable');
 if(row.participant_email!==row.email_normalized)throw new ActivatedAddressChangeConflict();
 const activationToken=await issueManualToken(db,row.participant_email,'reset');
 if(!activationToken)throw new RangeError('Réinitialisation indisponible');
 await audit(db,actor,'member-reset-issued',personId).run();
 return linkResult('reset',activationToken,row.participant_email);
}
export async function revokeMember(db,personId,actor){
 if(!isDirectoryPersonId(personId)||!actor)throw new TypeError('Invalid revocation');
 const row=await query(db,'SELECT participant_email FROM celebrations_member_invitation_bindings WHERE person_id=?',personId).first();
 if(!row)throw new RangeError('Accès inexistant');
 await db.batch([
  query(db,'UPDATE celebrations_member_invitation_bindings SET status=\'revoked\',updated_at=? WHERE person_id=?',now(),personId),
  query(db,'DELETE FROM celebrations_participant_sessions WHERE participant_email=?',row.participant_email),
  query(db,'DELETE FROM celebrations_member_email_tokens WHERE person_id=?',personId),
  audit(db,actor,'member-revoked',personId)
 ]);
 return {status:'revoked'};
}
async function issueManualToken(db,e,purpose){
 const person=await activeBinding(db,e,purpose);
 if(!person)return null;
 const raw=random(),hash=await sha256(raw);
 // Recheck identity in the write transaction: an address correction or
 // revocation between the read and issuance must not resurrect an old token.
 const guard='EXISTS('+eligibleBindingSql(purpose)+' AND b.person_id=?)';
 const results=await db.batch([
  query(db,'DELETE FROM celebrations_member_email_tokens WHERE participant_email=? AND purpose=? AND person_id=? AND '+guard,
   e,purpose,person.person_id,e,person.person_id),
  query(db,'INSERT INTO celebrations_member_email_tokens(token_hash,participant_email,person_id,purpose,expires_at) SELECT ?,?,?,?,? WHERE '+guard,
   hash,e,person.person_id,purpose,expiresFor(purpose),e,person.person_id)
 ]);
 return Number(results?.[1]?.meta?.changes)===1?raw:null;
}
async function applyPassword(db,b,purpose){
 const e=email(b.email),proof=b.password_proof,salt=b.password_salt,raw=b.token;
 if(!e||!tokenOk(raw)||!tokenOk(proof)||!saltOk(salt))return false;
 const questions=new Set(['first_school','memorable_teacher','childhood_book','childhood_game','memorable_trip_city','dream_destination','fictional_character','favorite_childhood_dish']);
 if(purpose==='activate'&&(!questions.has(b.question_1)||!tokenOk(b.answer_1_proof)||!saltOk(b.answer_1_salt)))return false;
 const hash=await sha256(raw);
 const matching=await query(db,'SELECT t.person_id FROM celebrations_member_email_tokens t '+
  'JOIN celebrations_member_invitation_bindings b ON b.person_id=t.person_id AND b.participant_email=t.participant_email '+
  'WHERE t.token_hash=? AND t.participant_email=? AND t.purpose=? AND t.used_at IS NULL AND t.expires_at>? '+
  'AND b.status=? LIMIT 1',hash,e,purpose,now(),purpose==='activate'?'invited':'active').first();
 if(!matching||!await activeBinding(db,e,purpose))return false;
 // Consumption is a conditional atomic single-row write, protecting against replay.
 const claimed=await query(db,'UPDATE celebrations_member_email_tokens SET used_at=? WHERE token_hash=? AND used_at IS NULL AND expires_at>?',now(),hash,now()).run();
 if(Number(claimed?.meta?.changes)!==1)return false;
 const passwordHash=await sha256(proof);
 const updated=purpose==='activate'
  ?await query(db,'UPDATE celebrations_participants SET password_salt=?,password_hash=?,question_1=?,answer_1_salt=?,answer_1_hash=?,question_2=NULL,answer_2_salt=NULL,answer_2_hash=NULL,registered_at=?,updated_at=? WHERE email=? AND password_hash IS NULL',
   'client180:'+salt,passwordHash,b.question_1,b.answer_1_salt,await sha256(b.answer_1_proof),now(),now(),e).run()
  :await query(db,'UPDATE celebrations_participants SET password_salt=?,password_hash=?,updated_at=? WHERE email=? AND password_hash IS NOT NULL',
   'client180:'+salt,passwordHash,now(),e).run();
 if(Number(updated?.meta?.changes)!==1)return false;
 await db.batch([
  ...(purpose==='activate'?[query(db,'UPDATE celebrations_member_invitation_bindings SET status=\'active\',updated_at=? WHERE person_id=? AND status=\'invited\'',now(),matching.person_id)]:[]),
  query(db,'DELETE FROM celebrations_participant_sessions WHERE participant_email=?',e)
 ]);
 return true;
}
async function sessionStatus(request,env){
 const raw=cookieValue(request);
 if(!raw)return null;
 const row=await query(env.DB,'SELECT participant_email AS email,expires_at FROM celebrations_participant_sessions WHERE token_hash=? AND expires_at>?',await sha256(raw),now()).first();
 if(!row)return null;
 const hostname=new URL(request.url).hostname;
 if(['ronde-des-archanges-universelle.eu','www.ronde-des-archanges-universelle.eu'].includes(hostname)&&
    /^m021-[0-9a-f]{32}@test[.]invalid$/.test(row.email))return null;
 return row;
}
export async function handleMemberAccount(request,env){
 if(request.method!=='POST')return reply({ok:false,error:'Méthode interdite'},405);
 if(!env?.DB||typeof env.DB.batch!=='function')return reply({ok:false,error:'Service indisponible'},503);
 if(!allowedOrigin(request,env))return reply({ok:false,error:'Origine refusée'},403);
 let b;
 try{
  const body=await request.text();
  if(body.length>4096)throw Error('size');
  b=JSON.parse(body);
  if(!b||Array.isArray(b)||typeof b!=='object')throw Error('shape');
 }catch{return reply({ok:false,error:'Requête invalide'},400)}
 const action=b.action;
 const official=['ronde-des-archanges-universelle.eu','www.ronde-des-archanges-universelle.eu']
  .includes(new URL(request.url).hostname);
 if(official&&/^m021-[0-9a-f]{32}@test[.]invalid$/.test(String(b.email||'').toLowerCase()))
  return reply({ok:false,error:'Compte indisponible'},403);
 try{
  if(action==='session'){
   const s=await sessionStatus(request,env);
   return s?reply({ok:true,email:s.email,expires_at:s.expires_at}):reply({ok:false,error:'Session expirée'},401);
  }
  if(action==='adopt_session'){
   if(!tokenOk(b.participant_token))return reply({ok:false,error:'Session invalide'},401);
   const r=new Request(request.url,{headers:{authorization:'Bearer '+b.participant_token}});
   const e=await authorize(r,env,false);
   if(!e)return reply({ok:false,error:'Session expirée'},401);
   const row=await query(env.DB,'SELECT expires_at FROM celebrations_participant_sessions WHERE token_hash=?',await sha256(b.participant_token)).first();
   const seconds=Math.min(30*86400,Math.floor((Date.parse(row?.expires_at||'')-Date.now())/1000));
   if(seconds<=0)return reply({ok:false,error:'Session expirée'},401);
   return reply({ok:true,expires_at:row.expires_at},200,{'set-cookie':setCookie(b.participant_token,seconds)});
  }
  if(action==='logout'){
   const raw=cookieValue(request);
   if(raw)await query(env.DB,'DELETE FROM celebrations_participant_sessions WHERE token_hash=?',await sha256(raw)).run();
   return reply({ok:true},200,{'set-cookie':deleteCookie()});
  }
  if(action==='request_activation'||action==='request_reset'){
   return reply({ok:false,error:'Contactez votre administrateur pour obtenir un lien personnel.'},400);
  }
  if(action==='finish_activation'||action==='finish_reset'){
   const done=await applyPassword(env.DB,b,action==='finish_activation'?'activate':'reset');
   return done?reply({ok:true}):reply({ok:false,error:'Lien invalide, expiré ou déjà utilisé'},400);
  }
  return reply({ok:false,error:'Action inconnue'},400);
 }catch{
  return reply({ok:false,error:'Service momentanément indisponible'},503);
 }
}
