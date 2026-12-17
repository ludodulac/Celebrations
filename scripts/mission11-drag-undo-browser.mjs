// M11: real Chromium pointer interactions against a synthetic celebration.
// All requests are blocked or served locally; no live D1, R2 or publication.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {handlePreparationDemo,STAGES} from '../migration/cloudflare/editor-demo-preparation-page.mjs';

const HOST='https://celebrations-exit-staging.rondes.workers.dev';
const steps=STAGES.map((s,i)=>({id:200+i,celebration_id:101,label:s.label,
 step_key:s.slug+'-101',start_date:'2026-10-07',
 body_text:'Exemple fictif '+s.label}));
const env={DB:{prepare(sql){assert.ok(sql.trim().startsWith('SELECT '));
 return {bind(){return {async all(){
  if(sql.includes('FROM celebrations_celebrations'))
   return {results:[{id:101,archangel:'Michaël',year:'2026',status:'active'}]};
  if(sql.includes('FROM celebrations_steps'))return {results:steps};
  return {results:[]};
 }}}};
}}};
const rendered=await handlePreparationDemo(
 new Request(HOST+'/__editor/demo-preparation?celebration=101'),env);
assert.equal(rendered.status,200);
let html=await rendered.text();
const match=html.match(/window\.__PREPARATION_SEED__=([\s\S]*?);<\/script>/);
assert.ok(match);
const seed=JSON.parse(match[1]),wed=seed.pages.find(p=>p.id==='mercredi-101');
assert.ok(wed);
wed.blocks=[
 {id:410,kind:'heading',text:'Titre pour déplacement',align:'left'},
 {id:411,kind:'text',text:'Texte de destination',align:'left'},
 {id:412,kind:'section',layout:'columns',columns:[
  [{id:413,kind:'image',src:'/media/faux-visuel.png',text:'Image fictive',widthPct:48}],
  [{id:414,kind:'video',href:'/media/fausse-video.mp4',text:'Vidéo fictive',cover:'/media/faux-visuel.png'}]],
  style:{border:'none',color:'#d7dde5',shadow:false,width:1}}
];
html=html.replace(match[0],
 'window.__PREPARATION_SEED__='+JSON.stringify(seed).replace(/</g,'\\u003c')+';<\/script>');
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath:process.env.CHROMIUM_EXECUTABLE||undefined});
let requests=0,errors=[];
const tinyPng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aMbYAAAAASUVORK5CYII=','base64');
const context=await browser.newContext({viewport:{width:1280,height:900},
 serviceWorkers:'block',reducedMotion:'reduce',locale:'fr-FR'});
