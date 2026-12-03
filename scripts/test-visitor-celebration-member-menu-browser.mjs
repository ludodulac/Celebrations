import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createCelebrationPageLinks} from '../migration/cloudflare/app/domain/celebration-page-links.mjs';
import {handleTrialSite} from '../migration/cloudflare/editor-trial-site-page.mjs';

const host='https://www.ronde-des-archanges-universelle.eu';
const url=host+'/__editor/voir-le-site?celebration=102&page=accueil-celebration';
const pub=(id,name)=>({id,name,group:'celebration',visibility:'published',blocks:[{id:'one',kind:'text',text:'CONTENU PUBLIC '+name}]});
const home=pub('accueil-celebration-102','Accueil de la célébration'),wed=pub('mercredi-102','Mercredi');
const draft={...pub('jeudi-102','Jeudi en brouillon'),visibility:'draft'};
const oldHidden={...pub('dimanche-102','Dimanche masqué'),visibility:'hidden'};
const member=(id,name,celebrationId='102')=>({id,name,celebrationId,languageId:'fr'});
const preparation=member('preparation-102','Préparation');
const special=member('extra-11111111-1111-4111-8111-111111111111-102','Page réservée ajoutée');
const out=member('samedi-101','Page réservée de Michaël','101');
const names=['Accueil de la célébration','Préparation','Mercredi','Page réservée ajoutée'];
const env={MEMBER_DIRECTORY_API_ENABLED:'true',MEMBER_DIRECTORY_API_HOST:'ronde-des-archanges-universelle.eu',MEMBER_DIRECTORY_OFFICIAL_ENABLED:'true',MEMBER_PAGE_READ_API_ENABLED:'true',
 EDITOR_BUCKET:{async get(key){
  if(key!=='editor-trials/server-drafts-v1.json')return null;
  const shared={pages:[]},drafts={'102':{pages:[home,wed]}};
  return {etag:'test',text:async()=>JSON.stringify({
   version:1,shared,drafts,plans:[],adminMode:{memberAccessUiEnabled:true},
   published:{shared,drafts,plans:[],celebrationVisibility:{'102':'published'}}
  })};
 }},
 DB:{prepare(sql){return {bind(){return this},async all(){
  return {results:sql.includes('FROM celebrations_celebrations')?[{id:102,archangel:'Gabriel',year:'2026–2027',status:'active'}]:
   sql.includes('FROM celebrations_steps')?[{id:1,step_key:'accueil-celebration-102',label:'Accueil de la célébration',celebration_id:102,body_text:''}]:[]};
 }};}}};
const response=await handleTrialSite(new Request(url),env);
assert.equal(response.status,200,await response.clone().text().then(text=>text.slice(0,100)));
const html=await response.text();
const protectedUrl=host+await createCelebrationPageLinks().protectedHref(special.id,special.celebrationId);
const protectedResponse=await handleTrialSite(new Request(protectedUrl),env);
assert.equal(protectedResponse.status,200);
const protectedHtml=await protectedResponse.text();

assert.match(html,/data-member-site="1"/);
const snapshot={ok:true,revision:1,record:{pages:[home,wed,draft,oldHidden]},shared:{pages:[]},plans:[],
 celebrationVisible:true,celebrationVisibility:{'102':'published'},media:[]};
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],
 ...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
