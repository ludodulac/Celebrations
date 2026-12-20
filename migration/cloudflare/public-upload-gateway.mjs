// M009-C: gate OLD /media/new/<uuid> uploads before touching the editor bucket.
// Those URLs previously served any guessed/obtained draft UUID without checking
// whether the upload had ever been published. NOT a private member endpoint.
import {readEditorState,handleEditorMediaFile,publishedMedia,publicCelebrationPages,releasedPublicSpaces} from './editor-publication-api.mjs';
import {editorUploadPath} from './app/domain/editor-upload-formats.mjs';
import {mediaLinksShareable,shareableUploadPaths} from './app/domain/editor-media-link-policy.mjs';
import {hasEditorAccess} from './editor-site-access.mjs';
import {privatePublicationIds,projectPublicPages} from './app/domain/editor-public-projection-security.mjs';
import {privateNotFound} from './app/security/member-private-access.mjs';
import {isPrivateMediaRecord,isPrivateMediaReference,publicMediaBindingsSafe}
  from './app/security/public-media-boundary.mjs';
import {standalonePublicLinkAllowed,referencedByRestrictedOwner} from './app/domain/editor-standalone-public-link.mjs';

function hasReference(value,src){
 if(!value||typeof value!=='object')return false;
 const queue=[value],seen=new Set();
 for(let n=0;queue.length&&n<10000;n++){
  const item=queue.pop();
  if(!item||typeof item!=='object'||seen.has(item))continue;
  seen.add(item);
  if(['src','href','url','cover'].some(key=>item[key]===src))return true;
  for(const [k,v] of Object.entries(item))
   if(k!=='translations'&&v&&typeof v==='object')queue.push(v);
 }
 return false;
}
function publishedPageReferences(state,src,blocked){
 const published=state.published;
 const pages=projectPublicPages(published.shared?.pages,blocked);
 for(const id of Object.keys(published.drafts||{})){
  // Match the exact public page, celebration and block projections used to
  // render the site, including separate publication statuses and audiences.
  pages.push(...publicCelebrationPages(published,id,blocked));
 }
 return pages.some(page=>hasReference(page.blocks,src));
}
async function publicRelease(state,src,db){
 if(!state.published)return false; // drafts NEVER imply publication
 const entry=(state.mediaCatalogue||[]).find(row=>row?.src===src);
 if(entry&&isPrivateMediaRecord(entry))return false;
 if(referencedByRestrictedOwner(state,src))return false;
 // Homepage image selections have exactly the same public-page authorization
 // as the original homepage illustration; drafts never release media.
 const homeId=state.published?.shared?.homeId||state.shared?.homeId;
 const blocked=privatePublicationIds(state,state.published);
 const home=projectPublicPages(state.published?.shared?.pages,blocked).find(page=>page.id===homeId);
 if(home&&['desktopImage','mobileImage'].some(key=>
  home.homeEntryButton?.[key]===src))return true;
 if(state.siteIdentity?.imageSrc===src&&entry?.type==='image')return true;
 if(publishedPageReferences(state,src,blocked))return true;
 for(const cid of Object.keys(state.published.drafts||{})){
  if(!state.celebrationMetadata?.[cid]?.places?.some(p=>p.spaceId))continue;
  const spaces=await releasedPublicSpaces(state,cid,db);
  if(spaces.some(s=>s.place&&s.pages.some(page=>hasReference(page.blocks,src))))return true;
 }
 // An explicit standalone public URL survives a hidden celebration and does
 // NOT publish the file in the celebration's public media catalogue.
 if(entry?.publicLink===true&&standalonePublicLinkAllowed(state,entry))return true;
 // Existing admin "general gallery" toggles are explicit public releases,
 // not membership grants. A marked/private file can never be promoted.
 return entry?.general===true&&entry.source==='uploaded'&&
  publishedMedia(state,blocked).some(item=>item.src===src&&item.general===true);
}
const secure=(response,publicFile,downloadRequested=false,fileName='')=>{
 const headers=new Headers(response.headers);
 headers.set('cache-control','private, no-store, max-age=0');
 headers.set('cdn-cache-control','no-store');
 headers.set('vary','Authorization, Cookie');
 headers.set('x-content-type-options','nosniff');
 headers.set('referrer-policy','no-referrer');
 headers.set('x-robots-tag','noindex, nofollow, noarchive');
 headers.delete('etag');headers.delete('last-modified');
 headers.delete('surrogate-control');headers.delete('expires');
 // Only browser-safe image, PDF and MP4 types render inline. Other file formats
 // remain attachments; the user's original same-origin URL is unchanged.
 const mime=(headers.get('content-type')||'').toLowerCase().split(';')[0].trim();
 const inline=['image/jpeg','image/png','image/webp','application/pdf','video/mp4','audio/mpeg','audio/wav'].includes(mime);
 if(downloadRequested&&response.ok){
  // The same authorization gates still run before any byte reaches the caller.
  // "download=1" only changes content disposition, not access permissions.
  const base=String(fileName||'Document').split(/[\\/]/).pop()
   .replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,120)||'Document';
  const safe=base.replace(/[^\x20-\x7e]/g,'_').replace(/[";\\]/g,'_');
  headers.set('content-disposition','attachment; filename="'+safe+
   '"; filename*=UTF-8\'\''+encodeURIComponent(base));
 }else headers.set('content-disposition',inline?'inline':'attachment');
 return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
};
export async function handlePublicEditorUpload(request,env){
 if(request.method!=='GET'&&request.method!=='HEAD')return privateNotFound();
 const path=new URL(request.url).pathname;
 if(!editorUploadPath(path)||isPrivateMediaReference(path))return privateNotFound();
 if(!env?.EDITOR_BUCKET||!publicMediaBindingsSafe(env))
  return secure(new Response('Stockage indisponible',{status:503}),false);
 try{
  // No trust in guessed UUID, legacy audience, client role or admin bearer.
  const {state}=await readEditorState(env.EDITOR_BUCKET);
  const entry=(state.mediaCatalogue||[]).find(row=>row?.src===path);
  if(entry&&isPrivateMediaRecord(entry))return privateNotFound();
  const shared=mediaLinksShareable(env)&&shareableUploadPaths(state).has(path);
  const visible=shared||await publicRelease(state,path,env.DB);
  const editor=visible?false:await hasEditorAccess(request,env);
  if(!visible&&!editor)return privateNotFound();
  const response=await handleEditorMediaFile(request,env);
  const downloadRequested=new URL(request.url).searchParams.get('download')==='1';
  const extension=path.split('.').at(-1)||'pdf';
  const original=String(entry?.name||'Document').trim().slice(0,110)||'Document';
  const displayName=original.toLowerCase().endsWith('.'+extension)?
   original:original+'.'+extension;
  return secure(response,visible,downloadRequested,displayName);
 }catch{return secure(new Response('Stockage indisponible',{status:503}),false)}
}
