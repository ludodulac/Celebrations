import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFile} from 'node:fs/promises';
import {handleTrialSite} from '../migration/cloudflare/editor-trial-site-page.mjs';

const host='https://www.ronde-des-archanges-universelle.eu';
const base=host+'/__editor/voir-le-site?celebration=102';
const france='space:11111111-1111-4111-8111-111111111111';
const opening='page:11111111-1111-4111-8111-111111111112';
const pub=(id,name,text)=>({id,name,group:'celebration',visibility:'published',blocks:[{id:'one',kind:'text',text}]});
const home=pub('accueil-celebration-102','Accueil Québec','Contenu du Québec');
const other=pub(opening,'Accueil France','Contenu de la France');
const env={EDITOR_BUCKET:{async get(){
 const shared={pages:[]},drafts={'102':{pages:[home]}};
 return {etag:'test',text:async()=>JSON.stringify({version:1,shared,drafts,plans:[],
  published:{shared,drafts,plans:[],celebrationVisibility:{'102':'published'}}})};
}},DB:{prepare(sql){return {bind(){return this},async all(){
 return {results:sql.includes('FROM celebrations_celebrations')?
  [{id:102,archangel:'Gabriel',year:'2026–2027',status:'active'}]:
  sql.includes('FROM celebrations_steps')?[{id:1,step_key:'accueil-celebration-102',label:home.name,celebration_id:102,body_text:''}]:[]};
}};}}};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,headless:true,args:['--no-sandbox']});
try{
 for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:820},isMobile:width<500,hasTouch:width<500});
  let published=false,created=false;
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  const snapshot=()=>({ok:true,revision:1,record:{pages:[home],...(published?{spaces:[
   {id:france,name:'France',place:true,visibility:'PUBLIC',publicationStatus:'published',pages:[other]}]}:{})},shared:{pages:[]},plans:[],
   celebrationVisible:true,celebrationVisibility:{'102':'published'},media:[],
   celebrationPlaces:{'102':{main:'Québec',mainHidden:false,places:published?[{id:france,name:'France',pageId:opening}]:[]}}});
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.origin!==host)return route.abort();
   if(u.pathname==='/api/editor-publication')return route.fulfill({json:snapshot()});
   if(u.pathname==='/admin-fixture')return route.fulfill({contentType:'text/html',body:`<!doctype html>
   <meta name="viewport" content="width=device-width, initial-scale=1"><main id="root"></main>
   <script type="module">
    import {mountExistingEditorMemberSpaces} from '/migration/cloudflare/app/admin/editor-member-spaces-integration.mjs';
    const panel=mountExistingEditorMemberSpaces(document.querySelector('#root'),{
      celebrations:[{id:'102',title:'Gabriel 2026–2027',archangel:'Gabriel',year:'2026–2027'}],
      currentCelebrationId:'102',isConnected:()=>true,onEditPage:()=>{},
      transport:async()=>({ok:true,data:{members:[],types:[],memberships:[],pages:[],spaces:[],enrollments:[]}}),
      privateTransport:async body=>(await fetch('/admin-command',{method:'POST',body:JSON.stringify(body)})).json()
    });panel.showSpaces();
   </script>`});
   if(u.pathname==='/admin-command'){
    const b=JSON.parse(route.request().postData());
    if(b.method==='POST'){
     assert.equal(b.celebration,'102');assert.equal(b.expectedRevision,1);
     assert.equal(b.action,'duplicate-place');assert.equal(b.originalName,'Québec');assert.equal(b.name,'France');
     created=true;
    }
    const spaces=created?[{id:france,celebrationId:'102',name:'France',visibility:'PUBLIC',accessPolicy:{mode:'PUBLIC'},
     pages:[{...other,spaceId:france,celebrationId:'102',accessPolicy:{mode:'PUBLIC'},visibility:'draft'}]}]:[];
    return route.fulfill({json:{ok:true,revision:created?2:1,record:{spaces},pageReleases:[],spaceReleases:[],
     places:created?[{spaceId:null,name:'Québec'},{spaceId:france,name:'France'}]:[],
     languageRegistry:{languages:[{id:'fr',name:'Français',active:true}]},celebrationVisibility:'published',privateReleaseReady:true}});
   }
   if(/^\/migration\/cloudflare\/[a-zA-Z0-9._/-]+\.mjs$/.test(u.pathname)&&!u.pathname.includes('..'))
    return route.fulfill({contentType:'text/javascript',body:await readFile('.'+u.pathname,'utf8')});
   if(u.pathname==='/__editor/voir-le-site'){
    const response=await handleTrialSite(new Request(u),env);
    return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
   }
   return route.fulfill({status:404});
  });
  const quebec=page.getByRole('link',{name:/Gabriel 2026–2027 · Québec/});
  const french=page.getByRole('link',{name:/Gabriel 2026–2027 · France/});
  await page.goto(base+'&page=celebrations');
  await quebec.waitFor();
  assert.equal(await french.count(),0);
  published=true;
  await page.reload();
  await french.waitFor();
  await french.click();
  await page.getByText('Contenu de la France',{exact:true}).waitFor();
  assert.equal(await page.getByText('Contenu du Québec',{exact:true}).count(),0);
  assert.equal(await page.getByRole('button',{name:'Accueil Québec',exact:true}).count(),0);
  assert.deepEqual(errors,[]);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.goto(host+'/admin-fixture');
  await page.getByRole('button',{name:'Dupliquer le lieu d’origine'}).click();
  await page.getByLabel('Sous-titre du lieu d’origine',{exact:true}).fill('Québec');
  await page.getByLabel('Sous-titre du lieu',{exact:true}).fill('France');
  await page.getByRole('button',{name:'Créer un brouillon',exact:true}).click();
  await page.getByRole('heading',{name:'France',exact:true}).waitFor();
  await page.getByRole('button',{name:/Accueil France · Brouillon/}).waitFor();
  assert.ok(created);assert.deepEqual(errors,[]);
  await page.close();
  console.log('Place listing and navigation PASS: '+width);
 }
}finally{await browser.close()}