try{
 for(const [width,access] of [[1280,'anonymous'],[1280,'other'],[1280,'enrolled'],[390,'enrolled']]){
  const page=await browser.newPage({viewport:{width,height:820},isMobile:width<500,hasTouch:width<500});
  page.setDefaultTimeout(7500);
  const errors=[],requested=[];let login=access!=='anonymous';
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const request=route.request(),u=new URL(request.url());
   if(u.origin!==host)return route.abort();
   if(u.pathname==='/__editor/voir-le-site')return route.fulfill({contentType:'text/html',body:html});
   if(u.pathname==='/'&&u.searchParams.get('target'))return route.fulfill({contentType:'text/html',body:protectedHtml});
   if(u.pathname==='/api/editor-publication')return route.fulfill({json:snapshot});
   if(u.pathname==='/api/site-identity')return route.fulfill({json:{ok:true,revision:1,memberAccessUiEnabled:true}});
   if(u.pathname==='/api/member-account'){
    const action=request.postDataJSON()?.action;
    if(action==='logout'){login=false;return route.fulfill({json:{ok:true}});}
    if(action==='adopt_session'){login=true;return route.fulfill({json:{ok:true}});}
    if(login)return route.fulfill({json:{ok:true,expires_at:new Date(Date.now()+3600000).toISOString()}});
    return route.fulfill({status:401,json:{ok:false,error:'Compte non connecté'}});
   }
   if(u.pathname==='/api/auth'){
    const action=request.postDataJSON()?.action;
    if(action==='participant_begin')return route.fulfill({json:{ok:true,salt:'4'.repeat(64)}});
    if(action==='participant_login_derived')return route.fulfill({json:{ok:true,token:'a'.repeat(64),expires_at:new Date(Date.now()+3600000).toISOString()}});
   }
   if(u.pathname==='/api/participant/celebration-blocks')return route.fulfill({json:{pages:[]}});
   if(u.pathname==='/api/participant/space-pages')return route.fulfill({json:{pages:login?(access==='enrolled'?[special,out,preparation,preparation]:[out]):[],languages:[]}});
   if(u.pathname==='/api/participant/space-page'){
    const id=u.searchParams.get('pageId');requested.push(id);
    const p=login&&access==='enrolled'?[preparation,special].find(x=>x.id===id):null;
    if(!p)return route.fulfill({status:404,json:{ok:false}});
    return route.fulfill({json:{...p,blocks:[{id:'private',kind:'text',text:'CONTENU RÉSERVÉ '+p.name}]}});
   }
   return route.fulfill({status:404,body:'test'});
  });
  const nav=page.getByRole('navigation',{name:'Pages de la célébration',exact:true});
  const menu=page.locator('#general-navigation');
  const menuToggle=page.locator('#menu-toggle');
  const showMenu=async()=>{
   if(!await menu.isVisible()){await menuToggle.focus();await menuToggle.press('Enter');}
   await menu.waitFor();
  };
  if(access!=='anonymous'){
   await page.goto(protectedUrl);
   if(access==='enrolled'){
    await page.getByText('CONTENU RÉSERVÉ Page réservée ajoutée',{exact:true}).waitFor();
    assert.deepEqual(requested,[special.id]);
   }else{
    await page.getByText('Accès refusé ou révoqué',{exact:true}).waitFor();
    assert.deepEqual(requested,[],'A protected link cannot request a page outside the authorized list');
   }
   requested.length=0;
  }
  await page.goto(url);
  assert.equal(await page.locator('.site-menu-bar > #member-connection').count(),0);
  assert.equal(await menu.locator('#member-connection').count(),1);
  await nav.getByRole('button',{name:'Accueil de la célébration',exact:true}).waitFor();
  if(access==='enrolled'){
   await nav.getByRole('button',{name:'Préparation',exact:true}).waitFor();
   assert.deepEqual(await nav.getByRole('button').allTextContents(),names);
   assert.deepEqual(requested,[],'Menu labels do not load private bodies');
   await nav.getByRole('button',{name:'Préparation',exact:true}).click();
   await page.getByText('CONTENU RÉSERVÉ Préparation',{exact:true}).waitFor();
   assert.deepEqual(await nav.getByRole('button').allTextContents(),names);
   assert.equal(await nav.getByRole('button',{name:'Préparation',exact:true}).getAttribute('aria-current'),'page');
   await nav.getByRole('button',{name:'Page réservée ajoutée',exact:true}).click();
   await page.getByText('CONTENU RÉSERVÉ Page réservée ajoutée',{exact:true}).waitFor();
   assert.deepEqual(requested,[preparation.id,special.id]);
   await page.reload();
   await page.getByText('CONTENU RÉSERVÉ Page réservée ajoutée',{exact:true}).waitFor();
   await nav.getByRole('button',{name:'Mercredi',exact:true}).click();
   await page.getByText('CONTENU PUBLIC Mercredi',{exact:true}).waitFor();
   assert.ok(!new URL(page.url()).searchParams.has('memberPage'));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'menu fits mobile');
   await nav.getByRole('button',{name:'Préparation',exact:true}).click();
   await page.getByText('CONTENU RÉSERVÉ Préparation',{exact:true}).waitFor();
   await showMenu();
   await menu.getByRole('button',{name:'Déconnexion',exact:true}).click();
   assert.ok(!new URL(page.url()).searchParams.has('memberPage'));
   await page.getByText('CONTENU PUBLIC Accueil de la célébration',{exact:true}).waitFor();
   await page.goto(url);
   await nav.getByRole('button',{name:'Accueil de la célébration',exact:true}).waitFor();
   assert.deepEqual(await nav.getByRole('button').allTextContents(),['Accueil de la célébration','Mercredi']);
  }else{
   await showMenu();
   if(access==='other')await menu.getByRole('button',{name:'Déconnexion',exact:true}).waitFor();
   else await menu.getByRole('button',{name:'Connexion',exact:true}).waitFor();
   assert.deepEqual(await nav.getByRole('button').allTextContents(),['Accueil de la célébration','Mercredi']);
   await page.goto(url+'&memberPage='+encodeURIComponent(preparation.id));
   await page.getByText('Accès refusé ou révoqué',{exact:true}).waitFor();
   assert.deepEqual(await nav.getByRole('button').allTextContents(),['Accueil de la célébration','Mercredi']);
   assert.deepEqual(requested,[]);
   if(access==='anonymous'){
    await page.goto(url);
    await showMenu();
    await menu.getByRole('button',{name:'Connexion',exact:true}).click();
    await page.getByLabel('Adresse e-mail',{exact:true}).fill('test@example.invalid');
    await page.getByLabel('Mot de passe',{exact:true}).fill('MotDePasseDeTest123!');
    await page.getByRole('button',{name:'Se connecter',exact:true}).click();
    await page.getByText('CONTENU PUBLIC Accueil de la célébration',{exact:true}).waitFor();
    await showMenu();
    await menu.getByRole('button',{name:'Déconnexion',exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Mes célébrations',exact:true}).count(),0);
   }
  }
  assert.deepEqual(errors,[]);
  console.log(`VISITOR_CELEBRATION_MENU_PASS ${width} ${access}`);
  await page.close();
 }
}finally{await browser.close();}
