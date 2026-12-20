// M011-B — opt-in private reads. All HTTP authorization runs through M008-C
// (and M010-A explicit identity + live D1 grants). Used by isolated Worker routes.
import {handlePrivatePage,handlePrivateMedia,allowedPrivatePageIds,collectAuthorizedPublishedPages,privateNotFound,resolveVerifiedMember,loadTrustedGrants}
  from '../security/member-private-access.mjs';
import {createCanonicalPrivateLoaders}
  from '../persistence/private-canonical-content.mjs';
import {createPreparedLanguageRegistry as createLanguageRegistry,setPageTranslation,resolvePageTranslation}
  from '../domain/editor-localization.mjs';
import {canAccessBlock} from '../domain/member-access.mjs';
import {allowedPublicLink,inheritBlockPolicies} from '../domain/editor-public-projection-security.mjs';
import {createCelebrationPageLinks} from '../domain/celebration-page-links.mjs';
import {isPrivateMediaReference,publicMediaBindingsSafe} from '../security/public-media-boundary.mjs';
import {editorUploadFilename,editorUploadResponseFormat} from '../domain/editor-upload-formats.mjs';
import {attachMemberPageFiles,isPublishedPageFile} from '../domain/member-page-file.mjs';
import {mediaLinksShareable,shareableUploadPaths} from '../domain/editor-media-link-policy.mjs';
import {handleEditorMediaFile,readEditorState} from '../../editor-publication-api.mjs';

const {memberDestination,memberHref}=createCelebrationPageLinks();
const obj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const validId=x=>typeof x==='string'&&x.length>0&&x.length<=254&&x.trim()===x;
const language=x=>typeof x==='string'&&/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(x);
const VARY='Authorization, Cookie';
const headers={'cache-control':'private, no-store, max-age=0','pragma':'no-cache',
  'vary':VARY,'x-content-type-options':'nosniff','x-robots-tag':'noindex, nofollow, noarchive',
  'referrer-policy':'no-referrer'};
function noService(method){
  return new Response(method==='HEAD'?null:'Service indisponible',
    {status:503,headers});
}
function secureJson(payload,method) {
  return new Response(method==='HEAD'?null:JSON.stringify(payload),{
    status:200,headers:{...headers,'content-type':'application/json; charset=utf-8'}
  });
}
const privateBucketSafe=env=>!!env?.PRIVATE_MEMBER_BUCKET&&
  typeof env.PRIVATE_MEMBER_BUCKET.get==='function'&&
  env.PRIVATE_MEMBER_BUCKET!==env.MEDIA_BUCKET&&
  env.PRIVATE_MEMBER_BUCKET!==env.EDITOR_BUCKET;

// Explicit safe renderer: no editor snapshots, ACLs, person IDs, private R2
// storage keys, internal link indexes, unpublished translations or draft fields.
// Media references are canonical opaque IDs; bytes use handlePrivateMedia.
const fields=['id','kind','text','rich','bold','italic','color','size','align',
  'widthPct','layout','presentation','thickness','displayAsButton','atTime','download'];
