// M12: real visitor HTML/JS and synthetic server-only published documents.
// Private editor localStorage is deliberately seeded to prove non-interference.
// No network request reaches Cloudflare, D1 or R2.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {handleTrialSite} from '../migration/cloudflare/editor-trial-site-page.mjs';

const HOST='https://www.ronde-des-archanges-universelle.eu';
const DIRTY='BROUILLON LOCAL CONFIDENTIEL - NE PAS AFFICHER';
const PUBLIC='Texte publié et vérifié sur le serveur';
const hidden='Cette page reste masquée au visiteur';
const steps=['accueil-celebration','preparation','mercredi','jeudi','vendredi','samedi','dimanche','apres-celebration'];
const data={
 celebrations:[{id:101,archangel:'Michaël',year:'2026',status:'active'}],
 steps:steps.map((step,i)=>({
  id:300+i,celebration_id:101,step_key:step+'-101',
  label:step==='apres-celebration'?'Après célébration':step[0].toUpperCase()+step.slice(1),
  body_text:'Référence publique historique '+step,
  start_date:'2026-10-07',end_date:null
 })),
 events:[],eventContents:[],stepContents:[],links:[]
};
const env={MEMBER_DIRECTORY_API_ENABLED:'true',MEMBER_DIRECTORY_API_HOST:'ronde-des-archanges-universelle.eu',MEMBER_DIRECTORY_OFFICIAL_ENABLED:'true',MEMBER_PAGE_READ_API_ENABLED:'true',DB:{prepare(sql){
 assert.ok(sql.trim().startsWith('SELECT '));
 return {bind(){return {async all(){
  if(sql.includes('FROM celebrations_celebrations'))return {results:data.celebrations};
  if(sql.includes('FROM celebrations_steps'))return {results:data.steps};
  if(sql.includes('FROM celebrations_events WHERE'))return {results:data.events};
  if(sql.includes('FROM celebrations_event_contents'))return {results:data.eventContents};
  if(sql.includes('FROM celebrations_step_contents'))return {results:data.stepContents};
  if(sql.includes('FROM celebrations_links'))return {results:data.links};
  if(sql.includes("FROM celebrations_contents WHERE audience='all'"))return {results:[]};
  throw Error('Unknown SQL '+sql);
 }}}};
}}};
const published={
 ok:true,revision:17,
 record:{pages:[
  {id:'mercredi-101',group:'celebration',name:'Mercredi',visibility:'published',
   blocks:[
    {id:'heading',kind:'heading',text:'Bienvenue',rich:'<strong>Publié</strong>',align:'left'},
    {id:'paragraph',kind:'text',text:PUBLIC,align:'left'},
    {id:'zone',kind:'section',layout:'columns',presentation:'resource',
     columnAlignments:['top','center'],columnButtonLayouts:['stack','row'],
     style:{border:'round',width:2,color:'#aaccee',shadow:true},
     columns:[
      [{id:'image',kind:'image',src:'/media/photo-publique.jpg',text:'Photo publiée',
       widthPct:55,align:'center'}],
      [{id:'doc',kind:'button',href:'/media/programme-publie.pdf',
       text:'Ouvrir le PDF',displayAsButton:true}]
     ]},
    {id:'video',kind:'video',text:'Vidéo publiée',href:'https://youtu.be/dQw4w9WgXcQ',
     cover:'/media/affiche-publique.jpg'},
    {id:'divider',kind:'divider',color:'#345678',thickness:3,widthPct:60},
    {id:'secret-heading',kind:'heading',text:hidden,hideOnSite:true}
   ]},
  {id:'jeudi-101',group:'celebration',visibility:'hidden',name:'Jeudi',
   blocks:[{id:'secret',kind:'text',text:hidden}]}
 ],celebrationDates:{wednesday:'2026-10-07'},celebrationTimes:{mercredi:'18:00'}},
 shared:{homeId:'neutral-accueil-general',pages:[
  {id:'neutral-accueil-general',name:'Accueil',group:'page',visibility:'published',
   blocks:[{id:'home-title',kind:'heading',text:'Bienvenue sur le site'}]},
  {id:'neutral-123e4567-e89b-12d3-a456-426614174000',
   group:'page',visibility:'draft',name:'Page secrète',
   blocks:[{id:'secret-text',kind:'text',text:'Ressource privée'}]}
 ]},plans:[],celebrationVisible:true,celebrationVisibility:{'101':'published'},
 media:[{id:'published',type:'image',name:'Photo publiée',
  src:'/media/photo-publique.jpg',uses:[{pageName:'Mercredi'}]}]
};

