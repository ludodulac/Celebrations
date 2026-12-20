import {mediaLinksShareable,shareableUploadPaths} from '../domain/editor-media-link-policy.mjs';
// M011-A — server routing for M010-B administration and M009-B identity claims.
// Imported by existing Workers but DENIED BY DEFAULT. Member pages and their scoped uploads opt in together.
// Uses the historical D1-backed admin/participant bearer sessions; the site-editor
// cookie and browser-supplied roles are NEVER accepted as API authorization.
import {authorize,handleEditorAdminSession} from '../../auth-api.mjs';
import {handleMemberAccount} from '../../member-account-api.mjs';
import {hasEditorAccess} from '../../editor-site-access.mjs';
import {
  handleMemberDirectoryAdmin,handleMemberIdentityClaim
} from '../application/member-directory-admin-service.mjs';
import {handlePrivateEditorCommand} from '../application/private-editor-publication-service.mjs';
import {memberPublishedPrivateDocumentViews,serveAuthorizedPageUpload,handleCanonicalMemberPageFile,handleCanonicalPrivatePage,handleCanonicalPrivateList,handleCanonicalPrivateListAll} from '../application/private-content-read-service.mjs';
import {createCanonicalPrivateLoaders} from '../persistence/private-canonical-content.mjs';
import {readEditorSnapshot} from '../adapters/editor-r2-repository.mjs';
import {resolveVerifiedMember,loadTrustedGrants} from './member-private-access.mjs';
import {projectPublicPage,privatePublicationIds} from '../domain/editor-public-projection-security.mjs';
import {publishedLanguageRegistry,localizedPublishedPage} from '../application/public-language-release.mjs';
import {canAccessPolicy} from '../domain/member-access.mjs';
import {mayUseIsolatedMemberApi} from './editor-route-policy.mjs';
import {attachMemberPageFiles,memberDocumentCatalogue,isMemberPageFilePath,MEMBER_PAGE_FILE_PREFIX} from '../domain/member-page-file.mjs';

