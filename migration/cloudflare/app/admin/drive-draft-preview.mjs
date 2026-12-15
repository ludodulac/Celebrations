/** Mount an already validated Drive file only in the draft preview, on demand. */
export function mountDriveDraftPreview(root,href,embed,title,cover){
 const doc=root.ownerDocument;
 const play=doc.createElement('button');
 play.type='button';
 play.className='editor-drive-preview-play';
 play.textContent='▶ Lire la vidéo';
 if(cover){
  const img=doc.createElement('img');
  img.src=cover;img.alt='';img.loading='lazy';
  play.prepend(img);
 }
 const fallback=doc.createElement('a');
 fallback.href=href;fallback.target='_blank';fallback.rel='noopener noreferrer';
 fallback.textContent='Ouvrir dans Google Drive';
 play.addEventListener('click',()=>{
  const frame=doc.createElement('iframe');
  frame.className='editor-drive-preview-frame';
  frame.src=embed;frame.title=title||'Vidéo Google Drive';
  frame.loading='lazy';frame.referrerPolicy='strict-origin-when-cross-origin';
  frame.allowFullscreen=true;
  play.replaceWith(frame);
 },{once:true});
 root.append(play,fallback);
}