async function safeBlock(block,pageId,loaders,blockedIds,depth=0,context={},allowMemberTarget=async()=>false) {
  if(!obj(block)||depth>12||typeof block.kind!=='string'||block.kind.length>40||
      block.hideOnSite===true||!canAccessBlock(block,context))return null;
  const copy={};
  for(const key of fields)
    if(['string','number','boolean'].includes(typeof block[key])&&
        (typeof block[key]!=='string'||block[key].length<=50000))
      copy[key]=block[key];
  if(block.kind==='heading'&&['h1','h2','h3'].includes(block.headingLevel))
   copy.headingLevel=block.headingLevel;
  if(block.kind==='section'){
    if(!Array.isArray(block.columns)||block.columns.length>6)return null;
    copy.columns=[];
    for(const column of block.columns){
      if(!Array.isArray(column)||column.length>300)return null;
      const children=await Promise.all(column.map(x=>safeBlock(x,pageId,loaders,blockedIds,depth+1,context,allowMemberTarget)));
      copy.columns.push(children.filter(Boolean));
    }
  }else{
    if(validId(block.mediaId)){
      const media=await loaders.loadPrivateMedia(block.mediaId);
      if(!media||media.pageId!==pageId)return null;
      copy.mediaId=block.mediaId;
    }
    for(const key of ['href','src','cover']){
      // Empty default href/src/cover are absence of a link, not a reason
      // to drop legitimate text blocks. Nonempty references remain gated.
      if(typeof block[key]!=='string'||block[key]==='')continue;
      const target=key==='href'&&block.kind==='button'?memberDestination(block[key]):null;
      if(target){
        if(!await allowMemberTarget(target))return null;
        copy.href=memberHref(target.id,target.celebrationId);
        continue;
      }
      if(isPrivateMediaReference(block[key])||!allowedPublicLink(block[key],blockedIds))
        return null; // never publish a raw private key or public gateway bypass
      copy[key]=block[key];
    }
    // An object pretending to be private media without a canonical ID is
    // unusable; storageKey, remoteKey and assetId are NEVER copied.
    if(block.private===true&&!copy.mediaId)return null;
  }
  return copy;
}
async function pageView(page,loaders,languageId,context={},allowMemberTarget) {
  const published=await loaders.publishedLanguageData();
  if(!published)return null;
  let registry;
  try{registry=createLanguageRegistry(published.languageRegistry)}
  catch{registry=createLanguageRegistry();}
  registry.defaultLanguageId='fr';
  let working={...page};
  delete working.translations; // no draft/editor translations
  const release=published.privateTranslationReleases?.[page.id];
  if(obj(release)&&release.publication==='published'&&release.pageId===page.id&&
      obj(release.variants)){
    for(const [id,variant] of Object.entries(release.variants)){
      if(!registry.languages.some(l=>l.id===id&&l.active))continue;
      // Only title/content changes. M003 forbids changes to accessPolicy,
      // canonical page ID, space, celebration, visibility and publication.
      try{working=setPageTranslation(working,registry,id,variant)}
      catch{/* invalid variant is never rendered */}
    }
  }
  let selected;
  try{selected=resolvePageTranslation(working,registry,language(languageId)?languageId:'fr');}
  catch{return null;}
  if(!selected)return null;
  const requested=language(languageId)?languageId:registry.defaultLanguageId;
  const source=selected.content;
  if(!Array.isArray(source.blocks)||source.blocks.length>1000)return null;
  // Until managed page-to-page links have an authorization-aware resolver,
  // do not disclose ANY managed page or space ID through editorial URLs.
  const blockedIds=await loaders.blockedLinkIds();
  // Private translations retain historical restrictions from their canonical blocks,
  // exactly as public translations do during the transition to page-level access.
  const allowed=selected.languageId===(page.sourceLanguageId||'fr')
    ? source.blocks : inheritBlockPolicies(source.blocks,page.blocks,context);
  const blocks=await Promise.all(allowed.map(b=>safeBlock(b,page.id,loaders,blockedIds,0,context,allowMemberTarget)));
  return {id:page.id,celebrationId:page.celebrationId,
    ...(page.spaceId?{spaceId:page.spaceId}:{}),
    name:typeof source.name==='string'?source.name.slice(0,200):
      typeof page.name==='string'?page.name.slice(0,200):'',
    languageId:selected.languageId,requestedLanguageId:requested,usedFallback:selected.languageId!==requested,
    availableLanguageIds:registry.languages.filter(l=>{
      const content=l.id===(page.sourceLanguageId||'fr')?page:working.translations?.[l.id];
      return Array.isArray(content?.blocks)&&content.blocks.length>0;
    }).map(l=>l.id),
    blocks:blocks.filter(Boolean)};
}

