import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {handlePreparationDemo} from '../migration/cloudflare/editor-demo-preparation-page.mjs';
import {handleTrialSite} from '../migration/cloudflare/editor-trial-site-page.mjs';
import {handleServerDraft} from '../migration/cloudflare/editor-server-draft-api.mjs';
import {handleEditorMedia,handleEditorPublication} from '../migration/cloudflare/editor-publication-api.mjs';
import {handlePublicEditorUpload} from '../migration/cloudflare/public-upload-gateway.mjs';
import {EDITOR_SNAPSHOT_KEY} from '../migration/cloudflare/app/ports/editor-snapshot-contract.mjs';
import {fixture,testCookie,host} from '../tests/fixtures/shared-page-order.mjs';

const file=readFileSync(process.env.TEST_MP4_FILE),browser=await chromium.launch({
 executablePath:process.env.CHROMIUM_EXECUTABLE,headless:true,args:['--no-sandbox']
});
const start='/__editor/demo-preparation?celebration=102&tab=celebrations&page=accueil-celebration';
const visitor='/__editor/voir-le-site?celebration=102&page=preparation';
try{
 for(const width of [1280,390]){
  const e=fixture([{id:'preparation-102',group:'celebration',name:'Test vidéo',visibility:'draft',
   blocks:[{id:4,kind:'video',text:'Vidéo de test',href:'https://example.net/old.mp4'}]}]);
  e.env.DB={prepare(sql){return {bind(){return this},async all(){
   return {results:sql.includes('FROM celebrations_celebrations')?
    [{id:102,archangel:'Gabriel',year:'2026–2027',status:'active'}]:[]};
  }}}};
  const real=e.env.EDITOR_BUCKET,assets=new Map();
  e.env.EDITOR_BUCKET={
   async get(key,options){
    if(key===EDITOR_SNAPSHOT_KEY)return real.get(key,options);
    const item=assets.get(key);if(!item)return null;
    const {offset=0,length=item.bytes.length}=options?.range||{};
    return {size:item.bytes.length,body:item.bytes.subarray(offset,offset+length),httpMetadata:item.meta};
   },
   async head(key){const item=assets.get(key);return item?{size:item.bytes.length}:null},
   async put(key,value,options){
    if(key===EDITOR_SNAPSHOT_KEY)return real.put(key,value,options);
    assets.set(key,{bytes:new Uint8Array(value),meta:options.httpMetadata});return {};
   },
   async delete(key){assets.delete(key)}
  };
  const cookie=await testCookie(e.env);
  const pdf=new FormData();
  pdf.append('file',new File(['%PDF-1.4\n%%EOF\n'],'Document sans page.pdf',{type:'application/pdf'}));
  const pdfUpload=await handleEditorMedia(new Request(host+'/api/editor-media?action=upload',{
   method:'POST',headers:{cookie,origin:host},body:pdf
  }),e.env);
  assert.equal(pdfUpload.status,200,await pdfUpload.clone().text());
  const page=await browser.newPage({viewport:{width,height:840},isMobile:width===390,hasTouch:width===390});
  page.setDefaultTimeout(7500);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  let uploaded,visiting=false;
  await page.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin!==host)return route.abort();
   const headers={...req.headers(),...(!visiting?{cookie}:{}),origin:host};
   const request=new Request(u,{method:req.method(),headers,body:req.postDataBuffer()||undefined});
   if(u.pathname==='/api/site-identity')return route.fulfill({json:{ok:true,revision:e.get().version,memberAccessUiEnabled:true}});
   if(u.pathname==='/api/admin/editor-session')return route.fulfill({json:{ok:true,token:'a'.repeat(64),expires_at:new Date(Date.now()+3600000).toISOString()}});
   if(u.pathname==='/api/admin/private-editor')return route.fulfill({json:{ok:true,revision:e.get().version,
    record:e.get().drafts['102'],pageReleases:[],spaceReleases:[],celebrationVisibility:'published',
    celebrationAccessPolicy:{mode:'PUBLIC'},languageRegistry:{languages:[{id:'fr',name:'Français',active:true}]}}});
   const handler={
    '/__editor/demo-preparation':handlePreparationDemo,'/__editor/voir-le-site':handleTrialSite,
    '/api/editor-open-draft':handleServerDraft,'/api/editor-media':handleEditorMedia,
    '/api/editor-publication':handleEditorPublication
   }[u.pathname]||(u.pathname.startsWith('/media/new/')?handlePublicEditorUpload:null);
   if(!handler)return route.fulfill({status:404,body:'test'});
   const res=await handler(request,e.env);
   if(u.searchParams.get('action')==='upload'){
    assert.equal(res.status,200,await res.clone().text());
    uploaded=(await res.clone().json()).item;
   }
   return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),
    body:Buffer.from(await res.arrayBuffer())});
  });
  await page.goto(host+start,{waitUntil:'domcontentloaded'});
  await page.locator('button[data-tab="media"]').click();
  await page.locator('button[data-file-category="videos"]').click();
  const chooser=page.waitForEvent('filechooser');
  await page.getByRole('button',{name:'＋ Importer un MP4'}).click();
  const input=await chooser;
  assert.equal(await input.element().getAttribute('accept'),'.mp4,video/mp4');
  await input.setFiles({name:'Exemple.mp4',mimeType:'video/mp4',buffer:file});
  await page.getByText('Exemple.mp4',{exact:true}).first().waitFor();
  assert.equal(uploaded.type,'video');
  assert.match(uploaded.src,/^\/media\/new\/.*\.mp4$/);
  assert.equal((await handlePublicEditorUpload(new Request(host+uploaded.src),e.env)).status,404);
  const card=name=>page.locator('.compact-media-library article').filter({has:page.getByRole('heading',{name,exact:true})});
  const scope=page.getByLabel('Filtrer par célébration ou pages générales');
  await scope.locator('option[value="102"]').waitFor({state:'attached'});
  await page.locator('.media-filters > summary').click();
  await scope.selectOption('102');
  assert.equal(await card('Exemple.mp4').isVisible(),false);
  assert.equal(await card('Document sans page.pdf').isVisible(),false);
  await page.locator('button[data-file-category="all"]').click();
  assert.equal(await scope.inputValue(),'all');
  assert.equal(await card('Exemple.mp4').isVisible(),true);
  assert.equal(await card('Document sans page.pdf').isVisible(),true);
  await page.locator('.media-filters > summary').click();
  await scope.selectOption('102');
  await page.locator('button[data-file-category="videos"]').click();
  assert.equal(await card('Exemple.mp4').isVisible(),true);
  await page.locator('.media-filters > summary').click();
  await scope.selectOption('102');
  await page.locator('button[data-file-category="autres"]').click();
  assert.equal(await card('Document sans page.pdf').isVisible(),true);
  await page.getByLabel('Rechercher un fichier').fill('Ne correspond à rien');
  assert.equal(await card('Document sans page.pdf').isVisible(),false);
  await page.getByRole('button',{name:'Effacer les filtres'}).click();
  assert.equal(await card('Document sans page.pdf').isVisible(),true);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('button[data-tab="media"]').click();
  await card('Exemple.mp4').waitFor();
  await card('Document sans page.pdf').waitFor();
  await page.locator('button[data-tab="celebrations"]').click();
  await page.locator('button[data-page-id="preparation-102"]').click();
  await page.locator(".editor-video-preview").click();
  await page.getByRole('button',{name:/Choisir une vidéo du site/}).click();
  await page.getByRole('button',{name:'Choisir Exemple.mp4'}).click();
  const native=page.locator('.editor-video-preview video');
  await native.waitFor();
  assert.equal(await native.getAttribute('src'),uploaded.src);
  await native.evaluate(async v=>{v.muted=true;await v.play()});
  await page.waitForFunction(()=>document.querySelector('.editor-video-preview video').currentTime>0.1);
  // Public snapshot stays unchanged until publication, even after choosing a file.
  assert.equal((await handlePublicEditorUpload(new Request(host+uploaded.src),e.env)).status,404);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.equal(assets.size,2);
  const saved=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().includes('/api/editor-open-draft')&&r.ok());
  await page.locator('#save-btn').click();
  await saved;
  assert.equal(e.get().drafts['102'].pages.find(p=>p.id==='preparation-102').blocks[0].href,uploaded.src);
  assert.equal((await handlePublicEditorUpload(new Request(host+uploaded.src),e.env)).status,404);
  const published=await handleEditorPublication(new Request(host+'/api/editor-publication',{
   method:'POST',headers:{cookie,origin:host,'content-type':'application/json'},
   body:JSON.stringify({kind:'page',pageId:'preparation-102',celebration:'102',visibility:'published',expectedRevision:e.get().version})
  }),e.env);
  assert.equal(published.status,200,await published.text());
  visiting=true;
  await page.goto(host+visitor,{waitUntil:'domcontentloaded'});
  const visitorVideo=page.locator('video.trial-video-player');
  await visitorVideo.waitFor();
  await visitorVideo.evaluate(async v=>{v.muted=true;await v.play()});
  await page.waitForFunction(()=>document.querySelector('video.trial-video-player').currentTime>0.1);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('MP4 import, draft, publication and anonymous playback PASS: '+width);
 }
}finally{await browser.close()}
