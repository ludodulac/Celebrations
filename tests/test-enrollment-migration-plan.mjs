import test from 'node:test';
import assert from 'node:assert/strict';
import {planEnrollmentMigration} from '../migration/cloudflare/app/domain/enrollment-migration-plan.mjs';

const legacy={mode:'SELECTED_TYPES',typeIds:['member-type:choir']};
const regular={mode:'ALL_PRIVATE_TYPES'};
const nested={kind:'section',columns:[[{id:'song',kind:'text',text:'CONTENU À CONSERVER',accessPolicy:legacy}]]};
const privatePage={id:'programme-41',name:'Programme',celebrationId:'41',accessPolicy:legacy,visibility:'published',
 blocks:[nested],translations:{en:{name:'Schedule',blocks:[{id:'song',kind:'text',text:'CONTENT',accessPolicy:legacy}]}}};
const fixture=()=>({drafts:{'41':{pages:[structuredClone(privatePage)]}},published:{
 drafts:{'41':{pages:[structuredClone(privatePage)]}},privateMedia:[{id:'asset:secret',pageId:'programme-41'}]
}});
const catalogue=members=>({completeMembershipExport:true,celebrations:[{id:'41',members,legacySteps:[{label:'Accueil de la célébration'}]}]});

test('migration can remove equivalent historical rights without losing content, media or existing pages',()=>{
 const original=fixture(),options=catalogue([{activeTypeIds:['member-type:choir']}]);
 const {report,candidate}=planEnrollmentMigration(original,options);
 assert.equal(report.readyForStaging,true);
 assert.equal(report.productionWrites,0);
 assert.deepEqual(original,fixture());
 assert.equal(candidate.drafts['41'].pages.length,8);
 assert.equal(candidate.drafts['41'].pages.filter(p=>p.id==='programme-41').length,1);
 for(const record of [candidate,candidate.published]){
  const programme=record.drafts['41'].pages.find(p=>p.id==='programme-41');
  assert.deepEqual(programme.accessPolicy,regular);
  assert.equal(programme.blocks[0].columns[0][0].text,'CONTENU À CONSERVER');
  assert.equal(programme.blocks[0].columns[0][0].accessPolicy,undefined);
  assert.equal(programme.translations.en.blocks[0].accessPolicy,undefined);
 }
 assert.deepEqual(candidate.published.privateMedia,original.published.privateMedia);
 assert.equal(planEnrollmentMigration(candidate,options).report.changes.length,0);
});
test('migration refuses to widen access or remove historical controls without a complete export',()=>{
 for(const options of [{},catalogue([{activeTypeIds:['member-type:choir']},{activeTypeIds:[]}]),catalogue([])]){
  const {report,candidate}=planEnrollmentMigration(fixture(),options);
  assert.equal(report.readyForStaging,false);
  assert.ok(report.blockers.length>0);
  assert.deepEqual(candidate.drafts['41'].pages[0].accessPolicy,legacy);
 }
});
test('a public page with reserved blocks and an individual space must be resolved separately',()=>{
 const original=fixture(),r=original.published.drafts['41'];
 r.pages[0].accessPolicy={mode:'PUBLIC'};
 r.spaces=[{id:'space:old',visibility:'PRIVATE',accessScope:'INDIVIDUAL',pages:[]}];
 const {report,candidate}=planEnrollmentMigration(original,catalogue([{activeTypeIds:['member-type:choir']}]));
 assert.equal(report.readyForStaging,false);
 assert.ok(report.blockers.some(b=>b.blockPath==='/0/colonne/0/0'&&b.scope==='publication'));
 assert.ok(report.blockers.some(b=>b.spaceId==='space:old'));
 assert.deepEqual(candidate.published.drafts['41'].pages[0],r.pages[0]);
});

