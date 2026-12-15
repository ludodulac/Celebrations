// Exercise the official visitor root through the production router with fake
// storage and session responses. No traffic is sent to production.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import worker from '../migration/cloudflare/production-worker.mjs';

const host='https://ronde-des-archanges-universelle.eu';
const home='neutral-accueil-general';
const other='neutral-123e4567-e89b-42d3-a456-426614174000';
const publicPage=(id,name,group='page')=>({id,name,group,visibility:'published',blocks:[{id:'one',kind:'text',text:name}]});
const shared={pages:[publicPage(home,'Accueil général'),publicPage(other,'Autre page')]};
const drafts={'102':{pages:[publicPage('accueil-celebration-102','Accueil de la célébration','celebration')]}};
const snapshot=enabled=>({
 version:1,shared,drafts,plans:[],navigation:{title:'Ronde des Archanges Universelle',position:'left'},
 adminMode:{memberAccessUiEnabled:enabled},published:{shared,drafts,plans:[],celebrationVisibility:{'102':'published'}}
});
const env=enabled=>({
 MEMBER_DIRECTORY_API_ENABLED:'true',MEMBER_DIRECTORY_API_HOST:'ronde-des-archanges-universelle.eu',
 MEMBER_DIRECTORY_OFFICIAL_ENABLED:'true',MEMBER_PAGE_READ_API_ENABLED:'true',
 EDITOR_BUCKET:{async get(key){
  return key==='editor-trials/server-drafts-v1.json'?{etag:'test',text:async()=>JSON.stringify(snapshot(enabled))}:null;
 }},
 DB:{prepare(sql){return {bind(){return this},async all(){return {results:
  sql.includes('FROM celebrations_celebrations')?[{id:102,archangel:'Gabriel',year:'2026–2027',status:'active'}]:
  sql.includes('FROM celebrations_steps')?[{id:1,step_key:'accueil-celebration-102',label:'Accueil de la célébration',celebration_id:102,body_text:''}]:[]};
 }}}}
});
const expires_at=new Date(Date.now()+3600000).toISOString();
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],
 ...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
try{
 for(const [width,enabled] of [[1280,true],[390,true],[320,true],[390,false]]){
  const mobile=width<500;
  const page=await browser.newPage({viewport:{width,height:820},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  const errors=[],actions=[];let signedIn=false;
  page.on('pageerror',error=>errors.push(String(error)));
  await page.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.origin!==host)return route.abort();
   if(url.pathname==='/api/auth'||url.pathname==='/api/member-account'){
    const {action}=request.postDataJSON();actions.push(action);
    if(action==='participant_begin')return route.fulfill({json:{ok:true,salt:'4'.repeat(64)}});
    if(action==='participant_login_derived')return route.fulfill({json:{ok:true,token:'a'.repeat(64),expires_at}});
    if(action==='adopt_session'){signedIn=true;return route.fulfill({json:{ok:true}});}
    if(action==='logout'){signedIn=false;return route.fulfill({json:{ok:true}});}
    if(action==='session'&&signedIn)return route.fulfill({json:{ok:true,expires_at}});
    return route.fulfill({status:401,json:{ok:false}});
   }
   if(url.pathname.startsWith('/api/participant/'))return route.fulfill({json:{pages:[],languages:[]}});
   const response=await worker.fetch(new Request(url),env(enabled),{});
   await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
  });
  const button=page.locator('#home-member-connection');
  const menuButton=page.locator('#general-navigation #member-connection');
  await page.goto(host+'/');
  await page.getByText('Accueil général',{exact:true}).waitFor();
  if(!enabled){
   assert.equal(await button.isVisible(),false);
   assert.equal(await menuButton.isVisible(),false);
  }else{
   await button.waitFor();
   assert.equal(await button.textContent(),'Connexion');
   const bounds=await button.boundingBox();
   assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width&&bounds.height>=44&&bounds.y>=0&&bounds.y<90);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   if(mobile)await button.tap();else await button.press('Enter');
   assert.equal(new URL(page.url()).searchParams.get('page'),'member-area');
   await page.getByLabel('Adresse e-mail',{exact:true}).fill('test@example.invalid');
   await page.getByLabel('Mot de passe',{exact:true}).fill('MotDePasseDeTest123!');
   await page.getByRole('button',{name:'Se connecter',exact:true}).click();
   await page.getByRole('button',{name:'Déconnexion',exact:true}).waitFor();
   assert.equal(await button.textContent(),'Déconnexion');
   assert.equal(new URL(page.url()).searchParams.get('page'),home);
   await page.reload();
   await page.getByRole('button',{name:'Déconnexion',exact:true}).waitFor();
   await Promise.all([page.waitForRequest(request=>request.method()==='POST'&&request.postDataJSON()?.action==='logout'),button.click()]);
   assert.equal(await button.textContent(),'Connexion');
   assert.equal(new URL(page.url()).searchParams.get('page'),home);
   await page.goto(host+'/?page='+other);
   await page.locator('#stage-main').getByText('Autre page',{exact:true}).waitFor();
   assert.equal(await button.isVisible(),false);
   await page.locator('#menu-toggle').press('Enter');
   await menuButton.waitFor();
   assert.equal(await menuButton.textContent(),'Connexion');
   for(const action of ['participant_begin','participant_login_derived','adopt_session','logout'])assert.ok(actions.includes(action),action);
  }
  assert.deepEqual(errors,[]);
  console.log(`HOME_VISITOR_LOGIN_PASS ${width} enabled=${enabled}`);
  await page.close();
 }
}finally{await browser.close();}
