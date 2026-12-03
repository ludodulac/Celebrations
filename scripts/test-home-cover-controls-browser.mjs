import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {handlePreparationDemo} from '../migration/cloudflare/editor-demo-preparation-page.mjs';
import {handleTrialSite} from '../migration/cloudflare/editor-trial-site-page.mjs';
import {DEFAULT_HOME_ENTRY_BUTTON} from '../migration/cloudflare/app/domain/editor-home-entry-button.mjs';

const origin='https://www.ronde-des-archanges-universelle.eu';
const id='neutral-accueil-general';
const covers={...DEFAULT_HOME_ENTRY_BUTTON,desktopImage:'/media/computer-cover.webp',mobileImage:'/media/phone-cover.webp'};
const shared={homeId:id,pages:[{id,name:'Accueil',group:'page',visibility:'published',homeEntryButton:covers,blocks:[
 {id:'legacy',kind:'image',src:'/media/legacy-cover.webp',text:'Ancienne couverture'},
 {id:'text',kind:'text',text:'Texte de présentation'},
 {id:'illustration',kind:'image',src:'/media/editorial-image.webp',text:'Illustration éditoriale'}
]}]};
const celebration={id:101,archangel:'Michaël',year:'2026',status:'active'};
const drafts={'101':{pages:[]}};
const snapshots={version:1,shared,drafts,plans:[],published:{shared,drafts,plans:[],celebrationVisibility:{'101':'published'}}};
const env={EDITOR_BUCKET:{async get(key){return key==='editor-trials/server-drafts-v1.json'?
 {etag:'test',text:async()=>JSON.stringify(snapshots)}:null;}},
 DB:{prepare(sql){return {bind(){return this;},async all(){return {results:sql.includes('FROM celebrations_celebrations')?[celebration]:[]};}};}}};
const [admin,visitor]=await Promise.all([
 handlePreparationDemo(new Request(origin+'/admin?celebration=101'),env),
 handleTrialSite(new Request(origin+'/'),env)
]);
assert.equal(admin.status,200);assert.equal(visitor.status,200);
const adminHtml=await admin.text(),visitorHtml=await visitor.text();
const snapshot={ok:true,revision:1,shared,record:drafts['101'],plans:[],publishedCelebrationVisibility:{'101':'published'},media:[]};
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],
 ...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
try{
 for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500});
  page.setDefaultTimeout(7500);
  const errors=[];const mutations=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==origin)return route.abort();
   if(url.pathname==='/admin')return route.fulfill({contentType:'text/html',body:adminHtml});
   if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:visitorHtml});
   if(url.pathname==='/api/editor-publication'||url.pathname==='/api/editor-open-draft'){
    if(req.method()!=='GET'){mutations.push(url.pathname);return route.fulfill({status:405,json:{ok:false}});}
    return route.fulfill({json:snapshot});
   }
   if(url.pathname==='/api/site-identity')return route.fulfill({json:{ok:true,revision:1,memberAccessUiEnabled:false}});
   if(url.pathname==='/api/admin/editor-session')return route.fulfill({status:401,json:{ok:false}});
   if(url.pathname==='/api/editor-media')return route.fulfill({json:{ok:true,items:[]}});
   if(url.pathname.startsWith('/media/')){
    const tall=url.pathname===covers.desktopImage;
    return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="160" height="'+(tall?160:90)+'"><rect width="100%" height="100%" fill="green"/></svg>'});
   }
   return route.fulfill({status:404,body:'test'});
  });
  await page.goto(origin+'/admin?celebration=101');
  await page.getByRole('button',{name:'▤ Pages',exact:true}).click();
  const coverSettings=page.locator('.m035-entry-settings');
  await coverSettings.getByRole('button',{name:'Choisir l’image ordinateur',exact:true}).waitFor();
  assert.equal(await coverSettings.getByRole('button',{name:'Choisir l’image téléphone',exact:true}).count(),1);
  assert.equal(await coverSettings.getByRole('button',{name:'Utiliser l’image de la page'}).count(),0);
  assert.deepEqual(await coverSettings.locator('.m048-image-preview').evaluateAll(nodes=>nodes.map(x=>x.getAttribute('src'))),
   [covers.desktopImage,covers.mobileImage]);
  assert.equal(await page.locator('.canvas img[alt="Ancienne couverture"]').count(),0);
  assert.equal(await page.locator('.canvas img[alt="Illustration éditoriale"]').count(),1);
  await page.goto(origin+'/');
  const cover=page.locator('.m033-splash-image');await cover.waitFor();
  const actual=width<500?covers.mobileImage:covers.desktopImage;
  await page.waitForFunction(path=>document.querySelector('.m033-splash-image')?.currentSrc.endsWith(path),actual);
  const geometry=await cover.evaluate(img=>{
   const rect=img.getBoundingClientRect();
   return {width:rect.width,height:rect.height,bottom:rect.bottom,fit:getComputedStyle(img).objectFit,viewport:innerHeight};
  });
  if(width>700){
   assert.equal(geometry.fit,'contain');
   assert.ok(Math.abs(geometry.width-geometry.height)<2,'Desktop keeps the image’s square aspect ratio');
   assert.ok(geometry.bottom>geometry.viewport+100,'The bottom lies below the first screen');
   await page.evaluate(()=>window.scrollTo({top:document.scrollingElement.scrollHeight,behavior:'instant'}));
   assert.ok(await page.evaluate(()=>window.scrollY>100),'The visitor can scroll down');
   assert.ok(await cover.evaluate(img=>img.getBoundingClientRect().bottom<=innerHeight+1),'The bottom of the image is reachable');
  }else{
   assert.equal(geometry.fit,'cover');
   assert.ok(Math.abs(geometry.height-(geometry.viewport-62))<2,'Phone retains its existing full-screen crop');
  }
  assert.equal(await page.locator('#stage-main img[alt="Ancienne couverture"]').count(),0);
  assert.equal(await page.locator('#stage-main img[alt="Illustration éditoriale"]').count(),1);
  assert.deepEqual(mutations,[]);
  assert.deepEqual(errors,[]);
  console.log('HOME_COVER_CONTROLS_PASS '+width);
  await page.close();
 }
}finally{await browser.close();}
