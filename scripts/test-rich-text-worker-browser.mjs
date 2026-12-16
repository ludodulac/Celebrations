import assert from 'node:assert/strict';
import {resolve,join} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {mkdtemp,mkdir,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
const target=resolve(process.env.CELEBRATIONS_DIR||fileURLToPath(new URL('../',import.meta.url)));
const mod=p=>import(pathToFileURL(join(target,p)).href);
const pw=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const {Miniflare}=await import(process.env.MINIFLARE_MODULE||'miniflare');
const {build}=await import('esbuild');
const {schemaFiles,schema}=await mod('tests/fixtures/m012a-editor-session-http.mjs');
const {EDITOR_SNAPSHOT_KEY}=await mod('migration/cloudflare/app/ports/editor-snapshot-contract.mjs');
const {deriveEditorPin}=await mod('migration/cloudflare/editor-site-access.mjs');
const {initialPublication}=await mod('migration/cloudflare/editor-publication-api.mjs');
const HOST='celebrations-m016-admin-preprod.rondes.workers.dev',ORIGIN='https://'+HOST;
const PUBLIC='https://www.ronde-des-archanges-universelle.eu';
const PW='synthetic local browser';
const SALT='0123456789abcdef'.repeat(3),HASH='a'.repeat(64);
const NAME='synthetic-rich-text-browser';
const welcome={id:'neutral-accueil-general',group:'page',name:'Accueil',visibility:'published',blocks:[
 {id:'seed-browser-1',kind:'text',text:'Titre local initial et sous-titre local',rich:'<p>Titre local initial</p><p>Sous-titre local</p>'},
 {id:'seed-browser-2',kind:'heading',headingLevel:'h2',text:'Titre existant distinct',rich:'<strong>Titre existant distinct</strong>'},
 {id:'seed-browser-3',kind:'text',text:'Paragraphe normal voisin',rich:'Paragraphe normal voisin'},
 {id:'seed-photo-section',kind:'section',layout:'columns',columnTopMargins:[5,0],columnAlignments:['top','top'],columns:[
  [{id:'seed-photo',kind:'image',src:'/assets/home/automne-ordinateur.webp'}],
  [{id:'seed-work-title',kind:'heading',text:'Travaille (exemple fictif)'},
   {id:'seed-work-body',kind:'text',text:'Le texte reste dans sa colonne.'}]]},

]};
const hiddenId='neutral-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const hiddenText='Confidentiel fictif navigateur';
const privateDraft={id:hiddenId,group:'page',name:'Page technique masquée',visibility:'draft',blocks:[{id:'hidden-1',kind:'text',text:hiddenText,rich:'<h2>'+hiddenText+'</h2>'}]};
const snapshot={version:1,drafts:{'101':{pages:[]}},plans:[],shared:{pages:[welcome,privateDraft],homeId:welcome.id,celebrationVisibility:{'101':'published'}},mediaCatalogue:[]};
snapshot.published=initialPublication(snapshot);
const work=await mkdtemp(join(tmpdir(),'celebrations-rich-text-'));
const screenshots=process.env.SCREENSHOT_DIR;
if(screenshots)await mkdir(screenshots,{recursive:true});
const outfile=join(work,'worker.mjs');
await build({entryPoints:[join(target,'migration/cloudflare/production-worker.mjs')],bundle:true,platform:'node',format:'esm',target:'es2022',outfile,external:['node:*']});
const mf=new Miniflare({modules:true,modulesRoot:work,scriptPath:outfile,compatibilityDate:'2026-08-06',
 compatibilityFlags:['nodejs_compat'],
 bindings:{M016_PREPROD_WRITE_ENABLED:'true',M016_ADMIN_PREPROD_HOST:HOST,M016_PIN_SALT:SALT,M016_PIN_VERIFIER:await deriveEditorPin(PW,SALT),ADMIN_PASSWORD_HASH:HASH,EDITOR_D1_SESSION_API_ENABLED:'true',MEMBER_DIRECTORY_API_ENABLED:'true',MEMBER_DIRECTORY_API_HOST:HOST},
 d1Databases:{DB:'11111111-1111-4111-8111-111111111111'},d1Persist:false,
 r2Buckets:{EDITOR_BUCKET:NAME+'-editor',MEDIA_BUCKET:NAME+'-media'},r2Persist:false,port:0});
try{
 const db=await mf.getD1Database('DB'),bucket=await mf.getR2Bucket('EDITOR_BUCKET');
 for(const file of [...schemaFiles,'d1-migrations/20261111_012c_private_release_fences.sql','d1-migrations/20261111_020b_category_abbreviation.sql']){
  let statement='';
  for(const line of schema(file).split('\n')){
   if(!line.trim()||line.trimStart().startsWith('--'))continue;
   statement+=(statement?'\n':'')+line;
   if(!line.trimEnd().endsWith(';'))continue;
   if(/^CREATE TRIGGER/i.test(statement)&&!/\bEND;\s*$/i.test(statement))continue;
   await db.prepare(statement).run();statement='';
  }
  assert.equal(statement,'','unfinished schema: '+file);
 }
 await db.prepare('INSERT INTO celebrations_celebrations(id,archangel,year,status) VALUES(?,?,?,?)').bind(101,'Gabriel','2026–2027','published').run();
 const reset=()=>bucket.put(EDITOR_SNAPSHOT_KEY,JSON.stringify(snapshot));
 const stored=async()=>JSON.parse(await (await bucket.get(EDITOR_SNAPSHOT_KEY)).text());

 const all=process.env.ENGINES?.split(',')||['chromium','firefox','webkit'];
 const suites=[], unavailable=[];
 for(const engine of all){
  let browser;
  try{
   browser=await pw[engine].launch({headless:true,timeout:12000,...(engine==='chromium'?{executablePath:process.env.CHROMIUM_BIN,args:['--no-sandbox','--disable-background-networking']}: {})});
  }catch(err){
   console.log('ENGINE_UNAVAILABLE',engine,String(err.message||err).split('\n').slice(0,12).join('\n'));unavailable.push(engine);continue;
  }
  for(const width of (process.env.WIDTHS||'1280,390').split(',').map(Number)){
   const ctxArgs={viewport:{width,height:840},locale:'fr-FR',serviceWorkers:'block',
                   hasTouch:width<600,...(engine==='firefox'?{}:{isMobile:width<600})};
   const context=await browser.newContext(ctxArgs);
   await reset();
   let out={engine,browserVersion:browser.version(),width,status:'failed',external:0,log:[],errors:[]};
   suites.push(out);
   const routed=async (ctx,allowed=ORIGIN)=>ctx.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!==allowed||allowed===PUBLIC&&req.method()!=='GET'){out.external++;return route.abort('blockedbyclient')}
    try{
     if(/^\/assets\/home\/automne-(ordinateur|telephone)\.webp$/.test(url.pathname))
      return route.fulfill({status:200,contentType:'image/webp',body:await readFile(join(target,url.pathname))});
     const requestHeaders=await req.allHeaders();
     if(!requestHeaders.cookie&&allowed===ORIGIN){
      const cookie=(await ctx.cookies(url.href)).find(v=>v.name==='celebrations_editor_access');
      if(cookie){requestHeaders.cookie='celebrations_editor_access='+cookie.value;out.requestCookieBridge=true}
     }
     if(url.pathname==='/api/editor-open-draft'&&req.method()==='POST'){
      const change=req.postDataJSON();
      out.postRich=change?.shared?.pages?.find(p=>p.id===welcome.id)?.blocks?.find(b=>b.id==='seed-browser-1')?.rich;
     }
     const res=await mf.dispatchFetch(url.href,{method:req.method(),headers:requestHeaders,
      redirect:'manual',...(req.method()==='POST'?{body:req.postDataBuffer()}: {})});
     out.log.push([req.method(),url.pathname,res.status]);
     const headers=Object.fromEntries(res.headers);
     // Playwright routing sees only the first intercepted URL of a native
     // redirect on some engines. Preserve the actual handler cookie and keep
     // the browser in place, then explicitly visit the verified location.
     if (url.pathname==='/api/editor-access' && res.status===303) {
      headers['x-test-worker-location']=headers.location;
      delete headers.location;
      return route.fulfill({status:204,headers});
     }
     await route.fulfill({status:res.status,headers,body:Buffer.from(await res.arrayBuffer())});
    }catch(error){ out.errors.push('Route adapter: '+String(error));await route.abort('failed'); }
   });
   await routed(context);
   let visitorContext;
   const page=await context.newPage();page.setDefaultTimeout(4500);
   page.on('pageerror',e=>out.errors.push(e.message));
   page.on('dialog',d=>d.accept());
   try{
    await page.goto(ORIGIN+'/admin');
    await page.locator('#code').fill(PW);
    const gotLogin=page.waitForResponse(r=>r.url().endsWith('/api/editor-access')&&r.request().method()==='POST');
    await page.getByRole('button',{name:'Ouvrir l’administration',exact:true}).click();
    const loginReply=await gotLogin;
    assert.equal(loginReply.status(),204);
    assert.ok(out.log.some(([method,path,status])=>method==='POST'&&path==='/api/editor-access'&&status===303));
    out.loginRedirect=(await loginReply.headerValue('x-test-worker-location'))||'none';
    assert.equal(out.loginRedirect,'/admin.html');
    if(!(await context.cookies()).find(c=>c.name==='celebrations_editor_access')){
      const cookie=(await loginReply.headerValue('set-cookie')||'').match(/^celebrations_editor_access=([^;]+)/);
      assert.ok(cookie,'worker emitted actual synthetic session cookie');
      await context.addCookies([{name:'celebrations_editor_access',value:cookie[1],domain:HOST,path:'/',httpOnly:true,secure:true,sameSite:'Lax'}]);
      out.cookieBridge=true;
    }
    await page.goto(ORIGIN+'/admin.html');
    await page.locator('#workspace').waitFor();
    assert.ok((await context.cookies()).find(c=>c.name==='celebrations_editor_access')?.httpOnly);
    await page.goto(ORIGIN+'/__editor/demo-preparation?celebration=101');
    await page.locator('button[data-tab="pages"]').click();
    const block=key=>page.locator('.canvas .block[data-id="seed-browser-'+key+'"] .ed[contenteditable="true"]');
    await block(1).waitFor();
    assert.ok((await stored()).shared.pages.some(p=>p.id===hiddenId));
    await page.getByText('Page technique masquée',{exact:true}).first().waitFor();
    if(process.env.DIAGNOSTIC){
     console.log('SEED',await Promise.all([1,2,3].map(i=>block(i).innerHTML())));
     console.log('ACTIONS',await page.getByRole('button').allTextContents());
     console.log('DIAG',out);continue;
    }
    const toolbar=()=>page.locator('.format-toolbar:visible').last();
    const activate=it=>width<600?it.tap():it.click();
    const formatButton=label=>page.getByRole('button',{name:label,exact:true}).last();
    async function select(key,first,last,snippetWidth=0){
     await block(key).focus();
     await block(key).evaluate((host,{first,last,snippetWidth})=>{
      const w=document.createTreeWalker(host,NodeFilter.SHOW_TEXT), nodes=[];
      while(w.nextNode()){const n=w.currentNode;if(n.data.trim())nodes.push(n)}
      const r=document.createRange(), a=nodes[first],b=nodes[last];
      r.setStart(a,0);r.setEnd(b,snippetWidth||b.data.length);
      const selection=window.getSelection();
      selection.removeAllRanges();selection.addRange(r);
      host.dispatchEvent(new Event('mouseup',{bubbles:true}));
      host.dispatchEvent(new Event('touchend',{bubbles:true}));
     },{first,last,snippetWidth});
     await formatButton('Style du paragraphe').waitFor();
    }
    async function menu(label,choice){
      await activate(formatButton(label));
      const it=page.locator('.format-menu-popup:visible').getByRole('button',{name:choice,exact:true});
      await activate(it);
    }
    async function assertStyle(label){
      await page.waitForFunction(label=>[...document.querySelectorAll('button[aria-label="Style du paragraphe"]')]
       .some(b=>b.getClientRects().length&&b.textContent.trim()===label),label);
    }
    await select(1,0,0,5);
    await assertStyle('Texte normal');
    await menu('Style du paragraphe','Titre 1 (H1)');
    assert.equal(await block(1).locator('h1').innerText(),'Titre local initial');
    assert.equal(await block(1).locator('p').innerText(),'Sous-titre local');
    await select(1,1,1,4);
    await menu('Style du paragraphe','Titre 3 (H3)');
    await select(1,0,0,5);
    await assertStyle('Titre 1 (H1)');
    await select(1,0,1);
    await assertStyle('Mixte');
    await select(3,0,0,10);
    await assertStyle('Texte normal');
    await select(2,0,0);
    await assertStyle('Titre 2 (H2)');
    await select(1,0,0,5);
    const bold=page.getByRole('button',{name:/Gras/}).last();
    assert.equal(await bold.getAttribute('aria-pressed'),'true','H1 default is naturally bold');
    await activate(bold);
    await select(1,0,0,5);
    assert.equal(await bold.getAttribute('aria-pressed'),'false');
    await activate(bold);
    await select(1,0,0,5);
    assert.equal(await bold.getAttribute('aria-pressed'),'true');
    await menu('Taille du texte','28 px');
    out.sizeHtml=await block(1).innerHTML();
    await select(1,0,0,5);
    await menu('Alignement','Centré');
    out.alignHtml=await block(1).innerHTML();
    await select(1,0,0,5);
    const picker=page.getByLabel('Couleur du texte',{exact:true}).filter({visible:true}).last();
    await picker.evaluate(async el=>{
     el.dispatchEvent(new Event('pointerdown',{bubbles:true}));
     // A native picker can take focus before delivering its final colour.
     el.dispatchEvent(new Event('blur'));
     await Promise.resolve();
     el.value='#295a91';
     el.dispatchEvent(new Event('input',{bubbles:true}));
     el.dispatchEvent(new Event('change',{bubbles:true}));
    });
    assert.equal(await block(1).locator('h1 span').evaluate(el=>getComputedStyle(el).color),'rgb(41, 90, 145)');

    await select(1,2,2,4);
    await menu('Alignement','Justifié');
    assert.equal(await block(1).locator('h3').evaluate(el=>getComputedStyle(el).textAlign),'justify');
    const original=page.locator('.canvas .content-section[data-section-id="seed-photo-section"]');
    const column=original.locator('.section-column').first();
    const paragraphOrder=()=>original.locator('.section-column').nth(1).locator('.block').evaluateAll(nodes=>nodes.map(el=>el.dataset.id));
    const order=await paragraphOrder();
    await activate(column.getByLabel('Disposition de la colonne gauche',{exact:true}));
    const margin=column.getByRole('spinbutton',{name:'Marge haute (ordinateur, px)'});
    const padding=el=>el.evaluate(n=>getComputedStyle(n).paddingTop);
    const mobilePadding=await padding(column);
    await margin.fill('43');await margin.press('Tab');
    assert.equal(await padding(column),width<681?mobilePadding:'43px');
    assert.deepEqual(await paragraphOrder(),order);
    await activate(original.getByRole('button',{name:'Dupliquer le bloc entier',exact:true}));
    // Resolve the new zone by its duplicated heading, independently of insert controls.
    const sections=page.locator('.canvas .content-section').filter({hasText:'Travaille (exemple fictif)'});
    assert.equal(await sections.count(),2);
    assert.equal(await padding(sections.nth(1).locator('.section-column').first()),width<681?mobilePadding:'43px');

    await page.locator('#save-btn').click();
    await page.waitForFunction(()=>document.querySelector('#status')?.textContent?.includes('après enregistrement'));
    const draft=(await stored()).shared.pages.find(p=>p.id===welcome.id);
    out.storedRich=draft.blocks.find(b=>b.id==='seed-browser-1')?.rich;
    const sectionIndex=draft.blocks.findIndex(b=>b.id==='seed-photo-section');
    const [savedOriginal,savedCopy]=draft.blocks.slice(sectionIndex,sectionIndex+2);
    assert.notEqual(savedCopy.id,savedOriginal.id);
    assert.deepEqual(savedOriginal.columnTopMargins,[43,0]);
    assert.deepEqual(savedCopy.columnTopMargins,[43,0]);
    for(const [i,column] of savedOriginal.columns.entries())for(const [j,child] of column.entries()){
     const copied=savedCopy.columns[i][j];assert.notEqual(copied.id,child.id);
     assert.equal(copied.src,child.src);assert.equal(copied.text,child.text);
    }
    out.duplicatedZone=true;

    assert.ok(draft.blocks.some(b=>b.id==='seed-browser-1'&&/<h1(?: |>)|<h3(?: |>)/.test(b.rich)));
    assert.ok(out.log.some(([method,path,status])=>method==='POST'&&path==='/api/editor-open-draft'&&status===200));
    visitorContext=await browser.newContext(ctxArgs);
    await routed(visitorContext,PUBLIC);
    const visitor=await visitorContext.newPage();
    visitor.setDefaultTimeout(4500);
    await visitor.goto(PUBLIC+'/?celebration=101');
    const privateProbe=await visitor.evaluate(async()=>{
      const snapshot=await fetch('/api/editor-publication?celebration=101').then(r=>r.json());
      const denied=await fetch('/api/editor-open-draft?celebration=101');
      return {pageIds:snapshot.shared.pages.map(p=>p.id),status:denied.status,publicDump:JSON.stringify(snapshot)};
    });
    assert.equal(privateProbe.status,401);
    assert.ok(!privateProbe.pageIds.includes(hiddenId));
    assert.ok(!privateProbe.publicDump.includes(hiddenText));
    out.privateDraftIsolated=true;
    const onPage=()=>visitor.locator('#stage-main');
    await onPage().getByText('Titre local initial',{exact:false}).first().waitFor();
    out.visibleAfterSave=await onPage().locator('h1').filter({hasText:'Titre local initial'}).count()>0;
    const publish=out.visibleAfterSave?{code:200,body:{operation:'already_published_home_save'}}:await page.evaluate(async(id)=>{
      const url='/api/editor-open-draft?celebration=101';
      const current=await fetch(url).then(r=>r.json());
      const response=await fetch('/api/editor-publication',{method:'POST',headers:{'content-type':'application/json'},
       body:JSON.stringify({kind:'page',pageId:id,celebration:'101',expectedRevision:current.revision,visibility:'published'})});
      return {code:response.status,body:await response.json()};
    },welcome.id);
    assert.equal(publish.code,200,JSON.stringify(publish));
    if(!out.visibleAfterSave)await visitor.reload();
    const h1=onPage().locator('h1').filter({hasText:'Titre local initial'}),
          h3=onPage().locator('h3').filter({hasText:'Sous-titre local'});
    await h1.waitFor();await h3.waitFor();
    assert.ok(await h1.evaluate(el=>parseFloat(getComputedStyle(el).fontSize)) >
              await h3.evaluate(el=>parseFloat(getComputedStyle(el).fontSize)));
    assert.equal((await h1.innerText()).trim(),'Titre local initial');
    assert.equal(await h1.evaluate(el=>getComputedStyle(el).textAlign),'center','anonymous visitor alignment survives CSP');
    assert.equal(await h1.locator('span').evaluate(el=>getComputedStyle(el).fontSize),'28px','anonymous visitor inline size survives CSP');
    assert.equal(await h1.locator('span').evaluate(el=>getComputedStyle(el).color),'rgb(41, 90, 145)');
    assert.equal((await h3.innerText()).trim(),'Sous-titre local');
    assert.equal(await h3.evaluate(el=>getComputedStyle(el).textAlign),'justify');
    const visitorZones=onPage().locator('.trial-content-section').filter({hasText:'Travaille (exemple fictif)'});
    assert.equal(await visitorZones.count(),2);
    for(const zone of await visitorZones.all())
     assert.equal(await padding(zone.locator('.trial-content-column').first()),width<681?'0px':'43px');
    out.columnMarginAndJustify=true;

    await page.evaluate(()=>localStorage.clear());
    await page.reload();await page.locator('button[data-tab="pages"]').click();
    const reloadHeading=block(1).locator('h3');
    await reloadHeading.evaluate(el=>{
     const node=el.firstChild,r=document.createRange(), h=el.parentElement;
     h.focus();r.setStart(node,0);r.setEnd(node,4);
     const s=window.getSelection();s.removeAllRanges();s.addRange(r);
     h.dispatchEvent(new Event('mouseup',{bubbles:true}));
    });
    await assertStyle('Titre 3 (H3)');
    out.reloadedHtml=await block(1).innerHTML();
    for(const html of [out.storedRich,out.postRich,out.reloadedHtml]){
     assert.match(html,/font-size: ?28px/);
     assert.match(html,/text-align: ?center/);
    }
    out.publicHtml=await h1.evaluate(el=>el.outerHTML);
    out.narrowOverflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2);
    console.log('FINAL_STAGE',engine,width,out.sizeHtml,out.alignHtml);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,'horizontal overflow');
    if(screenshots){
     await h1.scrollIntoViewIfNeeded();
     await visitor.screenshot({path:join(screenshots,engine+'-'+width+'-visitor.png')});
     await reloadHeading.screenshot({path:join(screenshots,engine+'-'+width+'-heading.png')});
    }
    await page.locator('button[data-tab="media"]').click();
    await page.locator('.file-category-tabs').waitFor();
    for(const category of ['Images','Documents','Audios','Vidéos']){
     assert.ok((await page.locator('.file-category-tabs').innerText()).includes(category));
    }
    await page.locator('button[data-tab="settings"]').click();
    await page.getByText('Mode de l’administration',{exact:true}).waitFor();
    out.otherAdmin='media catalogue categories and settings switch rendered';
    assert.deepEqual(out.errors,[]);
    out.status='passed';
   }catch(error){
    out.detail=String(error?.stack||error);
    out.state=await page.evaluate(()=>({url:location.href,status:document.querySelector('#status')?.textContent,
     text:document.body.innerText.slice(0,500),tools:[...document.querySelectorAll('[aria-label="Style du paragraphe"]')].map(e=>[e.textContent,e.getClientRects().length]),
     block:[...document.querySelectorAll('.canvas .ed')].slice(0,4).map(e=>e.innerHTML)})).catch(()=>null);
   }finally{
    console.log('FORMAT_INTEGRATION_RESULT',JSON.stringify(out));
    await visitorContext?.close();
    await context.close();
   }
  }
  await browser.close();
 }
 if(unavailable.length||suites.length===0||suites.some(s=>s.status==='failed'))process.exitCode=1;
} finally{await mf.dispose();await rm(work,{recursive:true,force:true})}
