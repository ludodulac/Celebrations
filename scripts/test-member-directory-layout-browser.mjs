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
const people=Array.from({length:50},(_,i)=>({id:'person:'+i,givenName:'Camille',familyName:'Essai '+(i+1),
 name:'Camille Essai '+(i+1),emailNormalized:'personne-'+(i+1)+'@example.invalid',revision:1}));
const canonical={ok:true,revision:1,record:{pages:[],spaces:[]},pageReleases:[],spaceReleases:[],
 languageRegistry:{languages:[{id:'fr',name:'Français',active:true}]}};
const draft={ok:true,revision:1,record:{pages:[]},shared:{pages:[]},plans:[],publishedCelebrationVisibility:{'102':'published'}};
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],
 ...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
try{
 for(const [width,height] of [[1440,900],[1024,690],[390,844]]){
  const mobile=width<500;
  const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile});
  page.setDefaultTimeout(7500);
  await page.addInitScript(()=>{
   window.testSharing={copies:[],drafts:[]};
   Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.testSharing.copies.push(text);}}});
   window.open=(url,target,features)=>{window.testSharing.drafts.push({url,target,features});return null;};
  });
  const errors=[];const mutations=[];let invited=false,revoked=false,deleted=false;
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
     if(command.action==='delete_person'){
      deleted=true;
      return route.fulfill({json:{ok:true,result:{deleted:true}}});
     }
     if(command.action==='revoke_member'){revoked=true;return route.fulfill({json:{ok:true,result:{status:'revoked'}}});}
     if(command.action!=='invite_member')return route.fulfill({status:405,json:{ok:false,error:'Test: unexpected action'}});
     invited=true;revoked=false;
     return route.fulfill({json:{ok:true,result:{status:'invited',activationToken:'e'.repeat(64),email:people[0].emailNormalized,validForHours:120}}});
    }
    const action=u.searchParams.get('action');
    if(action==='pending_claims')return route.fulfill({json:{ok:true,data:[]}});
    if(action==='person_detail'){
     const person=people.find(p=>p.id===u.searchParams.get('personId'));
     return route.fulfill({json:{ok:true,data:{person,access:{status:revoked?'revoked':invited?'invited':'not_invited'},
      celebrations:['102','103','104'].map(celebrationId=>({celebrationId}))}}});
    }
    const query=u.searchParams.get('search');
    const pageTwo=u.searchParams.has('cursor');
    return route.fulfill({json:{ok:true,data:{members:(pageTwo?people.slice(-2):query?people.filter(p=>p.name.toLowerCase().includes(query.toLowerCase())):people).filter(p=>!deleted||p.id!==people[0].id),
     nextCursor:!pageTwo&&!query?'page-two':null}}});
   }
   if(u.pathname==='/api/editor-open-draft')return route.fulfill({json:draft});
   return route.fulfill({status:404,body:'test'});
  });
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.locator('[data-tab="members-spaces"]').click();
  const search=page.getByRole('searchbox',{name:'Rechercher un membre'});
  const list=page.getByRole('region',{name:'Liste des membres'});
  const detail=page.getByRole('region',{name:'Fiche membre'});
  const row=page.getByRole('button',{name:'Ouvrir la fiche de Camille Essai 1',exact:true});
  await row.waitFor();
  await page.getByRole('button',{name:'Ajouter un membre'}).click();
  await detail.getByRole('heading',{name:'Nouveau membre'}).waitFor();
  if(!mobile)assert.ok(await search.isVisible());
  if(mobile)assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  await detail.getByRole('button',{name:'Annuler'}).click();
  await row.click();
  await detail.getByRole('heading',{name:'Camille Essai 1',exact:true}).waitFor();
  assert.equal(await row.getAttribute('aria-pressed'),'true');
  assert.equal(await detail.getByRole('button',{name:'Retirer l’inscription'}).count(),3);
  assert.equal(mutations.length,0);
  if(!mobile){
   const left=await list.boundingBox(),right=await detail.boundingBox();
   assert.ok(left.x+left.width<=right.x&&Math.abs(left.y-right.y)<2,'Two columns start at the same height');
   assert.ok(right.width>=290,'The member information uses the available width');
   const controls=[search,list.getByRole('button',{name:'Suivant'}),detail.getByRole('button',{name:'Générer le lien d’activation'}),detail.getByRole('button',{name:'Ajouter une inscription'})];
   for(const c of controls){const box=await c.boundingBox();assert.ok(box.y>=0&&box.y+box.height<=height,'Key controls stay in the viewport');}
   const d=await page.evaluate(()=>({pageHeight:document.scrollingElement.scrollHeight,viewport:innerHeight,
    listScrollable:document.querySelector('.m019-member-list').scrollHeight>document.querySelector('.m019-member-list').clientHeight}));
   assert.ok(d.pageHeight<=d.viewport+2,'Entire administration does not scroll: '+JSON.stringify(d));
   assert.ok(d.listScrollable,'Long directories scroll only within the list');
   await list.getByRole('button',{name:'Suivant'}).click();
   await list.getByText(/^Page 2/).waitFor();
   await detail.getByRole('heading',{name:'Camille Essai 1',exact:true}).waitFor();
   await search.fill('Camille Essai 12');
   await list.getByRole('button',{name:'Ouvrir la fiche de Camille Essai 12',exact:true}).waitFor();
   assert.equal(await list.locator('.m019-member-row').count(),1);
   await detail.getByRole('heading',{name:'Camille Essai 1',exact:true}).waitFor();
  }
  await detail.getByRole('button',{name:'Générer le lien d’activation'}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Générer le lien',exact:true}).click();
  const copy=detail.getByRole('button',{name:'Copier le lien'});
  await copy.waitFor();
  if(!mobile){const box=await copy.boundingBox();assert.ok(box.y>=0&&box.y+box.height<=height,'Copy is visible without scrolling');}
  const expectedLink=await detail.getByLabel(/Lien personnel valable 5 jours/).inputValue();
  const gmail=detail.getByRole('button',{name:'Ouvrir dans Gmail'});
  const copyMessage=detail.getByRole('button',{name:'Copier le message complet'});
  assert.deepEqual(await page.evaluate(()=>window.testSharing),{copies:[],drafts:[]},'No external action runs when a link is generated');
  if(!mobile){
   for(const action of [gmail,copyMessage]){
    const box=await action.boundingBox();
    assert.ok(box.y>=0&&box.y+box.height<=height,'All three sharing actions are immediately visible');
   }
  }
  await copyMessage.click();await copy.click();await gmail.click();
  const {copies,drafts}=await page.evaluate(()=>window.testSharing);
  const draftUrl=new URL(drafts[0].url);
  assert.equal(draftUrl.origin,'https://mail.google.com');
  assert.equal(draftUrl.searchParams.get('to'),people[0].emailNormalized);
  assert.equal(draftUrl.searchParams.get('su'),'Activation de votre espace membre');
  assert.equal(draftUrl.searchParams.get('body'),copies[0]);
  assert.match(copies[0],/^Bonjour Camille,/);
  assert.ok(copies[0].includes(expectedLink));
  assert.equal(copies[1],expectedLink);
  assert.equal(drafts.length,1);
  assert.equal(drafts[0].features,'noopener,noreferrer');
  assert.deepEqual(mutations.map(m=>m.action),['invite_member']);
  assert.ok(await detail.getByRole('button',{name:'Révoquer l’accès'}).isVisible());
  await detail.getByRole('button',{name:'Révoquer l’accès'}).click();
  await page.getByRole('dialog',{name:'Révoquer l’accès'}).getByRole('button',{name:'Révoquer',exact:true}).click();
  await detail.getByRole('button',{name:'Rétablir l’accès',exact:true}).click();
  const restoration=page.getByRole('dialog',{name:'Rétablir l’accès'});
  assert.ok((await restoration.innerText()).includes(people[0].emailNormalized));
  await restoration.getByRole('button',{name:'Annuler'}).click();
  assert.equal(mutations.length,2);
  await detail.getByRole('button',{name:'Rétablir l’accès',exact:true}).click();
  await restoration.getByRole('button',{name:'Générer le lien',exact:true}).click();
  await detail.getByRole('button',{name:'Copier le lien'}).waitFor();
  assert.deepEqual(mutations.at(-1),{action:'invite_member',personId:people[0].id,verified:true,expectedEmail:people[0].emailNormalized,reactivate:true});
  assert.equal((await page.evaluate(()=>window.testSharing)).drafts.length,1,'Restoration only creates a link');
  const remove=detail.getByRole('button',{name:'Supprimer le membre'});
  await remove.click();
  const confirmation=page.getByRole('dialog',{name:'Supprimer ce membre ?'});
  await confirmation.getByText(/toutes ses inscriptions et son compte membre seront supprimés/).waitFor();
  assert.equal(await confirmation.getByRole('button',{name:'Annuler'}).evaluate(el=>el===document.activeElement),true);
  await confirmation.getByRole('button',{name:'Annuler'}).click();
  assert.deepEqual(mutations.map(m=>m.action),['invite_member','revoke_member','invite_member']);
  await remove.click();
  await confirmation.getByRole('button',{name:'Supprimer le membre'}).click();
  await page.getByText('Membre supprimé.',{exact:true}).waitFor();
  assert.deepEqual(mutations.at(-1),{action:'delete_person',personId:people[0].id,expectedRevision:1,confirmed:true});
  assert.equal(await row.count(),0);
  assert.deepEqual(errors,[]);
  console.log(`MEMBER_DIRECTORY_LAYOUT_PASS ${width}x${height}`);
  await page.close();
 }
}finally{await browser.close();}
