import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {handleTrialSite} from '../migration/cloudflare/editor-trial-site-page.mjs';

const host='https://www.ronde-des-archanges-universelle.eu';
const url=host+'/__editor/voir-le-site?celebration=102&page=accueil-celebration';
const labels=['Accueil de la célébration','Préparation','Mercredi','Jeudi','Vendredi','Samedi','Après célébration : conférences et enseignements','En accès libre','Programme'];
const stages=['accueil-celebration','preparation','mercredi','jeudi','vendredi','samedi','apres-celebration','extra-11111111-1111-4111-8111-111111111111','extra-22222222-2222-4222-8222-222222222222'];
const pages=labels.map((name,i)=>({id:stages[i]+'-102',name,group:'celebration',visibility:'published',blocks:[{id:'one',kind:'text',text:'CONTENU '+name}]}));
const shared={pages:[]},drafts={'102':{pages}};
const env={EDITOR_BUCKET:{async get(key){if(key!=='editor-trials/server-drafts-v1.json')return null;return {etag:'test',text:async()=>JSON.stringify({version:1,shared,drafts,plans:[],published:{shared,drafts,plans:[],celebrationVisibility:{'102':'published'}}})}}},
 DB:{prepare(sql){return {bind(){return this},async all(){return {results:sql.includes('FROM celebrations_celebrations')?[{id:102,archangel:'Gabriel',year:'2026–2027',status:'active'}]:sql.includes('FROM celebrations_steps')?[{id:1,step_key:pages[0].id,label:pages[0].name,celebration_id:102,body_text:''}]:[]}}}}}};
const response=await handleTrialSite(new Request(url),env);
assert.equal(response.status,200);
const html=await response.text();
const snapshot={ok:true,revision:1,record:{pages},shared,plans:[],celebrationVisible:true,celebrationVisibility:{'102':'published'},media:[]};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,headless:true,args:['--no-sandbox']});
try {
 for(const width of [1440,1280,1051,850,600,480,390,320]){
  const tab=await browser.newPage({viewport:{width,height:900},isMobile:width<=480,hasTouch:width<=480});
  const errors=[];tab.on('pageerror',e=>errors.push(String(e)));
  await tab.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.origin!==host)return route.abort();
   if(u.pathname==='/api/editor-publication')return route.fulfill({json:snapshot});
   if(u.pathname==='/__editor/voir-le-site')return route.fulfill({contentType:'text/html',body:html});
   return route.fulfill({status:404});
  });
  await tab.goto(url,{waitUntil:'domcontentloaded'});
  const nav=tab.locator('#stage-navigation');
  await nav.locator('.stage-tab').last().waitFor();
  assert.deepEqual(await nav.locator('button').allTextContents(),labels);
  const state=await nav.evaluate(n=>{
   const boxes=[...n.children].map(b=>{const r=b.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,scroll:b.scrollWidth,client:b.clientWidth}});
   const rows=Object.values(boxes.reduce((r,b)=>{(r[Math.round(b.y)]??=[]).push(b);return r},{}));
   return {boxes,rows:rows.map(r=>r.length),width:n.clientWidth,scroll:n.scrollWidth,doc:document.documentElement.scrollWidth,viewport:innerWidth};
  });
  const expected=width>=1051?[5,4]:width>=701?[4,4,1]:width>=481?[3,3,3]:[2,2,2,2,1];
  assert.deepEqual(state.rows,expected,'rows at '+width);
  assert.ok(state.scroll<=state.width+1&&state.doc<=state.viewport+1,'no horizontal scrolling');
  assert.ok(state.boxes.every(b=>b.h>=44&&b.scroll<=b.client+1),'readable, touch-sized labels');
  await nav.getByRole('button',{name:labels[2],exact:true}).click();
  await tab.getByText('CONTENU '+labels[2],{exact:true}).waitFor();
  assert.equal(await nav.getByRole('button',{name:labels[2],exact:true}).getAttribute('aria-current'),'page');
  assert.deepEqual(await nav.locator('button').allTextContents(),labels);
  assert.deepEqual(errors,[]);
  if(process.env.TABS_SCREENSHOTS&&[1280,390].includes(width))await nav.screenshot({path:process.env.TABS_SCREENSHOTS+'/tabs-'+width+'.png'});
  console.log('Visitor tabs '+width+'px : '+state.rows.join('/'));
  await tab.close();
 }
}finally{await browser.close()}
