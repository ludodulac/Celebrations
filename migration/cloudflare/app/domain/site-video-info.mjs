export function siteVideoInfo(href){
  try{
   const u=new URL(href),host=u.hostname.toLowerCase();let id='';
   if(['youtu.be','www.youtu.be'].includes(host))id=u.pathname.split('/')[1];
   else if(['youtube.com','www.youtube.com','m.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com'].includes(host))
    id=u.searchParams.get('v')||(u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})/)||[])[1];
   if(/^[\w-]{11}$/.test(id||''))return {thumbnail:'https://i.ytimg.com/vi/'+id+'/hqdefault.jpg',embed:'https://www.youtube-nocookie.com/embed/'+id};
   if(u.origin==='https://drive.google.com'&&!u.username&&!u.password){
    const fileId=u.pathname.match(/^\/file\/d\/([A-Za-z0-9_-]{10,150})\/(?:view|preview)\/?$/)?.[1]
      || (u.pathname==='/open'?u.searchParams.get('id'):'');
    if(!/^[A-Za-z0-9_-]{10,150}$/.test(fileId||''))return null;
    const preview=new URL('/file/d/'+fileId+'/preview',u.origin);
    const key=u.searchParams.get('resourcekey');
    if(key){
     if(!/^[A-Za-z0-9_-]{1,200}$/.test(key))return null;
     preview.searchParams.set('resourcekey',key);
    }
    return {provider:'drive',embed:preview.href};
   }
   if(['vimeo.com','www.vimeo.com','player.vimeo.com'].includes(host)){
    const m=u.pathname.match(/(?:\/video)?\/(\d{6,12})(?:\/|$)/);
    if(m)return {thumbnail:'https://vumbnail.com/'+m[1]+'.jpg',embed:'https://player.vimeo.com/video/'+m[1]};
   }
  }catch{}
  return null;
 }

// Used by the page and the catalogue. A Drive button can also be a PDF:
// count it only when the editor would render it as a player, not as a button.
export function isLinkedGalleryVideo(block){
 const href=typeof block?.href==='string'?block.href.trim():'';
 if(!href||href.startsWith('//'))return false;
 if(block.kind==='video')return true;
 if(block.kind!=='button')return false;
 if(/\.(?:mp4|webm|mov|ogg)(?:$|[?#])/i.test(href))return true;
 const info=siteVideoInfo(href);
 return !!info&&(info.provider!=='drive'||block.displayAsButton!==true);
}

export function isExternalGalleryVideoSource(href){
 try{
  const url=new URL(href);
  return url.protocol==='https:'&&!url.username&&!url.password;
 }catch{return false;}
}