// HTTP-facing Worker contracts: route owner must pass ONLY path IDs and
// desired language; all content, identities, policies and grants are loaded
// afresh from the trusted bindings. No browser-provided ACLs are accepted.
export function canonicalPrivatePageOptions(env,pageId,{languageId,memberFile}={}) {
  const loaders=createCanonicalPrivateLoaders(env);
  return {...loaders,pageId,
    render:async({page,context},request)=>{
      const checked=new Map();
      const allowMemberTarget=({id,celebrationId})=>{
        const key=celebrationId+'|'+id;
        if(!checked.has(key)&&checked.size<32)checked.set(key,(async()=>{
          const target=await loaders.loadPublishedPage(id);
          if(target?.celebrationId!==celebrationId)return false;
          return (await allowedPrivatePageIds(request,env,[id],loaders)).length===1;
        })().catch(()=>false));
        return checked.get(key)??false;
      };
      const view=await pageView(page,loaders,languageId,context,allowMemberTarget);
      if(!view)return privateNotFound();
      if(!memberFile){
       const shareablePaths=mediaLinksShareable(env)?
        shareableUploadPaths((await readEditorState(env.EDITOR_BUCKET)).state):null;
       return Response.json(attachMemberPageFiles(view,new URL(request.url).origin,{shareablePaths}));
      }
      return serveAuthorizedPageUpload(request,env,{view,filename:memberFile});
    }};
}
export async function handleCanonicalPrivatePage(request,env,{pageId,languageId}={}) {
  return handlePrivatePage(request,env,canonicalPrivatePageOptions(env,pageId,{languageId}));
}
// The caller must pass a page response produced by the canonical member gate,
// or by the enrolled celebration block projection. No client-supplied view.
export async function serveAuthorizedPageUpload(request,env,{view,filename}){
 const requestUrl=new URL(request.url);
 if(!editorUploadFilename(filename)||!publicMediaBindingsSafe(env)||
    !isPublishedPageFile(view,requestUrl.origin,filename))return privateNotFound();
 const fileUrl=new URL('/media/new/'+filename,requestUrl.origin);
 const file=await handleEditorMediaFile(new Request(fileUrl,request),env);
 if(!file.ok){
  if(file.status!==416)return privateNotFound();
  const range=file.headers.get('content-range');
  return new Response(null,{status:416,headers:{...headers,...(range?{'content-range':range}:{})}});
 }
 // Never trust the object's uploaded metadata or turn a private reply into a
 // cacheable public one. Reconstruct only the HTTP fields the viewer needs.
 const h=new Headers(headers),format=editorUploadResponseFormat(filename);
 for(const key of ['accept-ranges','content-length','content-range']){
  const value=file.headers.get(key);if(value)h.set(key,value);
 }
 h.set('content-type',format.mime);
 h.set('content-security-policy',"default-src 'none'; sandbox");
 const download=requestUrl.searchParams.get('download')==='1';
 h.set('content-disposition',format.attachment||download
  ?'attachment; filename="'+filename+'"':'inline');
 return new Response(request.method==='HEAD'?null:file.body,{status:file.status,headers:h});
}
export async function handleCanonicalMemberPageFile(request,env,{pageId,languageId,filename}={}) {
 if(!editorUploadFilename(filename)||!publicMediaBindingsSafe(env))return privateNotFound();
 return handlePrivatePage(request,env,canonicalPrivatePageOptions(env,pageId,{languageId,memberFile:filename}));
}
// Only render exact published pages AFTER checking live member grants. Neither
// draft storage nor the editor catalogue contributes any result.
export async function memberPublishedPrivateDocumentViews(request,env,{celebrationId,languageId}){
 const loaders=createCanonicalPrivateLoaders(env);
 const pageIds=await loaders.candidatePageIds(celebrationId);
 const views=[];
 await collectAuthorizedPublishedPages(request,env,pageIds,loaders,async({page,context})=>{
  const view=await pageView(page,loaders,languageId,context);
  if(view)views.push(view);
 });
 return views;
}
export async function handleCanonicalPrivateMedia(request,env,{pageId,mediaId}={}) {
  if(request.method!=='GET'&&request.method!=='HEAD')return privateNotFound();
  if(!privateBucketSafe(env))return noService(request.method);
  return handlePrivateMedia(request,env,{
    ...createCanonicalPrivateLoaders(env),pageId,mediaId
  });
}

