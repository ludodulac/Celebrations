import {isLinkedGalleryVideo,isExternalGalleryVideoSource} from './site-video-info.mjs';
import {editorUploadFilename,editorUploadResponseFormat} from './editor-upload-formats.mjs';
import {isOfficialEditorHost} from '../security/editor-route-policy.mjs';

export const MEMBER_PAGE_FILE_PREFIX='/api/participant/page-file/';
export const isMemberPageFilePath=path=>path.startsWith(MEMBER_PAGE_FILE_PREFIX);
const FILE_SOURCE='/media/new/';
const FILE_FIELDS=new Map([['button',['href']],['image',['src']],['video',['cover','href']],['audio',['src']]]);

function editorFileName(value,origin,kind,field){
 if(typeof value!=='string'||value.startsWith('//'))return null;
 let url;try{url=new URL(value,origin);}catch{return null;}
 if(url.username||url.password||!url.pathname.startsWith(FILE_SOURCE))return null;
 if(url.origin!==origin){
  const current=new URL(origin);
  // Old editor links may use the other official address. Keep the download
  // on the address the member is signed into, without sharing their session.
  if(url.protocol!=='https:'||current.protocol!=='https:'||url.port||current.port||
     !isOfficialEditorHost(url.hostname)||!isOfficialEditorHost(current.hostname))return null;
 }
 const filename=url.pathname.slice(FILE_SOURCE.length);
 if(!editorUploadFilename(filename))return null;
 // A button can open/download any file that the editor can upload.
 // Purpose-built readers still only accept files of their own type.
 const type=editorUploadResponseFormat(filename).type;
 const expected=kind==='audio'?'audio':kind==='video'&&field==='href'?'video':'image';
 return kind==='button'||type===expected?filename:null;
}
function mapFileFields(blocks,origin,visit){
 for(const block of blocks||[]){
  if(block.kind==='section'){
   for(const column of block.columns||[])mapFileFields(column,origin,visit);
   continue;
  }
  const fields=FILE_FIELDS.get(block.kind)||[];
  for(const key of fields){
   const filename=editorFileName(block[key],origin,block.kind,key);
   if(filename)visit(block,key,filename,new URL(block[key],origin));
  }
 }
}
function memberFileHref(view,origin,filename,prior,celebrationId){
 const url=new URL(MEMBER_PAGE_FILE_PREFIX+filename,origin);
 url.searchParams.set('pageId',view.id);
 url.searchParams.set('lang',view.requestedLanguageId||view.languageId||'fr');
 if(celebrationId)url.searchParams.set('celebration',celebrationId);
 if(prior.searchParams.get('download')==='1')url.searchParams.set('download','1');
 return url.pathname+url.search;
}
function stableUploadHref(filename,prior,shareablePaths){
 const path=FILE_SOURCE+filename;
 if(!shareablePaths?.has(path))return null;
 return path+(prior.searchParams.get('download')==='1'?'?download=1':'');
}
export function attachMemberPageFiles(view,origin,{celebrationId,shareablePaths}={}){
 mapFileFields(view.blocks,origin,(block,key,filename,prior)=>{
  block[key]=stableUploadHref(filename,prior,shareablePaths)??memberFileHref(view,origin,filename,prior,celebrationId);
 });
 return view;
}
function galleryType(block,field,filename,all){
 const type=editorUploadResponseFormat(filename).type;
 // Illustrations are part of the page, not downloadable gallery entries.
 if(type==='image')return null;
 if(type==='pdf'||type==='file')return block.kind==='button'?type:null;
 if(all&&(block.kind==='audio'||block.kind==='video'&&field==='href'||block.kind==='button'))return type;
 return null;
}
export function memberDocumentCatalogue({privateViews,celebrationViews,publicViews,celebrationId,origin,
 shareablePaths,all=false}){
 const publicFiles=new Set(),docs=new Map();
 const externalVideos=new Map();
 const addVideo=(src,pageName,name)=>{
  const prior=externalVideos.get(src);
  if(prior){if(pageName&&!prior.pages.includes(pageName))prior.pages.push(pageName);return;}
  externalVideos.set(src,{type:'video',name,src,pages:pageName?[pageName]:[]});
 };
 function collectExternal(blocks,pageName){
  for(const block of blocks||[]){
   if(!block||block.hideOnSite===true)continue;
   if(block.kind==='section'){
    for(const column of block.columns||[])collectExternal(column,pageName);
   }else if(isLinkedGalleryVideo(block)&&isExternalGalleryVideoSource(block.href)&&
       !editorFileName(block.href,origin,block.kind,'href')){
    const name=String(block.text||'').trim().slice(0,120)||'Vidéo';
    addVideo(block.href.trim(),pageName,name);
   }
  }
 }
 for(const view of publicViews)mapFileFields(view.blocks,origin,(block,field,filename)=>{
  if(galleryType(block,field,filename,all))publicFiles.add(filename);
 });
 const collect=(views,ordinaryCelebration='')=>{
  for(const view of views){
   const pageName=String(view.name||'').trim().slice(0,160);
   if(all)collectExternal(view.blocks,pageName);
   mapFileFields(view.blocks,origin,(block,field,filename,prior)=>{
    const type=galleryType(block,field,filename,all);
    if(!type||publicFiles.has(filename))return;
    if(docs.has(filename)){
     const pages=docs.get(filename).pages;
     if(pageName&&!pages.includes(pageName))pages.push(pageName);
     return;
    }
    const name=String(block.text||'').trim().slice(0,120)||filename;
    prior.searchParams.delete('download'); // open action does not force download
    docs.set(filename,{type,name,src:stableUploadHref(filename,prior,shareablePaths)??
      memberFileHref(view,origin,filename,prior,ordinaryCelebration),pages:pageName?[pageName]:[]});
   });
  }
 };
 collect(privateViews);
 collect(celebrationViews,celebrationId);
 return [...docs.values(),...externalVideos.values()].sort((a,b)=>a.name.localeCompare(b.name,'fr'));
}
export function isPublishedPageFile(view,origin,filename){
 let authorized=false;
 mapFileFields(view.blocks,origin,(_block,_key,known)=>{
  if(known===filename)authorized=true;
 });
 return authorized;
}
