import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {handlePreparationDemo} from '../migration/cloudflare/editor-demo-preparation-page.mjs';
import {handleTrialSite} from '../migration/cloudflare/editor-trial-site-page.mjs';
import {DEFAULT_HOME_ENTRY_BUTTON} from '../migration/cloudflare/app/domain/editor-home-entry-button.mjs';

const origin='https://www.ronde-des-archanges-universelle.eu';
const id='neutral-accueil-general';
const covers={...DEFAULT_HOME_ENTRY_BUTTON,desktopImage:'/media/computer-cover.webp',mobileImage:'/media/phone-cover.webp',positionY:52,desktopPositionY:29,mobilePositionY:70};
const shared={homeId:id,pages:[{id,name:'Accueil',group:'page',visibility:'published',homeEntryButton:covers,blocks:[
 {id:'legacy',kind:'image',src:'/media/legacy-cover.webp',text:'Ancienne couverture'},
 {id:'text',kind:'text',text:'Texte de présentation'},
 {id:'illustration',kind:'image',src:'/media/editorial-image.webp',text:'Illustration éditoriale'}
]}]};
const celebration={id:101,archangel:'Michaël',year:'2026',status:'active'};
const drafts={'101':{pages:[]}};
const snapshots={version:1,shared,drafts,plans:[],published:{shared,drafts,plans:[],navigation:{title:"La Ronde des Archanges universelle"},celebrationVisibility:{'101':'published'}}};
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
 for(const [width,height] of [[1440,676],[1440,900],[1366,768],[1024,600],[390,844],[393,700],[320,568]]){
  // Mobile device emulation makes vh and svh equal. Recreate the extra
  // height reported by vh when both bars of the user's browser are present.
  const toolbarDelta=width<=700&&height<=700?(width===393?106:83):0;
  const visitorWithBars=toolbarDelta?visitorHtml.replace(
   'body{min-height:100vh;display:flex;flex-direction:column}',
   'body{min-height:calc(100vh + '+toolbarDelta+'px);display:flex;flex-direction:column}'):visitorHtml;
  if(toolbarDelta)assert.notEqual(visitorWithBars,visitorHtml,'Large vh must be simulated');
  const page=await browser.newPage({viewport:{width,height},isMobile:width<500,hasTouch:width<500});
  page.setDefaultTimeout(7500);
  const errors=[];const mutations=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==origin)return route.abort();
   if(url.pathname==='/admin')return route.fulfill({contentType:'text/html',body:adminHtml});
   if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:visitorWithBars});
   if(url.pathname==='/api/editor-publication'||url.pathname==='/api/editor-open-draft'){
    if(req.method()!=='GET'){mutations.push(url.pathname);return route.fulfill({status:405,json:{ok:false}});}
    return route.fulfill({json:snapshot});
   }
   if(url.pathname==='/api/site-identity')return route.fulfill({json:{ok:true,revision:1,memberAccessUiEnabled:false}});
   if(url.pathname==='/api/admin/editor-session')return route.fulfill({status:401,json:{ok:false}});
   if(url.pathname==='/api/editor-media')return route.fulfill({json:{ok:true,items:[]}});
   if(url.pathname.startsWith('/media/')){
    const desktopAsset=url.pathname===covers.desktopImage;
    return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="'+(desktopAsset?160:675)+'" height="'+(desktopAsset?160:1200)+'"><rect width="100%" height="100%" fill="green"/></svg>'});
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
  const desktopPreview=coverSettings.locator('.m049-home-viewport.is-desktop');
  assert.equal(await desktopPreview.locator('img').evaluate(img=>getComputedStyle(img).objectFit),'cover');
  const preview=await desktopPreview.boundingBox();
  assert.ok(Math.abs(preview.width-(1440/600)*preview.height)<3,'The editor simulates the available desktop space');
  assert.ok(await page.locator('.stage-editor.is-neutral').count(), 'General home is not in the archangel frame');
  assert.match(await page.locator('.m050-home-content-note').innerText(),/en dehors de l’image/);
  assert.equal(await coverSettings.locator('.m049-home-viewport.is-mobile img').evaluate(img=>getComputedStyle(img).objectFit),'cover');
  const positions=coverSettings.locator('input[type="range"]');
  assert.deepEqual(await positions.evaluateAll(nodes=>nodes.map(x=>Number(x.value))),[29,70]);
  await positions.nth(1).fill('38');
  assert.deepEqual(await positions.evaluateAll(nodes=>nodes.map(x=>Number(x.value))),[29,38]);
  const tops=await coverSettings.locator('.m050-device-button').evaluateAll(nodes=>nodes.map(x=>x.style.top));
  assert.match(tops[0],/29%/);assert.match(tops[1],/38%/);
  await page.goto(origin+'/');
  const cover=page.locator('.m033-splash-image');await cover.waitFor();
  const actual=width<=700?covers.mobileImage:covers.desktopImage;
  await page.waitForFunction(path=>document.querySelector('.m033-splash-image')?.currentSrc.endsWith(path),actual);
  await cover.evaluate(img=>img.decode());
  const geometry=await cover.evaluate(img=>{
   const rect=img.getBoundingClientRect(),style=getComputedStyle(img);
   const header=document.querySelector('.site-menu-bar').getBoundingClientRect();
   const scale=(style.objectFit==='cover'?Math.max:Math.min)(rect.width/img.naturalWidth,rect.height/img.naturalHeight);
   return {width:rect.width,height:rect.height,top:rect.top,bottom:rect.bottom,fit:style.objectFit,
    position:style.objectPosition,viewport:innerHeight,viewportWidth:document.documentElement.clientWidth,headerBottom:header.bottom,
    left:rect.left,overflow:getComputedStyle(img.closest('.m033-splash-enter')).overflow,
    imageWidth:img.naturalWidth*scale,imageHeight:img.naturalHeight*scale};
  });
  if(width>700){
   assert.equal(geometry.fit,'cover');
   assert.equal(geometry.position,'50% 0%');
   assert.equal(geometry.overflow,'hidden');
   assert.ok(Math.abs(geometry.top-geometry.headerBottom)<2,'Cover begins after the actual header');
   assert.ok(Math.abs(geometry.bottom-geometry.viewport)<2,'The cover stops at the bottom of the first screen');
   assert.ok(Math.abs(geometry.left)<2&&Math.abs(geometry.width-geometry.viewportWidth)<2,'The cover reaches both viewport edges');
   assert.ok(Math.abs(geometry.imageWidth-geometry.imageHeight)<2,'The square artwork is not distorted');
   assert.ok(Math.abs(geometry.width-geometry.imageWidth)<2&&geometry.imageHeight>geometry.height,'Square artwork fills the width and the excess height is cropped');
   await page.evaluate(()=>window.scrollTo({top:document.scrollingElement.scrollHeight,behavior:'instant'}));
   assert.ok(await page.evaluate(()=>window.scrollY>0),'Content below the cover remains reachable');
  }else{
   assert.equal(geometry.fit,'cover');
   assert.equal(geometry.position,'50% 0%');
   assert.ok(Math.abs(geometry.bottom-geometry.viewport)<2,
    'Cover fits available phone viewport: bottom '+geometry.bottom+' vs viewport '+geometry.viewport);
   assert.ok(Math.abs(geometry.left)<2&&Math.abs(geometry.width-geometry.viewportWidth)<2,
    'The phone cover reaches both viewport edges');
   assert.ok(geometry.imageHeight>=geometry.height-.1&&geometry.imageWidth>=geometry.width-.1,
    'No blank margins even with the browser bars visible');
   if(toolbarDelta===106)assert.ok(geometry.imageHeight>geometry.height,
    'The portrait artwork is cropped at the bottom, rather than adding margins');
  }
  const ratio=await page.locator('.m035-welcome-button').evaluate(label=>{
   const rect=label.getBoundingClientRect(),frame=label.parentElement.getBoundingClientRect();
   return (rect.top+rect.height/2-frame.top)/frame.height;
  });
  assert.ok(Math.abs(ratio-(width>700?.29:.70))<.035,'Each screen uses its own published button position');
  assert.equal(await page.locator('#stage-main img[alt="Ancienne couverture"]').count(),0);
  assert.equal(await page.locator('#stage-main img[alt="Illustration éditoriale"]').count(),1);
  assert.deepEqual(mutations,[]);
  assert.deepEqual(errors,[]);
  console.log('HOME_COVER_CONTROLS_PASS '+width+(toolbarDelta?' with toolbar delta '+toolbarDelta:''));
  await page.close();
 }
}finally{await browser.close();}