test('moving an equivalent historical section preserves public siblings and prepares a private release only in the copy',()=>{
 const original=fixture();
 original.version=11;
 const publicBlock={id:'open',kind:'text',text:'AVANT'};
 const reserved={...nested,id:'private-section',accessPolicy:legacy};
 for(const a of [original,original.published]){
  a.drafts['41'].pages=[{id:'preparation-41',name:'Préparation',group:'celebration',visibility:'published',blocks:[publicBlock,reserved]}];
  a.privateMedia=[];
 }
 const privatePageId='page:12345678-9abc-4def-8abc-123456789012';
 const options={...catalogue([{activeTypeIds:['member-type:choir']}]),resolutions:{expectedVersion:11,moves:[
  {celebrationId:'41',sourcePageId:'preparation-41',sourceBlockId:'private-section',privatePageId,title:'Préparation réservée'}
 ]}};
 const {report,candidate}=planEnrollmentMigration(original,options);
 assert.equal(report.readyForStaging,true);
 assert.deepEqual(report.requiredReleaseFences,['41']);
 for(const a of [candidate,candidate.published]){
  assert.deepEqual(a.drafts['41'].pages.find(p=>p.id==='preparation-41').blocks,[publicBlock]);
  const privatePage=a.drafts['41'].pages.find(p=>p.id===privatePageId);
  assert.deepEqual(privatePage.accessPolicy,regular);
  assert.equal(privatePage.blocks[0].columns[0][0].text,'CONTENU À CONSERVER');
  assert.equal(privatePage.blocks[0].columns[0][0].accessPolicy,undefined);
 }
 assert.equal(candidate.published.privatePageReleases[privatePageId].publication,'published');
 assert.equal(original.published.privatePageReleases,undefined);
 assert.ok(planEnrollmentMigration({...original,version:12},options).report.blockers.some(b=>/copie a changé/i.test(b.reason)));
});

test('an old whole-celebration gate cannot be removed before explicit approval of any wider audience',()=>{
 const oldPolicy={mode:'SELECTED_TYPES',typeIds:['member-type:choir']};
 const oldHome={id:'accueil-celebration-41',name:'Accueil de la célébration',group:'celebration',
  visibility:'published',blocks:[{id:'private',kind:'text',accessPolicy:oldPolicy,text:'Anciens contenus privés'}]};
 const original={version:5,drafts:{'41':{pages:[oldHome]}},published:{
  celebrationAccessPolicies:{'41':oldPolicy},drafts:{'41':{pages:[oldHome]}}}};
 const options=catalogue([{activeTypeIds:['member-type:choir']},{activeTypeIds:[]}]);
 const def={celebrationId:'41',privatePageId:'page:12345678-9abc-4def-8abc-123456789013',title:'Accueil réservé'};
 const banned=planEnrollmentMigration(original,{...options,resolutions:{expectedVersion:5,openings:[def]}});
 assert.equal(banned.report.readyForStaging,false);
 assert.deepEqual(banned.candidate.published.celebrationAccessPolicies['41'],oldPolicy);
 const ok=planEnrollmentMigration(original,{...options,resolutions:{expectedVersion:5,openings:[{...def,includeAllEnrolled:true}]}});
 assert.equal(ok.report.readyForStaging,true);
 assert.deepEqual(ok.candidate.published.celebrationAccessPolicies['41'],{mode:'PUBLIC'});
 const live=ok.candidate.published.drafts['41'].pages;
 assert.deepEqual(live.find(p=>p.id===oldHome.id).blocks,[]);
 const locked=live.find(p=>p.id===def.privatePageId);
 assert.deepEqual(locked.accessPolicy,regular);
 assert.equal(locked.blocks[0].text,'Anciens contenus privés');
 assert.equal(locked.blocks[0].accessPolicy,undefined);
});

test('authorized empty reset is accepted only with a fresh complete membership export',()=>{
 const policy={mode:'SELECTED_TYPES',typeIds:['member-type:choir']};
 const oldHome={id:'accueil-celebration-41',name:'Accueil de la célébration',group:'celebration',
  visibility:'published',blocks:[{id:'secret',kind:'text',text:'CONTENU HISTORIQUE',accessPolicy:policy}]};
 const original={version:5,drafts:{'41':{pages:[oldHome]}},published:{
  celebrationAccessPolicies:{'41':policy},drafts:{'41':{pages:[oldHome]}}}};
 const resolutions={expectedVersion:5,openings:[{celebrationId:'41',privatePageId:'page:12345678-9abc-4def-8abc-123456789014',
  title:'Accueil réservé',afterEnrollmentReset:true}]};
 assert.equal(planEnrollmentMigration(original,{...catalogue([]),resolutions}).report.readyForStaging,true);
 assert.equal(planEnrollmentMigration(original,{...catalogue([{activeTypeIds:[]}]),resolutions}).report.readyForStaging,false);
 assert.equal(planEnrollmentMigration(original,{...catalogue([]),completeMembershipExport:false,resolutions}).report.readyForStaging,false);
});
