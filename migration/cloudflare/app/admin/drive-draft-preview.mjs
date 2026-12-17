/** Mount an already validated Drive file on demand, with an ordinary fallback link. */
export function mountDriveDraftPreview(root,href,embed,title,cover,language={}){
 const doc=root.ownerDocument;
 const audio=language.audio===true;
 const play=doc.createElement('button');
 play.type='button';
 play.className=audio?'drive-audio-play':'editor-drive-preview-play';
 play.textContent=language.play||(audio?'▶ Écouter l’audio':'▶ Lire la vidéo');
 if(cover){
  const img=doc.createElement('img');
  img.src=cover;img.alt='';img.loading='lazy';
  play.prepend(img);
 }
 const fallback=doc.createElement('a');
 fallback.href=href;fallback.target='_blank';fallback.rel='noopener noreferrer';
 fallback.className=audio?'drive-audio-fallback':'';
 fallback.textContent=language.open||'Ouvrir dans Google Drive';
 play.addEventListener('click',()=>{
  const frame=doc.createElement('iframe');
  frame.className=audio?'drive-audio-frame':'editor-drive-preview-frame';
  frame.src=embed;frame.title=title||(audio?'Audio Google Drive':'Vidéo Google Drive');
  frame.loading='lazy';frame.referrerPolicy=audio?'no-referrer':'strict-origin-when-cross-origin';
  if(!audio)frame.allowFullscreen=true;
  play.replaceWith(frame);
 },{once:true});
 root.append(play,fallback);
}
