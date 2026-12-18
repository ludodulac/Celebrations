// Production router and real account/auth handlers on synthetic in-memory
// storage. An intercepted origin provides secure browser context; no network.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';
import worker from '../migration/cloudflare/production-worker.mjs';
import {inviteMember,resetMemberPassword} from '../migration/cloudflare/member-account-api.mjs';

const origin='https://ronde-des-archanges-universelle.eu';
const password='Only-for-this-isolated-browser-test!26';
const draft='CONTENU GABRIEL BROUILLON — NE PAS AFFICHER';
const general={id:'neutral-accueil-general',name:'Accueil général',group:'page',visibility:'published',blocks:[]};
const hidden={id:'accueil-celebration-102',name:'Accueil de la célébration',group:'celebration',visibility:'draft',
 blocks:[{id:'secret',kind:'text',text:draft}]};
const state={version:1,shared:{pages:[general]},drafts:{'102':{pages:[hidden]}},
 plans:[],navigation:{title:'Ronde des Archanges Universelle',position:'left'},adminMode:{memberAccessUiEnabled:true},
 published:{shared:{pages:[general]},drafts:{'102':{pages:[]}},plans:[],celebrationVisibility:{'102':'published'}}};
const setup=()=>{
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec('PRAGMA foreign_keys=ON');
 for(const path of ['celebrations-schema.sql','d1-migrations/20261110_007a_contact_directory.sql',
  'd1-migrations/20261110_008b_directory_integrity.sql','d1-migrations/20261110_009b_explicit_identity_links.sql',
  'd1-migrations/20261111_010b_member_admin_revisions.sql','d1-migrations/20261111_020d_member_brevo.sql'])
  sqlite.exec(readFileSync(new URL('../migration/cloudflare/'+path,import.meta.url),'utf8'));
 sqlite.prepare('INSERT INTO celebrations_celebrations(id,archangel,year) VALUES(102,?,?)').run('Gabriel','2026–2027');
 sqlite.prepare('INSERT INTO celebrations_steps(celebration_id,step_key,label) VALUES(102,?,?)').run(hidden.id,hidden.name);
 const DB={prepare(sql){
  let params=[];return {bind(...values){params=values;return this;},
   async first(){return sqlite.prepare(sql).get(...params)??null},
   async all(){return {results:sqlite.prepare(sql).all(...params)}},
   async run(){return {meta:{changes:Number(sqlite.prepare(sql).run(...params).changes)}}}};
 },async batch(statements){
  sqlite.exec('BEGIN IMMEDIATE');
  try{const x=[];for(const statement of statements)x.push(await statement.run());sqlite.exec('COMMIT');return x;}
  catch(e){sqlite.exec('ROLLBACK');throw e;}
 }};
 const env={DB,MEMBER_DIRECTORY_API_ENABLED:'true',MEMBER_DIRECTORY_API_HOST:new URL(origin).hostname,
  MEMBER_DIRECTORY_OFFICIAL_ENABLED:'true',MEMBER_PAGE_READ_API_ENABLED:'true',
  EDITOR_D1_CHALLENGE_SECRET:'Synthetic-local-member-login-secret-only',
  EDITOR_BUCKET:{async get(key){return key==='editor-trials/server-drafts-v1.json'?
   {etag:'fixture',body:true,text:async()=>JSON.stringify(state)}:null;}}};
 return {sqlite,env,async issueReset(email){
  const {person_id}=sqlite.prepare('SELECT person_id FROM celebrations_member_invitation_bindings WHERE participant_email=?').get(email);
  return resetMemberPassword(DB,person_id,'isolated-admin@example.invalid');
 },async invite(number){
  const person='person:550e8400-e29b-41d4-a716-4466554400'+String(number).padStart(2,'0');
  const account='fixture-'+number+'@example.invalid';
  sqlite.prepare('INSERT INTO celebrations_directory_people(id,email_normalized) VALUES(?,?)').run(person,account);
  sqlite.prepare('INSERT INTO celebrations_directory_person_celebrations(person_id,celebration_id) VALUES(?,102)').run(person);
  const result=await inviteMember(DB,env,person,'isolated-admin@example.invalid');
  assert.equal(result.status,'invited');
  return result;
 }};
};
const manualLink=invited=>origin+'/?page=member-area#activate='+invited.activationToken+'&email='+encodeURIComponent(invited.email);
const goto=async(page,url)=>{
 const response=await page.goto(url);if(response)assert.equal(response.status(),200);
 assert.equal(await page.getByText(draft,{exact:true}).count(),0);
};
const assertReveal=async(page,label,value)=>{
 const field=page.getByLabel(label,{exact:true});
 const show=page.getByRole('button',{name:'Afficher : '+label,exact:true});
 const hide=page.getByRole('button',{name:'Masquer : '+label,exact:true});
 assert.equal(await field.getAttribute('type'),'password');
 assert.equal(await field.inputValue(),'');
 assert.equal(await show.getAttribute('aria-controls'),await field.getAttribute('id'));
 assert.equal(await show.getAttribute('type'),'button');
 assert.ok((await show.boundingBox()).width>=48&&(await show.boundingBox()).height>=48);
 const auto=await field.getAttribute('autocomplete');
 await field.fill(value);
 const touch=await page.evaluate(()=>navigator.maxTouchPoints>0);
 if(touch)await show.tap();else await show.press('Enter');
 assert.equal(await field.getAttribute('type'),'text');
 assert.equal(await field.getAttribute('spellcheck'),'false');
 assert.equal(await field.getAttribute('autocorrect'),'off');
 assert.equal(await field.getAttribute('autocapitalize'),'none');
 assert.equal(await field.inputValue(),value);
 assert.equal(await page.locator('.member-secret-field input[type=text]').count(),1);
 if(touch)await hide.tap();else await hide.press('Space');
 assert.equal(await field.getAttribute('type'),'password');
 assert.equal(await field.inputValue(),value);
 assert.equal(await field.getAttribute('autocomplete'),auto);
};
const fillActivation=async page=>{
 await assertReveal(page,'Nouveau mot de passe',password);
 await assertReveal(page,'Confirmer le mot de passe',password);
 assert.equal(await page.locator('.member-activation select').count(),1);
 await page.getByLabel('Question de sécurité',{exact:true}).selectOption('first_school');
 await assertReveal(page,'Votre réponse','réponse fictive');
 await page.getByRole('button',{name:'Enregistrer mon mot de passe',exact:true}).click();
};
const doLogin=async(page,invited)=>{
 await page.getByLabel('Adresse e-mail',{exact:true}).fill(invited.email);
 await assertReveal(page,'Mot de passe',password);
 await page.getByRole('button',{name:'Se connecter',exact:true}).click();
 await page.getByText('Vous êtes connecté. Aucune page n’est actuellement accessible à votre compte.',{exact:true}).waitFor();
};
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],
 ...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
