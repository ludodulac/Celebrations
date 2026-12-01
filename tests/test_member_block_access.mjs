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

import {projectPublicPage} from '../migration/cloudflare/app/domain/editor-public-projection-security.mjs';
import {publishedMedia} from '../migration/cloudflare/editor-publication-api.mjs';
test('public response and catalogue omit restricted URLs even when marked general',()=>{
 const page={id:'preparation-1',name:'Preparation',group:'celebration',visibility:'published',blocks:[restricted,{id:'open',kind:'button',href:'/media/new/open.pdf'}]};
 const state={published:{drafts:{'1':{pages:[page]}},shared:{pages:[]},celebrationVisibility:{'1':'published'},plans:[]},mediaCatalogue:[{type:'pdf',src:restricted.href,general:true,name:'Secret'}]};
 assert.equal(JSON.stringify(projectPublicPage(page)).includes('secret.pdf'),false);
 assert.equal(JSON.stringify(projectPublicPage(page,[],context)).includes('secret.pdf'),true);
 assert.equal(JSON.stringify(publishedMedia(state)).includes('secret.pdf'),false);
 assert.equal(JSON.stringify(publishedMedia(state)).includes('open.pdf'),true);
});

import {localizedPublishedPage,publishedLanguageRegistry} from '../migration/cloudflare/app/application/public-language-release.mjs';
test('published translation inherits canonical category restriction',()=>{
 const page={id:'preparation-1',name:'Preparation',group:'celebration',blocks:[restricted]};
 const registry=publishedLanguageRegistry({languageRegistry:{defaultLanguageId:'fr',languages:[{id:'fr',name:'Français',active:true},{id:'en',name:'English',active:true}]}});
 const releases={[page.id]:{publication:'published',pageId:page.id,variants:{en:{name:'Preparation EN',blocks:[{id:'secret',kind:'button',href:'/media/new/secret-en.pdf'}]}}}};
 const anonymous=localizedPublishedPage(page,registry,'en',releases);
 const member=localizedPublishedPage(page,registry,'en',releases,context);
 assert.equal(anonymous.blocks.length,0);
 assert.equal(member.blocks.length,1);
 assert.equal(member.languageId,'en');
 assert.equal(member.blocks[0].href,'/media/new/secret-en.pdf');
 assert.equal(localizedPublishedPage(page,registry,'en',{},context).blocks[0].href,restricted.href);
});

import {inheritBlockPolicies} from '../migration/cloudflare/app/domain/editor-public-projection-security.mjs';
test('translated child cannot escape canonical ancestor or its own stricter category',()=>{
 const other={...restricted,id:'other',accessPolicy:{mode:'SELECTED_TYPES',typeIds:['member-type:beta']}};
 const source=[{id:'section',kind:'section',accessPolicy:restricted.accessPolicy,columns:[[other,{id:'open',kind:'text'}]]}];
 const translated=[{id:'other',kind:'text',text:'Secret beta'},{id:'open',kind:'text',text:'Alpha'}];
 assert.deepEqual(inheritBlockPolicies(translated,source),[]);
 assert.deepEqual(inheritBlockPolicies(translated,source,context).map(b=>b.id),['open']);
 assert.deepEqual(inheritBlockPolicies([{...translated[1],accessPolicy:other.accessPolicy}],source,context),[]);
});

import {projectPublishedLanguage} from '../migration/cloudflare/app/application/public-language-release.mjs';
test('already projected public snapshot cannot restore a restricted translated block',()=>{
 const page={id:'preparation-1',name:'Preparation',group:'celebration',blocks:[restricted]};
 const published={shared:{pages:[]},drafts:{'1':{pages:[page]}},languageRegistry:{defaultLanguageId:'fr',languages:[{id:'fr',name:'Français',active:true},{id:'en',name:'English',active:true}]},translationReleases:{[page.id]:{publication:'published',pageId:page.id,variants:{en:{name:'English',blocks:[{id:'secret',kind:'button',href:'/media/new/secret-en.pdf'}]}}}}};
 const snapshot={shared:{pages:[]},record:{pages:[projectPublicPage(page)]},celebrationVisible:true};
 const result=projectPublishedLanguage(snapshot,published,'https://example.test/?lang=en');
 assert.equal(JSON.stringify(result.record).includes('secret-en.pdf'),false);
});
