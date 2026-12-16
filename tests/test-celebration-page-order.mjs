import test from 'node:test';
import assert from 'node:assert/strict';
import {adjacentCelebrationOrder,insertCelebrationPage,orderCelebrationPages} from '../migration/cloudflare/app/domain/celebration-page-order.mjs';
import {celebrationStageNavigation} from '../migration/cloudflare/app/domain/member-visitor-navigation.mjs';

test('new pages follow the saved order without changing their content',()=>{
 const home={id:'accueil-celebration-102',group:'celebration',blocks:[{kind:'text',text:'unchanged'}]};
 const wed={id:'mercredi-102',group:'celebration',visibility:'hidden'};
 const extra={id:'extra-102',group:'celebration'};
 const draft=[home,wed,extra];
 assert.deepEqual(orderCelebrationPages(draft,[wed.id,home.id]),[wed,home,extra]);
 assert.deepEqual(adjacentCelebrationOrder(draft,[wed.id,home.id],home.id,extra.id,1),
  [wed.id,extra.id,home.id]);
 assert.deepEqual(draft,[home,wed,extra]);
 assert.equal(adjacentCelebrationOrder(draft,null,home.id,extra.id,1),null);
});

test('member navigation reorders only pages already authorized and never adds ID-only entries',()=>{
 const home={id:'accueil-celebration-102',group:'celebration'};
 const extra={id:'extra-102',group:'celebration'};
 const wed={id:'mercredi-102',celebrationId:'102'};
 assert.deepEqual(celebrationStageNavigation([home,extra],[wed],'102',[extra.id,'hidden-102',wed.id,home.id]).map(p=>p.id),
  [extra.id,wed.id,home.id]);
 assert.deepEqual(celebrationStageNavigation([extra,home],[],'102',[extra.id,wed.id,home.id]).map(p=>p.id),
  [extra.id,home.id]);
});

test('editor offers only moves matching the canonical order while drafts synchronize',async()=>{
 const {createPageModel}=await import('../migration/cloudflare/app/domain/editor-pages.mjs');
 const {navigationPages,canMoveCelebrationPage}=createPageModel();
 const page=(id,visibility)=>({id,group:'celebration',visibility});
 const home=page('accueil-celebration-102','published');
 const masked=page('mercredi-102','hidden');
 const draft=page('jeudi-102','draft');
 const localOnly=page('extra-local-102','draft');
 const canonical=[home,masked,draft];
 const rows=navigationPages([home,draft,localOnly],canonical,'celebration');
 assert.deepEqual(rows.map(x=>x.page.id),[home.id,draft.id,localOnly.id]);
 assert.equal(canMoveCelebrationPage(canonical,home.id,draft.id,1),false);
 assert.equal(canMoveCelebrationPage(canonical,draft.id,localOnly.id,1),false);
 assert.equal(canMoveCelebrationPage(canonical,home.id,masked.id,1),true);
 assert.equal(canMoveCelebrationPage(canonical,masked.id,draft.id,1),true);
 assert.equal(canMoveCelebrationPage([draft,home,masked],masked.id,draft.id,1),false);
});

test('drag Programme directly before Mercredi; stale or foreign drops are rejected',()=>{
 const ids=['accueil','libre','mercredi','jeudi','programme'];
 const pages=ids.map(id=>({id,group:'celebration',visibility:id==='mercredi'?'draft':'published'}));
 const move=(expected=ids,neighbor='mercredi',before=true)=>insertCelebrationPage(pages,ids,'programme',neighbor,before,expected);
 assert.deepEqual(move(),['accueil','libre','programme','mercredi','jeudi']);
 assert.deepEqual(move(ids,'libre',false),move());
 assert.equal(move(ids.slice().reverse()),null);
 assert.equal(move(ids,'autre-celebration'),null);
 assert.deepEqual(pages.map(p=>p.id),ids);
 assert.equal(pages[2].visibility,'draft');
});
