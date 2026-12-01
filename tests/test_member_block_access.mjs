import test from 'node:test';
import assert from 'node:assert/strict';
import {canAccessBlock,projectAccessibleBlocks} from '../migration/cloudflare/app/domain/member-access.mjs';
const id='member-type:alpha';
const context={principal:{id:'person-1',authenticated:true},types:[{id,disabled:false}],memberships:[{memberId:'person-1',typeId:id}],celebrationEnrolled:true};
const restricted={id:'secret',kind:'button',href:'/media/new/secret.pdf',accessPolicy:{mode:'SELECTED_TYPES',typeIds:[id]}};
test('public and restricted block permissions',()=>{
 assert.equal(canAccessBlock({id:'public'}),true);
 assert.equal(canAccessBlock(restricted),false);
 assert.equal(canAccessBlock(restricted,context),true);
 assert.equal(canAccessBlock(restricted,{...context,celebrationEnrolled:false}),false);
 assert.equal(canAccessBlock(restricted,{...context,memberships:[]}),false);
 assert.equal(canAccessBlock(restricted,{...context,types:[{id,disabled:true}]}),false);
 assert.equal(canAccessBlock({...restricted,hideOnSite:true},context),false);
 assert.equal(canAccessBlock({...restricted,accessPolicy:null},context),false);
});
test('nested section never exposes denied children or inherited restricted media',()=>{
 const section={id:'section',kind:'section',columns:[[restricted,{id:'public'}]]};
 assert.deepEqual(projectAccessibleBlocks([section])[0].columns,[[{id:'public'}]]);
 assert.equal(projectAccessibleBlocks([section],context)[0].columns[0][0].href,restricted.href);
 assert.deepEqual(projectAccessibleBlocks([{...section,accessPolicy:restricted.accessPolicy}]),[]);
 assert.equal('accessPolicy' in projectAccessibleBlocks([restricted],context)[0],false);
});
