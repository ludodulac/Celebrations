import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPageModel} from '../migration/cloudflare/app/domain/editor-pages.mjs';
import {createEditorPageCommands} from '../migration/cloudflare/app/application/editor-page-commands.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const client=read('migration/cloudflare/editor-demo-client-source.js');
const members=read('migration/cloudflare/app/admin/editor-member-spaces-integration.mjs');
const adapter=read('migration/cloudflare/app/admin/real-editor-member-spaces.mjs');
const css=read('migration/cloudflare/app/styles/admin/stage-layout.mjs');
test('visibility choice saves its setting without committing draft content',()=>{
 const section=client.slice(client.indexOf('function publicationActions('),client.indexOf('function attachPagePublicationControls('));
 assert.match(section,/select\.onchange=async/);
 assert.match(section,/serverPublish\(editorPageModel\.publicationIntent\(kind,q,chosen\),\{flushContent:false\}\)/);
 assert.doesNotMatch(section,/b\(['"](?:Appliquer|Mettre à jour le site)/);
 const publishing=client.slice(client.indexOf('async function serverPublish('),client.indexOf('const serverFileAsDataURL='));
 assert.match(publishing,/const unsavedContent=dirty\|\|!!db\._serverPending/);
 assert.match(publishing,/if\(!unsavedContent\|\|flushContent\)db\._serverPending=false/);
 assert.match(publishing,/if\(!flushContent&&unsavedContent\)/);
});
test('public status and unsaved content are independent',()=>{
 const model=createPageModel();
 assert.equal(model.pageVisibility({visibility:'published'}),'published');
 assert.equal(model.pageVisibility({visibility:'draft'}),'draft');
 assert.equal(model.pageVisibility({visibility:'hidden'}),'hidden');
 assert.deepEqual(model.publicationIntent('page',{id:'preparation-101'},'hidden'),
  {kind:'page',pageId:'preparation-101',visibility:'hidden'});
});
test('one content save command is bound to both visible buttons',()=>{
 assert.match(client,/function saveCurrentContent\(\)\{if\(sharedMovePending\)\{[^}]+\}if\(privateEdit\)\{void savePrivatePage\(\);return\}if\(IS_STAGE\)\{save\(\);void serverSave\(\)\}else save\(true\)\}/);
 assert.match(client,/el\('save-btn'\)\.onclick=saveCurrentContent/);
 assert.match(client,/b\('Enregistrer',saveCurrentContent,'sm m022-save'\)/);
 assert.match(client,/function syncSecondarySave\(\)/);
 assert.match(css,/m022-save/);
 assert.match(css,/79b998/);
});
test('no duplicate button in celebration page settings or private page editor',()=>{
 assert.match(client,/if\(p\.group!=='celebration'&&!privateEdit\)row\.append\(b\('Dupliquer'/);
 assert.doesNotMatch(client,/function privatePageWorkspace\(/);
 assert.match(client,/b\('＋ Page',async\(\)=>\{if\(!privateEdit\|\|await closePrivatePage\(\)\)await createPage\('celebration'\)/);
});
test('every historical stage keeps a meaningful clickable menu, never a dead ellipsis',()=>{
 const chunk=client.slice(client.indexOf('function attachPagePublicationControls('),client.indexOf('function pageWorkspace('));
 assert.match(chunk,/opts=n\('details','page-options'\)/);
 assert.match(chunk,/actions\.append\(b\('Modifier le nom'/);
 assert.match(chunk,/actions\.append\(publicationActions\('page',p,\{selectPage\}\)\)/);
 assert.match(chunk,/editorPageCommands\.deletionPlan\(db,p,STAGE_SEED\?\.celebrationId\)/);
 assert.match(chunk,/if\(!managed&&deletion\.allowed\)\{/);
 assert.match(chunk,/Page historique protégée/);
 assert.doesNotMatch(chunk,/opts=null|if\(removable\)/);
 assert.match(chunk,/const choose=\[\.\.\.list\.querySelectorAll\('button\.item'\)\]/);
 const model=createPageModel(),cmd=createEditorPageCommands({model});
 const db={pages:[
  {id:'preparation-101',group:'celebration',name:'Préparation'},
  {id:'mercredi-101',group:'celebration',name:'Mercredi'},
  {id:'extra-550e8400-e29b-41d4-a716-446655440000-101',group:'celebration',name:'Ajoutée'}
 ]};
 assert.equal(cmd.deletionPlan(db,db.pages[0],'101').allowed,false,'historical preparation is protected');
 assert.equal(cmd.deletionPlan(db,db.pages[1],'101').allowed,false,'historical weekday is protected');
 assert.equal(cmd.deletionPlan(db,db.pages[2],'101').allowed,true,'explicitly added page can be deleted with confirmation');
});
test('member access auto-saves securely with explicit broadening consent',()=>{
 const chunk=client.slice(client.indexOf('function accessControls(kind,p){'),client.indexOf('async function openPrivatePage('));
 assert.match(chunk,/async function autoSaveAccess\(\)/);
 assert.match(chunk,/widens\(confirmed,next\)&&!await siteConfirm/);
 assert.match(chunk,/if\(dirty\|\|db\._serverPending\|\|privateBusy\)/);
 assert.match(chunk,/memberPanel\.commandContent\(kind==='page'\?'page-access':'celebration-access'/);
 assert.doesNotMatch(chunk,/Enregistrer l’accès/);
 assert.match(chunk,/restore\(\);/);
});
test('one celebration-only popup selects only public/enrolled access and language',()=>{
 const dialogue=client.slice(client.indexOf('async function duplicateChoice('),client.indexOf('function accessControls('));
 assert.match(dialogue,/PUBLIC/);
 assert.match(dialogue,/ALL_PRIVATE_TYPES/);
 assert.match(dialogue,/languageId/);
 assert.match(dialogue,/memberPanel\.commandContent\('duplicate-version'/);
 assert.doesNotMatch(dialogue,/CATEGORY:|SELECTED_TYPES|memberPanel\.categories/);
 assert.doesNotMatch(members,/name:'category',label:'Catégorie'|duplicateWholeCelebrationVersion/);
 assert.doesNotMatch(adapter,/showCategories|duplicateCelebrationVersion/);
});