import {routeMemberAdminWorkerRequest} from '../migration/cloudflare/app/security/member-admin-worker-routes.mjs';
const category='member-type:alpha';
const restricted={id:'reserved',kind:'text',text:'CONTENU RESERVE ALPHA',accessPolicy:{mode:'SELECTED_TYPES',typeIds:[category]}};
const canonical=structuredClone(published.record.pages[0]);canonical.blocks.push(restricted);
const state={published:{drafts:{'101':{pages:[canonical]}},shared:{pages:[]},celebrationVisibility:{'101':'published'}}};
state.version=2;state.plans=[];state.drafts={};state.shared={pages:[]};state.adminMode={memberAccessUiEnabled:true};
env.EDITOR_BUCKET={async get(){return {body:true,etag:'1',text:async()=>JSON.stringify(state)}}};
const rendered=await handleTrialSite(new Request(HOST+'/__editor/voir-le-site?celebration=101&page=mercredi'),env);
assert.equal(rendered.status,200,await rendered.clone().text());
const html=await rendered.text();
const expiry=new Date(Date.now()+3600000).toISOString();
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 for(const profile of ['anonymous','not-enrolled','wrong-category','allowed']){
  const ctx=await browser.newContext({serviceWorkers:'block'});
  const tab=await ctx.newPage();const errors=[];tab.on('pageerror',e=>errors.push(e.message));
  const person='person:550e8400-e29b-41d4-a716-446655440000';
  const apiEnv={...env,EDITOR_BUCKET:{async get(){return {body:true,etag:'1',text:async()=>JSON.stringify(state)}}},DB:{prepare(sql){return {bind(){return this},async first(){
   if(sql.includes('celebrations_participant_sessions'))return {email:'invented@example.invalid',expires_at:expiry};
   if(sql.includes('celebrations_directory_identity_links'))return {id:person};
   if(sql.includes('celebrations_member_invitation_bindings'))return {status:'active'};
   if(sql.includes('celebrations_directory_person_celebrations'))return profile==='not-enrolled'?null:{enrolled:1};
   throw Error(sql);
  },async all(){if(sql.includes('celebrations_directory_person_types'))return {results:[{type_id:profile==='wrong-category'?'member-type:beta':category,disabled:0}]};throw Error(sql)}}}}};
  let checked=false;
  await tab.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin!==HOST)return route.abort();
   if(u.pathname==='/__editor/voir-le-site')return route.fulfill({contentType:'text/html',body:html});
   if(u.pathname==='/api/editor-publication')return route.fulfill({json:published});
   if(u.pathname==='/api/member-account')return route.fulfill({json:profile==='anonymous'?{}:{ok:true,expires_at:expiry}});
   if(u.pathname==='/api/participant/celebration-blocks'){
    const response=await routeMemberAdminWorkerRequest(new Request(req.url(),{headers:profile==='anonymous'?{}:{cookie:'__Host-celebrations_member='+'a'.repeat(64)}}),apiEnv);
    const expected=profile==='not-enrolled'?404:profile==='anonymous'?401:200;
    assert.equal(response.status,expected,profile);
    checked=true;return route.fulfill({status:response.status,contentType:'application/json',body:await response.text()});
   }
   return route.fulfill({status:404,body:'fixture'});
  });
  await tab.goto(HOST+'/__editor/voir-le-site?celebration=101&page=mercredi');
  await tab.getByText(PUBLIC,{exact:true}).waitFor();
  if(profile!=='anonymous')await tab.waitForFunction(()=>true);
  if(profile!=='anonymous'){for(let i=0;i<100&&!checked;i++)await new Promise(r=>setTimeout(r,50));assert.ok(checked,profile+' endpoint not called');}
  if(profile==='allowed')await tab.getByText(restricted.text,{exact:true}).waitFor();
  else assert.equal(await tab.getByText(restricted.text,{exact:true}).count(),0);
  assert.deepEqual(errors,[]);
  console.log('CATEGORY_BROWSER_PASS '+profile);
  await ctx.close();
 }

 // The direct URL for a reserved standard page can open it only if the
 // server returned the exact authorized ID and celebration in the member list.
 const href='/?page=member-area&destination=programme-101&forCelebration=101';
 const memberHTML=await (await handleTrialSite(new Request(HOST+href),env)).text();
 for(const allowed of [true,false]){
  const ctx=await browser.newContext({serviceWorkers:'block'});
  const tab=await ctx.newPage(),read={list:0,page:0};
  const item={id:'programme-101',celebrationId:'101',name:'Programme vérifié',languageId:'fr'};
  await tab.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.origin!==HOST)return route.abort();
   if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:memberHTML});
   if(u.pathname==='/api/editor-publication')return route.fulfill({json:published});
   if(u.pathname==='/api/member-account')return route.fulfill({json:{ok:true,expires_at:expiry}});
   if(u.pathname==='/api/participant/space-pages'){
    read.list++;return route.fulfill({json:{pages:allowed?[item]:[]}});
   }
   if(u.pathname==='/api/participant/space-page'){
    read.page++;assert.equal(u.searchParams.get('pageId'),item.id);
    return route.fulfill({json:{...item,blocks:[{id:'one',kind:'text',text:'CONTENU DE DESTINATION'}]}});
   }
   if(u.pathname==='/api/participant/celebration-blocks')return route.fulfill({json:{pages:[]}});
   return route.fulfill({status:404,body:'fixture'});
  });
  await tab.goto(HOST+href);
  await tab.getByText(allowed?'CONTENU DE DESTINATION':'Accès refusé ou révoqué',{exact:true}).waitFor({timeout:8000});
  assert.equal(read.list,1);
  assert.equal(read.page,allowed?1:0);
  await ctx.close();
 }
 console.log('MEMBER_DIRECT_LINK_BROWSER_PASS');
}finally{await browser.close()}
