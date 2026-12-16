// Exercises the real inline directory and private version editor without any live requests.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {MEMBER_SPACES_INLINE} from '../migration/cloudflare/app/admin/real-editor-member-spaces-inline.mjs';
import {readFile} from 'node:fs/promises';

const origin='https://enrollment.test';
const files=new URL('../migration/cloudflare/app/',import.meta.url);
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],
 ...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
try {
 const tab=await browser.newPage({viewport:{width:390,height:840}});
 tab.setDefaultTimeout(8000);
 const errors=[];tab.on('pageerror',error=>errors.push(error.message));
 await tab.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin!==origin)return route.abort();
  if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<main id="root"></main>'});
  if(!/^\/(admin|domain)\/[a-z0-9-]+\.mjs$/.test(url.pathname))return route.abort();
  return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('.'+url.pathname,files),'utf8')});
 });
 await tab.goto(origin);
 await tab.addScriptTag({content:MEMBER_SPACES_INLINE});
 await tab.evaluate(async()=>{
  if(typeof M012B.mount!=='function')throw Error('Generated inline integration unavailable');
  const {mountExistingEditorMemberSpaces}=await import('/admin/editor-member-spaces-integration.mjs');
  const ROOT='person:test', spaceId='space:historical', pageId='page:historical';
  const typeId='member-type:historical',accessPolicy={mode:'SELECTED_TYPES',typeIds:[typeId]};
  const historical={id:spaceId,name:'Version existante',celebrationId:'41',visibility:'PRIVATE',
   publicationStatus:'draft',accessScope:'CELEBRATION',accessPolicy,pages:[{
    id:pageId,spaceId,celebrationId:'41',name:'Page existante',group:'celebration',
    publicationStatus:'draft',accessPolicy:{mode:'PUBLIC'},
    blocks:[{id:'one',kind:'text',text:'Texte existant'}],
    translations:{fr:{name:'Page existante',blocks:[{id:'one',kind:'text',text:'Texte existant'}]}}
   }]};
  const calls=window.testCalls=[];
  let registered=[],inviteAttempts=0,memberStatus='not_invited';
  window.setHistoricalMember=()=>{memberStatus='historical_unlinked';};
  let spaces=[historical],revision=1;
  const snapshot=()=>({ok:true,revision,record:{spaces},privateReleaseReady:true,spaceReleases:[],pageReleases:[],
   languageRegistry:{languages:[{id:'fr',name:'Français',active:true},{id:'en',name:'Anglais',active:true}]}});
  const person={id:ROOT,givenName:'Camille',familyName:'Test',name:'Camille Test',emailNormalized:'camille@example.invalid',revision:1};
  window.controller=mountExistingEditorMemberSpaces(document.querySelector('#root'),{
   isConnected:()=>true,currentCelebrationId:'41',celebrations:[{id:'41',title:'Michaël'},{id:'42',title:'Gabriel'}],
   onEditPage:edit=>{window.opened=edit.page.id;},
   transport:async command=>{
    if(command.method==='POST')calls.push(command);
    if(command.action==='snapshot')return {ok:true,data:{members:registered.length?[person]:[],types:[]}};
    if(command.action==='create_person')registered=[{celebrationId:command.celebrationId}];
    if(command.action==='add_celebration')registered.push({celebrationId:command.celebrationId});
    if(command.action==='remove_celebration')registered=registered.filter(c=>c.celebrationId!==command.celebrationId);
    if(command.action==='update_person'){person.emailNormalized=command.changes.email;person.revision++;}
    if(command.action==='person_detail')return {ok:true,data:{person,access:{status:memberStatus},celebrations:registered,types:[{typeId}]}};
    if(command.action==='invite_member'){
     inviteAttempts++;
     if(inviteAttempts===1)return {ok:false,status:409,error:'Cette adresse est déjà utilisée par un ancien compte membre.'};
     memberStatus='invited';
     return {ok:true,result:{status:'invited',activationToken:(inviteAttempts===2?'a':'b').repeat(64),email:person.emailNormalized,validForHours:120}};
    }
    if(command.action==='restore_historical_member'){
     memberStatus='active';
     return {ok:true,result:{status:'active',activationToken:'c'.repeat(64),email:person.emailNormalized,validForHours:24}};
    }
    if(command.action==='pending_claims')return {ok:true,data:[]};
    return {ok:true,data:{}};
   },
   privateTransport:async command=>{
    if(command.method==='GET')return snapshot();
    calls.push(command);
    if(command.action==='save')spaces=command.spaces;
    revision++;
    return snapshot();
   }
  });
 });
 await tab.getByRole('button',{name:'Ajouter un membre'}).click();
 const form=tab.locator('.m019-member-form');
 await form.getByLabel('Prénom',{exact:true}).fill('Camille');
 await form.getByLabel('Nom',{exact:true}).fill('Test');
 await form.getByLabel('E-mail',{exact:true}).fill('camille@example.invalid');
 await form.getByLabel('Célébration',{exact:true}).selectOption('41');
 assert.equal(await form.getByLabel(/catégorie/i).count(),0);
 await form.getByRole('button',{name:'Enregistrer',exact:true}).click();
 await tab.getByText('Membre enregistré et inscrit.',{exact:true}).waitFor();
 await tab.getByRole('button',{name:'Ouvrir la fiche de Camille Test'}).click();
 const sheet=tab.locator('.m019-assignments');
 await sheet.getByLabel('Célébration',{exact:true}).selectOption('42');
 await sheet.getByRole('button',{name:'Ajouter une inscription'}).click();
 await sheet.getByText('Gabriel',{exact:false}).waitFor();
 assert.equal(await sheet.getByRole('button',{name:'Retirer l’inscription'}).count(),2);
 async function generate(label='Générer le lien d’activation'){
  await sheet.getByRole('button',{name:label,exact:true}).click();
  await tab.getByRole('dialog').getByRole('button',{name:'Générer le lien',exact:true}).click();
 }
 await generate();
 await sheet.locator('[role=alert]').filter({hasText:'ancien compte membre'}).waitFor();
 assert.equal(await sheet.getByRole('button',{name:'Copier le lien'}).count(),0);
 await generate();
 const activation=sheet.getByLabel(/Lien personnel valable 5 jours/);
 await activation.waitFor();
 assert.match(await activation.inputValue(),/activate=a{64}&email=camille%40example.invalid$/);
 assert.equal(await sheet.getByRole('button',{name:'Copier le lien'}).count(),1);
 await sheet.getByRole('button',{name:'Modifier',exact:true}).click();
 await tab.getByRole('dialog').getByLabel('E-mail',{exact:true}).fill('camille-corrigee@example.invalid');
 await tab.getByRole('dialog').getByRole('button',{name:'Enregistrer',exact:true}).click();
 await sheet.getByText('camille-corrigee@example.invalid',{exact:true}).waitFor();
 await generate('Renouveler le lien d’activation');
 await tab.waitForFunction(()=>document.querySelector('.m019-assignments input[readonly]')?.value.endsWith('activate='+'b'.repeat(64)+'&email=camille-corrigee%40example.invalid'));
 await tab.evaluate(()=>window.setHistoricalMember());
 await tab.getByRole('button',{name:'Ouvrir la fiche de Camille Test'}).click();
 await sheet.getByRole('button',{name:'Récupérer l’ancien compte'}).click();
 await tab.getByRole('dialog').getByLabel('Vérification effectuée').selectOption('in_person');
 await tab.getByRole('dialog').getByRole('button',{name:'Rattacher et générer le lien'}).click();
 await tab.waitForFunction(()=>document.querySelector('.m019-assignments input[readonly]')?.value.includes('reset='+'c'.repeat(64)));
 await sheet.getByRole('button',{name:'Générer un lien de réinitialisation'}).waitFor();
 await sheet.getByLabel(/Lien personnel valable 24 heures/).waitFor();
 const commandLog=await tab.evaluate(()=>window.testCalls);
 assert.deepEqual(commandLog.filter(c=>c.action==='create_person').map(c=>[c.celebrationId,c.typeIds]),[['41',[]]]);
 assert.equal(commandLog.filter(c=>c.action==='invite_member').at(-1).expectedEmail,'camille-corrigee@example.invalid');
 assert.deepEqual(commandLog.find(c=>c.action==='restore_historical_member'),{
  method:'POST',action:'restore_historical_member',personId:'person:test',verified:true,
  expectedEmail:'camille-corrigee@example.invalid',verificationMethod:'in_person'});
 assert.deepEqual(commandLog.filter(c=>c.action==='add_celebration').map(c=>[c.celebrationId,c.personId]),[['42','person:test']]);
 await tab.getByRole('button',{name:'Versions des célébrations',exact:true}).click();
 await tab.getByRole('heading',{name:'Version existante',exact:true}).waitFor();
 assert.equal(await tab.getByRole('button',{name:'Langue / catégorie'}).count(),0);
 await tab.getByRole('button',{name:'Modifier la langue'}).click();
 assert.equal(await tab.getByRole('dialog').getByLabel(/catégorie/i).count(),0);
 await tab.getByRole('dialog').getByLabel('Langue',{exact:true}).selectOption('en');
 await tab.getByRole('dialog').getByRole('button',{name:'Valider',exact:true}).click();
 await tab.getByRole('dialog').getByRole('button',{name:'Modifier',exact:true}).click();
 await tab.waitForFunction(()=>window.testCalls.some(c=>c.action==='change-version'));
 const move=(await tab.evaluate(()=>window.testCalls)).find(c=>c.action==='change-version');
 assert.equal(move.spaceId,'space:historical');
 assert.equal(move.pageId,'page:historical');
 assert.equal(move.targetLanguageId,'en');
 assert.equal('typeIds' in move,false);
 await tab.getByRole('button',{name:'Ajouter une version'}).click();
 const newVersion=tab.getByRole('dialog');
 assert.equal(await newVersion.getByLabel(/catégorie/i).count(),0);
 await newVersion.getByLabel('Titre de la page',{exact:true}).fill('Nouvelle page');
 await newVersion.getByRole('button',{name:'Créer le brouillon'}).click();
 await tab.waitForFunction(()=>window.testCalls.some(c=>c.action==='save'));
 const save=(await tab.evaluate(()=>window.testCalls)).find(c=>c.action==='save');
 assert.deepEqual(save.spaces.find(s=>s.id==='space:historical').accessPolicy,
  {mode:'SELECTED_TYPES',typeIds:['member-type:historical']});
 const created=save.spaces.find(s=>s.id!=='space:historical');
 assert.deepEqual(created.accessPolicy,{mode:'ALL_PRIVATE_TYPES'});
 assert.equal(created.accessScope,'CELEBRATION');
 assert.equal(created.pages[0].name,'Nouvelle page');
 assert.deepEqual(errors,[]);
 console.log('ENROLLMENT_ADMIN_BROWSER_PASS');
} finally { await browser.close(); }
