import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {handleTrialSite} from '../migration/cloudflare/editor-trial-site-page.mjs';

const host='https://www.ronde-des-archanges-universelle.eu';
const marker='/media/new/00000000-0000-4000-8000-0000000000';
const publicPdf=marker+'11.pdf',memberPdf=marker+'12.pdf',memberAudio=marker+'13.mp3';
const publicVideo='https://youtu.be/abcDEF01234',memberVideo='https://youtube.com/watch?v=defABC01234';
const home={id:'accueil-celebration-102',name:'Accueil',group:'celebration',visibility:'published',
 blocks:[{kind:'button',text:'Notice publique',href:publicPdf},{kind:'button',text:'Conférence publique',href:publicVideo,displayAsButton:true}]};
const payload={ok:true,revision:1,record:{pages:[home]},shared:{pages:[]},plans:[],
 celebrationVisible:true,celebrationVisibility:{'102':'published'},media:[]};
const env={EDITOR_MEDIA_LINK_ACCESS:'all-by-link',MEMBER_DIRECTORY_API_ENABLED:'true',
 MEMBER_DIRECTORY_OFFICIAL_ENABLED:'true',MEMBER_DIRECTORY_API_HOST:'ronde-des-archanges-universelle.eu',
 MEMBER_PAGE_READ_API_ENABLED:'true',EDITOR_BUCKET:{async get(){
 const {shared,plans,celebrationVisibility}=payload,drafts={'102':payload.record};
 return {etag:'test',text:async()=>JSON.stringify({version:1,shared,drafts,plans,
  published:{shared,drafts,plans,celebrationVisibility}})};
}},DB:{prepare(sql){return {bind(){return this},async all(){
 return {results:sql.includes('FROM celebrations_celebrations')?
  [{id:102,archangel:'Gabriel',year:'2026–2027',status:'active'}]:
  sql.includes('FROM celebrations_steps')?[{id:1,step_key:home.id,label:home.name,celebration_id:102,body_text:''}]:[]};
}};}}};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,headless:true,args:['--no-sandbox']});
try {
 for(const width of [1280,390])for(const member of [false,true]){
  const tab=await browser.newPage({viewport:{width,height:820},isMobile:width===390,hasTouch:width===390});
  const errors=[];tab.on('pageerror',err=>errors.push(String(err)));
  await tab.route('**/*',async route=>{
   const url=new URL(route.request().url()),path=url.pathname;
   if(url.origin!==host)return route.abort();
   if(path==='/api/editor-publication')return route.fulfill({json:payload});
   if(path==='/api/member-account')return route.fulfill(member?
    {json:{ok:true,expires_at:new Date(Date.now()+3600e3).toISOString()}}:{status:401,json:{ok:false}});
   if(path==='/api/participant/celebration-blocks')return route.fulfill({json:{pages:[home]}});
   if(path==='/api/participant/space-pages')return route.fulfill({json:{pages:[]}});
   if(path==='/api/participant/page-documents'){
    assert.equal(member,true);
    return route.fulfill({json:{documents:[{type:'pdf',name:'Notice des inscrits',src:memberPdf,pages:['Jeudi']}],
     media:[{type:'audio',name:'Chant des inscrits',src:memberAudio,pages:['Jeudi']},
      {type:'video',name:'Conférence Loïc réservée',src:memberVideo,pages:['Mercredi']}]}});
   }
   if(path==='/__editor/voir-le-site'){
    const response=await handleTrialSite(new Request(url),env);
    return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
   }
   return route.fulfill({status:404});
  });
  await tab.goto(host+'/__editor/voir-le-site?celebration=102&page=mediatheque');
  await tab.getByRole('button',{name:'Documents',exact:true}).click();
  await tab.getByText('Notice publique',{exact:true}).waitFor({timeout:8000});
  if(member){
   await tab.getByText('Notice des inscrits',{exact:true}).waitFor({timeout:8000});
   assert.ok(await tab.locator('a[href="'+memberPdf+'"]').count());
   await tab.getByRole('button',{name:'Audios',exact:true}).click();
   await tab.getByText('Chant des inscrits',{exact:true}).waitFor({timeout:8000});
  }else{
   assert.equal(await tab.getByText('Notice des inscrits',{exact:true}).count(),0);
   assert.equal(await tab.getByText('Chant des inscrits',{exact:true}).count(),0);
  }
  await tab.getByRole('button',{name:'Vidéos',exact:true}).click();
  await tab.getByRole('link',{name:'Conférence publique',exact:true}).waitFor({timeout:8000});
  const reservedVideo=tab.getByRole('link',{name:'Conférence Loïc réservée',exact:true});
  if(member){
   await reservedVideo.waitFor({timeout:8000});
   await reservedVideo.click();
   assert.match(await tab.locator('iframe.media-video:visible').getAttribute('src'),/youtube-nocookie.*defABC01234/);
  }else assert.equal(await reservedVideo.count(),0);
  assert.deepEqual(errors,[]);
  console.log(width,member?'inscrit':'visiteur',': catalogue vérifié');
  await tab.close();
 }
}finally{await browser.close();}
