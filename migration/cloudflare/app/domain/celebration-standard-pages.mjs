// Navigable stages include the historical optional Programme page.
// Only standard pages are created automatically.
export const CELEBRATION_ROUTABLE_STAGES=Object.freeze([
 {label:'Accueil de la célébration',slug:'accueil-celebration'},
 {label:'Préparation',slug:'preparation'},
 {label:'Programme',slug:'programme',optional:true},
 {label:'Mercredi',slug:'mercredi'},
 {label:'Jeudi',slug:'jeudi'},
 {label:'Vendredi',slug:'vendredi'},
 {label:'Samedi',slug:'samedi'},
 {label:'Dimanche',slug:'dimanche'},
 {label:'Après célébration',slug:'apres-celebration',legacyLabel:'Après préparation'}
].map(Object.freeze));
export const CELEBRATION_STAGES=Object.freeze(CELEBRATION_ROUTABLE_STAGES.filter(stage=>!stage.optional));

const normalize=value=>String(value??'').normalize('NFD')
 .replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
export function celebrationStageOf({label,step_key}={},celebrationId){
 const key=normalize(step_key);
 return CELEBRATION_ROUTABLE_STAGES.find(s=>key===s.slug+'-'+celebrationId)
  ??CELEBRATION_ROUTABLE_STAGES.find(s=>[s.label,s.legacyLabel].filter(Boolean).some(value=>normalize(value)===normalize(label)));
}
export function isDeletedCelebrationStage(state,pageId){
 return Array.isArray(state?.deletedCelebrationStageIds)&&state.deletedCelebrationStageIds.includes(pageId);
}
// Historic stages also exist in the legacy data and the default stage template.
export function recordCelebrationPageDeletion(state,celebrationId,pageId){
 const orders=state.published?.celebrationPageOrder;
 if(Array.isArray(orders?.[celebrationId]))
  orders[celebrationId]=orders[celebrationId].filter(id=>id!==pageId);
 const historical=CELEBRATION_ROUTABLE_STAGES.some(({slug})=>slug+'-'+celebrationId===pageId);
 if(historical&&!isDeletedCelebrationStage(state,pageId))
  state.deletedCelebrationStageIds=[...(state.deletedCelebrationStageIds??[]),pageId];
 return historical;
}
export function missingCelebrationPages(celebrationId,{draftPages=[],publishedPages=[],legacySteps=[],deletedStageIds=[]}={}){
 if(typeof celebrationId!=='string'||!/^[1-9][0-9]{0,7}$/.test(celebrationId))
  throw new TypeError('Identifiant de célébration invalide');
 const saved=new Set([...draftPages,...publishedPages].map(p=>p?.id));
 const legacy=new Set(legacySteps.map(step=>celebrationStageOf(step,celebrationId)?.slug));
 return CELEBRATION_STAGES.flatMap(({label,slug})=>{
  const id=slug+'-'+celebrationId;
  if(saved.has(id)||legacy.has(slug)||deletedStageIds.includes(id))return [];
  const privatePage=slug!=='accueil-celebration';
  return [{id,name:label,group:'celebration',visibility:'draft',blocks:[],
   ...(privatePage?{celebrationId,privateManaged:true,publicationStatus:'draft',
    accessPolicy:{mode:'ALL_PRIVATE_TYPES'}}:{})}];
 });
}
