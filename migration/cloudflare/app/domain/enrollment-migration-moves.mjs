import {createCelebrationPageLinks} from './celebration-page-links.mjs';

const links=createCelebrationPageLinks();
const hasVersions=(p,id,s,a)=>Object.keys(p.translations??{}).length>0||
 Object.keys(s.localization?.pages?.[id]??{}).length>0||
 Object.keys(a.translationReleases?.[id]?.variants??{}).length>0||
 Object.keys(a.privateTranslationReleases?.[id]?.variants??{}).length>0;
const unsafeMedia=(a,id)=>(a.privateMedia??[]).some(m=>m.pageId===id);
const all={mode:'ALL_PRIVATE_TYPES'};
const owns=(item,k)=>Object.hasOwn(item??{},k);

function managedPage(template,{id,celebrationId,title,blocks,published,access=all}){
 return {...template,id,celebrationId,name:title,group:'celebration',blocks,
   accessPolicy:structuredClone(access),privateManaged:true,
   visibility:published?'published':template.visibility==='hidden'?'hidden':'draft',
   publicationStatus:published?'published':'draft'};
}

export function prepareEnrollmentMoves(state,{moves=[],openings=[],expectedVersion},checks){
 const changes=[],blockers=[],releaseFences=new Set();
 if((moves.length||openings.length)&&(!Number.isSafeInteger(expectedVersion)||state.version!==expectedVersion))
  return {changes,blockers:[{reason:'La copie a changé depuis la validation des déplacements.'}],releaseFences};
 const groups=[['brouillon',state],['publication',state.published]].filter(([,a])=>!!a);
 function validTarget(cid,id){
  return typeof id==='string'&&id.startsWith('page:')&&!!links.memberHref(id,cid)&&
   groups.every(([,a])=>![...(a.shared?.pages??[]),...Object.values(a.drafts??{}).flatMap(r=>[
    ...(r.pages??[]),...(r.spaces??[]).flatMap(s=>s.pages??[])])].some(p=>p.id===id));
 }
 function release(a,cid,id){
  a.privatePageReleases??={};
  a.privatePageReleases[id]={pageId:id,celebrationId:cid,publication:'published'};
  releaseFences.add(cid);
 }
 for(const def of moves){
  const {celebrationId:cid,sourcePageId,sourceBlockId,privatePageId,title,afterEnrollmentReset=false}=def;
  const empty=afterEnrollmentReset===true&&checks.complete&&checks.catalogue.get(cid)?.members?.length===0;
  const ref={celebrationId:cid,pageId:sourcePageId};
  const touched=groups.map(([scope,a])=>({scope,a,r:a.drafts?.[cid],
   p:a.drafts?.[cid]?.pages?.find(p=>p.id===sourcePageId)})).filter(x=>x.p);
  const titleOk=typeof title==='string'&&title.trim()&&title.length<=160;
  if(!touched.length||!titleOk||!validTarget(cid,privatePageId)||touched.some(({a,p})=>{
   const blocks=(p.blocks??[]).filter(b=>b.id===sourceBlockId);
   return p.privateManaged||owns(p,'accessPolicy')&&p.accessPolicy?.mode!=='PUBLIC'||
    hasVersions(p,sourcePageId,state,a)||unsafeMedia(a,sourcePageId)||
    blocks.length!==1||!(checks.covers(blocks[0].accessPolicy,cid)||empty&&checks.validSelected(blocks[0].accessPolicy));
  })){
   blockers.push({...ref,reason:'Déplacement non sûr : audience différente, source modifiée, traduction, média privé ou destination ambiguë.'});
   continue;
  }
  for(const {scope,a,r,p} of touched){
   const index=p.blocks.findIndex(b=>b.id===sourceBlockId);
   const block=p.blocks.splice(index,1)[0];delete block.accessPolicy;
   const published=scope==='publication'&&p.visibility==='published';
   r.pages.push(managedPage({},{
    id:privatePageId,celebrationId:cid,title,blocks:[block],published
   }));
   if(published)release(a,cid,privatePageId);
   changes.push({...ref,scope,privatePageId,reason:'section déplacée vers une page réservée, audience actuelle conservée'});
  }
 }
 for(const def of openings){
  const {celebrationId:cid,privatePageId,title,includeAllEnrolled=false,afterEnrollmentReset=false}=def;
  const homeId='accueil-celebration-'+cid;
  const ref={celebrationId:cid,pageId:homeId};
  const policy=state.published?.celebrationAccessPolicies?.[cid];
  const cidEntry=checks.catalogue.get(cid);
  const touched=groups.map(([scope,a])=>({scope,a,r:a.drafts?.[cid]}));
  const approved=checks.complete&&(includeAllEnrolled===true||afterEnrollmentReset===true&&cidEntry?.members?.length===0);
  const sameAudience=rule=>checks.validSelected(rule)&&checks.validSelected(policy)&&
   [...new Set(rule.typeIds)].sort().join('|')===[...new Set(policy.typeIds)].sort().join('|');
  const accepted=(rule)=>rule===undefined||['PUBLIC','ALL_PRIVATE_TYPES'].includes(rule?.mode)||
    checks.covers(rule,cid)||approved&&sameAudience(rule);
  const unsafe=({a,r})=>{
   if(!r||(r.spaces?.length??0)>0)return true;
   const home=r.pages?.find(p=>p.id===homeId);
   if(!home||home.group!=='celebration')return true;
   const oldStages=new Set((cidEntry?.legacySteps??[]).map(step=>checks.legacyStageSlug(step,cid)).filter(Boolean));
   if([...oldStages].some(slug=>!r.pages.some(page=>page.id===slug+'-'+cid)))return true;
   return r.pages.some(p=>hasVersions(p,p.id,state,a)||unsafeMedia(a,p.id)||!accepted(p.accessPolicy));
  };
  if(!validTarget(cid,privatePageId)||typeof title!=='string'||!title.trim()||title.length>160||
     !cidEntry||!Array.isArray(cidEntry.legacySteps)||!policy||policy.mode==='PUBLIC'||
     !accepted(policy)||touched.some(unsafe)){
   blockers.push({...ref,reason:'Ouverture de l’accueil non sûre : audience non approuvée ou patrimoine incomplet à vérifier.'});
   continue;
  }
  for(const {scope,a,r} of touched){
   const p=r.pages.find(p=>p.id===homeId);
   const inPublication=scope==='publication';
   const publish=inPublication&&p.visibility==='published';
   const oldBlocks=p.blocks??[];
   // Existing blocks stay private. The public homepage gets no automatic text.
   const clean={id:homeId,name:p.name,group:'celebration',visibility:publish?'published':'draft',blocks:[]};
   const next=managedPage(p,{id:privatePageId,celebrationId:cid,title,blocks:oldBlocks,published:publish});
   const stripApproved=items=>{for(const b of items??[]){
    if(owns(b,'accessPolicy')&&accepted(b.accessPolicy))delete b.accessPolicy;
    for(const col of b.columns??[])stripApproved(col);
   }};
   stripApproved(next.blocks);
   r.pages=r.pages.map(q=>{
    if(q===p)return clean;
    stripApproved(q.blocks);
    const pagePublished=inPublication&&q.visibility==='published';
    const converted=managedPage(q,{id:q.id,celebrationId:cid,title:q.name,blocks:q.blocks,published:pagePublished});
    if(pagePublished)release(a,cid,q.id);
    return converted;
   });
   r.pages.push(next);
   if(inPublication)a.celebrationAccessPolicies[cid]={mode:'PUBLIC'};
   if(publish)release(a,cid,next.id);
   changes.push({...ref,scope,privatePageId,reason:'ancien accueil conservé au privé, nouvel accueil public vide'});
  }
 }
 return {changes,blockers,releaseFences};
}
