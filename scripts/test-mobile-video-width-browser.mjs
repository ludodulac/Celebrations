import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import worker from '../migration/cloudflare/production-worker.mjs';

const origin='https://ronde-des-archanges-universelle.eu';
const drive='https://drive.google.com/file/d/FictionalDrive12345/view';
const youtube='https://www.youtube.com/watch?v=TestEmbed00';
const pageId='preparation-102';
const block=(id,kind,other={})=>({id,kind,...other});
const section=(id,title,video,resource=false)=>block(id,'section',{
 layout:'columns',...(resource?{presentation:'resource'}:{}),
 columns:[[block(id+'-intro','text',{text:'Illustration ou introduction'} )],
  [block(id+'-title','heading',{text:title}),video]]
});
const draft={pages:[{id:pageId,name:'Préparation',group:'celebration',visibility:'published',blocks:[
 section('yt','Conférence',block('youtube','video',{href:youtube,text:'Lecteur YouTube',widthPct:60})),
 section('gd','Mouvements',block('drive','video',{href:drive,text:'Lecteur Drive',widthPct:20}),true),
 block('native','video',{href:origin+'/test-video.mp4',text:'Vidéo MP4',widthPct:50}),
]}]};
const shared={pages:[]},drafts={'102':draft},snapshot={
 version:1,shared,drafts,plans:[],navigation:{title:'Célébrations',position:'left'},
 published:{shared,drafts,plans:[],celebrationVisibility:{'102':'published'}}
};
const env={
 EDITOR_BUCKET:{async get(key){return key==='editor-trials/server-drafts-v1.json'?{etag:'test',text:async()=>JSON.stringify(snapshot)}:null;}},
 DB:{prepare(sql){return {bind(){return this},async all(){return {results:
  sql.includes('FROM celebrations_celebrations')?[{id:102,archangel:'Gabriel',year:'2026–2027',status:'active'}]:[]};}};}}
};
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],
 ...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
try{
 for(const width of [320,390,430,1280]){
  const mobile=width<681, page=await browser.newPage({viewport:{width,height:820},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  const errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.route('**/*',async route=>{
   const request=route.request(),u=new URL(request.url());
   if(request.resourceType()==='image')return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><rect width="160" height="90" fill="indigo"/></svg>'});
   if(u.hostname==='drive.google.com'||u.hostname==='www.youtube-nocookie.com')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Lecteur fictif</title>'});
   if(u.origin!==origin||request.method()!=='GET')return route.abort();
   const response=await worker.fetch(new Request(u),env,{});
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
  });
  const response=await page.goto(origin+'/?celebration=102&page='+'preparation'); assert.equal(response.status(),200,(await response.text()).slice(0,800));
  assert.equal(await page.locator('.trial-video').count(),3);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow horizontal');
  for(const [title,ratio,embed] of [
   ['Lecteur YouTube',.60,'https://www.youtube-nocookie.com/embed/TestEmbed00'],
   ['Lecteur Drive',.20,'https://drive.google.com/file/d/FictionalDrive12345/preview'],
   ['Vidéo MP4',.50,null],
  ]){
   const container=page.locator('.trial-video').filter({has:page.getByText(title,{exact:true})});
   const box=await container.boundingBox();
   const parentWidth=await container.evaluate(e=>e.parentElement.clientWidth);
   assert.ok(Math.abs(box.width-parentWidth*(mobile?1:ratio))<=2,`${title} à ${width}: ${box.width}/${parentWidth}`);
   const startingPlayer=container.locator(embed?'.trial-video-trigger':'.trial-video-player');
   assert.ok(Math.abs((await startingPlayer.boundingBox()).width-box.width)<1);
   if(embed){
    if(mobile)await startingPlayer.tap();else await startingPlayer.press('Enter');
    const iframe=container.locator('iframe');
    assert.equal(await iframe.getAttribute('src'),embed);
    assert.notEqual(await iframe.getAttribute('allowfullscreen'),null);
    const frameBox=await iframe.boundingBox();
    assert.ok(Math.abs(frameBox.width-box.width)<1);
    assert.ok(Math.abs(frameBox.height-frameBox.width*9/16)<2);
   }
   if(title==='Lecteur Drive')assert.equal(await container.getByRole('link',{name:'Ouvrir dans Google Drive'}).getAttribute('href'),drive);
   console.log(`VIDEO_WIDTH_PASS ${width} ${title}: ${Math.round(box.width)}/${parentWidth}px`);
  }
  assert.deepEqual(errors,[]);
  await page.close();
 }
}finally{await browser.close();}
