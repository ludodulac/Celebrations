import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {handlePreparationDemo} from '../migration/cloudflare/editor-demo-preparation-page.mjs';
import {handleServerDraft} from '../migration/cloudflare/editor-server-draft-api.mjs';
import {handleEditorPublication} from '../migration/cloudflare/editor-publication-api.mjs';
import {insertCelebrationPage,orderCelebrationPages} from '../migration/cloudflare/app/domain/celebration-page-order.mjs';
import {fixture,testCookie,host,ids} from '../tests/fixtures/shared-page-order.mjs';

const days=['acces-libre','mercredi','jeudi','programme'].map((slug,i)=>({
 id:(slug==='acces-libre'?'extra-'+('c'.repeat(36)):slug)+'-102',name:['Accès libre','Mercredi','Jeudi','Programme'][i],
 group:'celebration',visibility:i===2?'hidden':'draft',
 blocks:[{id:1,kind:'heading',text:'CONTENU '+slug},{id:2,kind:'section',layout:'columns',
  columns:[[{id:3,kind:'text',text:'Colonne gauche'}],[{id:4,kind:'text',text:'Colonne droite'}]]}]
}));
const privateDay={...days[1],id:'page:550e8400-e29b-41d4-a716-446655440000',name:'Vendredi',celebrationId:'102',
 privateManaged:true,accessPolicy:{mode:'ALL_PRIVATE_TYPES'},publicationStatus:'draft'};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,headless:true,args:['--no-sandbox']});
try {
 for(const width of [1280,390]){
  const e=fixture([...days,privateDay]);
  e.env.DB={prepare(sql){
   assert.match(sql,/^SELECT /);
   return {bind(){return this},async all(){
    return {results:sql.includes('FROM celebrations_celebrations')?
     [{id:102,archangel:'Gabriel',year:'2026–2027',status:'active'}]:[]};
   }};
  }};
  const desktop=width>500;
  const url=host+'/__editor/demo-preparation?celebration=102&tab='+(desktop?'celebrations':'pages');
  const markup=await (await handlePreparationDemo(new Request(url),e.env)).text();
  const cookie=await testCookie(e.env);
  const tab=await browser.newPage({viewport:{width,height:840},isMobile:!desktop,hasTouch:!desktop});
  tab.setDefaultTimeout(7500);
  const errors=[],commands=[],added=[];
  tab.on('pageerror',error=>errors.push(error.message));
  let canonicalOrder,deletedPrivate=false,legacyDeletes=0;
  await tab.route('**/*',async route=>{
   const request=route.request(),u=new URL(request.url());
   if(u.origin!==host)return route.abort();
   if(u.pathname==='/__editor/demo-preparation')return route.fulfill({contentType:'text/html',body:markup});
   if(u.pathname==='/api/site-identity')return route.fulfill({json:{ok:true,revision:e.get().version,memberAccessUiEnabled:true}});
   if(u.pathname==='/api/admin/editor-session')return route.fulfill({json:{ok:true,token:'a'.repeat(64),expires_at:new Date(Date.now()+3600000).toISOString()}});
   if(['/api/editor-open-draft','/api/editor-publication'].includes(u.pathname)){
    if(request.postData()?.includes('delete-page'))legacyDeletes++;
    const handler=u.pathname==='/api/editor-open-draft'?handleServerDraft:handleEditorPublication;
    const r=await handler(new Request(u,{method:request.method(),
     headers:{cookie,origin:host,'content-type':'application/json'},body:request.method()==='POST'?request.postData():undefined}),e.env);
    return route.fulfill({status:r.status,contentType:'application/json',body:await r.text()});
   }
   if(u.pathname==='/api/admin/private-editor'){
    const record=e.get().drafts['102'];record.pages.push(...added);
    if(deletedPrivate)record.pages=record.pages.filter(p=>p.id!==privateDay.id);
    let createdPageId;
    if(request.method()==='POST'){
     const command=JSON.parse(request.postData());commands.push(command);
     if(command.action==='delete'){
      assert.equal(command.id,privateDay.id);assert.equal(command.expectedRevision,e.get().version);
      deletedPrivate=true;record.pages=record.pages.filter(p=>p.id!==privateDay.id);
     }else if(command.action==='move-celebration-page'){
      canonicalOrder=insertCelebrationPage(record.pages,canonicalOrder,command.id,command.neighborId,command.before,command.expectedOrder);
      assert.ok(canonicalOrder);
     }else if(command.action==='duplicate-page'){
      const source=record.pages.find(p=>p.id===command.id);
      assert.equal(source.privateManaged,true);
      createdPageId='page:duplicate-private';
      const copy={...structuredClone(source),id:createdPageId,name:command.name};
      added.push(copy);record.pages.push(copy);
     }else assert.fail(command.action);
    }
    record.pages=orderCelebrationPages(record.pages,canonicalOrder);
    return route.fulfill({json:{ok:true,revision:e.get().version,record,pageReleases:[],spaceReleases:[],
     celebrationVisibility:'published',celebrationAccessPolicy:{mode:'PUBLIC'},
     languageRegistry:{languages:[{id:'fr',name:'Français',active:true}]},createdPageId}});
   }
   if(u.pathname==='/api/editor-media')return route.fulfill({json:{ok:true,items:[]}});
   return route.fulfill({status:404,body:'test'});
  });
  await tab.goto(url,{waitUntil:'domcontentloaded'});
  const row=pageId=>tab.locator('.general-page-row').filter({has:tab.locator('button[data-page-id="'+pageId+'"]')});
  async function options(pageId){
   const menu=row(pageId).locator('summary');
   if(desktop)await menu.hover();else if(!await menu.evaluate(el=>el.parentElement.open))await menu.tap();
   return row(pageId);
  }

  const id=desktop?privateDay.id:ids.a;
  const protectedId=desktop?'mercredi-102':ids.home;
  await row(id).waitFor();
  assert.equal(await (await options(protectedId)).getByText('Supprimer la page',{exact:true}).count(),0);
  if(!desktop)await row(protectedId).locator('summary').tap();
  async function dialog(){
   await (await options(id)).getByRole('button',{name:'Supprimer la page',exact:true}).click();
   const d=tab.getByRole('dialog',{name:'Supprimer la page'});
   await d.waitFor();assert.match(await d.innerText(),/médiathèque/);return d;
  }
  await (await dialog()).getByRole('button',{name:'Annuler',exact:true}).click();
  assert.equal(commands.length,0);assert.equal(legacyDeletes,0);assert.equal(await row(id).count(),1);
  await (await dialog()).getByRole('button',{name:'Supprimer',exact:true}).click();
  await tab.getByText('✓ Page supprimée.',{exact:true}).first().waitFor();
  assert.equal(await row(id).count(),0);
  assert.equal(desktop?deletedPrivate:legacyDeletes===1,true);
  await tab.reload({waitUntil:'domcontentloaded'});
  await row(protectedId).waitFor();
  assert.equal(await row(id).count(),0);
  assert.deepEqual(errors,[]);
  console.log('EDITOR_PAGE_DELETE_BROWSER_PASS '+width);
  await tab.close();
 }
}finally{await browser.close()}
