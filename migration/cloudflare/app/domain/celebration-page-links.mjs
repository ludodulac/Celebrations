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
 return {publicHref,memberHref,memberDestination,canonicalPrivateId};
}
