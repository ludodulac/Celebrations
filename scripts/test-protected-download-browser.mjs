import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {chromium,firefox} from 'playwright';
import {handleTrialSite} from '../migration/cloudflare/editor-trial-site-page.mjs';
import {attachMemberPageFiles} from '../migration/cloudflare/app/domain/member-page-file.mjs';

const productionOrigin='https://www.ronde-des-archanges-universelle.eu';
const id='accueil-celebration-102';
const filename='00000000-0000-4000-8000-000000000022.mp3';
const page={id,name:'Accueil',group:'celebration',visibility:'published',blocks:[{kind:'text',text:'Accueil public'}]};
const memberView=attachMemberPageFiles({...page,blocks:[...page.blocks,
 {kind:'button',id:'salama-fixture',text:'Télécharger : Salama.mp3',download:true,href:'/media/new/'+filename}
]},productionOrigin,{celebrationId:'102'});
const payload={ok:true,revision:1,record:{pages:[page]},shared:{pages:[]},plans:[],
 celebrationVisible:true,celebrationVisibility:{'102':'published'},media:[]};
const env={MEMBER_DIRECTORY_API_ENABLED:'true',MEMBER_DIRECTORY_OFFICIAL_ENABLED:'true',
 MEMBER_DIRECTORY_API_HOST:'localhost',MEMBER_PAGE_READ_API_ENABLED:'true',
 EDITOR_BUCKET:{async get(){
 const {shared,plans,celebrationVisibility}=payload,drafts={'102':payload.record};
 return {etag:'test',text:async()=>JSON.stringify({version:1,shared,drafts,plans,
  published:{shared,drafts,plans,celebrationVisibility}})};
}},DB:{prepare(sql){return {bind(){return this},async all(){
 return {results:sql.includes('FROM celebrations_celebrations')?
  [{id:102,archangel:'Gabriel',year:'2026–2027',status:'active'}]:
  sql.includes('FROM celebrations_steps')?[{id:1,step_key:id,label:page.name,celebration_id:102,body_text:''}]:[]};
}};}}};
const runs=[
 [chromium,process.env.CHROMIUM_EXECUTABLE,1280,false],
 [chromium,process.env.CHROMIUM_EXECUTABLE,390,true],
 ...(process.env.TEST_FIREFOX?[[firefox,undefined,1280,false]]:[])
];
let downloads=0;
const server=createServer(async (req,res)=>{
 try{
  const path=new URL(req.url,origin).pathname;
  const json=data=>{res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(data));};
  if(path==='/api/editor-publication')return json(payload);
  if(path==='/api/member-account')return json({ok:true,expires_at:new Date(Date.now()+3600e3).toISOString()});
  if(path==='/api/participant/celebration-blocks')return json({pages:[memberView]});
  if(path==='/api/participant/space-pages')return json({pages:[]});
  if(path==='/api/participant/page-file/'+filename){
   const url=new URL(req.url,origin);
   assert.equal(url.searchParams.get('download'),'1');
   assert.equal(url.searchParams.get('pageId'),id);
   assert.equal(url.searchParams.get('celebration'),'102');
   downloads++;
   res.writeHead(200,{'content-type':'audio/mpeg','content-length':'4','content-disposition':'attachment; filename="'+filename+'"'});
   return res.end(Buffer.from([73,68,51,0]));
  }
  if(path==='/__editor/voir-le-site'){
   // The production handler requires HTTPS and an official host, independently
   // of the local test transport; use its unaltered HTML and browser script.
   const response=await handleTrialSite(new Request(productionOrigin+req.url),{
    ...env,MEMBER_DIRECTORY_API_HOST:'ronde-des-archanges-universelle.eu'
   });
   res.writeHead(response.status,Object.fromEntries(response.headers));
   return res.end(await response.text());
  }
  res.writeHead(404);res.end();
 }catch(error){res.writeHead(500);res.end(String(error));}
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const origin='http://127.0.0.1:'+server.address().port;
try{
 for(const [engine,executablePath,width,mobile] of runs){
  const browser=await engine.launch({executablePath,headless:true,args:engine===chromium?['--no-sandbox']:[]});
  try{
   const tab=await browser.newPage({viewport:{width,height:820},isMobile:mobile,hasTouch:mobile,acceptDownloads:true});
   downloads=0;
   await tab.goto(origin+'/__editor/voir-le-site?celebration=102&page=accueil-celebration');
   const button=tab.locator('a').filter({hasText:'Télécharger : Salama.mp3'});
   await button.waitFor({timeout:8000});
   assert.match(await button.getAttribute('href'),/^\/api\/participant\/page-file\/.*download=1/);
   const event=tab.waitForEvent('download',{timeout:8000});
   await button.click();
   const download=await event;
   assert.equal(download.suggestedFilename(),filename);
   assert.equal(await download.failure(),null);
   assert.equal(downloads,1);
   console.log(engine.name(),width,'download verified');
  }finally{await browser.close()}
 }
}finally{server.close();}