export const MEMBER_DIRECTORY_ADMIN_PATH='/api/admin/member-directory';
export const MEMBER_ACCOUNT_PATH='/api/member-account';
export const PRIVATE_EDITOR_PATH='/api/admin/private-editor';
export const EDITOR_ADMIN_SESSION_PATH='/api/admin/editor-session';
export const MEMBER_IDENTITY_CLAIM_PATH='/api/participant/identity-claim';
export const MEMBER_PAGE_PATH='/api/participant/space-page';
export const MEMBER_BLOCKS_PATH='/api/participant/celebration-blocks';
export const MEMBER_DOCUMENTS_PATH='/api/participant/page-documents';
export const MEMBER_PAGES_PATH='/api/participant/space-pages';
const securityHeaders={
  'cache-control':'private, no-store, max-age=0',
  'pragma':'no-cache',
  'vary':'Authorization, Cookie',
  'x-content-type-options':'nosniff',
  'x-robots-tag':'noindex, nofollow, noarchive',
  'referrer-policy':'no-referrer'
};
function denied(status,message) {
  return Response.json({ok:false,error:message},{
    status,headers:{...securityHeaders,'content-type':'application/json; charset=utf-8'}
  });
}
export function isMemberAdminWorkerRoute(path) {
  return isMemberPageFilePath(path) || path===MEMBER_DOCUMENTS_PATH || path===MEMBER_BLOCKS_PATH || path===MEMBER_ACCOUNT_PATH || path===MEMBER_DIRECTORY_ADMIN_PATH || path===MEMBER_IDENTITY_CLAIM_PATH || path===EDITOR_ADMIN_SESSION_PATH || path===PRIVATE_EDITOR_PATH || path===MEMBER_PAGE_PATH || path===MEMBER_PAGES_PATH;
}
function acceptedOrigin(request,url) {
  const origin=request.headers.get('origin');
  if(origin && origin!==url.origin)return false;
  if(request.headers.get('sec-fetch-site')==='cross-site')return false;
  // Browser API mutations must carry an explicit SAME-ORIGIN Origin header.
  // No wildcard CORS and no cookie/CSRF fallback to the admin session.
  if(request.method==='POST' && origin!==url.origin)return false;
  return true;
}
export async function routeMemberAdminWorkerRequest(request,env,{
  resolveCanonicalSpace
}={}) {
  const url=new URL(request.url);
  if(!isMemberAdminWorkerRoute(url.pathname))return null;
  if(!mayUseIsolatedMemberApi(url,env))return denied(404,'Introuvable');
  const memberFile=isMemberPageFilePath(url.pathname);
  const memberDocs=url.pathname===MEMBER_DOCUMENTS_PATH;
  const memberRead=memberDocs||memberFile||url.pathname===MEMBER_BLOCKS_PATH||url.pathname===MEMBER_PAGE_PATH||url.pathname===MEMBER_PAGES_PATH;
  if(memberRead){
    if(env.MEMBER_PAGE_READ_API_ENABLED!=='true')return denied(404,'Introuvable');
    if(!['GET','HEAD'].includes(request.method))return denied(405,'Méthode interdite');
    if(!acceptedOrigin(request,url))return denied(403,'Origine refusée');
    if(!env.DB||!env.EDITOR_BUCKET)return denied(503,'Service indisponible');
    // The existing read service performs explicit identity, release fence, and
    // live M002 grant checks. File delivery also verifies an exact visible
    // block reference and never accepts policies or principals from clients.
    const pageId=url.searchParams.get('pageId');
    const celebrationId=url.searchParams.get('celebration');
    // The language is a display choice, NEVER a credential or ACL input.
    const selectedLanguage=url.searchParams.get('lang')||'fr';
    if(!/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(selectedLanguage))
      return denied(400,'Langue invalide');
    if(memberFile&&!celebrationId)return handleCanonicalMemberPageFile(request,env,{
      pageId,languageId:selectedLanguage,filename:url.pathname.slice(MEMBER_PAGE_FILE_PREFIX.length)
    });
    if(memberDocs||memberFile||url.pathname===MEMBER_BLOCKS_PATH){
      if(!/^[1-9][0-9]{0,7}$/.test(celebrationId||''))return denied(404,'Introuvable');
      try{
        const principal=await resolveVerifiedMember(request,env);
        if(!principal)return denied(memberFile||memberDocs?404:401,memberFile||memberDocs?'Introuvable':'Participant requis');
        const context=await loadTrustedGrants(env.DB,principal,null,celebrationId);
        if(!context.celebrationEnrolled)return denied(404,'Introuvable');
        const {state}=await readEditorSnapshot(env.EDITOR_BUCKET,{empty:()=>null,requireBody:true,validate:x=>x===null||typeof x==='object'});
        const published=state?.published;
        if(!published||published.celebrationVisibility?.[celebrationId]!=='published')return denied(404,'Introuvable');
        if(!canAccessPolicy(published.celebrationAccessPolicies?.[celebrationId]??{mode:'PUBLIC'},context))return denied(404,'Introuvable');
        const blocked=privatePublicationIds(state,published);
        const registry=publishedLanguageRegistry(published);
        const pages=(published.drafts?.[celebrationId]?.pages||[])
         .filter(page=>!memberFile||page.id===pageId).map(page=>{
          if(!projectPublicPage(page,blocked))return null;
          return localizedPublishedPage(page,registry,selectedLanguage,published.translationReleases||{},context,blocked);
        }).filter(Boolean);
        if(memberFile){
          if(pages.length!==1)return denied(404,'Introuvable');
          return serveAuthorizedPageUpload(request,env,{view:pages[0],filename:url.pathname.slice(MEMBER_PAGE_FILE_PREFIX.length)});
        }
        const shareablePaths=mediaLinksShareable(env)?shareableUploadPaths(state):null;
        if(memberDocs){
          const publicViews=(published.drafts?.[celebrationId]?.pages||[])
           .map(page=>localizedPublishedPage(page,registry,selectedLanguage,published.translationReleases||{},{},blocked))
           .filter(Boolean);
          const privateViews=await memberPublishedPrivateDocumentViews(request,env,{celebrationId,languageId:selectedLanguage});
          const files=memberDocumentCatalogue({privateViews,celebrationViews:pages,
            publicViews,celebrationId,origin:url.origin,shareablePaths,all:!!shareablePaths});
          const documents=files.filter(item=>item.type==='pdf'||item.type==='file');
          const body=shareablePaths?{documents,media:files.filter(item=>item.type==='audio'||item.type==='video')}:{documents};
          return new Response(request.method==='HEAD'?null:JSON.stringify(body),{
           headers:{...securityHeaders,'content-type':'application/json; charset=utf-8'}});
        }
        for(const view of pages)attachMemberPageFiles(view,url.origin,{celebrationId,shareablePaths});
        return new Response(request.method==='HEAD'?null:JSON.stringify({pages}),{headers:{...securityHeaders,'content-type':'application/json; charset=utf-8'}});
      }catch{return denied(503,'Service indisponible')}
    }
    if(url.pathname===MEMBER_PAGE_PATH)
      return handleCanonicalPrivatePage(request,env,{pageId,languageId:selectedLanguage});
    if(celebrationId==='all')
      return handleCanonicalPrivateListAll(request,env,{languageId:selectedLanguage});
    if(!/^[1-9][0-9]{0,7}$/.test(celebrationId||''))return denied(404,'Introuvable');
    return handleCanonicalPrivateList(request,env,{celebrationId,languageId:selectedLanguage});
  }
  const editorSession=url.pathname===EDITOR_ADMIN_SESSION_PATH;
  if(editorSession && env.EDITOR_D1_SESSION_API_ENABLED!=='true')return denied(404,'Introuvable');
  const privateEditor=url.pathname===PRIVATE_EDITOR_PATH;
  const admin=url.pathname===MEMBER_DIRECTORY_ADMIN_PATH||privateEditor;
  if(admin && request.method!=='GET' && request.method!=='POST' ||
     !admin && request.method!=='POST')
    return denied(405,'Méthode interdite');
  if(!acceptedOrigin(request,url))return denied(403,'Origine refusée');
  if(!env?.DB || typeof env.DB.prepare!=='function' ||
     typeof env.DB.batch!=='function')
    return denied(503,'Service indisponible');
  try {
    if(url.pathname===MEMBER_ACCOUNT_PATH)return await handleMemberAccount(request,env);
    if(editorSession)return await handleEditorAdminSession(request,env,{hasEditorAccess});
    if(privateEditor)return await handlePrivateEditorCommand(request,env);
    // Check the correct historical session before service invocation; the
    // service checks it AGAIN at the actual read/write boundary.
    // An admin token cannot submit participant claims, and vice versa.
    if(!await authorize(request,env,admin))
      return denied(401,admin?'Administrateur requis':'Participant requis');
    if(admin) {
      // Per-request canonical published loader; denies unacknowledged releases.
      // No browser-provided space, policy or membership is trusted.
      const resolver=resolveCanonicalSpace??createCanonicalPrivateLoaders(env).loadPublishedSpace;
      return await handleMemberDirectoryAdmin(request,env,{resolveCanonicalSpace:resolver});
    }
    return await handleMemberIdentityClaim(request,env);
  } catch {
    return denied(503,'Service indisponible');
  }
}
