// M09: pure page lifecycle rules. No browser, storage, network or publication.
// Existing IDs, order, legacy implicit-public visibility and unknown fields stay intact.
export function createPageModel(){
 const visibilityLabels={draft:'Brouillon',published:'Publiée',hidden:'Masquée'};
 const fixedStages=['accueil-celebration','preparation','programme','mercredi','jeudi','vendredi',
  'samedi','dimanche','apres-celebration'];
 const plannedPattern=/^plan-(michael|gabriel|raphael|ouriel)-\d{4}-\d{2}-\d{2}$/;
 function pageSlug(page,celebrationId){
  if(!page)return '';
  if(page.group==='page')return page.id;
  const suffix='-'+String(celebrationId||'');
  return suffix!=='-'&&String(page.id).endsWith(suffix)?
   String(page.id).slice(0,-suffix.length):
   String(page.id).slice(0,String(page.id).lastIndexOf('-'));
 }
 function groupPages(pages,group){
  // Never sort: the editor's existing stored order is the only authority.
  return (pages||[]).filter(page=>group==='footer'?
   page.group==='page'&&page.placement==='footer':
   group==='page'?page.group==='page'&&page.placement!=='footer':
   page.group===group);
 }
 function navigationPages(local,canonical,group){
  // Use the canonical order across access modes. Local-only pages keep their order.
  const available=new Map(groupPages(local,group).map(p=>[p.id,p]));
  const joined=new Map();
  for(const p of groupPages(canonical,group)){
   if(p.privateManaged)joined.set(p.id,{page:p,managed:true});
   else if(available.has(p.id))joined.set(p.id,{page:available.get(p.id),managed:false});
  }
  for(const p of available.values())if(!joined.has(p.id)&&!p.privateManaged)
   joined.set(p.id,{page:p,managed:false});
  return [...joined.values()];
 }
 // The list can contain local-only rows or omit a canonical row until
 // ordinary draft sync completes. Never offer an impossible server move.
 function canMoveCelebrationPage(canonical,id,neighbor,direction){
  if(!neighbor||![1,-1].includes(direction))return false;
  const pages=groupPages(canonical,'celebration'),at=pages.findIndex(p=>p.id===id);
  return at>=0&&pages[at+direction]?.id===neighbor;
 }
 function activePageId(pages,group,currentId){
  const visible=groupPages(pages,group);
  return visible.some(p=>p.id===currentId)?currentId:visible[0]?.id??currentId;
 }
 function createPage(group,name,uid,celebrationId){
  const isCelebration=group==='celebration';
  return {
   id:isCelebration?'extra-'+uid+'-'+String(celebrationId||'demo'):'neutral-'+uid,
   name,group:group==='footer'?'page':group,
   ...(group==='footer'?{placement:'footer'}:{}),visibility:'draft',
   blocks:[{id:1,kind:'heading',text:name,align:'center'}]
  };
 }
 function removablePage(page,celebrationId,{includeStandard=false}={}){
  const suffix='-'+String(celebrationId||'');
  const general=page?.group==='page'&&/^neutral-[0-9a-f-]{30,45}$/.test(page.id);
  const extra=page?.group==='celebration'&&
   /^extra-[0-9a-f-]{30,45}-/.test(page.id)&&page.id.endsWith(suffix);
  const standard=includeStandard&&page?.group==='celebration'&&fixedStages.some(slug=>slug+suffix===page.id);
  return {allowed:!!(general||extra||standard),general:!!general};
 }
 function pageVisibility(page){
  // Legacy pages without 'visibility' were public. Never expose actual
  // draft/hidden pages merely because of the refactor.
  return Object.hasOwn(visibilityLabels,page?.visibility)?page.visibility:'published';
 }
 function celebrationVisibility(entry,shared={}){
  const current=shared[entry.id]||entry.visibility;
  return Object.hasOwn(visibilityLabels,current)?current:
   String(entry.id||'').startsWith('plan-')?'draft':'published';
 }
 function publicationIntent(kind,item,visibility){
  if(!Object.hasOwn(visibilityLabels,visibility))return null;
  return kind==='page'?{kind:'page',pageId:item.id,visibility}:
   {kind:'celebration',visibility};
 }
 function editorUrl(celebrationId){
  return '/__editor/demo-preparation?celebration='+encodeURIComponent(celebrationId)+'&tab=celebrations';
 }
 function validPlannedId(id){return typeof id==='string'&&plannedPattern.test(id)}
 function plannedEntry(id,archangel,date,title,customTitle){
  return {id,archangel,date,year:date.slice(0,4),title:title.slice(0,100),
   customTitle,kind:'planned',visibility:'draft'};
 }
 function validSharedPage(page){
  return page?.group==='page'&&Array.isArray(page.blocks)&&
   (page.id==='neutral-accueil-general'||/^neutral-[0-9a-f-]{30,45}$/.test(page.id));
 }
 return {visibilityLabels,fixedStages,pageSlug,groupPages,navigationPages,canMoveCelebrationPage,activePageId,createPage,
  removablePage,pageVisibility,celebrationVisibility,publicationIntent,
  editorUrl,validPlannedId,plannedEntry,validSharedPage};
}