try{
 for(const width of [1280,390,320]){
  const fixture=setup(),mobile=width<500;
  const page=await browser.newPage({viewport:{width,height:820},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  page.setDefaultTimeout(7500);
  const errors=[],actions=[];
  page.on('pageerror',error=>errors.push(String(error)));
  await page.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.origin!==origin)return route.abort();
   const headers=await request.allHeaders();
   if(request.method()==='POST'&&headers.origin!==origin)throw new Error('Missing same-origin browser header');
   if(url.pathname==='/api/member-account')actions.push(request.postDataJSON().action);
   const response=await worker.fetch(new Request(url,{method:request.method(),headers,
    ...(request.postDataBuffer()?{body:request.postDataBuffer()}:{} )}),fixture.env,{});
   await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
  });
  const first=await fixture.invite(1),second=await fixture.invite(2),expired=await fixture.invite(3);
  assert.match(first.activationToken,/^[a-f0-9]{64}$/);
  // A list with no visible stage still provides a keyboard/touch account entry.
  await goto(page,origin+'/?celebration=102&page=celebrations');
  const direct=page.locator('#home-member-connection');
  const menu=page.locator('#general-navigation #member-connection');
  await direct.waitFor();
  assert.equal(await direct.textContent(),'Connexion');
  const bounds=await direct.boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width&&bounds.height>=44);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.equal(await menu.textContent(),'Connexion');
  if(mobile)await direct.tap();else await direct.press('Enter');
  await page.getByLabel('Adresse e-mail',{exact:true}).waitFor();
  assert.equal(actions.includes('finish_activation'),false);

  // The actual copied link format works with zero published content.
  await goto(page,manualLink(first));
  assert.equal(new URL(page.url()).hash,'');
  await page.getByRole('heading',{name:'Activation de votre compte',exact:true}).waitFor();
  for (const control of await page.locator('.member-activation input, .member-activation select, .member-activation button').all()){
   assert.ok((await control.boundingBox()).height>=48);
   assert.ok(await control.evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=16));
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  if(process.env.ACTIVATION_SCREENSHOTS)await page.screenshot({path:process.env.ACTIVATION_SCREENSHOTS+'/'+width+'.png',fullPage:true});
  await fillActivation(page);
  await page.getByText('Mot de passe enregistré. Vous pouvez vous connecter.',{exact:true}).waitFor();
  assert.deepEqual(Object.values(fixture.sqlite.prepare('SELECT question_1,question_2,answer_2_salt,answer_2_hash FROM celebrations_participants WHERE email=?').get(first.email)),['first_school',null,null,null]);
  assert.equal(await page.context().cookies().then(x=>x.some(c=>c.name==='__Host-celebrations_member')),false);
  for(const address of [first.email,'unknown-browser-fixture@example.invalid']){
   await page.getByLabel('Adresse e-mail',{exact:true}).fill(address);
   await page.getByLabel('Mot de passe',{exact:true}).fill('incorrect-fixture-password');
   await page.getByRole('button',{name:'Se connecter',exact:true}).click();
   await page.getByText('Adresse e-mail ou mot de passe incorrect. Si votre accès n’est pas encore activé, utilisez votre lien d’invitation.',{exact:true}).waitFor();
  }
  await doLogin(page,first);
  await goto(page,manualLink(second).replace('?page=member-area',''));
  assert.equal(new URL(page.url()).hash,'');
  assert.equal(new URL(page.url()).searchParams.get('page'),'member-area');
  await page.getByText('Un compte est déjà connecté dans ce navigateur. Déconnectez-le pour continuer avec ce lien.',{exact:true}).waitFor();
  assert.equal(await page.getByLabel('Nouveau mot de passe',{exact:true}).count(),0);
  assert.equal(actions.filter(x=>x==='finish_activation').length,1);
  assert.equal(actions.includes('logout'),false);
  await page.getByRole('button',{name:'Annuler',exact:true}).click();
  await page.getByText('Vous êtes connecté. Aucune page n’est actuellement accessible à votre compte.',{exact:true}).waitFor();
  assert.equal(actions.includes('logout'),false);
  await goto(page,manualLink(second)); // already on the member-area document
  await page.getByRole('button',{name:'Se déconnecter et continuer',exact:true}).click();
  await fillActivation(page);
  await page.getByText('Mot de passe enregistré. Vous pouvez vous connecter.',{exact:true}).waitFor();
  await doLogin(page,second);
  await page.locator('#menu-toggle').press('Enter');
  await menu.waitFor();await menu.click();
  await page.getByLabel('Adresse e-mail',{exact:true}).waitFor();

  // An expired or already used complete link receives a generic safe response.
  fixture.sqlite.prepare('UPDATE celebrations_member_email_tokens SET expires_at=? WHERE participant_email=?').run('2000-01-01T00:00:00.000Z',expired.email);
  for(const unusable of [first,expired]){
   await goto(page,manualLink(unusable));await fillActivation(page);
   await page.getByText(/^Ce lien est invalide, expiré ou déjà utilisé[.]/).waitFor();
  }
  const reset=await fixture.issueReset(first.email);
  await goto(page,manualLink(reset).replace('#activate=','#reset='));
  await assertReveal(page,'Nouveau mot de passe',password);
  await assertReveal(page,'Confirmer le mot de passe',password);
  assert.equal(await page.locator('.member-activation select').count(),0);
  await page.getByRole('button',{name:'Enregistrer mon mot de passe',exact:true}).click();
  await page.getByText('Mot de passe enregistré. Vous pouvez vous connecter.',{exact:true}).waitFor();
  await doLogin(page,first);
  await goto(page,origin+'/?page=member-area#activate=incomplet');
  await page.getByRole('alert').getByText(/lien reçu est incomplet/).waitFor();
  assert.equal(new URL(page.url()).hash,'');
  assert.ok(actions.includes('logout'));
  assert.deepEqual(errors,[]);
  console.log(`MEMBER_ACTIVATION_WITHOUT_PUBLISHED_PAGES_PASS ${width}`);
  await page.close();fixture.sqlite.close();
 }
}finally{await browser.close();}
