import {prepareEnrollmentMoves} from './enrollment-migration-moves.mjs';
import {missingCelebrationPages,celebrationStageOf} from './celebration-standard-pages.mjs';

// Offline, side-effect-free. A complete membership export attests the
// *current* audience; normal future enrollees follow the new page policy.
export function planEnrollmentMigration(snapshot,{celebrations=[],completeMembershipExport=false,resolutions={}}={}){
 if(!snapshot||typeof snapshot!=='object'||!Array.isArray(celebrations))
  throw new TypeError('Copie de travail invalide');
 const candidate=structuredClone(snapshot),changes=[],blockers=[],byId=new Map();
 for(const row of celebrations){
  if(typeof row.id!=='string'||!/^[1-9][0-9]{0,7}$/.test(row.id)||byId.has(row.id))throw new TypeError('Catalogue incomplet ou ambigu');
  if(completeMembershipExport&&(!Array.isArray(row.members)||row.members.some(m=>!Array.isArray(m.activeTypeIds)||m.activeTypeIds.some(id=>typeof id!=='string'))))
   throw new TypeError('Inscriptions et catégories actives manquantes');
  byId.set(row.id,row);
 }
 const record=(list,ref,reason)=>list.push({...ref,reason});
 const has=(value,k)=>Object.hasOwn(value??{},k);
 const selectedValid=policy=>policy?.mode==='SELECTED_TYPES'&&Array.isArray(policy.typeIds)&&
  policy.typeIds.length>0&&policy.typeIds.every(id=>typeof id==='string'&&id.startsWith('member-type:'));
 function coversEnrollments(policy,cid){
  const row=byId.get(cid);
  return completeMembershipExport===true&&selectedValid(policy)&&!!row?.members?.length&&
   row.members.every(m=>m.activeTypeIds.some(id=>policy.typeIds.includes(id)));
 }
 const scoped=prepareEnrollmentMoves(candidate,resolutions,{
  covers:coversEnrollments,validSelected:selectedValid,catalogue:byId,complete:completeMembershipExport===true,
  legacyStageSlug:(step,cid)=>celebrationStageOf(step,cid)?.slug});
 changes.push(...scoped.changes);blockers.push(...scoped.blockers);
 function ordinaryPolicy(item,key,ref){
  if(!has(item,key))return;
  const policy=item[key];
  if(policy?.mode==='SELECTED_TYPES'&&coversEnrollments(policy,ref.celebrationId)){
   item[key]={mode:'ALL_PRIVATE_TYPES'};
   record(changes,ref,'ancienne catégorie équivalente à tous les inscrits');
  }else if(!['PUBLIC','ALL_PRIVATE_TYPES'].includes(policy?.mode)){
   record(blockers,ref,selectedValid(policy)?'audience historique différente ou non vérifiée':'politique historique invalide');
  }
 }
 function blockPolicies(items,underPrivatePage,ref,location=''){
  for(const [index,block] of (Array.isArray(items)?items:[]).entries()){
   if(!block||typeof block!=='object')continue;
   const path=location+'/'+index;
   if(has(block,'accessPolicy')){
    const rule=block.accessPolicy;
    if(rule?.mode==='PUBLIC'||(underPrivatePage&&(rule?.mode==='ALL_PRIVATE_TYPES'||coversEnrollments(rule,ref.celebrationId)))){
     delete block.accessPolicy;
     record(changes,{...ref,blockPath:path},'le bloc hérite des droits de la page');
    }else{
     record(blockers,{...ref,blockPath:path},underPrivatePage?'droits du bloc plus stricts que la page':'bloc réservé dans une page publique : à déplacer sans exposer son contenu');
    }
   }
   for(const [col,children] of (Array.isArray(block.columns)?block.columns:[]).entries())
    blockPolicies(children,underPrivatePage,ref,path+'/colonne/'+col);
  }
 }
 const pagePrivacy=new Map();
 function page(p,ref,spacePrivate){
  if(!p||typeof p.id!=='string')return;
  ref={...ref,pageId:p.id};
  ordinaryPolicy(p,'accessPolicy',ref);
  const ownPrivate=['SELECTED_TYPES','ALL_PRIVATE_TYPES'].includes(p.accessPolicy?.mode)&&!!ref.celebrationId;
  const isPrivate=spacePrivate||ownPrivate;
  pagePrivacy.set(ref.scope+'|'+p.id,{isPrivate,celebrationId:ref.celebrationId});
  blockPolicies(p.blocks,isPrivate,ref);
  for(const [languageId,v] of Object.entries(p.translations??{}))
   blockPolicies(v?.blocks,isPrivate,{...ref,languageId});
 }
 for(const [scope,aggregate] of [['brouillon',candidate],['publication',candidate.published]]){
  if(!aggregate)continue;
  for(const [celebrationId,policy] of Object.entries(aggregate.celebrationAccessPolicies??{}))
   if(policy?.mode!=='PUBLIC')record(blockers,{scope,celebrationId},'une restriction couvre la célébration entière : contrôler la page d’accueil avant ouverture');
  for(const [celebrationId,r] of Object.entries(aggregate.drafts??{})){
   for(const p of r?.pages??[])page(p,{scope,celebrationId},false);
   for(const space of r?.spaces??[]){
    const ref={scope,celebrationId,spaceId:space.id};
    if(space.visibility==='PRIVATE'&&space.accessScope!=='CELEBRATION')
     record(blockers,ref,'ancien espace à inscriptions individuelles');
    ordinaryPolicy(space,'accessPolicy',ref);
    for(const p of space.pages??[])page(p,ref,space.visibility==='PRIVATE');
   }
  }
  for(const p of aggregate.shared?.pages??[])page(p,{scope,celebrationId:p?.celebrationId},false);
  for(const releases of [aggregate.translationReleases,aggregate.privateTranslationReleases])
   for(const [pageId,release] of Object.entries(releases??{})){
    const info=pagePrivacy.get(scope+'|'+pageId);
    for(const [languageId,v] of Object.entries(release?.variants??{}))
     blockPolicies(v?.blocks,info?.isPrivate,{scope,celebrationId:info?.celebrationId,pageId,languageId});
   }
 }
 for(const [pageId,versions] of Object.entries(candidate.localization?.pages??{})){
  const info=pagePrivacy.get('brouillon|'+pageId);
  for(const [languageId,v] of Object.entries(versions??{}))
   blockPolicies(v?.blocks,info?.isPrivate,{scope:'brouillon',celebrationId:info?.celebrationId,pageId,languageId});
 }
 for(const [cid,entry] of byId){
  // The trusted legacy stage catalogue prevents a draft placeholder from
  // shadowing an existing page still rendered from D1.
  if(!Array.isArray(entry.legacySteps))continue;
  const r=candidate.drafts?.[cid],p=candidate.published?.drafts?.[cid];
  const pages=missingCelebrationPages(cid,{draftPages:r?.pages,publishedPages:p?.pages,legacySteps:entry.legacySteps,deletedStageIds:candidate.deletedCelebrationStageIds});
  if(pages.length){
   candidate.drafts??={};const draft=candidate.drafts[cid]??={pages:[],spaces:[]};
   draft.pages??=[];draft.pages.push(...pages);
   for(const p of pages)record(changes,{scope:'brouillon',celebrationId:cid,pageId:p.id},'page standard manquante ajoutée sans publication');
  }
 }
 return {report:{
  changes,blockers,readyForStaging:blockers.length===0&&completeMembershipExport===true,
  requiredReleaseFences:[...new Set([...scoped.releaseFences,...changes.filter(x=>x.scope==='publication').map(x=>x.celebrationId).filter(Boolean)])],
  preservesMemberships:true,productionWrites:0
 },candidate};
}
