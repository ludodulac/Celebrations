import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {handlePreparationDemo} from '../migration/cloudflare/editor-demo-preparation-page.mjs';
import worker from '../migration/cloudflare/production-worker.mjs';
import {attachMemberPageFiles} from '../migration/cloudflare/app/domain/member-page-file.mjs';
import {fixture,host} from '../tests/fixtures/shared-page-order.mjs';

const id='mercredi-102';
const audioFile='00000000-0000-4000-8000-000000000022.wav';
const wav=Buffer.alloc(44+16000); // One second of silent mono PCM; no external media.
wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);
wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
const draft={id,name:'Mercredi',celebrationId:'102',group:'celebration',visibility:'published',
 privateManaged:true,accessPolicy:{mode:'ALL_PRIVATE_TYPES'},blocks:[
  {id:'audio-a',kind:'audio',text:'Chant fictif',src:'/media/new/'+audioFile},
  {id:'audio-b',kind:'audio',text:'Méditation fictive',src:'https://drive.google.com/file/d/FictionalAudioKey1234/view'}
 ]};
const sibling={...draft,id:'jeudi-102',name:'Jeudi',visibility:'draft',blocks:[]};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,headless:true,args:['--no-sandbox']});
try {
 for(const width of [1280,390]){
  const e=fixture([draft,sibling]),actions=[],errors=[];
  let rev=8,record=e.get().drafts['102'],published={...draft,blocks:[]},rejectNext=false;
  e.env.DB={prepare(sql){return {bind(){return this},async all(){
   return {results:sql.includes('FROM celebrations_celebrations')?[{id:102,archangel:'Gabriel',year:'2026–2027',status:'active'}]:[]};
  }}}};
  Object.assign(e.env,{MEMBER_PAGE_READ_API_ENABLED:'true',MEMBER_DIRECTORY_API_ENABLED:'true',
   MEMBER_DIRECTORY_OFFICIAL_ENABLED:'true',MEMBER_DIRECTORY_API_HOST:new URL(host).hostname});
  const url=host+'/__editor/demo-preparation?celebration=102&tab=celebrations';
  const markup=await (await handlePreparationDemo(new Request(url),e.env)).text();
  const tab=await browser.newPage({viewport:{width,height:820},isMobile:width<500,hasTouch:width<500});
  tab.setDefaultTimeout(7500);
  tab.on('pageerror',error=>errors.push(String(error)));
  await tab.route('**/*',async route=>{
   const request=route.request(),u=new URL(request.url());
   if(u.hostname==='drive.google.com')return route.fulfill({contentType:'text/html',body:'<p>Fichier Drive fictif</p>'});
   if(u.origin!==host)return route.abort();
   if(u.pathname==='/__editor/voir-le-site'){
    const r=await worker.fetch(new Request(u),e.env,{});
    return route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:await r.text()});
   }
   if(u.pathname==='/api/member-account')return route.fulfill({json:{ok:true,expires_at:new Date(Date.now()+3600000).toISOString()}});
   const memberView=()=>attachMemberPageFiles({...structuredClone(published),languageId:'fr',requestedLanguageId:'fr'},host);
   if(u.pathname==='/api/participant/space-pages')return route.fulfill({json:{pages:[memberView()]}});
   if(u.pathname==='/api/participant/space-page')return route.fulfill({json:memberView()});
   if(u.pathname==='/api/participant/celebration-blocks')return route.fulfill({json:{pages:[]}});
   if(u.pathname==='/api/editor-publication')return route.fulfill({json:{ok:true,record:{pages:[record.pages[0]]},shared:e.get().shared,plans:[],media:[],celebrationVisible:true}});
   if(u.pathname==='/api/participant/page-file/'+audioFile){
    assert.equal(u.searchParams.get('pageId'),id);
    assert.ok(published.blocks.some(b=>b.src==='/media/new/'+audioFile));
    return route.fulfill({body:wav,contentType:'audio/wav'});
   }
   if(u.pathname==='/__editor/demo-preparation')return route.fulfill({contentType:'text/html',body:markup});
   if(u.pathname==='/api/site-identity')return route.fulfill({json:{ok:true,revision:rev,memberAccessUiEnabled:true}});
   if(u.pathname==='/api/admin/editor-session')return route.fulfill({json:{ok:true,token:'a'.repeat(64),expires_at:new Date(Date.now()+3600000).toISOString()}});
   if(u.pathname==='/api/editor-media')return route.fulfill({json:{ok:true,items:[]}});
   if(u.pathname==='/api/editor-open-draft')return route.fulfill({json:{ok:true,revision:rev,record,shared:e.get().shared,plans:[],publishedCelebrationVisibility:{'102':'published'}}});
   if(u.pathname!=='/api/admin/private-editor')return route.fulfill({status:404,body:'test'});
   if(request.method()==='POST'){
    const c=request.postDataJSON();actions.push(c);
    assert.equal(c.expectedRevision,rev);
    if(c.action==='save')record.pages=record.pages.map(p=>p.id===id?structuredClone(c.pages[0]):p);
    else if(c.action==='publish'){
     assert.equal(c.id,id);assert.equal(c.kind,'page');
     if(rejectNext){rejectNext=false;return route.fulfill({status:409,json:{ok:false,error:'Conflit de révision'}});}
     published=structuredClone(record.pages.find(p=>p.id===id));
    }else assert.fail(c.action);
    rev++;
   }
   return route.fulfill({json:{ok:true,revision:rev,record,pageReleases:[{pageId:id}],
    spaceReleases:[],celebrationVisibility:'published',celebrationAccessPolicy:{mode:'PUBLIC'},
    languageRegistry:{languages:[{id:'fr',name:'Français',active:true}]}}});
  });
  await tab.goto(url,{waitUntil:'domcontentloaded'});
  await tab.locator('.m031-rail-pages button[data-page-id="'+id+'"]').click();
  const publish=tab.getByRole('button',{name:'Publier les modifications',exact:true});
  await publish.waitFor();
  assert.equal(await tab.locator('.block[data-kind=audio]').count(),2);
  await tab.locator('#save-btn').click();
  await tab.waitForFunction(()=>document.querySelector('#status')?.textContent?.includes('brouillon'));
  assert.deepEqual(actions.map(x=>x.action),['save']);
  assert.equal(published.blocks.length,0);
  async function dialog(){
   if(width<500)await publish.tap();else await publish.press('Enter');
   const d=tab.getByRole('dialog',{name:'Publier les modifications'});await d.waitFor();
   assert.match(await d.innerText(),/Mercredi.*accès/s);return d;
  }
  await (await dialog()).getByRole('button',{name:'Annuler',exact:true}).click();
  assert.equal(actions.length,1);
  rejectNext=true;
  await (await dialog()).getByRole('button',{name:'Publier',exact:true}).click();
  await tab.getByText(/Publication refusée/).first().waitFor();
  assert.equal(published.blocks.length,0);
  await (await dialog()).getByRole('button',{name:'Publier',exact:true}).click();
  await tab.getByText(/Page publiée explicitement/).first().waitFor();
  assert.deepEqual(actions.map(x=>x.action),['save','publish','publish']);
  assert.deepEqual(published.blocks,draft.blocks);
  assert.deepEqual(published.accessPolicy,draft.accessPolicy);
  assert.deepEqual(record.pages.find(p=>p.id===sibling.id),sibling);
  await tab.goto(host+'/__editor/voir-le-site?celebration=102&page=accueil-celebration&lang=fr&memberPage='+id);
  const audio=tab.locator('audio.trial-audio-player');
  await audio.waitFor();
  assert.match(await audio.getAttribute('src'),/\/api\/participant\/page-file\/.*\.wav\?pageId=mercredi-102/);
  await audio.evaluate(async element=>{await element.play()});
  await tab.waitForFunction(()=>document.querySelector('audio.trial-audio-player')?.currentTime>0);
  await tab.getByRole('button',{name:'▶ Écouter l’audio'}).click();
  assert.match(await tab.locator('iframe').getAttribute('src'),/drive\.google\.com.*\/preview/);
  assert.deepEqual(errors,[]);
  console.log('PRIVATE_PAGE_REPUBLISH_BROWSER_PASS',width);
  await tab.close();
 }
}finally{await browser.close();}
