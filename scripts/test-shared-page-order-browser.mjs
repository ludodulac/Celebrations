import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {handlePreparationDemo} from '../migration/cloudflare/editor-demo-preparation-page.mjs';
import {handleServerDraft} from '../migration/cloudflare/editor-server-draft-api.mjs';
import {fixture,testCookie,host,ids} from '../tests/fixtures/shared-page-order.mjs';

const url=host+'/__editor/demo-preparation?celebration=102&tab=pages';
const identity={id:102,archangel:'Gabriel',year:'2026–2027',status:'active'};
const e=fixture();
e.env.DB={prepare(sql){
 assert.match(sql,/^SELECT /);
 return {bind(){return this},async all(){
  return {results:sql.includes('FROM celebrations_celebrations')?[identity]:[]};
 }};
}};
const markup=await (await handlePreparationDemo(new Request(url),e.env)).text();
const cookie=await testCookie(e.env);
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],
 ...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
try{
 const tabs=[],writes=[];
 for(const width of [1280,390]){
  const context=await browser.newContext({viewport:{width,height:840},isMobile:width<500,hasTouch:width<500});
  const tab=await context.newPage();tabs.push(tab);tab.setDefaultTimeout(7500);
  await tab.route('**/*',async route=>{
   const request=route.request(),u=new URL(request.url());
   if(u.origin!==host)return route.abort();
   if(u.pathname==='/__editor/demo-preparation')return route.fulfill({contentType:'text/html',body:markup});
   if(u.pathname==='/api/site-identity')return route.fulfill({json:{ok:true,revision:e.get().version,memberAccessUiEnabled:true}});
   if(u.pathname==='/api/admin/editor-session')return route.fulfill({json:{ok:true,token:'a'.repeat(64),expires_at:new Date(Date.now()+3600000).toISOString()}});
   if(u.pathname==='/api/editor-open-draft'){
    const body=request.method()==='POST'?request.postData():undefined;
    if(body)writes.push(JSON.parse(body));
    const reply=await handleServerDraft(new Request(u,{method:request.method(),
     headers:{cookie,origin:host,'content-type':'application/json'},body}),e.env);
    return route.fulfill({status:reply.status,contentType:'application/json',body:await reply.text()});
   }
   if(u.pathname==='/api/admin/private-editor')return route.fulfill({json:{ok:true,revision:e.get().version,
    record:e.get().drafts['102'],pageReleases:[],spaceReleases:[],
    celebrationVisibility:'published',celebrationAccessPolicy:{mode:'PUBLIC'},
    languageRegistry:{languages:[{id:'fr',name:'Français',active:true}]}}});
   if(u.pathname==='/api/editor-media')return route.fulfill({json:{ok:true,items:[]}});
   return route.fulfill({status:404,body:'test'});
  });
  const ready=tab.waitForResponse(r=>new URL(r.url()).pathname==='/api/admin/private-editor');
  await tab.goto(url,{waitUntil:'domcontentloaded'});
  await ready;
  await tab.locator('button[data-page-id="'+ids.a+'"]').waitFor();
 }
 const [desktop,phone]=tabs;
 const pending=t=>t.locator('#save-btn').evaluate(x=>x.hasAttribute('data-save-pending'));
 const order=t=>t.locator('.general-pages-list button.item').evaluateAll(all=>all.map(x=>x.dataset.pageId));
 const move=async(t,id,label)=>{
  const row=t.locator('.general-page-row').filter({has:t.locator('button[data-page-id="'+id+'"]')});
  if(t===desktop)await row.locator('summary').hover();
  else await row.locator('summary').tap();
  await row.getByRole('button',{name:label,exact:true}).click();
 };
 await move(desktop,ids.b,'Monter');
 await desktop.getByText('✓ Ordre des pages enregistré.',{exact:true}).first().waitFor();
 assert.deepEqual(await order(desktop),[ids.home,ids.b,ids.a,ids.hidden]);
 assert.equal(await pending(desktop),false);
 assert.equal(await pending(phone),false);
 await move(phone,ids.b,'Monter');
 await phone.getByText(/La liste a changé/).waitFor();
 assert.deepEqual(await order(phone),[ids.home,ids.a,ids.b,ids.hidden]);
 await phone.getByRole('button',{name:'Fermer',exact:true}).click();
 await phone.reload({waitUntil:'domcontentloaded'});
 await phone.locator('button[data-page-id="'+ids.b+'"]').waitFor();
 assert.deepEqual(await order(phone),[ids.home,ids.b,ids.a,ids.hidden]);
 assert.equal(await pending(phone),false);
 const footerTab=host+'/__editor/demo-preparation?celebration=102&tab=footer';
 await phone.goto(footerTab,{waitUntil:'domcontentloaded'});
 const footer=phone.locator('[data-tab="footer"]');
 if(!await phone.locator('button[data-page-id="'+ids.d+'"]').isVisible())await footer.first().click();
 await move(phone,ids.d,'Monter');
 await phone.getByText('✓ Ordre des pages enregistré.',{exact:true}).first().waitFor();
 assert.deepEqual(await order(phone),[ids.d,ids.c]);
 assert.equal(await pending(phone),false);
 const edited=phone.locator('.canvas .ed[contenteditable="true"]').first();
 await edited.fill('Modification locale');
 await move(phone,ids.d,'Descendre');
 await phone.getByText('Enregistrez d’abord les modifications en cours.',{exact:true}).waitFor();
 assert.equal(await pending(phone),true);
 assert.equal(writes.length,3);
 assert.ok(writes.every(b=>b.action==='move-shared-page'&&!b.record));
 assert.equal(e.get().version,10);
 console.log('SHARED_PAGE_ORDER_BROWSER_PASS desktop / Android / stale tab / unsaved edits / reload');
}finally{await browser.close()}
