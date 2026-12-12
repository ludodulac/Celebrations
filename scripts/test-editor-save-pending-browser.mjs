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
 visibility:'published',blocks:[{id:1,kind:'text',text:'CONTENU PUBLIC DE TEST'}]};
let saved={ok:true,revision:1,record:{pages:[home],celebrationDates:{},celebrationTimes:{}},
 shared:{pages:[],homeId:''},plans:[],publishedCelebrationVisibility:{'102':'published'}};
let savedWrites=0,failNext=false;
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],
 ...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
try{
 const tabs=[];
 for(const width of [1280,390]){
  const context=await browser.newContext({viewport:{width,height:840},isMobile:width<500,hasTouch:width<500});
  const tab=await context.newPage();tabs.push(tab);tab.setDefaultTimeout(9000);
  await tab.route('**/*',async route=>{
   const request=route.request(),u=new URL(request.url());
   if(u.origin!==origin)return route.abort();
   if(u.pathname==='/__editor/demo-preparation')return route.fulfill({contentType:'text/html',body:markup});
   if(u.pathname==='/api/site-identity')return route.fulfill({json:{ok:true,revision:1,memberAccessUiEnabled:true}});
   if(u.pathname==='/api/admin/editor-session')return route.fulfill({json:{ok:true,token:'a'.repeat(64),expires_at:new Date(Date.now()+3600000).toISOString()}});
   if(u.pathname==='/api/editor-open-draft'){
    if(request.method()==='GET')return route.fulfill({json:saved});
    const body=request.postDataJSON();
    if(failNext){failNext=false;return route.fulfill({status:503,json:{ok:false,error:'Panne simulée'}});}
    if(body.expectedRevision!==saved.revision)return route.fulfill({status:409,json:{ok:false,error:'Révision modifiée'}});
    saved={...saved,record:body.record,shared:body.shared,plans:body.plans,localization:body.localization,revision:saved.revision+1};
    savedWrites++;
    return route.fulfill({json:{ok:true,revision:saved.revision,publishedPageId:body.publishPageId}});
   }
   if(u.pathname==='/api/admin/private-editor')return route.fulfill({json:{...saved,pageReleases:[],spaceReleases:[],
    celebrationVisibility:'published',celebrationAccessPolicy:{mode:'PUBLIC'},
    languageRegistry:{languages:[{id:'fr',name:'Français',active:true}]}}});
   if(u.pathname==='/api/admin/member-directory')return route.fulfill({json:{ok:true,data:{members:[]}}});
   if(u.pathname==='/api/editor-media')return route.fulfill({json:{ok:true,items:[]}});
   return route.fulfill({status:404,body:'test'});
  });
  await tab.goto(url,{waitUntil:'domcontentloaded'});
  await tab.locator('.canvas .ed[contenteditable="true"]').filter({hasText:'CONTENU PUBLIC DE TEST'}).first().waitFor();
 }
 const [desktop,phone]=tabs;
 const pending=t=>t.locator('#save-btn').evaluate(x=>x.hasAttribute('data-save-pending'));
 const color=t=>t.locator('#save-btn').evaluate(x=>getComputedStyle(x).backgroundColor);
 const edit=t=>t.locator('.canvas .ed[contenteditable="true"]').first();
 assert.equal(await pending(desktop),false);
 assert.equal(await pending(phone),false);
 await edit(desktop).fill('Édition de la première administratrice');
 assert.equal(await pending(desktop),true);
 assert.equal(await color(desktop),'rgb(249, 227, 227)');
 assert.equal(await pending(phone),false);
 await desktop.locator('#save-btn').click();
 await desktop.waitForFunction(()=>document.querySelector('#save-btn').textContent.includes('✓ Enregistré'));
 assert.equal(await pending(desktop),false);
 assert.notEqual(await color(desktop),'rgb(249, 227, 227)');
 assert.equal(await pending(phone),false);
 await phone.reload({waitUntil:'domcontentloaded'});
 await edit(phone).filter({hasText:'première administratrice'}).waitFor();
 assert.equal(await pending(phone),false);
 await edit(phone).fill('Édition locale sur le téléphone');
 assert.equal(await pending(phone),true);
 assert.equal(await color(phone),'rgb(249, 227, 227)');
 assert.equal(await pending(desktop),false);
 failNext=true;
 await phone.locator('#save-btn').click();
 await phone.locator('#save-btn.save-failed').waitFor();
 assert.equal(await pending(phone),true);
 assert.equal(await pending(desktop),false);
 await phone.locator('#save-btn').click();
 await phone.waitForFunction(()=>document.querySelector('#save-btn').textContent.includes('✓ Enregistré'));
 assert.equal(await pending(phone),false);
 assert.equal(savedWrites,2);
 console.log('SAVE_PENDING_BROWSER_PASS desktop / Android / other session / failure / confirmed retry');
}finally{await browser.close()}
