// M009-B — route-ready ADMIN ONLY adapter for the ONE existing M007-B UI.
// Deliberately not imported by production/staging Worker entrypoints.
// Never trust role/type/person assertions from a browser for authorization.
import {authorize} from '../../auth-api.mjs';
import {m021DemoAllowed,m021DemoList,m021DemoCreate,m021DemoDelete} from './m021-demo-members.mjs';
import {getMemberAccessStatus,inviteMember,revokeMember,resetMemberPassword,restoreHistoricalMember,reconcileActivatedMemberAddress,
  HistoricalMemberAccountError,HistoricalMemberRecoveryConflict,InvitationAddressChangeConflict,ActivatedAddressChangeConflict,MemberRegistrationRequired} from '../../member-account-api.mjs';
import {createContactDirectoryD1,toD1CelebrationId}
  from '../persistence/contact-directory-d1.mjs';
import {isDirectoryPersonId} from '../domain/contact-directory.mjs';
import {commitAuditedDirectoryAdmin,DirectoryConflictError,DirectoryDuplicateEmailError,DirectoryDeletionIdentityConflict}
  from './member-directory-admin-transaction.mjs';
import {
  listPendingIdentityClaims,reviewIdentityClaim,unlinkIdentity,
  submitVerifiedIdentityClaim
} from '../security/member-identity-links.mjs';

const query = (db,sql,...args) => db.prepare(sql).bind(...args);
const safe = response => {
  const headers=new Headers({'content-type':'application/json; charset=utf-8',
    'cache-control':'private, no-store, max-age=0',
    'vary':'Authorization, Cookie',
    'x-content-type-options':'nosniff',
    'x-robots-tag':'noindex, nofollow, noarchive'});
  return new Response(JSON.stringify(response.body),{status:response.status,headers});
};
const ok = body => safe({status:200,body:{ok:true,...body}});
const error = (status,message) => safe({status,body:{ok:false,error:message}});
const invalidId = id => {
  if(!isDirectoryPersonId(id)) throw new TypeError('Invalid permanent person ID');
  return id;
};
const own = (o,key) => Object.prototype.hasOwnProperty.call(o,key);

