import assert from 'node:assert/strict';
import {writeFileSync,readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

const previous='46283101-c369-4af2-9eff-9985e00a2045',deployment='39458215-50e7-41bd-b452-95350e397252';
const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN;
assert.match(account??'',/^[a-f0-9]{32}$/);
assert.ok(token?.length>=16);
assert.equal(process.env.GITHUB_REF,'refs/heads/release/celebrations-stage-tabs-20261227');
const marker=join(process.env.RUNNER_TEMP,'stage-tabs-published.json');
const worker='celebrations-exit-production',script='/workers/scripts/'+worker;
const domains=['www.ronde-des-archanges-universelle.eu','ronde-des-archanges-universelle.eu'];
const host='https://'+domains[0];
async function cf(path,method='GET',body){
 const res=await fetch('https://api.cloudflare.com/client/v4/accounts/'+account+path,{
  method,headers:{authorization:'Bearer '+token,'content-type':'application/json'},
  ...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(35000)});
 if(!res.ok)throw Error('Cloudflare '+method+' HTTP '+res.status);
 const data=await res.json();assert.equal(data.success,true);return data.result;
}
async function live(){
 const item=(await cf(script+'/deployments')).deployments[0];
 assert.equal(item.versions.length,1);assert.equal(item.versions[0].percentage,100);
 return {id:item.id,version:item.versions[0].version_id};
}
async function preflight(){
 assert.deepEqual(await live(),{id:deployment,version:previous},'Production version changed; no release');
 const [remote,sub]=await Promise.all([cf('/workers/domains'),cf(script+'/subdomain')]);
 assert.ok(domains.every(d=>remote.find(x=>x.hostname===d)?.service===worker));
 assert.equal(sub.enabled,false);assert.equal(sub.previews_enabled,false);
}
async function get(path){
 return fetch(host+path,{cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(22000)});
}
const releaseMarkers=['function memberSecretVisibility','.member-secret-toggle','member-login-password','aria-controls',
 '--trial-video-responsive-width:100%','var(--trial-video-responsive-width, '];
async function smoke(checkNew=false){
 const page=await get('/');assert.equal(page.status,200);
 await page.body?.cancel();
 if(checkNew){
  // The deploy API can see the new version before both public edges do.
  for(const domain of domains){
   let valid=false;
   for(let i=0;i<12&&!valid;i++){
    const url='https://'+domain+'/?page=member-area&stage-tabs-release='+process.env.GITHUB_SHA+'&check='+i;
    const res=await fetch(url,{headers:{'cache-control':'no-cache'},signal:AbortSignal.timeout(13000)});
    const html=res.status===200?await res.text():'';
    const csp=res.headers.get('content-security-policy')||'';
    valid=/frame-src[^;]* https:\/\/drive\.google\.com(?: |;|$)/.test(csp)&&html.includes('Ouvrir dans Google Drive')&&html.includes('function siteVideoInfo')&&html.includes('drive-audio-play')&&html.includes('/api/participant/page-documents')&&html.includes('Mes documents')&&html.includes('Adresse e-mail ou mot de passe incorrect.')&&html.includes('id="home-member-connection" hidden')&&html.includes('const showHomeMemberAction=memberLoginVisible&&(isHomePage||listing||unpublished&&!inMemberStage)')&&
     html.includes("member-login member-activation")&&html.includes(".member-activation-field")&&html.includes('id="member-connection"')&&html.includes('data-member-login-visible="1"')&&html.includes('data-media-links-shareable="1"')&&html.includes('function isLinkedGalleryVideo')&&html.includes('function isExternalGalleryVideoSource')&&html.includes('--stage-tab-desktop-columns')&&html.includes('Math.ceil(nav.childElementCount/2)')&&releaseMarkers.every(marker=>html.includes(marker));
    if(!valid){console.log('Public edge pending',domain,i,res.status);await delay(4000)}
   }
   assert.ok(valid,'Existing visitor access or newly approved controls not served at '+domain);
  }
 }
 if(checkNew){
  const media=await get('/?celebration=102&page=preparation');assert.equal(media.status,200);
  const html=await media.text();assert.ok(html.includes('--stage-tab-desktop-columns')&&html.includes('Math.ceil(nav.childElementCount/2)'),'Responsive stage navigation is missing');
  assert.ok(releaseMarkers.slice(-2).every(marker=>html.includes(marker)),
   'Responsive sizing must be served on the published Gabriel preparation page');
  const guardedAudio=await get('/api/participant/page-file/00000000-0000-4000-8000-000000000022.mp3?pageId=mercredi-102&lang=fr');
  assert.equal(guardedAudio.status,404);
  const guardedVideo=await get('/api/participant/page-file/00000000-0000-4000-8000-000000000022.mp4?pageId=mercredi-102&lang=fr');
  assert.equal(guardedVideo.status,404);
  await guardedVideo.body?.cancel();
  await guardedAudio.body?.cancel();
  const docs=await get('/api/participant/page-documents?celebration=102');
  assert.equal(docs.status,404);assert.deepEqual(Object.keys(await docs.json()).sort(),['error','ok']);
 }
 const admin=await get('/admin.html');assert.equal(admin.status,200);assert.match(await admin.text(),/Code d’accès/);
 const protectedDraft=await get('/api/editor-open-draft?celebration=101');
 assert.equal(protectedDraft.status,401);await protectedDraft.body?.cancel();
 const directory=await get('/api/admin/member-directory?action=snapshot');
 assert.equal(directory.status,401,'The member directory must stay protected');
 const denied=await directory.json();assert.equal(denied.ok,false);
 for(const id of ['101','102']){
  const visit=await get('/__editor/voir-le-site?celebration='+id+'&page=accueil-celebration');
  assert.equal(visit.status,200);
  const html=await visit.text();
  for(const name of ['stage-navigation','celebration-shortcuts','member-connection','footer-pages'])
   assert.ok(html.includes('id="'+name+'"'),'Missing visitor navigation '+id+': '+name);
 }
 const protectedMenu=await get('/api/participant/space-pages?celebration=102&lang=fr');
 // A scoped lookup can return 200 with an empty list; neither response may expose names.
 if(protectedMenu.status===200)assert.deepEqual((await protectedMenu.json()).pages,[]);
 else{assert.ok([401,404].includes(protectedMenu.status));await protectedMenu.body?.cancel();}
 const all=await get('/api/participant/space-pages?celebration=all&lang=fr');
 assert.ok([401,404].includes(all.status),'Member dashboard must require a session');
 await all.body?.cancel();
 const programme=await get('/programme/?celebration=101');assert.equal(programme.status,200);await programme.body?.cancel();
 const gabriel=await get('/api/editor-publication?celebration=102');assert.equal(gabriel.status,200);
 const pages=(await gabriel.json()).record?.pages;
 const welcome=pages?.filter(p=>p.id==='accueil-celebration-102');
 assert.equal(welcome?.length,1);
 assert.ok(welcome[0].blocks?.length,'Gabriel public welcome missing');
 assert.equal(pages.some(p=>p.name==='Accueil réservé'),false);
 assert.doesNotMatch(JSON.stringify(pages),/conf[ée]rence[ _]+lo[iï]c[ _]+air/i,'Reserved videos must not appear in the public snapshot');
 const snapshot=await get('/api/editor-publication?celebration=101');assert.equal(snapshot.status,200);
 const data=await snapshot.json(),record=data.record;
 assert.ok(Array.isArray(record?.pages),'Michaël public response has no page array');
 const shared=data.shared;
 const home=shared?.pages?.find(p=>p.id==='neutral-accueil-general');
 assert.equal(shared?.homeId,home?.id);
 assert.ok(home?.homeEntryButton?.desktopImage&&home?.homeEntryButton?.mobileImage,
  'The two existing home covers must be retained');
 return createHash('sha256').update(JSON.stringify([pages,record,shared])).digest('hex');
}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function setVersion(version,from){
 const deployed=await cf(script+'/deployments','POST',{strategy:'percentage',versions:[{version_id:version,percentage:100}],
  annotations:{'workers/message':'Célébrations : onglets visiteurs adaptatifs'}});
 assert.match(deployed?.id??'',/^[0-9a-f-]{36}$/);
 for(let i=0;i<20;i++){
  const actual=await live();
  if(actual.id===deployed.id&&actual.version===version)return;
  assert.ok([from,version].includes(actual.version),'Unrelated deployment detected; manual review');
  await delay(2500);
 }
 throw Error('The deployment did not become visible in time');
}
const phase=process.argv[2];
if(phase==='preflight'){
 await preflight();await smoke();console.log('STAGE_TABS_PREFLIGHT_OK');
}else if(phase==='publish'){
 assert.equal(process.env.OWNER_APPROVED,'yes');
 await preflight();
 const candidate=process.env.NEW_VERSION;
 assert.match(candidate??'',/^[0-9a-f-]{36}$/);
 assert.notEqual(candidate,previous);
 const [old,next]=await Promise.all([cf(script+'/versions/'+previous),cf(script+'/versions/'+candidate)]);
 assert.ok(old.resources.script.etag&&next.resources.script.etag);
 assert.notEqual(old.resources.script.etag,next.resources.script.etag);
 const bindings=v=>v.resources.bindings.map(b=>[b.name,b.type,b.id??b.database_id??b.bucket_name??null,
   b.type==='plain_text'?b.text:null].join('|')).sort();
 const flag='EDITOR_MEDIA_LINK_ACCESS|plain_text||all-by-link';
 assert.ok(bindings(old).includes(flag));
 assert.deepEqual(bindings(next),bindings(old),'Production bindings must not change');
 const before=await smoke();
 await preflight();
 writeFileSync(marker,JSON.stringify({candidate,before}),{mode:0o600});
 await setVersion(candidate,previous);
 const after=await smoke(true);
 if(after!==before)console.log('Public snapshot changed during rollout; no content writes performed by release.');
 console.log('STAGE_TABS_PUBLISHED',await live());
}else if(phase==='rollback'){
 if(!existsSync(marker)){console.log('NO_PRODUCTION_ACTIVATION');process.exit(0);}
 const {candidate}=JSON.parse(readFileSync(marker,'utf8'));
 let actual=(await live()).version;
 // A stale deployment list must not conceal a switch that was just requested.
 for(let i=0;i<8&&actual===previous;i++){
  await delay(2500);
  actual=(await live()).version;
 }
 assert.ok([candidate,previous].includes(actual),'Unrelated deployment detected; manual review');
 if(actual===candidate)await setVersion(previous,candidate);
 await smoke();
 console.log('STAGE_TABS_ROLLBACK_VERIFIED');
}else throw Error('Unknown phase');
