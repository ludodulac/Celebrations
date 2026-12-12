import test from 'node:test';
import assert from 'node:assert/strict';
import {adjacentCelebrationOrder,orderCelebrationPages} from '../migration/cloudflare/app/domain/celebration-page-order.mjs';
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
