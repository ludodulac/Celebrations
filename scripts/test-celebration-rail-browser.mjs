import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {handlePreparationDemo} from '../migration/cloudflare/editor-demo-preparation-page.mjs';

const origin='https://www.ronde-des-archanges-universelle.eu';
const url=origin+'/__editor/demo-preparation?celebration=102&tab=celebrations';
const identity={id:102,archangel:'Gabriel',year:'2026–2027',status:'active'};
const env={DB:{prepare(sql){
 assert.match(sql,/^SELECT /);
 return {bind(){return this},async all(){
  return {results:sql.includes('FROM celebrations_celebrations')?[identity]:[]};
 }};
}}};
const html=await handlePreparationDemo(new Request(url),env);
assert.equal(html.status,200);
const markup=await html.text();
const home={id:'accueil-celebration-102',name:'Accueil de la célébration',group:'celebration',
 visibility:'published',blocks:[{id:'home1',kind:'text',text:'CONTENU PUBLIC DE TEST'}]};
const restricted=(slug,name)=>({id:slug+'-102',name,group:'celebration',celebrationId:'102',
 privateManaged:true,visibility:'draft',publicationStatus:'draft',
 accessPolicy:{mode:'ALL_PRIVATE_TYPES'},blocks:[{id:slug+'1',kind:'text',text:'CONTENU RÉSERVÉ : '+name}]});
const prep=restricted('preparation','Préparation'),wed=restricted('mercredi','Mercredi');
const canonical={ok:true,revision:1,record:{pages:[home,prep,wed],spaces:[]},pageReleases:[],spaceReleases:[],
 celebrationVisibility:'published',celebrationAccessPolicy:{mode:'PUBLIC'},
 languageRegistry:{languages:[{id:'fr',name:'Français',active:true}]}};
const draft={ok:true,revision:1,record:{pages:[home],celebrationDates:{}},
 shared:{pages:[],homeId:''},plans:[],publishedCelebrationVisibility:{'102':'published'}};
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],
 ...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