const initialDraft={
 ok:true,revision:0,record:{pages:seed.pages.filter(p=>p.group==='celebration')},
 plans:[],shared:{pages:seed.pages.filter(p=>p.group==='page'),homeId:'neutral-accueil-general'},
 mediaCatalogue:[]
};
async function bindFixture(page,store){
 page.setDefaultTimeout(10000);
 page.on('pageerror',err=>errors.push(String(err.message||err)));
 await page.route('**/*',route=>{
  const r=route.request(),url=new URL(r.url()),method=r.method();
  if(url.origin!==HOST){requests++;return route.abort('blockedbyclient')}
  if(url.pathname==='/__editor/demo-preparation'&&method==='GET')
   return route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:html});
  if(url.pathname==='/api/editor-open-draft'&&method==='GET')
   return route.fulfill({status:200,json:store.post?{ok:true,revision:1,...store.post}:initialDraft});
  if(url.pathname==='/api/editor-open-draft'&&method==='POST'){
   store.post=r.postDataJSON();
   return route.fulfill({status:200,json:{ok:true,revision:1,updatedAt:new Date().toISOString()}});
  }
  if(url.pathname==='/api/editor-media'&&method==='GET')
   return route.fulfill({status:200,json:{ok:true,items:[],media:[]}});
  if(url.pathname.startsWith('/media/'))
   return route.fulfill({status:200,contentType:'image/png',body:tinyPng});
  if(method!=='GET'){requests++;return route.fulfill({status:405,body:'Blocked by M11'})}
  return route.fulfill({status:404,body:'Fixture only'});
 });
}
try{
 const page=await context.newPage(),store={post:null};
 await bindFixture(page,store);
 const response=await page.goto(HOST+'/__editor/demo-preparation?celebration=101',
  {waitUntil:'domcontentloaded'});
 assert.equal(response.status(),200);
 await page.locator('.list .item').filter({hasText:'Mercredi'}).first().click();
 await page.locator('.canvas>.block[data-id="410"]').waitFor();
 const rootIds=()=>page.locator('.canvas>.block[data-id]').evaluateAll(
  nodes=>nodes.map(node=>node.dataset.id));
 assert.deepEqual(await rootIds(),['410','411']);
 assert.equal(await page.locator('.canvas .content-section').count(),1);
 const move=async(sourceSelector,destSelector)=>{
  const from=page.locator(sourceSelector),dest=page.locator(destSelector);
  await from.scrollIntoViewIfNeeded();
  if(sourceSelector.includes('.editor-move-handle')){
   // The prior text gesture can leave the element selected; the deliberate
   // element grip has always appeared only over an unselected element.
   await page.locator('.canvas').evaluate(canvas=>canvas.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true})));
   await from.locator('..').hover({position:{x:24,y:16}});
  }
  const a=await from.boundingBox();assert.ok(a,'Drag handle present');
  const b=await dest.boundingBox();assert.ok(b,'Destination present');
  const start={x:a.x+a.width/2,y:a.y+a.height/2};
  const finish={x:b.x+b.width/2,y:b.y+b.height/2};
  await page.mouse.move(start.x,start.y);
  await page.mouse.down();
  await page.mouse.move(start.x+9,start.y+8,{steps:3});
  await page.mouse.move(finish.x,finish.y,{steps:16});
  const debug=await page.evaluate(()=>{
   const q=s=>[...document.querySelectorAll(s)].map(x=>x.dataset.id||x.dataset.sectionId||x.className);
   return {dragSources:q('.editor-drag-source'),ghosts:q('.editor-drag-ghost'),
    targetInto:q('.editor-drop-into'),targetBefore:q('.editor-drop-before'),
    targetAfter:q('.editor-drop-after'),targetCol:q('.editor-drop-column'),
    underPointer:document.elementFromPoint(window.innerWidth/2,window.innerHeight/2)?.className||null};
  });
  console.log('M11_DRAG_HOVER '+JSON.stringify({sourceSelector,destSelector,debug}));
  await page.mouse.up();
 };
 // Pointer-down on an UNSELECTED title must not reorder the page.
 await move('.canvas>.block[data-id="410"] .ed',
  '.canvas>.block[data-id="411"]');
 assert.deepEqual(await rootIds(),['410','411']);
 assert.equal(await page.locator('.canvas .content-section').count(),1);
 // An explicit handle is deliberate, even if the source is not selected.
 await move('.canvas>.block[data-id="410"] .editor-move-handle',
  '.canvas>.block[data-id="411"]');
 const grouped=await page.locator('.canvas .content-section').evaluateAll(
  sections=>sections.map(section=>[...section.querySelectorAll('.block[data-id]')]
   .map(block=>block.dataset.id)));
 console.log('M11_AFTER_GROUP '+JSON.stringify({grouped,root:await rootIds()}));
 assert.ok(grouped.some(ids=>ids.length===2&&[...ids].sort().join(',')==='410,411'),
  'Handle can group original title with target without cloning');
 assert.equal(await page.locator('#undo-btn').isDisabled(),false);
 await page.locator('#undo-btn').click();
 assert.deepEqual(await rootIds(),['410','411'],'Undo restores original root blocks');
 assert.equal(await page.locator('.canvas .content-section').count(),1);
 // Drag original image across both columns, then undo again.
 await move('.content-section[data-section-id="412"] .block[data-id="413"] .editor-move-handle',
  '.content-section[data-section-id="412"] .block[data-id="414"]');
 const right=page.locator('.content-section[data-section-id="412"] .section-column[data-column-index="1"]');
 const rightIds=()=>right.locator('.block[data-id]').evaluateAll(
  nodes=>nodes.map(x=>x.dataset.id));
 assert.deepEqual((await rightIds()).sort(),['413','414']);
 await page.locator('#undo-btn').click();
 assert.deepEqual(await rightIds(),['414'],'Undo returns image to left column');
 assert.equal(await page.locator('.content-section[data-section-id="412"] .section-column[data-column-index="0"] .block[data-id="413"]').count(),1);
 const section=page.locator('.canvas>.content-section[data-section-id="412"]');
 const grip=section.getByRole('button',{name:'Déplacer le bloc entier'});
 const title=page.locator('.canvas>.block[data-id="410"]');
 const order=()=>page.locator('.canvas>.block[data-id], .canvas>.content-section[data-section-id]').evaluateAll(
  elems=>elems.map(el=>el.dataset.id||el.dataset.sectionId));
 await page.mouse.move(10,10);
 await grip.evaluate(el=>Promise.all(el.getAnimations().map(anim=>anim.finished)));
 assert.equal(await grip.evaluate(el=>getComputedStyle(el).opacity),'0');
 await section.hover({position:{x:80,y:18}});
 await grip.evaluate(el=>Promise.all(el.getAnimations().map(anim=>anim.finished)));
 assert.equal(await grip.evaluate(el=>getComputedStyle(el).opacity),'1');
 const from=await grip.boundingBox(),to=await title.boundingBox();
 assert.ok(from&&to);
 await page.mouse.move(from.x+from.width/2,from.y+from.height/2);
 await page.mouse.down();
 await page.mouse.move(to.x+to.width/2,to.y+8,{steps:16});
 assert.equal(await title.evaluate(el=>el.classList.contains('editor-drop-before')),true);
 await page.mouse.up();
 assert.deepEqual(await order(),['412','410','411']);
 const imageLocation=()=>section.locator('.section-column').first().locator('[data-id="413"]').count();
 assert.equal(await imageLocation(),1);
 assert.equal(await page.locator('#save-btn').innerText(),'Enregistrer •');
 await page.locator('#undo-btn').click();
 assert.deepEqual(await order(),['410','411','412']);
 await grip.focus();
 await grip.press('ArrowUp');
 assert.deepEqual(await order(),['410','412','411']);
 assert.equal(await grip.evaluate(el=>document.activeElement===el),true);
 assert.equal(await imageLocation(),1);
 await grip.press('Enter');
 await page.getByRole('dialog',{name:'Déplacer le bloc entier'}).getByRole('button',{name:'Monter le bloc'}).click();
 assert.deepEqual(await order(),['412','410','411']);
 assert.equal(await page.getByRole('dialog',{name:'Déplacer le bloc entier'}).count(),0);
 assert.equal(store.post,null,'Moves and Undo do not save until explicitly requested');
 await Promise.all([
  page.waitForResponse(resp=>new URL(resp.url()).pathname==='/api/editor-open-draft'&&resp.request().method()==='POST'),
  page.locator('#save-btn').click()
 ]);
 const saved=store.post.record.pages.find(p=>p.id==='mercredi-101').blocks;
 assert.deepEqual(saved.map(b=>String(b.id)),['412','410','411']);
 assert.deepEqual(saved[0].columns.map(items=>items.map(x=>String(x.id))),[['413'],['414']]);
 await page.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('pages et traductions revérifiées'));
 await page.reload({waitUntil:'domcontentloaded'});
 await page.locator('.list .item').filter({hasText:'Mercredi'}).first().click();
 assert.deepEqual(await order(),['412','410','411']);
 await page.locator('#preview-btn').click();
 assert.equal(await grip.count(),0,'The visitor-style preview never shows editor grips');
 const touch=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'fr-FR'});
 try{
  const phone=await touch.newPage(),touchStore={post:null};
  await bindFixture(phone,touchStore);
  await phone.goto(HOST+'/__editor/demo-preparation?celebration=101',{waitUntil:'domcontentloaded'});
  await phone.locator('.list .item').filter({hasText:'Mercredi'}).first().tap();
  const touchGrip=phone.getByRole('button',{name:'Déplacer le bloc entier'});
  await touchGrip.waitFor();
  assert.ok(await touchGrip.evaluate(el=>getComputedStyle(el).opacity==='1'&&el.getBoundingClientRect().width>=44));
  await touchGrip.tap();
  await phone.getByRole('dialog',{name:'Déplacer le bloc entier'}).getByRole('button',{name:'Monter le bloc'}).tap();
  assert.deepEqual(await phone.locator('.canvas>.block[data-id], .canvas>.content-section[data-section-id]').evaluateAll(
   elems=>elems.map(el=>el.dataset.id||el.dataset.sectionId)),['410','412','411']);
  assert.equal(touchStore.post,null);
 }finally{await touch.close()}
 assert.equal(requests,0,'No production or publication traffic');
 assert.deepEqual(errors,[],'No JavaScript error in the real browser');
 console.log('M11_DRAG_UNDO_BROWSER_PASS '+JSON.stringify({
  grouped:true,columnMove:true,undoGroup:true,undoColumn:true,sectionDrag:true,sectionKeys:true,sectionSaved:true,touchMenu:true,
  unselectedDoesNotDrag:true,requests,jsErrors:errors.length}));
}finally{await context.close();await browser.close()}
