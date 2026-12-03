// M018-B — visitor navigation contract, no network, D1, R2 or production writes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {projectAuthorizedMemberPages,celebrationStageNavigation} from '../migration/cloudflare/app/domain/member-visitor-navigation.mjs';

const gabriel='90000002',michael='90000001';
const cat1='page:11111111-1111-4111-8111-111111111111';
const cat2='page:22222222-2222-4222-8222-222222222222';
const words={
 fr:['Gabriel catégorie 1 — français','Gabriel catégorie 2 — français'],
 en:['Gabriel category 1 — English','Gabriel category 2 — English'],
 es:['Gabriel categoría 1 — español','Gabriel categoría 2 — español']
};
const page=(id,cat,languageId)=>({
 id,celebrationId:gabriel,celebrationLabel:'Gabriel 2026',
 spaceName:'Catégorie '+(cat+1),name:words[languageId][cat],languageId,
 // Auth and untranslated drafts must never be included in the DOM model.
 accessPolicy:{mode:'SELECTED_TYPES'},translations:{secret:'private'},
 blocks:[{kind:'text',text:'private source'}]
});
test('M018-B: ONE Gabriel, two categories and three manually written languages',()=>{
 const all=[];
 for(const lang of ['fr','en','es']){
  const authorized={pages:[page(cat1,0,lang),page(cat2,1,lang)]};
  const projected=projectAuthorizedMemberPages(authorized,lang);
  assert.equal(new Set(projected.map(x=>x.celebrationId)).size,1);
  assert.equal(projected[0].celebrationId,gabriel);
  assert.deepEqual(projected.map(x=>x.name),words[lang]);
  assert.deepEqual(projected.map(x=>x.languageId),[lang,lang]);
  assert.ok(projected.every(x=>!Object.hasOwn(x,'blocks')&&
   !Object.hasOwn(x,'translations')&&!Object.hasOwn(x,'accessPolicy')));
  all.push(...projected.map(x=>x.name));
 }
 assert.equal(new Set(all).size,6);
});
test('M018-B: logged-in visitor on public Michael sees server-authorized Gabriel',()=>{
 // The historical bug filtered the member list to the PUBLIC page celebration.
 // The server is authoritative: do not apply a second celebrationId filter.
 const currentlyOpenPublicCelebration=michael;
 const result=projectAuthorizedMemberPages({pages:[page(cat1,0,'en')]},'en');
 assert.notEqual(result[0].celebrationId,currentlyOpenPublicCelebration);
 assert.equal(result[0].celebrationLabel,'Gabriel 2026');
});
test('M018-B: category restrictions and hidden celebrations are NOT invented on the client',()=>{
 // A user in category 1 receives only category 1 from the verified server.
 const onlyCat1=projectAuthorizedMemberPages({pages:[page(cat1,0,'fr')]},'fr');
 assert.deepEqual(onlyCat1.map(x=>x.id),[cat1]);
 // If the server returns no authorized pages there must be no Gabriel entry.
 assert.deepEqual(projectAuthorizedMemberPages({pages:[]},'fr'),[]);
});
test('M018-B: no wrong-language fallback, no duplicate page, no untrusted fields',()=>{
 const response={pages:[
  page(cat1,0,'fr'),page(cat1,0,'fr'),page(cat2,1,'es'),null,
  {id:'evil',name:'fake',celebrationId:gabriel,languageId:'fr'}
 ]};
 assert.deepEqual(projectAuthorizedMemberPages(response,'fr').map(p=>p.id),[cat1]);
 assert.deepEqual(projectAuthorizedMemberPages(response,'en'),[]);
 assert.throws(()=>projectAuthorizedMemberPages({},'fr'),/Liste invalide/);
});

test('Canonical site links permit public stages and authorized standard member pages without exposing private URLs',async()=>{
 const {createCelebrationPageLinks}=await import('../migration/cloudflare/app/domain/celebration-page-links.mjs');
 const {projectAuthorizedMemberPages}=await import('../migration/cloudflare/app/domain/member-visitor-navigation.mjs');
 const {allowedPublicLink}=await import('../migration/cloudflare/app/domain/editor-public-projection-security.mjs');
 const links=createCelebrationPageLinks();
 assert.equal(links.publicHref({id:'programme-41',group:'celebration'},'41'),'/?celebration=41&page=programme');
 assert.equal(links.publicHref({id:'programme-42',group:'celebration'},'41'),'');
 const href=links.memberHref('programme-41','41');
 assert.deepEqual(links.memberDestination(href+'&lang=en'),{id:'programme-41',celebrationId:'41'});
 assert.equal(links.memberDestination(href+'&destination=bonjour'),null);
 assert.equal(links.memberDestination('//other.example'+href),null);
 assert.equal(allowedPublicLink(href),false);
 assert.equal(allowedPublicLink('https://ronde-des-archanges-universelle.eu'+href),false);
 const p={id:'programme-41',name:'Programme',celebrationId:'41',languageId:'fr'};
 assert.equal(projectAuthorizedMemberPages({pages:[p]},'fr').length,1);
 assert.equal(projectAuthorizedMemberPages({pages:[{...p,celebrationId:'42'}]},'fr').length,0);
});


test('Celebration stage navigation combines published and authorized entries without crossing celebrations',()=>{
 const id='102',other='101';
 const publicPages=[
  {id:'accueil-celebration-102',group:'celebration',name:'Accueil de la célébration'},
  {id:'mercredi-102',group:'celebration',name:'Mercredi'},
  {id:'neutral-accueil-general',group:'page',name:'Accueil général'}
 ];
 const extra='extra-11111111-1111-4111-8111-111111111111-102';
 const entries=projectAuthorizedMemberPages({pages:[
  {id:extra,name:'Page ajoutée',celebrationId:id,languageId:'fr'},
  {id:'preparation-102',name:'Préparation',celebrationId:id,languageId:'fr'},
  {id:'mercredi-102',name:'Mercredi privé en double',celebrationId:id,languageId:'fr'},
  {id:'jeudi-101',name:'Jeudi de Michaël',celebrationId:other,languageId:'fr'},
  {id:extra,name:'Page mal rattachée',celebrationId:other,languageId:'fr'}
 ]},'fr');
 assert.equal(entries.length,4,'a custom page ID must match its celebration');
 assert.deepEqual(celebrationStageNavigation(publicPages,entries,id).map(p=>[p.name,p.isMemberPage]),[
  ['Accueil de la célébration',false],['Préparation',true],['Mercredi',false],['Page ajoutée',true]
 ]);
 assert.deepEqual(celebrationStageNavigation(publicPages,[],id).map(p=>p.name),['Accueil de la célébration','Mercredi']);
});