try{
 for(const [width,members,retry] of [[1280,true,false],[390,true,false],[1280,false,true]]){
  const tab=await browser.newPage({viewport:{width,height:840},isMobile:width<500,hasTouch:width<500});
  const errors=[];tab.on('pageerror',e=>errors.push(e.message));tab.setDefaultTimeout(8000);
  let mutations=0,reads=0,orderWrites=0,ordered=structuredClone(canonical);
  await tab.route('**/*',async route=>{
   const request=route.request(),u=new URL(request.url());
   if(u.origin!==origin)return route.abort();
   if(u.pathname==='/__editor/demo-preparation')return route.fulfill({contentType:'text/html',body:markup});
   if(u.pathname==='/api/site-identity')return route.fulfill({json:{ok:true,revision:1,memberAccessUiEnabled:members}});
   if(u.pathname==='/api/admin/editor-session')return route.fulfill({json:{ok:true,token:'a'.repeat(64),expires_at:new Date(Date.now()+3600000).toISOString()}});
   if(request.method()==='POST'&&u.pathname==='/api/admin/private-editor'){
    const command=request.postDataJSON();
    if(orderWrites===0){
     assert.deepEqual(command,{action:'move-celebration-page',celebration:'102',expectedRevision:1,
      id:'mercredi-102',neighborId:'preparation-102',direction:-1});
     ordered.record.pages=[home,wed,prep];
    }else{
     assert.deepEqual(command,{action:'move-celebration-page',celebration:'102',expectedRevision:2,
      id:'preparation-102',neighborId:'accueil-celebration-102',before:true,
      expectedOrder:[home.id,wed.id,prep.id]});
     ordered.record.pages=[prep,home,wed];
    }
    orderWrites++;ordered.revision++;
    return route.fulfill({json:ordered});
   }
   if(request.method()!=='GET'){mutations++;return route.fulfill({status:405,json:{ok:false}});}
   if(u.pathname==='/api/admin/private-editor'){
    if(retry&&++reads===1)return route.fulfill({status:503,json:{ok:false,error:'Chargement indisponible'}});
    return route.fulfill({json:ordered});
   }
   if(u.pathname==='/api/admin/member-directory')return route.fulfill({json:{ok:true,data:{members:[]}}});
   if(u.pathname==='/api/editor-open-draft')return route.fulfill({json:draft});
   if(u.pathname==='/api/editor-media')return route.fulfill({json:{ok:true,items:[]}});
   return route.fulfill({status:404,body:'test'});
  });
  await tab.goto(url,{waitUntil:'domcontentloaded'});
  const selector=width>1000?'.rail .m031-rail-pages':'#workspace .layout > .m031-rail-pages';
  const list=tab.locator(selector);
  if(retry){
   await list.getByText('Liste des pages incomplète.').waitFor();
   await list.getByRole('button',{name:'Réessayer',exact:true}).click();
  }
  await list.locator('[data-page-id="preparation-102"]').waitFor();
  assert.deepEqual(await list.locator('[data-page-id]').evaluateAll(nodes=>nodes.map(x=>x.dataset.pageId)),
   ['accueil-celebration-102','preparation-102','mercredi-102']);
  if(!members){
   assert.equal(await list.getByText('Liste des pages incomplète.').count(),0);
   assert.equal(mutations,0,'Retry must only read pages');
   assert.deepEqual(errors,[]);
   console.log('CELEBRATION_RAIL_RETRY_PASS');
   await tab.close();
   continue;
  }
  assert.equal(await tab.locator('#workspace > .general-page-row, #workspace .celebration-editor > .general-page-row').count(),0);
  const sharedGear=tab.locator('[data-settings-scope="page"]');
  const celebrationGear=tab.locator('[data-settings-scope="celebration"]');
  await sharedGear.locator(':scope > summary').click();
  await sharedGear.getByLabel('Accès de la page',{exact:true}).waitFor();
  assert.equal(await sharedGear.getByLabel('Accès de la page',{exact:true}).inputValue(),'PUBLIC');
  assert.equal(await sharedGear.getByLabel('Visibilité de la célébration',{exact:true}).count(),0);
  assert.equal(await celebrationGear.getByLabel('Visibilité de la page',{exact:true}).count(),0);
  if(width<500)await sharedGear.locator(':scope > summary').click();
  await list.locator('[data-page-id="preparation-102"]').click();
  await tab.getByText('CONTENU RÉSERVÉ : Préparation',{exact:true}).waitFor();
  assert.equal(await list.locator('[data-page-id="preparation-102"].active').count(),1);
  assert.equal(await tab.locator('#save-btn').isVisible(),true);
  assert.equal(await list.locator('.page-options > summary').count(),3);
  assert.equal(await list.getByLabel('Actions pour la page Accueil de la célébration').isVisible(),true);
  await sharedGear.locator(':scope > summary').click();
  await sharedGear.getByLabel('Accès de la page',{exact:true}).waitFor();
  assert.equal(await sharedGear.getByLabel('Accès de la page',{exact:true}).inputValue(),'PRIVATE');
  await celebrationGear.locator(':scope > summary').click();
  await celebrationGear.getByLabel('Visibilité de la célébration',{exact:true}).waitFor();
  assert.equal(await sharedGear.evaluate(e=>e.open),false);
  assert.equal(await tab.locator('#workspace > .member-spaces-actions').count(),0);
  if(width<500)await celebrationGear.locator(':scope > summary').click();
  await list.locator('[data-page-id="accueil-celebration-102"]').click();
  await tab.getByText('CONTENU PUBLIC DE TEST',{exact:true}).waitFor();
  assert.equal(await list.locator('[data-page-id]').count(),3);
  const wedRow=list.locator('.general-page-row').filter({has:tab.locator('[data-page-id="mercredi-102"]')});
  if(width>1000)await wedRow.locator('summary').hover();
  else await wedRow.locator('summary').tap();
  assert.equal(await wedRow.getByRole('button',{name:'Descendre',exact:true}).isEnabled(),false);
  await wedRow.getByRole('button',{name:'Monter',exact:true}).click();
  await tab.getByText('✓ Ordre des pages enregistré.',{exact:true}).first().waitFor();
  assert.deepEqual(await list.locator('[data-page-id]').evaluateAll(nodes=>nodes.map(x=>x.dataset.pageId)),
   ['accueil-celebration-102','mercredi-102','preparation-102']);
  assert.equal(orderWrites,1);
  const grip=list.locator('[data-celebration-drag-id="preparation-102"] .celebration-drag-handle');
  const top=list.locator('[data-celebration-drag-id="accueil-celebration-102"]');
  await grip.scrollIntoViewIfNeeded();
  const g=await grip.boundingBox(),t=await top.boundingBox();
  assert.ok(g&&t);
  const x=Math.round(g.x+g.width/2),y=Math.round(g.y+g.height/2);
  const dx=Math.round(t.x+t.width/2),dy=Math.round(t.y+t.height/4);
  if(width>1000){
   await tab.mouse.move(x,y);await tab.mouse.down();await tab.mouse.move(dx,dy,{steps:10});await tab.mouse.up();
  }else{
   const cdp=await tab.context().newCDPSession(tab);
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:dx,y:dy}]});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }
  await tab.waitForFunction(sel=>document.querySelector(sel)?.querySelector('[data-page-id]')?.dataset.pageId==='preparation-102',selector);
  assert.equal(orderWrites,2);
  assert.equal(mutations,0,'Navigation cannot publish, edit or change rights');
  assert.deepEqual(errors,[]);
  console.log('CELEBRATION_RAIL_BROWSER_PASS '+width);
  await tab.close();
 }
}finally{await browser.close();}