// Authorization precedes name/snippet filtering AND localization. Never return
// total candidate counts, denied IDs, or timing/existence metadata to callers.
// This pure result can be reused by search, menus, navigation and lists.
export async function listAuthorizedPrivatePages(request,env,{
  celebrationId,languageId,search='',limit=50
}={}) {
  if(!validId(celebrationId)||typeof search!=='string'||search.length>150||
      !Number.isSafeInteger(limit)||limit<1||limit>100)
    throw TypeError('Invalid private list parameters');
  const loaders=createCanonicalPrivateLoaders(env);
  const candidates=await loaders.candidatePageIds(celebrationId);
  if(candidates.length>1000)throw Error('Private list too large');
  const authorized=await allowedPrivatePageIds(request,env,candidates,loaders);
  const results=[],query=search.trim().toLocaleLowerCase();
  for(const id of authorized){
    const page=await loaders.loadPublishedPage(id);
    if(!page)continue;
    const view=await pageView(page,loaders,languageId); // only after the gate
    if(!view)continue;
    const menuName=typeof page.menuLabel==='string'&&page.menuLabel.trim()&&page.menuLabel.length<=95?page.menuLabel:view.name;
    const searchable=[view.name,menuName,...view.blocks.map(x=>x.text||'')].join(' ').toLocaleLowerCase();
    if(query&&!searchable.includes(query))continue;
    // Only obtain the space label after this particular page passed the gate.
    // No list of candidate spaces or labels from inaccessible/empty spaces.
    const space=view.spaceId?await loaders.loadPublishedSpace(view.spaceId):null;
    const spaceName=space&&typeof space.name==='string'?space.name.slice(0,120):null;
    results.push({id:view.id,name:menuName,celebrationId:view.celebrationId,
      ...(view.spaceId?{spaceId:view.spaceId,...(spaceName?{spaceName}:{})}:{}),languageId:view.languageId,requestedLanguageId:view.requestedLanguageId,usedFallback:view.usedFallback,availableLanguageIds:view.availableLanguageIds});
    if(results.length>=limit)break;
  }
  return results;
}
export async function handleCanonicalPrivateList(request,env,options={}) {
  if(request.method!=='GET'&&request.method!=='HEAD')return privateNotFound();
  try{return secureJson({pages:await listAuthorizedPrivatePages(request,env,options)},request.method)}
  catch{return noService(request.method)}
}

// M018 — list ALL explicitly authorized celebrations after the existing
// participant identity link + M002 per-page permission gate; no public leaks.
export async function handleCanonicalPrivateListAll(request,env,{languageId='fr'}={}) {
 if(!['GET','HEAD'].includes(request.method))return privateNotFound();
 try {
  const principal=await resolveVerifiedMember(request,env);
  if(!principal)return privateNotFound();
  const rows=await env.DB.prepare(
   'SELECT pc.celebration_id AS id,c.archangel AS archangel,c.year AS year '+
   'FROM celebrations_directory_person_celebrations pc '+
   'JOIN celebrations_celebrations c ON c.id=pc.celebration_id '+
   'WHERE pc.person_id=? ORDER BY pc.celebration_id LIMIT 101'
  ).bind(principal.id).all();
  if(!Array.isArray(rows.results)||rows.results.length>100)
   return noService(request.method);
  const pages=[],menuPageOrder={};
  const loaders=createCanonicalPrivateLoaders(env);
  for(const celebration of rows.results){
   // This calls the SAME authorization before searching the localized name.
   const allowed=await listAuthorizedPrivatePages(request,env,{
    celebrationId:String(celebration.id),languageId,limit:100
   });
   const label=[celebration.archangel,celebration.year].filter(x=>typeof x==='string').join(' ').slice(0,160);
   for(const item of allowed)pages.push({...item,celebrationLabel:label});
   const order=await loaders.authorizedCelebrationMenuOrder(String(celebration.id),
    allowed.filter(p=>!p.spaceId).map(p=>p.id));
   if(order)menuPageOrder[String(celebration.id)]=order;
   if(pages.length>1000)return noService(request.method);
  }
  const published=await createCanonicalPrivateLoaders(env).publishedLanguageData();
  const registry=createLanguageRegistry(published?.languageRegistry);
  const available=new Set(pages.flatMap(p=>p.availableLanguageIds||[]));
  const languages=registry.languages.filter(l=>available.has(l.id)).map(({id,name,flag})=>({id,name,flag}));
  return secureJson({pages,languages,...(Object.keys(menuPageOrder).length?{menuPageOrder}:{})},request.method);
 }catch{return noService(request.method)}
}
