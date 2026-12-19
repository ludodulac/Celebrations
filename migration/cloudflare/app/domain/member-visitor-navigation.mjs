import {createCelebrationPageLinks} from './celebration-page-links.mjs';
// M018-B — visitor display projection of an ALREADY server-authorized list.
// No client-side entitlement inference: the canonical /api/participant/space-pages
// and /api/participant/space-page endpoints remain the only access gates.
// Preserve the selected language; never substitute another category or version.
export function projectAuthorizedMemberPages(response,languageId){
 if(!response||!Array.isArray(response.pages))throw new TypeError('Liste invalide');
 const seen=new Set(),menu=[];
 const {canonicalPrivateId}=createCelebrationPageLinks();
 for(const page of response.pages){
  if(!page||typeof page.id!=='string'||!canonicalPrivateId(page.id,page.celebrationId)||
     typeof page.name!=='string'||typeof page.celebrationId!=='string'||
     !page.celebrationId||(page.languageId!==languageId&&!(page.languageId==='fr'&&page.requestedLanguageId===languageId&&page.usedFallback===true))||seen.has(page.id))continue;
  seen.add(page.id);
  // Copy only fields required for labels and navigation, never returned ACLs,
  // draft translations, media paths or credentials.
  const item={id:page.id,name:page.name,celebrationId:page.celebrationId,
   languageId:page.languageId,requestedLanguageId:page.requestedLanguageId,usedFallback:page.usedFallback===true};
  for(const field of ['celebrationLabel','spaceName','spaceId'])
   if(typeof page[field]==='string')item[field]=page[field];
  menu.push(item);
 }
 return menu;
}

// Public inputs already come from the published snapshot. Private inputs may
// ONLY come from projectAuthorizedMemberPages, never from editor or draft data.
export function celebrationStageNavigation(publicPages,authorizedPages,celebrationId,explicitOrder){
 const result=publicPages.filter(p=>p.group==='celebration').map(p=>({...p,isMemberPage:false}));
 const seen=new Set(result.map(p=>p.id));
 const stages=['accueil-celebration','preparation','programme','mercredi','jeudi','vendredi','samedi','dimanche','apres-celebration'];
 const rank=page=>stages.findIndex(id=>page.id===id+'-'+celebrationId);
 for(const page of authorizedPages){
  if(page.celebrationId!==celebrationId||seen.has(page.id))continue;
  const order=rank(page),next=order<0?-1:result.findIndex(p=>rank(p)>order);
  const entry={...page,isMemberPage:true};
  if(next<0)result.push(entry);else result.splice(next,0,entry);
  seen.add(page.id);
 }
 if(Array.isArray(explicitOrder)){
  const rank=new Map(explicitOrder.map((id,i)=>[id,i]));
  result.sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity));
 }
 return result;
}
