import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {handlePreparationDemo} from '../migration/cloudflare/editor-demo-preparation-page.mjs';

const origin='https://www.ronde-des-archanges-universelle.eu';
const url=origin+'/__editor/demo-preparation?celebration=102&tab=celebrations';
const celebrations=['Gabriel','Raphaël','Michaël','Ouriel'].map((archangel,i)=>({id:102+i,archangel,year:'2027',status:'active'}));
const env={DB:{prepare(sql){return {bind(){return this},async all(){
 return {results:sql.includes('FROM celebrations_celebrations')?celebrations:[]};
}};}}};
const html=await handlePreparationDemo(new Request(url),env);
assert.equal(html.status,200);
const markup=await html.text();
const person={id:'person:550e8400-e29b-41d4-a716-446655440000',givenName:'Camille',familyName:'Essai',name:'Camille Essai',emailNormalized:'new@example.invalid',revision:1};
const previousEmail='old@example.invalid',updatedAt='2026-01-01T00:00:00Z';
const canonical={ok:true,revision:1,record:{pages:[],spaces:[]},pageReleases:[],spaceReleases:[],
 languageRegistry:{languages:[{id:'fr',name:'Français',active:true}]}};
const draft={ok:true,revision:1,record:{pages:[]},shared:{pages:[]},plans:[],publishedCelebrationVisibility:{'102':'published'}};
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],
 ...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});

try{
 for(const [width,height] of [[1440,900],[390,844]]){
  const mobile=width<500;
  const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile});
  page.setDefaultTimeout(7500);
  const errors=[],mutations=[];let enrollment=null,corrected=false;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const request=route.request(),u=new URL(request.url());
   if(u.origin!==origin)return route.abort();
   if(u.pathname==='/__editor/demo-preparation')return route.fulfill({contentType:'text/html',body:markup});
   if(u.pathname==='/api/site-identity')return route.fulfill({json:{ok:true,revision:1,memberAccessUiEnabled:true}});
   if(u.pathname==='/api/admin/editor-session')return route.fulfill({json:{ok:true,token:'a'.repeat(64),expires_at:new Date(Date.now()+3600000).toISOString()}});
   if(u.pathname==='/api/admin/private-editor')return route.fulfill({json:canonical});
   if(u.pathname==='/api/admin/member-directory'){
    if(request.method()==='POST'){
     const command=request.postDataJSON();mutations.push(command);
     if(command.action==='add_celebration'){enrollment=command.celebrationId;return route.fulfill({json:{ok:true,result:{}}});}
     if(command.action!=='reconcile_activated_email')return route.fulfill({status:405,json:{ok:false,error:'Test: unexpected action'}});
     corrected=true;
     return route.fulfill({json:{ok:true,result:{status:'invited',activationToken:'e'.repeat(64),email:person.emailNormalized,validForHours:120}}});
    }
    const action=u.searchParams.get('action');
    if(action==='pending_claims')return route.fulfill({json:{ok:true,data:[]}});
    if(action==='person_detail')return route.fulfill({json:{ok:true,data:{person:{...person,revision:enrollment?2:1},access:corrected?{status:'invited'}:{status:'revoked',addressChangeRequired:true,previousEmail,updatedAt},celebrations:enrollment?[{celebrationId:enrollment}]:[]}}});
    return route.fulfill({json:{ok:true,data:{members:[person],nextCursor:null}}});
   }
   if(u.pathname==='/api/editor-open-draft')return route.fulfill({json:draft});
   return route.fulfill({status:404,body:'test'});
  });
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.locator('[data-tab="members-spaces"]').click();
  await page.getByRole('button',{name:'Ouvrir la fiche de Camille Essai',exact:true}).click();
  const detail=page.getByRole('region',{name:'Fiche membre'});
  const correction=detail.getByRole('button',{name:'Corriger l’adresse de connexion'});
  await correction.waitFor();
  assert.ok(await correction.isDisabled());
  assert.ok(await detail.getByText('Ajoutez d’abord une inscription à une célébration ci-dessous.').isVisible());
  await detail.getByRole('combobox',{name:'Célébration'}).selectOption({index:0});
  await detail.getByRole('button',{name:'Ajouter une inscription'}).click();
  await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Corriger l’adresse de connexion')?.disabled);
  await correction.click();
  const dialog=page.getByRole('dialog');
  assert.match(await dialog.innerText(),/old@example.invalid.*new@example.invalid/s);
  await dialog.getByRole('combobox',{name:'Vérification effectuée'}).selectOption('independent_records');
  await dialog.getByRole('button',{name:'Corriger et générer le lien'}).click();
  await detail.getByRole('button',{name:'Copier le message complet'}).waitFor();
  assert.equal(mutations.length,2);
  assert.deepEqual(mutations[1],{action:'reconcile_activated_email',personId:person.id,verified:true,
   expectedEmail:person.emailNormalized,verificationMethod:'independent_records',
   previousEmail,expectedRevision:2,expectedStatus:'revoked',expectedBindingUpdatedAt:updatedAt});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  assert.deepEqual(errors,[]);
  console.log('Verified address correction UI at '+width+'px');
  await page.close();
 }
}finally{await browser.close()}
