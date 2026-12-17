import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {handlePreparationDemo} from '../migration/cloudflare/editor-demo-preparation-page.mjs';
import worker from '../migration/cloudflare/production-worker.mjs';

const origin='https://ronde-des-archanges-universelle.eu';
const adminUrl=origin+'/admin?celebration=102&tab=celebrations';
const identity={id:102,archangel:'Gabriel',year:'2026–2027',status:'active'};
const drive='https://drive.google.com/file/d/FictionalAudioKey1234/view?resourcekey=0-Fictionalkey';
const embed='https://drive.google.com/file/d/FictionalAudioKey1234/preview?resourcekey=0-Fictionalkey';
const local='/media/new/00000000-0000-4000-8000-000000000022.mp3';
const draftDrive='https://drive.google.com/file/d/SeparateFictionalAudioDraft/view';
const pageId='accueil-celebration-102';
const makePage=(id,name,visibility,blocks)=>({id,name,group:'celebration',visibility,blocks});
const start=()=>({pages:[
 makePage(pageId,'Accueil de la célébration','published',[
  {id:'one-section',kind:'section',layout:'single',columns:[[{id:'active-audio',kind:'audio',text:'Titre de départ',src:''}],[]]},
  {id:'local-section',kind:'section',layout:'single',columns:[[{id:'hosted-audio',kind:'audio',text:'MP3 historique',src:local}],[]]}
 ]),
 makePage('jeudi-102','Jeudi','draft',[{id:'secret-audio',kind:'audio',text:'Brouillon réservé',src:draftDrive}])
]});
const db={prepare(sql){return {bind(){return this},async all(){return {results:
 sql.includes('FROM celebrations_celebrations')?[identity]:
 sql.includes('FROM celebrations_steps')?[{id:1,step_key:pageId,label:'Accueil de la célébration',celebration_id:102,body_text:''}]:[]};}}}};
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],
 ...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
try{
 for(const width of [1280,390]){
  let rev=1,record=start(),published=start();
  const home={id:'neutral-accueil-general',name:'Accueil',group:'page',visibility:'published',blocks:[]};
  let shared={pages:[home],homeId:home.id,celebrationVisibility:{'102':'published'}},plans=[],localization=null;
  const state=()=>({version:rev,shared,drafts:{'102':record},plans:[],
   published:{shared,drafts:{'102':published},plans:[],celebrationVisibility:{'102':'published'}}});
  const env={DB:db,EDITOR_BUCKET:{async get(key){return key==='editor-trials/server-drafts-v1.json'?
   {etag:'test',text:async()=>JSON.stringify(state())}:null}}};
  const mobile=width<500;
  const page=await browser.newPage({viewport:{width,height:820},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  page.setDefaultTimeout(7500);
  const errors=[],frames=[];
  page.on('pageerror',error=>errors.push(String(error)));
  await page.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.origin==='https://drive.google.com'){
    frames.push(url.href);
    return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Simulation Drive</title><p>Lecteur fictif</p>'});
   }
   if(url.origin!==origin)return route.abort();
   if(url.pathname==='/api/editor-open-draft'){
    if(request.method()==='POST'){
     const body=request.postDataJSON();
     ({record,shared,plans,localization}=structuredClone(body));rev++;
     return route.fulfill({json:{ok:true,revision:rev,publishedPageId:body.publishPageId,updatedAt:new Date().toISOString()}});
    }
    return route.fulfill({json:{ok:true,revision:rev,record,shared,plans,localization,publishedCelebrationVisibility:{'102':'published'}}});
   }
   if(url.pathname==='/api/admin/editor-session')return route.fulfill({json:{ok:true,token:'a'.repeat(64),expires_at:new Date(Date.now()+3600000).toISOString()}});
   if(url.pathname==='/api/admin/private-editor')return route.fulfill({json:{ok:true,revision:1,record:{pages:[record.pages[0]],spaces:[]},pageReleases:[],spaceReleases:[],celebrationVisibility:'published',celebrationAccessPolicy:{mode:'PUBLIC'},languageRegistry:{languages:[{id:'fr',name:'Français',active:true}]}}});
   if(url.pathname==='/api/site-identity')return route.fulfill({json:{ok:true,revision:1,memberAccessUiEnabled:false}});
   if(url.pathname==='/api/editor-media')return route.fulfill({json:{ok:true,items:[]}});
   if(url.pathname===local)return route.fulfill({status:200,contentType:'audio/mpeg',body:''});
   if(request.method()!=='GET')return route.fulfill({status:405,json:{ok:false}});
   const response=url.pathname==='/admin'?await handlePreparationDemo(new Request(url),env):await worker.fetch(new Request(url),env,{});
   await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
  });
  await page.goto(adminUrl,{waitUntil:'domcontentloaded'});
  await page.locator('.m031-rail-pages [data-page-id="'+pageId+'"]').click();
  const audio=page.locator('.block[data-id="active-audio"]');
  await audio.locator('.audio-title-caption').click();
  await audio.getByLabel('Titre du lecteur audio').fill('Méditation du jeudi');
  await audio.getByRole('textbox',{name:/Lien Google Drive/}).fill(drive);
  await audio.getByRole('textbox',{name:/Lien Google Drive/}).press('Tab');
  assert.equal(await audio.locator('.audio-title-caption').textContent(),'Méditation du jeudi');
  assert.equal(frames.length,0);
  await audio.getByRole('button',{name:'▶ Écouter l’audio'}).click();
  assert.equal(await audio.locator('iframe').getAttribute('src'),embed);
  assert.equal(await audio.locator('iframe').getAttribute('title'),'Méditation du jeudi');
  assert.equal(await audio.getByRole('link',{name:'Ouvrir dans Google Drive'}).getAttribute('href'),drive);
  await page.locator('#save-btn').click();
  await page.waitForFunction(()=>document.querySelector('#status')?.textContent?.includes('revérifiées après enregistrement'));
  assert.ok(JSON.stringify(record).includes('Méditation du jeudi'));
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('.m031-rail-pages [data-page-id="'+pageId+'"]').click();
  await audio.locator('.audio-title-caption').click();
  assert.equal(await audio.getByLabel('Titre du lecteur audio').inputValue(),'Méditation du jeudi');
  assert.equal(await audio.getByRole('textbox',{name:/Lien Google Drive/}).inputValue(),drive);
  published=structuredClone(record); // simulate an explicitly published revision, not a local-cache preview
  await page.evaluate(()=>localStorage.clear());
  await page.goto(origin+'/?celebration=102&page=accueil-celebration');
  const visitor=page.locator('#stage-main');
  await visitor.getByText('Méditation du jeudi',{exact:true}).waitFor();
  assert.equal(await visitor.locator('iframe').count(),0);
  assert.equal(await visitor.getByText('Brouillon réservé',{exact:true}).count(),0);
  assert.equal(await visitor.getByLabel('MP3 historique').getAttribute('src'),local);
  await visitor.getByRole('button',{name:'▶ Écouter l’audio'}).click();
  const frame=visitor.locator('iframe');
  assert.equal(await frame.getAttribute('src'),embed);
  assert.equal(await frame.getAttribute('referrerpolicy'),'no-referrer');
  assert.equal(await visitor.getByRole('link',{name:'Ouvrir dans Google Drive'}).getAttribute('href'),drive);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No horizontal overflow');
  assert.deepEqual(errors,[]);
  console.log('DRIVE_AUDIO_TITLE_ADMIN_VISITOR_PASS',width);
  await page.close();
 }
}finally{await browser.close();}
