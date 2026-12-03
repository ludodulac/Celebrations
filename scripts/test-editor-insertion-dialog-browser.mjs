import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {handlePreparationDemo} from '../migration/cloudflare/editor-demo-preparation-page.mjs';

const origin='https://www.ronde-des-archanges-universelle.eu';
const url=origin+'/admin?celebration=101';
const identity={id:101,archangel:'Michaël',year:'2026',status:'active'};
const env={DB:{prepare(sql){return {bind(){return this},async all(){
 return {results:sql.includes('FROM celebrations_celebrations')?[identity]:[]};
}}}}};
const response=await handlePreparationDemo(new Request(url),env);
assert.equal(response.status,200);
const html=await response.text();
const home={id:'neutral-accueil-general',name:'Accueil général',group:'page',visibility:'published',blocks:[
 {id:'old-title',kind:'heading',text:'Titre à conserver'},
 {id:'columns',kind:'section',layout:'columns',columns:[[],[]]}
]};
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],
 ...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
try{
 for(const [width,height] of [[1366,700],[390,620]]){
  const page=await browser.newPage({viewport:{width,height},isMobile:width<500,hasTouch:width<500});
  page.setDefaultTimeout(4500);
  const writes=[],errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',async route=>{
   const request=route.request(),u=new URL(request.url());
   if(u.origin!==origin)return route.abort();
   if(request.method()!=='GET'){if(u.pathname!=='/api/admin/editor-session')writes.push(u.pathname);return route.fulfill({status:405,json:{ok:false}});}
   if(u.pathname==='/admin')return route.fulfill({contentType:'text/html',body:html});
   if(u.pathname==='/api/editor-open-draft')return route.fulfill({json:{ok:true,revision:1,record:{pages:[]},
    shared:{pages:[home],homeId:home.id},plans:[],publishedCelebrationVisibility:{'101':'published'}}});
   if(u.pathname==='/api/site-identity')return route.fulfill({json:{ok:true,revision:1,memberAccessUiEnabled:false}});
   if(u.pathname==='/api/editor-media')return route.fulfill({json:{ok:true,items:[]}});
   return route.fulfill({status:404,json:{ok:false}});
  });
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.locator('[data-tab="pages"]').click();
  const dialog=page.locator('dialog.editor-insert-dialog[open]');
  const checkCentered=async()=>{
   await dialog.waitFor();
   const g=await dialog.evaluate(el=>{const r=el.getBoundingClientRect();return {
    cx:(r.left+r.right)/2,cy:(r.top+r.bottom)/2,top:r.top,bottom:r.bottom,
    vw:innerWidth,vh:innerHeight,isModal:el.matches(':modal')};
   });
   assert.ok(g.isModal,'The menu is in the native top layer');
   assert.ok(Math.abs(g.cx-g.vw/2)<3&&Math.abs(g.cy-g.vh/2)<3,'Centered: '+JSON.stringify(g));
   assert.ok(g.top>=0&&g.bottom<=g.vh,'Menu is contained in the viewport');
  };
  const blue=page.getByRole('button',{name:'Ajouter une zone',exact:true}).last();
  await blue.focus();
  await blue.press('Enter');
  await checkCentered();
  await dialog.getByRole('button',{name:'Deux colonnes',exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await page.locator('dialog.editor-insert-dialog').waitFor({state:'detached'});
  assert.equal(await blue.getAttribute('aria-expanded'),'false');
  const current=page.locator('.content-section[data-section-id="columns"]');
  for(const name of ['Titre','Texte','Titre événement','Bouton']){
   const green=current.getByRole('button',{name:'Ajouter à gauche',exact:true});
   await green.focus();
   await green.press('Enter');
   await checkCentered();
   await dialog.getByRole('button',{name,exact:true}).click();
   await page.locator('dialog.editor-insert-dialog').waitFor({state:'detached'});
  }
  assert.equal(await current.locator('.section-column').first().locator(':scope > .block').count(),4);
  const old=page.locator('.block[data-id="old-title"]');
  await old.locator('.ed').evaluate(el=>el.click());
  await old.getByRole('button',{name:'Ajouter dans ce bloc',exact:true}).click();
  await checkCentered();
  await dialog.getByRole('button',{name:'Texte',exact:true}).click();
  await page.locator('dialog.editor-insert-dialog').waitFor({state:'detached'});
  assert.equal(await page.locator('.block[data-id="old-title"] .ed').textContent(),'Titre à conserver');
  assert.deepEqual(writes,[],'Adding menu choices must not save or publish spontaneously');
  const outline=target=>target.evaluate(el=>{
   const css=getComputedStyle(el);
   return [css.outlineColor,css.outlineStyle,css.outlineWidth,css.outlineOffset];
  });
  const elementOutline=['rgb(227, 230, 233)','solid','1px','0px'];
  await page.mouse.move(0,0);
  assert.equal(await old.evaluate(el=>el.matches(':hover,.is-selected')),false);
  assert.deepEqual(await outline(old),elementOutline,'The original block is now nested in a section');
  assert.deepEqual(await outline(current),['rgb(163, 227, 173)','dashed','1px','3px']);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('[data-tab="pages"]').click();
  assert.equal(await old.evaluate(el=>el.matches(':hover,.is-selected')),false);
  assert.deepEqual(await outline(old),elementOutline,'A standalone block also shows its contour');
  await page.locator('#preview-btn').press('Enter');
  assert.equal((await outline(old))[0],'rgba(0, 0, 0, 0)','The draft preview still has no resting outline');
  assert.deepEqual(errors,[]);
  console.log('CENTERED_INSERTION_DIALOG_PASS '+width);
  await page.close();
 }
}finally{await browser.close();}
