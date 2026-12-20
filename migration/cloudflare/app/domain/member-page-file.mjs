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
export function attachMemberPageFiles(view,origin,{celebrationId}={}){
 mapFileFields(view.blocks,origin,(block,key,filename,prior)=>{
  block[key]=memberFileHref(view,origin,filename,prior,celebrationId);
 });
 return view;
}
const isDocument=filename=>/\.(?:pdf|txt|docx)$/i.test(filename);
export function memberDocumentCatalogue({privateViews,celebrationViews,publicViews,celebrationId,origin}){
 const publicFiles=new Set(),docs=new Map();
 for(const view of publicViews)mapFileFields(view.blocks,origin,(block,_key,filename)=>{
  if(block.kind==='button'&&isDocument(filename))publicFiles.add(filename);
 });
 const collect=(views,ordinaryCelebration='')=>{
  for(const view of views)mapFileFields(view.blocks,origin,(block,_key,filename,prior)=>{
   if(block.kind!=='button'||!isDocument(filename)||publicFiles.has(filename)||docs.has(filename))return;
   const name=String(block.text||'').trim().slice(0,120)||'Document';
   const pageName=String(view.name||'').trim().slice(0,160);
   prior.searchParams.delete('download'); // open action does not force download
   docs.set(filename,{type:filename.endsWith('.pdf')?'pdf':'file',name,
    src:memberFileHref(view,origin,filename,prior,ordinaryCelebration),
    pages:pageName?[pageName]:[]});
  });
 };
 collect(privateViews);
 collect(celebrationViews,celebrationId);
 return [...docs.values()].sort((a,b)=>a.name.localeCompare(b.name,'fr'));
}
export function isPublishedPageFile(view,origin,filename){
 let authorized=false;
 mapFileFields(view.blocks,origin,(_block,_key,known)=>{
  if(known===filename)authorized=true;
 });
 return authorized;
}
