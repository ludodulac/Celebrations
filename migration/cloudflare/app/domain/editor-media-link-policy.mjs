import {editorUploadPath,editorUploadResponseFormat} from './editor-upload-formats.mjs';
import {isPrivateMediaRecord,isPrivateMediaReference} from '../security/public-media-boundary.mjs';

// This opt-in affects only finished files imported into the editor library.
// It does not publish pages, catalogue listings or the separate private store.
export const mediaLinksShareable=env=>env?.EDITOR_MEDIA_LINK_ACCESS==='all-by-link';
export function shareableUploadPaths(state){
 const allowed=new Set(),denied=new Set();
 for(const entry of state?.mediaCatalogue||[]){
  const path=entry?.src;
  if(!editorUploadPath(path))continue;
  if(isPrivateMediaRecord(entry)||isPrivateMediaReference(path)){
   denied.add(path);continue;
  }
  if(entry.source==='uploaded'&&editorUploadResponseFormat(path)?.type===entry.type)
   allowed.add(path);
 }
 for(const path of denied)allowed.delete(path);
 return allowed;
}
