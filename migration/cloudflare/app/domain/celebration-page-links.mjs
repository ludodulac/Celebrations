// Canonical, same-origin page navigation. A URL is never authorization.
export function createCelebrationPageLinks(){
 const stages=['accueil-celebration','preparation','programme','mercredi','jeudi','vendredi','samedi','dimanche','apres-celebration'];
 const validCelebration=id=>/^[1-9][0-9]{0,7}$/.test(String(id));
 const uuid='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
 const privateId=new RegExp('^page:'+uuid+'$');
 const customId=new RegExp('^extra-'+uuid+'-([1-9][0-9]{0,7})$');
 const canonicalPrivateId=(pageId,celebrationId)=>validCelebration(celebrationId)&&
  (privateId.test(pageId)||customId.exec(pageId)?.[1]===String(celebrationId)||stages.some(slug=>pageId===slug+'-'+celebrationId));
 function publicHref(page,celebrationId){
  if(typeof page?.id!=='string')return '';
  const query=new URLSearchParams();
  if(page.group==='page'){
   if(page.id!=='neutral-accueil-general'&&!new RegExp('^neutral-'+uuid+'$').test(page.id))return '';
   query.set('page',page.id);
  }else{
   if(page.group!=='celebration'||!validCelebration(celebrationId))return '';
   const suffix='-'+celebrationId;
   const slug=page.id.endsWith(suffix)?page.id.slice(0,-suffix.length):page.id;
   if(!stages.includes(slug)&&!new RegExp('^extra-'+uuid+'$').test(slug)&&!privateId.test(slug))return '';
   query.set('celebration',celebrationId);
   query.set('page',slug);
  }
  return '/?'+query.toString();
 }
 function memberHref(pageId,celebrationId){
  if(!canonicalPrivateId(pageId,celebrationId))return '';
  return '/?'+new URLSearchParams({page:'member-area',destination:pageId,forCelebration:String(celebrationId)});
 }
 function memberDestination(value){
  if(typeof value!=='string'||!value.startsWith('/?')||value.length>240)return null;
  const query=new URLSearchParams(value.slice(2));
  if(query.get('page')!=='member-area'||
   [...query.keys()].some(k=>!['page','destination','forCelebration','lang'].includes(k)||query.getAll(k).length!==1))return null;
  const id=query.get('destination'),celebrationId=query.get('forCelebration');
  return id&&celebrationId&&canonicalPrivateId(id,celebrationId)?{id,celebrationId}:null;
 }
 // A shareable pointer hides raw page IDs. It grants no access: the visitor
 // resolves it only against the pages the server already authorized.
 const digestExpression=/^[0-9a-f]{64}$/;
 async function targetDigest(pageId,celebrationId){
  const source=new TextEncoder().encode('celebration-page:v1:'+celebrationId+':'+pageId);
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',source));
  return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 }
 async function protectedHref(pageId,celebrationId){
  if(!canonicalPrivateId(pageId,celebrationId))return '';
  return '/?'+new URLSearchParams({page:'member-area',target:await targetDigest(pageId,celebrationId),forCelebration:String(celebrationId)});
 }
 function protectedDestination(value){
  if(typeof value!=='string'||!value.startsWith('/?')||value.length>240)return null;
  const query=new URLSearchParams(value.slice(2)),target=query.get('target'),celebrationId=query.get('forCelebration');
  if(query.get('page')!=='member-area'||!digestExpression.test(target??'')||!validCelebration(celebrationId)||
   [...query.keys()].some(k=>!['page','target','forCelebration','lang'].includes(k)||query.getAll(k).length!==1))return null;
  return {target,celebrationId};
 }
 async function resolveAuthorizedTarget(destination,pages){
  if(!destination)return null;
  const {id,target,celebrationId}=destination;
  const candidates=pages.filter(p=>p.celebrationId===celebrationId&&canonicalPrivateId(p.id,celebrationId));
  if(id)return candidates.find(p=>p.id===id)||null;
  if(!digestExpression.test(target??''))return null;
  const hashes=await Promise.all(candidates.map(p=>targetDigest(p.id,celebrationId)));
  return candidates[hashes.indexOf(target)]||null;
 }
 return {publicHref,memberHref,memberDestination,protectedHref,protectedDestination,resolveAuthorizedTarget,canonicalPrivateId};
}
