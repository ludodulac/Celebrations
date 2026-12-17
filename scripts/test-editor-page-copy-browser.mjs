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
const privateDay={...days[1],id:'vendredi-102',name:'Vendredi',celebrationId:'102',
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
  let canonicalOrder;
  await tab.route('**/*',async route=>{
   const request=route.request(),u=new URL(request.url());
   if(u.origin!==host)return route.abort();
   if(u.pathname==='/__editor/demo-preparation')return route.fulfill({contentType:'text/html',body:markup});
   if(u.pathname==='/api/site-identity')return route.fulfill({json:{ok:true,revision:e.get().version,memberAccessUiEnabled:true}});
   if(u.pathname==='/api/admin/editor-session')return route.fulfill({json:{ok:true,token:'a'.repeat(64),expires_at:new Date(Date.now()+3600000).toISOString()}});
   if(['/api/editor-open-draft','/api/editor-publication'].includes(u.pathname)){
    const handler=u.pathname==='/api/editor-open-draft'?handleServerDraft:handleEditorPublication;
    const r=await handler(new Request(u,{method:request.method(),
     headers:{cookie,origin:host,'content-type':'application/json'},body:request.method()==='POST'?request.postData():undefined}),e.env);
    return route.fulfill({status:r.status,contentType:'application/json',body:await r.text()});
   }
   if(u.pathname==='/api/admin/private-editor'){
    const record=e.get().drafts['102'];record.pages.push(...added);
    let createdPageId;
    if(request.method()==='POST'){
     const command=JSON.parse(request.postData());commands.push(command);
     if(command.action==='move-celebration-page'){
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
   if(desktop)await menu.hover();else await menu.tap();
   return row(pageId);
  }
  async function duplicate(pageId,name){
   await (await options(pageId)).getByRole('button',{name:'Dupliquer la page',exact:true}).click();
   const dialog=tab.getByRole('dialog');
   await dialog.getByLabel('Nom de la copie').fill(name);
   await dialog.getByRole('button',{name:'Créer la copie'}).click();
  }
  if(desktop){
   const from=row('programme-102').locator('.celebration-drag-handle'),to=row('mercredi-102');
   await from.waitFor();await from.scrollIntoViewIfNeeded();
   const a=await from.boundingBox(),b=await to.boundingBox();
   await tab.mouse.move(a.x+a.width/2,a.y+a.height/2);await tab.mouse.down();
   await tab.mouse.move(b.x+Math.min(70,b.width/2),b.y+3,{steps:10});await tab.mouse.up();
   await tab.getByText('✓ Ordre des pages enregistré.',{exact:true}).first().waitFor();
   assert.equal(commands.at(-1).id,'programme-102');
   assert.equal(commands.at(-1).neighborId,'mercredi-102');
   const original=e.get().drafts['102'].pages.find(p=>p.id==='jeudi-102');
   await duplicate(original.id,'Jour dupliqué');
   await tab.getByText('✓ Copie créée en brouillon. La page d’origine n’a pas changé.',{exact:true}).waitFor();
   const copied=e.get().drafts['102'].pages.find(p=>p.name==='Jour dupliqué');
   assert.match(copied.id,/^extra-.+-102$/);
   assert.equal(copied.visibility,'draft');assert.notEqual(copied.blocks[0].id,original.blocks[0].id);
   assert.deepEqual(e.get().drafts['102'].pages.find(p=>p.id===original.id),original);
   assert.equal(e.get().published.drafts['102'].pages.some(p=>p.id===copied.id),false);
   const reloaded=tab.waitForResponse(r=>new URL(r.url()).pathname==='/api/admin/private-editor');
   await tab.reload({waitUntil:'domcontentloaded'});await reloaded;
   await row(copied.id).waitFor();
   const opt=await options(copied.id);
   await opt.getByRole('button',{name:'Modifier le nom',exact:true}).click();
   const dialog=tab.getByRole('dialog');
   await dialog.locator('input').fill('Jour renommé');
   await dialog.getByRole('button',{name:'Valider',exact:true}).click();
   await tab.getByText('✓ Nom du menu modifié',{exact:false}).first().waitFor();
   assert.equal(e.get().drafts['102'].pages.find(p=>p.id===copied.id).menuLabel,'Jour renommé');
   await duplicate(privateDay.id,'Vendredi copié');
   await tab.getByText('✓ Copie créée en brouillon, avec les mêmes restrictions d’accès.',{exact:true}).waitFor();
   assert.equal(commands.at(-1).action,'duplicate-page');
   assert.deepEqual(added[0].accessPolicy,privateDay.accessPolicy);
   assert.equal(added[0].publicationStatus,'draft');
  }else{
   await row(ids.a).waitFor();
   await duplicate(ids.a,'Page A dupliquée');
   await tab.getByText('✓ Copie créée en brouillon. La page d’origine n’a pas changé.',{exact:true}).waitFor();
   const copied=e.get().shared.pages.find(p=>p.name==='Page A dupliquée');
   assert.match(copied.id,/^neutral-/);assert.equal(copied.visibility,'draft');
   assert.equal(e.get().published.shared.pages.some(p=>p.id===copied.id),false);
  }
  assert.deepEqual(errors,[]);
  console.log('EDITOR_PAGE_COPY_BROWSER_PASS '+width);
  await tab.close();
 }
}finally{await browser.close()}