// Keyset pagination keeps every contact reachable without offset scans or
// a misleading first-100 cutoff. Search checks email and names, not identity.
async function snapshot(db,directory,url) {
  const params=url.searchParams;
  const search=(params.get('search')||'').trim().toLowerCase();
  const cursor=params.get('cursor')||'';
  const limitRaw=params.get('limit')||'50';
  const sort=params.get('sort')==='name'?'name':'email';
  if(search.length>120||cursor.length>(sort==='name'?512:254)||
      !/^(?:[1-9][0-9]?|100)$/.test(limitRaw))
    throw new TypeError('Invalid directory pagination');
  const limit=Number(limitRaw);
  const celebration=params.get('celebrationId')||'';
  const category=params.get('typeId')||'';
  if(celebration)toD1CelebrationId(celebration);
  if(category&&!/^member-type:[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(category))throw new TypeError('Invalid category');
  let nameCursor=['','',''];
  if(sort==='name'&&cursor){
    try{
      const parsed=JSON.parse(cursor);
      if(!Array.isArray(parsed)||parsed.length!==3||parsed.some(v=>typeof v!=='string'||v.length>150))
        throw Error('cursor');
      nameCursor=parsed;
    }catch{throw new TypeError('Invalid name cursor');}
  }
  const family="lower(COALESCE(p.family_name,''))";
  const given="lower(COALESCE(p.given_name,''))";
  const nameWhere=`(?='' OR ${family}>? OR (${family}=? AND ${given}>?) OR
    (${family}=? AND ${given}=? AND p.email_normalized>? COLLATE NOCASE))`;
  const rows=await query(db,
    `SELECT p.id,p.email_normalized AS emailNormalized,
     COALESCE(NULLIF(p.display_name,''),
       NULLIF(trim(COALESCE(p.given_name,'')||' '||
         COALESCE(p.family_name,'')),''),p.email_normalized) AS name,
     COALESCE(v.revision,0) AS revision,
     lower(COALESCE(p.family_name,'')) AS sortFamily,
     lower(COALESCE(p.given_name,'')) AS sortGiven
     FROM celebrations_directory_people p
     LEFT JOIN celebrations_directory_admin_revisions v ON v.resource_key=p.id
     WHERE ${sort==='name'?nameWhere:'p.email_normalized > ? COLLATE NOCASE'} AND
       (?='' OR instr(p.email_normalized,?)>0 OR
       instr(lower(COALESCE(p.display_name,'')||' '||
         COALESCE(p.given_name,'')||' '||COALESCE(p.family_name,'')),?)>0)
     AND (?='' OR EXISTS(SELECT 1 FROM celebrations_directory_person_celebrations c WHERE c.person_id=p.id AND c.celebration_id=?))
     AND (?='' OR EXISTS(SELECT 1 FROM celebrations_directory_person_types t WHERE t.person_id=p.id AND t.type_id=?))
     ORDER BY ${sort==='name'?`${family},${given},p.email_normalized COLLATE NOCASE`:'p.email_normalized COLLATE NOCASE,p.id'} LIMIT ?`,
    ...(sort==='name'?[cursor,nameCursor[0],nameCursor[0],nameCursor[1],nameCursor[0],nameCursor[1],nameCursor[2]]:[cursor]),
    search,search,search,celebration,celebration,category,category,limit+1).all();
  if(!Array.isArray(rows?.results)) throw new Error('Invalid people list');
  const hasMorePeople=rows.results.length>limit;
  const members=rows.results.slice(0,limit);
  let memberships=[];
  if(members.length) {
    const placeholders=members.map(()=>'?').join(',');
    const found=await query(db,`SELECT person_id AS memberId,type_id AS typeId
      FROM celebrations_directory_person_types WHERE person_id IN (${placeholders})
      ORDER BY person_id,type_id`,...members.map(p=>p.id)).all();
    if(!Array.isArray(found?.results))throw new Error('Invalid memberships');
    memberships=found.results;
  }
  const typeRows=await query(db,`SELECT t.id,COALESCE(v.revision,0) AS revision
    FROM celebrations_directory_member_types t
    LEFT JOIN celebrations_directory_admin_revisions v
      ON v.resource_key=t.id`).all();
  if(!Array.isArray(typeRows?.results))throw new Error('Invalid type revisions');
  const revisions=new Map(typeRows.results.map(r=>[r.id,r.revision]));
  return {types:(await directory.getMemberTypes()).map(t=>({
      ...t,revision:revisions.get(t.id)??0})),
    members,memberships,pages:[],spaces:[],enrollments:[],
    hasMorePeople,nextCursor:hasMorePeople?(sort==='name'
      ?JSON.stringify([members.at(-1).sortFamily,members.at(-1).sortGiven,members.at(-1).emailNormalized])
      :members.at(-1).emailNormalized):null,
    search,cursor,limit,sort,pagePolicyWritesEnabled:false};
}

async function personDetail(db,directory,personId) {
  const id=invalidId(personId),person=await directory.getPerson(id);
  if(!person)throw new RangeError('Unknown person');
  const [types,celebrations,enrollments,revisionRow]=await Promise.all([
    directory.getPersonMemberTypes(id),
    directory.getPersonCelebrations(id),
    directory.getPrivateEnrollments(id),
    query(db,`SELECT revision FROM celebrations_directory_admin_revisions
      WHERE resource_key=?`,id).first()
  ]);
  return {person:{...person,revision:revisionRow?.revision??0},
    access:await getMemberAccessStatus(db,id),types,
    celebrations:celebrations.map(link=>({
      ...link,celebrationId:String(toD1CelebrationId(link.celebrationId))
    })),enrollments:enrollments.map(link=>({
      ...link,celebrationId:String(toD1CelebrationId(link.celebrationId))
    }))};
}
async function edit(directory,db,env,actor,b,{resolveCanonicalSpace}={}) {
  if(!b || typeof b!=='object'||Array.isArray(b)||
      typeof b.action!=='string')throw new TypeError('Invalid operation');
  if(b.action==='invite_member') {
    // A verified administrator deliberately chooses ONE permanent person.
    // Identity must never be inferred from a matching email address.
    if(b.verified!==true)throw new TypeError('Explicit administrative verification required');
    return {result:await inviteMember(db,env,invalidId(b.personId),actor,
      {send:b.send!==false,expectedEmail:b.expectedEmail,reactivate:b.reactivate===true}),audited:true};
  }
  if(b.action==='restore_historical_member') {
    if(b.verified!==true)throw new TypeError('Explicit administrative verification required');
    return {result:await restoreHistoricalMember(db,invalidId(b.personId),actor,{
      expectedEmail:b.expectedEmail,verificationMethod:b.verificationMethod}),audited:true};
  }
  if(b.action==='reconcile_activated_email') {
    if(b.verified!==true)throw new TypeError('Explicit administrative verification required');
    return {result:await reconcileActivatedMemberAddress(db,invalidId(b.personId),actor,{
      expectedEmail:b.expectedEmail,previousEmail:b.previousEmail,expectedRevision:b.expectedRevision,
      expectedStatus:b.expectedStatus,expectedBindingUpdatedAt:b.expectedBindingUpdatedAt,
      verificationMethod:b.verificationMethod}),audited:true};
  }
  if(b.action==='reset_member_password') {
    if(b.verified!==true)throw new TypeError('Explicit administrative verification required');
    return {result:await resetMemberPassword(db,invalidId(b.personId),actor),audited:true};
  }
  if(b.action==='revoke_member') {
    return {result:await revokeMember(db,invalidId(b.personId),actor),audited:true};
  }
  if(b.action==='review_claim') {
    if(b.approve!==true&&b.approve!==false)throw new TypeError('Invalid review');
    return {result:await reviewIdentityClaim(db,{
      id:b.claimId,approve:b.approve,actorEmail:actor,
      verificationMethod:b.verificationMethod}),audited:true};
  }
  if(b.action==='unlink_identity') {
    const personId=invalidId(b.personId);
    return {result:await unlinkIdentity(db,{personId,actorEmail:actor}),
      audited:true};
  }
  return commitAuditedDirectoryAdmin(db,directory,actor,b,{resolveCanonicalSpace});
}

function sameOrigin(request) {
  const origin=request.headers.get('origin');
  return !origin || origin===new URL(request.url).origin;
}
async function readBody(request) {
  const type=request.headers.get('content-type')||'';
  if(!/^application\/json(?:\s*;|$)/i.test(type))
    throw new TypeError('JSON required');
  const body=await request.text();
  if(body.length>16384) throw new TypeError('Request exceeds allowed size');
  return JSON.parse(body);
}

export async function handleMemberDirectoryAdmin(request,env,{
  resolveCanonicalSpace
}={}) {
  if(!env?.DB || typeof env.DB.prepare!=='function' ||
     typeof env.DB.batch!=='function') return error(503,'Service indisponible');
  if(!['GET','POST'].includes(request.method)) return error(405,'Méthode interdite');
  // Existing ADMIN session only; a participant Bearer NEVER grants admin access.
  let actor;
  try { actor=await authorize(request,env,true); }
  catch { return error(503,'Service indisponible'); }
  if(!actor) return error(401,'Administrateur requis');
  if(request.method==='POST' && !sameOrigin(request))
    return error(403,'Origine refusée');
  try {
    const directory=createContactDirectoryD1(env.DB,{resolveCanonicalSpace});
    if(request.method==='GET') {
      const url=new URL(request.url);
      const action=url.searchParams.get('action')||'snapshot';
      if(action==='m021_demo_list') return m021DemoAllowed(request,env)?ok({data:await m021DemoList(env.DB)}):error(404,'Introuvable');
      if(action==='snapshot') return ok({data:await snapshot(env.DB,directory,url)});
      if(action==='person_detail') return ok({data:await personDetail(env.DB,directory,
        url.searchParams.get('personId'))});
      if(action==='pending_claims') return ok({data:await listPendingIdentityClaims(env.DB)});
      return error(400,'Opération inconnue');
    }
    const command=await readBody(request);
    if(['m021_demo_create','m021_demo_delete'].includes(command?.action)){
      if(!m021DemoAllowed(request,env))return error(404,'Introuvable');
      const item=command.action==='m021_demo_create'?
        await m021DemoCreate(env.DB,env,directory,actor,command):
        await m021DemoDelete(env.DB,actor,command.personId);
      return ok({result:item,audited:true});
    }
    const updated=await edit(directory,env.DB,env,actor,command,{resolveCanonicalSpace});
    return ok(updated);
  } catch(e) {
    if(e instanceof SyntaxError || e instanceof TypeError)
      return error(400,'Requête invalide');
    if(e instanceof HistoricalMemberAccountError) return error(409,
      'Cette adresse est déjà utilisée par un ancien compte membre. Aucun lien d’activation n’a été créé. Rouvrez la fiche pour vérifier si cet ancien compte peut être récupéré.');
    if(e instanceof HistoricalMemberRecoveryConflict) return error(409,
      'Cet ancien compte ne peut pas être récupéré depuis cette fiche. Vérifiez l’adresse, l’inscription et les éventuelles demandes de rapprochement.');
    if(e instanceof InvitationAddressChangeConflict) return error(409,
      'Impossible de renouveler vers cette adresse. Rouvrez la fiche et vérifiez que l’invitation n’a pas déjà été activée et que la nouvelle adresse ne correspond pas à un autre compte.');
    if(e instanceof MemberRegistrationRequired) return error(409,
      'Ajoutez d’abord une inscription à une célébration dans cette fiche.');
    if(e instanceof ActivatedAddressChangeConflict) return error(409,
      'La correction d’adresse n’est pas possible avec ces données. Rouvrez la fiche et vérifiez les deux adresses, les inscriptions et l’absence d’un autre compte.');
    if(e instanceof RangeError) return error(404,'Élément inexistant');
    if(e instanceof DirectoryDeletionIdentityConflict) return error(409,
      'Suppression bloquée : cette fiche et son compte de connexion ne correspondent pas avec certitude. Vérifiez le rattachement de l’ancien compte avant de réessayer.');
    if(e instanceof DirectoryDuplicateEmailError)return error(409,'Cet e-mail existe déjà. Recherchez ce membre pour modifier sa fiche.');
    if(e instanceof DirectoryConflictError) return error(409,'Conflit de version : rechargez les données.');
    // No SQL details, personal data, grant names, or stack in HTTP response.
    return error(409,'Opération refusée ou données momentanément indisponibles');
  }
}

// Separate participant-only claim handler, likewise NOT enabled on any Worker.
// It can create a PENDING claim, never approve a link or assign membership.
export async function handleMemberIdentityClaim(request,env) {
  if(request.method!=='POST') return error(405,'Méthode interdite');
  if(!env?.DB || !sameOrigin(request)) return error(403,'Requête refusée');
  try {
    const command=await readBody(request);
    if(!command || !own(command,'personId'))
      throw new TypeError('Missing person');
    const result=await submitVerifiedIdentityClaim(request,env,command.personId);
    return ok(result);
  } catch {
    return error(403,'Demande non acceptée');
  }
}
