const modalStyle=document.createElement('style');modalStyle.nonce=document.querySelector('script[nonce]')?.nonce||'';modalStyle.textContent=M012B.css+"\n/* Shared viewport layout for editor dialogs, including body-mounted dialogs. */\n@media (min-width:651px) and (hover:hover) and (pointer:fine){\n dialog[open]{position:fixed!important;inset:0!important;margin:auto!important;box-sizing:border-box;max-width:calc(100vw - 32px)!important;max-height:calc(100dvh - 24px)!important;overscroll-behavior:contain}\n dialog.editor-insert-dialog[open]{width:min(680px,calc(100vw - 32px))!important;height:fit-content!important;display:flex!important;flex-direction:column;overflow:hidden!important}\n .editor-insert-dialog-header{flex:none}.editor-insert-dialog-options{min-height:0;overflow:auto;overscroll-behavior:contain}\n dialog.editor-audience-dialog[open]{width:min(560px,calc(100vw - 32px));overflow:hidden;padding:16px;border-radius:12px}\n .editor-audience-dialog form{display:flex;flex-direction:column;gap:12px;max-height:calc(100dvh - 64px);min-height:0}\n .editor-audience-dialog h3,.editor-audience-dialog p{margin:0;flex:none}.editor-audience-dialog fieldset{min-height:0;overflow:auto;overscroll-behavior:contain}\n .editor-audience-actions{display:flex;justify-content:flex-end;gap:8px;flex:none}\n .file-picker-dialog .file-picker-results{flex:1 1 auto;min-height:0;overflow:auto;overscroll-behavior:contain}\n .file-picker-dialog .file-picker-tabs,.file-picker-dialog .file-picker-search,.file-picker-dialog .file-picker-hint{flex:none}\n dialog.admin-dialog[open]{overflow:auto}.admin-dialog-actions{position:sticky;bottom:0;background:#fff;padding:8px 0;z-index:2}\n}\n";document.head.append(modalStyle);
const siteDialog=options=>M012B.dialog(document,options);
const siteConfirm=message=>siteDialog({message}).then(Boolean);
const sitePrompt=(message,value='')=>siteDialog({title:message,fields:[{name:'value',label:'',value,required:true}]}).then(r=>r?.value??null);
const siteNotice=message=>{void siteDialog({title:'Information',message:String(message),confirm:'Fermer'});};
const STAGE_SEED=window.__PREPARATION_SEED__||null;
const KEY=STAGE_SEED?'celebrations-demo-preparation-'+String(STAGE_SEED.celebrationId):'celebrations-demo-editor-v1';
const seed={pages:[
{id:'home',name:'Accueil',group:'page',blocks:[{id:1,kind:'heading',text:'Bienvenue dans nos célébrations',align:'center'},{id:2,kind:'text',text:'Un lieu de rencontre, de partage et de célébration. Touchez ce texte pour le modifier.',align:'center'},{id:3,kind:'image',text:'Votre photographie',src:'',align:'center'},{id:4,kind:'button',text:'Découvrir le programme',href:'/programme/',align:'center'}]},
{id:'mercredi',name:'Mercredi',group:'celebration',blocks:[{id:5,kind:'heading',text:'La célébration du mercredi',align:'center'},{id:6,kind:'text',text:'Accueil des participants\nTemps de partage\nCélébration\nClôture',align:'left'}]},
{id:'demarche',name:'Notre démarche',group:'page',blocks:[{id:7,kind:'heading',text:'Notre démarche',align:'center'},{id:8,kind:'text',text:'Un texte de présentation que vous pouvez modifier directement.',align:'left'}]}]};
const clone=o=>JSON.parse(JSON.stringify(o));
const localEditorState=createEditorState({STAGE_SEED,KEY,seed,clone,storage:localStorage,search:location.search});
let db=localEditorState.db;
const {stageTab,stageActive}=localEditorState;
let tab=stageTab,id=stageActive?.id||'home',
 dirty=false,preview=false,target=null,imageCoverTarget=false,selectedBlockId=null,mediaCategory='all';

const LIVE_MEDIA_UPLOAD_HOST=(location.hostname==='ronde-des-archanges-universelle.eu'||location.hostname==='www.ronde-des-archanges-universelle.eu'||location.hostname==='celebrations-m016-admin-preprod.rondes.workers.dev');
const IS_STAGE=!!STAGE_SEED,SHARED_KEY='celebrations-demo-shared-pages-v1',PLANS_KEY='celebrations-demo-planned-v1';
// M021-B: a persisted DISPLAY preference, never a permission or publication policy.
let adminMembersEnabled=false,adminModeLoaded=false,adminModeRevision=null;
// M028: browser-only display preference. No server writes or content changes.
const LANGUAGE_TOOLS_PREF='celebrations-admin-show-language-tools-v1';
let adminLanguagesVisible=false;
try{adminLanguagesVisible=localStorage.getItem(LANGUAGE_TOOLS_PREF)==='1'}catch{}
async function loadAdminMode(){
 if(!IS_STAGE)return;
 try{
  const response=await fetch('/api/site-identity',{credentials:'same-origin',cache:'no-store'});
  const data=await response.json();
  if(!response.ok||data.ok!==true||!Number.isSafeInteger(data.revision))throw Error(data.error||'Réglages indisponibles');
  adminMembersEnabled=data.memberAccessUiEnabled===true;
  adminModeRevision=data.revision;adminModeLoaded=true;
 }catch{adminModeLoaded=false;adminMembersEnabled=false;}
}
function applyAdminMenu(){
 if(!IS_STAGE)return;
 const memberLink=document.querySelector('[data-tab="members-spaces"]');
 if(memberLink)memberLink.hidden=!adminMembersEnabled;
 const languagesLink=document.querySelector('[data-tab="languages-categories"]');
 if(languagesLink){
  // Categories stay accessible in complete mode. Language tools move into Settings.
  languagesLink.hidden=!adminMembersEnabled;
  languagesLink.style.display=adminMembersEnabled?'':'none';
  languagesLink.textContent='◇ Catégories';
 }
}
const {validIso,prettyDate,validTime,validHref,validColor}=createEditorLocalRules();
const cycleRegistry=createCelebrationCycleRegistry();
const ARCHANGELS=cycleRegistry.CANONICAL_ARCHANGELS;
const editorPageModel=createPageModel();
const editorPageCommands=createEditorPageCommands({model:editorPageModel});
const editorSyncPolicy=createEditorSyncPolicy();
// M004: page translations are private editor drafts, never public snapshots.
const LOCALIZATION_KEY='celebrations-demo-localization-v1';
const emptyLocalization=()=>({registry:createPreparedLanguageRegistry(),pages:{}});
function normalizeLocalization(saved){
 if(!saved)return emptyLocalization();
 const registry=createPreparedLanguageRegistry(saved.registry);
 const pages=saved.pages&&typeof saved.pages==='object'&&!Array.isArray(saved.pages)?clone(saved.pages):{};
 return {registry,pages};
}
let editorLocalization;
try{editorLocalization=normalizeLocalization(JSON.parse(localStorage.getItem(LOCALIZATION_KEY)||'null'))}
catch{editorLocalization=emptyLocalization()}
let celebrationMetadata={};
let editingLanguageId='fr',localeView=null,localeCanonical=null,localeLangId=null;
function clearLocaleView(){localeView=null;localeCanonical=null;localeLangId=null}
function saveLocalizationLocal(){localStorage.setItem(LOCALIZATION_KEY,JSON.stringify(editorLocalization))}
function localizedLabel(p){
 if(!['page','celebration'].includes(p?.group)||editingLanguageId==='fr')
  return p?.menuLabel||p?.name||'';
 return editorLocalization.pages[p.id]?.[editingLanguageId]?.name||
  p?.menuLabel||p?.name||'';
}
// Fixed archange/cycle identities, without an imposed Wednesday.
function celebrationLabel(entry){
 return String(entry?.title||'').trim()||[entry?.archangel,entry?.year].filter(Boolean).join(' ');
}
// Retain already stored plans until controlled cleanup; never make a new plan.
function plannedEntries(){return Array.isArray(serverBasePlans)?clone(serverBasePlans):[];}
// D1 identities only; every future slot is virtual until explicitly opened.
function celebrationCatalog(){
 return cycleRegistry.visibleSlotCatalogue(
  window.__PREPARATION_SEED__?.celebrations||[],sharedVisibility());
}
function celebrationEntries(){
 return celebrationCatalog().slots.filter(x=>x.provisioned).map(x=>({
  id:x.id,archangel:x.archangel,year:x.year,cycleYear:x.cycleYear,
  kind:'canonical',visibility:x.visibility,title:x.title
 }));
}
function openCelebration(ref){
 if(!celebrationEntries().some(c=>c.id===String(ref)))return;
 if(dirty){save();if(dirty)return}
 location.assign(editorPageModel.editorUrl(ref));
}
function restoreShared(){
 if(!IS_STAGE)return;
 try{
  const saved=JSON.parse(localStorage.getItem(SHARED_KEY)||'null');
  editorPageCommands.restoreSharedPages(db,saved);
 }catch{}
}
function saveShared(){
 if(!IS_STAGE)return;
 let before={};try{before=JSON.parse(localStorage.getItem(SHARED_KEY)||'{}')}catch{}
 localStorage.setItem(SHARED_KEY,JSON.stringify(editorPageCommands.sharedSnapshot(db,before)));
}
restoreShared();
// M034: ALL authored headings, including the first one and old id=1,
// are ordinary removable blocks. Page routing/name never depends on them.
// Never silently delete a block just because its text matches page.name.
// Correct one historical page label only. Never reinsert an image or a
// heading after the author removes it from the fully editable homepage.
for(const p of db.pages||[]){
 if(p.id==='apres-celebration-'+window.__PREPARATION_SEED__?.celebrationId&&
    p.name==='Après préparation')p.name='Après célébration';
}

// Day names are page labels, never computed dates.
const DAY_SLUGS=['mercredi','jeudi','vendredi','samedi','dimanche'];
// A time belongs to a particular celebration DAY, not to the entire cycle.
// Desktop and mobile: choose a quarter-hour or type any exact HH:MM.
// Unlike input[type=time], these controls do not expose the browser's awkward minute spinner.
function timeChooser(value,label,saveHour){
 const wrap=n('div','time-chooser'),title=n('span','time-label','Heure');
 const options=n('select','time-quarter-select');
 options.setAttribute('aria-label','Choisir un quart d’heure');
 const empty=n('option','','Choisir une heure');empty.value='';options.append(empty);
 const standard=new Set();
 for(let hour=0;hour<24;hour++)for(const minute of [0,15,30,45]){
  const clock=String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0');
  const choice=n('option','',clock);choice.value=clock;options.append(choice);standard.add(clock);
 }
 const exact=validTime(value)?value:'';
 if(exact&&!standard.has(exact)){const extra=n('option','',exact+' (précis)');extra.value=exact;options.append(extra)}
 options.value=exact;
 const typed=n('input','time-exact-input');
 typed.type='text';typed.inputMode='numeric';typed.autocomplete='off';
 typed.placeholder='HH:MM';typed.maxLength=5;typed.value=exact;
 typed.setAttribute('aria-label',label);typed.title='Saisir une heure précise (ex. 18:32)';
 const normalize=raw=>{
  const match=String(raw||'').trim().match(/^(\d{1,2}):(\d{1,2})$/);
  if(!match)return raw?null:'';
  const result=match[1].padStart(2,'0')+':'+match[2].padStart(2,'0');
  return validTime(result)?result:null;
 };
 options.onchange=()=>{
  typed.value=options.value;
  if(options.value!==exact)saveHour(options.value);
 };
 typed.oninput=()=>{if(validTime(typed.value)&&typed.value!==exact)saveHour(typed.value)};
 typed.onchange=()=>{
  const next=normalize(typed.value);
  if(next===null){siteNotice('Utilisez le format HH:MM (ex. 18:30).');typed.value=exact;return}
  typed.value=next;
  if(next!==exact)saveHour(next);
 };
 typed.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();typed.blur()}};
 wrap.append(title,options,typed);return wrap;
}
function dayTime(p){
 const slug=pageSlug(p);
 if(p?.group!=='celebration'||!DAY_SLUGS.includes(slug))return '';
 const stored=db.celebrationTimes&&typeof db.celebrationTimes==='object'?db.celebrationTimes:{};
 return validTime(stored[slug])?stored[slug]:'';
}
function updateDayTime(p,value){
 if(value&&!validTime(value)){siteNotice('Heure incorrecte.');return}
 const slug=pageSlug(p);
 if(p.group!=='celebration'||!DAY_SLUGS.includes(slug))return;
 db.celebrationTimes={...(db.celebrationTimes||{}),[slug]:value};
 mark();save();
 // An optional hour does not imply a specific Wednesday date.
 const summary=document.querySelector('[data-role="celebration-date"]');
 if(summary)summary.textContent=value||'';
}
// Keep every historically authored date inside page content unchanged.
const fileRecords=new Map(),assetUrls=new Map(),selectedImageFiles=new Set();let chosenBlock=null,mediaReturnTab='celebrations',storageReady=false;
let mediaUploadState=null;
const MAX_ASSET_BYTES=60*1024*1024;
function fileDb(){return new Promise((resolve,reject)=>{if(!window.indexedDB){reject(Error('Indisponible'));return}const q=indexedDB.open('celebrations-demo-files-v1',1);q.onupgradeneeded=()=>{if(!q.result.objectStoreNames.contains('files'))q.result.createObjectStore('files',{keyPath:'id'})};q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)})}
async function fileOperation(mode,record){const database=await fileDb();try{return await new Promise((resolve,reject)=>{const tx=database.transaction('files',mode==='list'?'readonly':'readwrite'),store=tx.objectStore('files'),r=mode==='list'?store.getAll():mode==='put'?store.put(record):store.delete(record);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);tx.onerror=()=>reject(tx.error)})}finally{database.close()}}
function rememberFile(a){const prev=assetUrls.get(a.id);if(prev)URL.revokeObjectURL(prev);fileRecords.set(a.id,a);assetUrls.set(a.id,URL.createObjectURL(a.blob))}
// Imported images live in IndexedDB, not in a page. A page only keeps the image ID.
function imageDataBlob(data){
 const m=String(data||'').match(/^data:(image\/(?:jpeg|png|webp));base64,([a-z0-9+/=]+)$/i);
 if(!m||m[2].length>12000000)return null;
 try{
  const binary=atob(m[2]);if(binary.length>8000000)return null;
  const bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  return new Blob([bytes],{type:m[1].toLowerCase()});
 }catch{return null}
}
async function migrateEmbeddedImages(){
 // Existing trials stored direct uploads as data URLs inside the page.
 // Move each image once into the SAME local library; never erase the source on a failed write.
 const bySource=new Map(),changes=[];
 for(const p of db.pages||[])for(const block of p.blocks||[]){
  if(block.kind!=='image'||block.assetId||!String(block.src||'').startsWith('data:image/'))continue;
  let asset=bySource.get(block.src);
  if(!asset){
   const blob=imageDataBlob(block.src);
   if(!blob)continue;
   asset={id:crypto.randomUUID(),name:block.text||'Image importée',type:blob.type,size:blob.size,createdAt:new Date().toISOString(),blob};
   try{await fileOperation('put',asset);rememberFile(asset)}catch{continue}
   bySource.set(block.src,asset);
  }
  changes.push({block,asset,original: block.src});
 }
 if(changes.length){
  for(const {block,asset} of changes){block.assetId=asset.id;block.src=''}
  // If the quota blocks draft saving, retain source data to avoid losing the image.
  try{localStorage.setItem(KEY,JSON.stringify(db))}
  catch{for(const {block,original} of changes){block.src=original;delete block.assetId}}
 }
}
async function loadFiles(){
 try{
  (await fileOperation('list')).forEach(rememberFile);
  storageReady=true;await migrateEmbeddedImages();
 }catch{storageReady=false;status.textContent='Stockage local indisponible : vos images existantes ne sont pas effacées.'}
 render();
}
async function importFiles(files){
 if(IS_STAGE&&LIVE_MEDIA_UPLOAD_HOST){
  let success=0;const failures=[];
  for(const file of files){
   const mp3=/\.mp3$/i.test(file.name);
   let actual=mp3&&!file.type?new File([file],file.name,{type:'audio/mpeg'}):file;
   if(/^image\/(?:jpeg|png|webp)$/.test(file.type)){
    const stem=file.name.replace(/\.[^.]+$/,'');
    const entered=await sitePrompt('Nom de cette image dans la médiathèque (facultatif) :',stem);
    const name=String(entered||stem).trim().replace(/[<>\\/\u0000-\u001f]/g,'').slice(0,110)||stem;
    actual=new File([file],name+file.name.slice(file.name.lastIndexOf('.')),{type:file.type});
   }
   mediaUploadFeedback(0,'Envoi : '+file.name+' (0 %)');
   try{
    const stored=await uploadToMediaServer(actual,pct=>
     mediaUploadFeedback(pct,'Envoi : '+file.name+' ('+pct+' %)'));
    if(mp3&&stored)await saveAudioTypeForMedia(stored,selectedAudioType,{quiet:true});
    success++;
    mediaUploadFeedback(100,'✓ Fichier importé : '+file.name);
   }catch(e){
    failures.push(file.name+' : '+e.message);
    status.textContent='❌ '+file.name+' : '+e.message;
    mediaUploadFeedback(mediaUploadState?.percent||0,
      '❌ Transfert interrompu : '+e.message);
   }
  }
  status.textContent=(success?'✓ '+success+' fichier(s) conservé(s) sur le serveur. ':'')+
   (failures.length?'❌ '+failures.length+' échec(s) : '+failures.join(' ; '):'');
  if(success&&tab==='media'){mediaCategory='all';mediaSearch='';mediaCelebrationFilter='all';mediaPageFilter='all';mediaSort='recent';}
  mediaUploadFeedback(failures.length?0:100,status.textContent);
  render();return;
 }
 if(!storageReady){status.textContent='Stockage indisponible.';return}
 let total=0;
 for(const file of files){
  if(file.size>60_000_000)continue;
  const item={id:crypto.randomUUID(),name:file.name,type:file.type,size:file.size,
   createdAt:new Date().toISOString(),blob:file};
  try{await fileOperation('put',item);rememberFile(item);total++}catch{}
 }
 status.textContent=total+' fichier(s) conservé(s) sur cet appareil.';render();
}

// Open the complete site media library in a modal; do not navigate away.
function chooseFile(x){
 const choosingVideo=x.kind==='video';
 const choosingAudio=x.kind==='audio';
 const dialog=n('dialog','image-picker-dialog file-picker-dialog');
 const head=n('div','image-picker-header');
 const title=n('h3','image-picker-title',choosingAudio?'Choisir un MP3 de la médiathèque':choosingVideo?'Choisir une vidéo de la médiathèque':'Choisir un fichier du site');
 title.id='file-picker-heading';dialog.setAttribute('aria-labelledby',title.id);
 const close=b('×',()=>dialog.close(),'image-picker-close');
 close.setAttribute('aria-label','Fermer');head.append(title,close);dialog.append(head);
 const search=n('input','file-picker-search');search.type='search';
 search.placeholder='Rechercher un fichier…';search.setAttribute('aria-label','Rechercher un fichier');
 dialog.append(search);
 const tabs=n('div','file-picker-tabs'),grid=n('div','file-picker-results');
 grid.setAttribute('role','group');grid.setAttribute('aria-label','Fichiers disponibles');
 grid.dataset.view='list';
 dialog.append(tabs,grid);
 const hint=n('p','file-picker-hint','Sélectionnez un fichier. Votre page reste ouverte derrière cette fenêtre.');
 dialog.append(hint);
 const categories=choosingAudio?[['audios','Audios']]:
  choosingVideo?[['videos','Vidéos']]:
  x.download===true?[['pdf','PDF'],['images','Images'],['audios','Audios'],['autres','Autres documents'],['all','Tous les fichiers']]:
  [['all','Tous'],...FILE_CATEGORIES];
 let filter=choosingAudio?'audios':choosingVideo?'videos':x.download===true?'pdf':'all';
 const inventory=()=>{
  const items=mediaCatalogue.pickerItems([...(globalFiles||[]),...publicFiles()],globalMedia);
  if(x.kind!=='button')return items;
  const images=mediaCatalogue.imageItems({historical:[...(globalFiles||[]),...publicFiles()],pages:[...(db.pages||[]),...(window.__PREPARATION_SEED__?.pages||[])],globalMedia,hiddenMediaUrls,fileRecords:[...fileRecords.values()],assetUrls});
  const merged=new Map(items.filter(f=>f.category!=='images').map(f=>[f.src,f]));
  for(const image of [...images.entries,...images.local])if(image.src)merged.set(image.src,{...image,category:'images'});
  return [...merged.values()].sort((a,b)=>a.name.localeCompare(b.name,'fr'));
 };
 const select=file=>{
  if(typeof x?.onSelect==='function'){
   if(file.category!=='images'){siteNotice('Choisissez une image.');return}
   x.onSelect(file);dialog.close();return;
  }
  if(choosingAudio){
   const src=String(file.src||'');
   if(!/^\/media\/(?!.*\.\.)[^?#]+\.(?:mp3|wav)$/i.test(src)){siteNotice('Choisissez un MP3 ou WAV du site.');return}
   x.src=src;delete x.remoteKey;
   if(!x.text||x.text==='MP3 à choisir')x.text=String(file.name||'Enregistrement audio').slice(0,180);
  }else if(!editorMediaCommands.chooseFile(x,file,choosingVideo))return;
  if(x.kind==='button'&&file.assetId){x.assetId=file.assetId;delete x.href;}
  mark();dialog.close();render();
 };
 const draw=()=>{
  const all=inventory();tabs.replaceChildren();
  for(const [type,name] of categories){
   const count=type==='all'?all.length:all.filter(f=>f.category===type).length;
   const choice=b(name+' ('+count+')',()=>{filter=type;draw()},filter===type?'primary sm':'sm');
   choice.setAttribute('aria-pressed',String(filter===type));tabs.append(choice);
  }
  grid.dataset.view=filter==='images'?'gallery':'list';
  grid.replaceChildren();
  const plain=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const results=all.filter(f=>(filter==='all'||f.category===filter)&&plain(f.name).includes(plain(search.value)));
  const labelOf=Object.fromEntries(FILE_CATEGORIES);
  for(const f of results){
   const item=b('',()=>select(f),'file-picker-card');
   item.dataset.kind=f.category;
   item.setAttribute('aria-label','Choisir '+f.name);
   item.title=f.name;
   const visual=n('span','file-picker-icon');
   if(f.category==='images'){
    const img=n('img');img.src=f.src;img.alt='';img.loading='lazy';
    img.onerror=()=>{img.remove();visual.textContent='▧';visual.classList.add('is-unavailable')};
    visual.append(img);
   }else visual.textContent=({pdf:'📄',audios:'♫',videos:'▶',autres:'📎'})[f.category]||'📎';
   const caption=n('span','file-picker-caption');
   const filename=n('strong','file-picker-filename',f.name);
   const type=n('small','file-picker-filetype',labelOf[f.category]||'Fichier');
   caption.append(filename,type);
   item.append(visual,caption);grid.append(item);
  }
  if(!results.length)grid.append(n('p','image-picker-empty',all.length?'Aucun fichier correspondant.':'Chargement des fichiers…'));
 };
 search.oninput=draw;
 const actions=n('div','file-actions image-picker-footer');
 actions.append(b('Annuler',()=>dialog.close(),'sm'));dialog.append(actions);
 document.body.append(dialog);dialog.onclose=()=>dialog.remove();
 dialog.showModal();draw();
 if(!globalFiles)void loadGlobalFiles().then(()=>{if(dialog.open)draw()}).catch(()=>{
  if(dialog.open)hint.textContent='Certains anciens fichiers ne peuvent pas être chargés.';
 });
 if(IS_STAGE&&!globalMediaLoaded)void refreshGlobalMedia().then(()=>{if(dialog.open)draw()});
}
// This prototype has no server media catalogue: inspect the current unsaved page
// and every other saved staging celebration on this same browser/origin.
function savedPageSets(){
 const all=[{key:KEY,pages:db.pages||[]}];
 for(let i=0;i<localStorage.length;i++){
  const key=localStorage.key(i);
  if(key===KEY||!(key==='celebrations-demo-editor-v1'||key?.startsWith('celebrations-demo-preparation-')))continue;
  try{const obj=JSON.parse(localStorage.getItem(key));if(Array.isArray(obj?.pages))all.push({key,pages:obj.pages})}catch{}
 }
 return all;
}
function fileUsages(fileId){
 const matches=[];
 for(const group of savedPageSets()){
  for(const p of group.pages){
   let count=0;
   const visit=blocks=>{for(const block of blocks||[]){if(block?.assetId===fileId||block?.coverAssetId===fileId)count++;
    if(block?.kind==='section')for(const col of block.columns||[])visit(col);}};
   visit(p.blocks);
   if(!count)continue;
   let section='';
   if(group.key.startsWith('celebrations-demo-preparation-')){
    const num=group.key.slice('celebrations-demo-preparation-'.length);
    section=num===String(window.__PREPARATION_SEED__?.celebrationId)
     ?String(window.__PREPARATION_SEED__?.archangel||'Célébration')+' '+String(window.__PREPARATION_SEED__?.year||'') 
     :'Célébration '+num;
   }else section='Ancienne maquette';
   matches.push({page:section+' — '+String(p.name||p.id),count});
  }
 }
 for(const [pageId,versions] of Object.entries(editorLocalization.pages||{}))
  for(const [lang,version] of Object.entries(versions||{})){
   let count=0;
   const visit=blocks=>{for(const block of blocks||[]){
    if(block?.assetId===fileId||block?.coverAssetId===fileId)count++;
    if(block?.kind==='section')for(const col of block.columns||[])visit(col);
   }};
   visit(version.blocks);
   if(count)matches.push({page:'Traduction '+lang+' — '+pageId,count});
  }
 return matches;
}
// Files can only be deleted when no page or event references remain.
// A used file must never be removed, even after an extra confirmation.
async function removeFiles(records){
 const todo=records.filter(r=>r&&fileRecords.has(r.id));
 if(!todo.length)return;
 const stillUsed=todo.filter(r=>fileUsages(r.id).length>0);
 if(stillUsed.length){
  status.textContent='Fichier utilisé : retirez-le de toutes les pages avant de le supprimer.';
  return;
 }
 if(!(await siteConfirm('Supprimer définitivement '+todo.length+' fichier(s) inutilisé(s) de cet appareil ?')))return;
 // Recheck after confirmation, in case a page changed in another tab.
 if(todo.some(r=>fileUsages(r.id).length>0)){
  status.textContent='Suppression annulée : le fichier est utilisé.';return;
 }
 let count=0;
 for(const r of todo){
  try{
   await fileOperation('delete',r.id);
   const old=assetUrls.get(r.id);if(old)URL.revokeObjectURL(old);
   assetUrls.delete(r.id);fileRecords.delete(r.id);selectedImageFiles.delete(r.id);count++;
  }catch{status.textContent='Impossible de supprimer '+r.name;break}
 }
 render();status.textContent=count+' fichier(s) supprimé(s).';
}
async function deleteFile(r){await removeFiles([r])}
function buttonHref(x){return x.assetId?(assetUrls.get(x.assetId)||''):(validHref(x.href)?x.href:'')}

const el=s=>document.getElementById(s),w=el('workspace'),status=el('status');
let memberPanel=null,memberPanelRoot=null;
let privateEdit=null,privateReturn=null,privateBusy=false,privateRedo=[];
const n=(t,c,v)=>{const a=document.createElement(t);if(c)a.className=c;if(v!==undefined)a.textContent=v;return a};
const b=(label,fn,c)=>{const x=n('button','btn '+(c||''),label);x.type='button';x.onclick=fn;return x};
const canonicalPage=()=>db.pages.find(p=>p.id===id)||db.pages[0];
const page=()=>{
 const canonical=canonicalPage();
 if(!IS_STAGE||!['page','celebration'].includes(canonical?.group)||editingLanguageId==='fr')return canonical;
 if(localeView&&localeCanonical===canonical&&localeLangId===editingLanguageId)return localeView;
 const variant=editorLocalization.pages[canonical.id]?.[editingLanguageId];
 // A new language begins with no French blocks and is never auto-translated.
 localeView={...canonical,name:variant?.name??'Titre à traduire',
  blocks:clone(variant?.blocks??[])};
 localeCanonical=canonical;localeLangId=editingLanguageId;
 return localeView;
};
function commitLocalizedView(){
 if(!IS_STAGE||editingLanguageId==='fr'||!localeView||localeView.id!==canonicalPage()?.id)return;
 const canonical=canonicalPage();
 if(!['page','celebration'].includes(canonical.group))return;
 const versions=editorLocalization.pages[canonical.id]||{};
 const before=versions[editingLanguageId]||{};
 const content={...before,name:localeView.name,blocks:localeView.blocks};
 const next=setPageTranslation({...canonical,translations:versions},
  editorLocalization.registry,editingLanguageId,content);
 editorLocalization.pages[canonical.id]=next.translations;
}
const mediaCatalogue=createMediaCatalogue({validHref});
const editorMediaCommands=createEditorMediaCommands();
const FILE_CATEGORIES=mediaCatalogue.categories;
function categoryOfLocal(record){return mediaCatalogue.categoryOfLocal(record)}
function publicFiles(){return mediaCatalogue.publicFiles(window.__PREPARATION_SEED__?.files)}
// The file library is global; each public reference records all celebration/day uses.
const fileSeeds=new Map(),fileGroups=new Map();
let globalFiles=null,globalFilesLoading=null,globalFilesComplete=false,hiddenFileIds=new Set();
let globalMedia=[],remoteMediaLoading=false,globalMediaLoaded=false;
let mediaRevision=null,hiddenMediaUrls=new Set();
const DEFAULT_VIDEO_TYPES=['Conférences','Rituels','Exercices et explications'];
let selectedVideoType='Exercices et explications',videoTypes=[...DEFAULT_VIDEO_TYPES];
const videoTypeForMedia=record=>{
 const name=String(record?.name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const isConference=/(?:comprendre le symbolisme de la ronde des archanges|comprendre le travail alchimique du rite du pardon des offenses|cernunnos.*autre visage|secrets de la menora|^(?:voir\s*:\s*)?(?:vimeo|youtube)\s*$|conference|enseignement|causerie|intervention|comprendre)/.test(name);
 if(record?.videoType==='Explications'&&isConference)return 'Conférences';
 if(['Explications','Exercices'].includes(record?.videoType))return 'Exercices et explications';
 if(DEFAULT_VIDEO_TYPES.includes(record?.videoType))return record.videoType;
 if(isConference)return 'Conférences';
 if(/rituel|ceremonie|celebration|office/.test(name))return 'Rituels';
 return 'Exercices et explications';
};


const DEFAULT_AUDIO_TYPES=['Invocations','Chants','Méditations','Enseignements','Guidances','Autres'];
let audioTypes=[...DEFAULT_AUDIO_TYPES],selectedAudioType='Autres';
const currentAudioTypes=()=>[...new Set([...DEFAULT_AUDIO_TYPES,...audioTypes])];
function inferredAudioType(name){
 const text=String(name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 if(/^(invocation|psaume)/.test(text))return 'Invocations';
 if(/^(chant|chanson|melodie|niama|om\b)/.test(text))return 'Chants';
 if(/^meditation/.test(text))return 'Méditations';
 if(/^(conference|enseignement)/.test(text))return 'Enseignements';
 if(/^guidance/.test(text))return 'Guidances';
 return 'Autres';
}
async function saveAudioTypeForMedia(media,type,{quiet=false}={}){
 const response=await fetch('/api/editor-media?action=set-audio-type',{
  method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},
  body:JSON.stringify({id:media.id,audioType:type,expectedRevision:mediaRevision})
 });
 const data=await response.json().catch(()=>({}));
 if(!response.ok||!data.ok){
  if(response.status===409){mediaRevision=null;void refreshGlobalMedia()}
  throw Error(data.error||'Type audio non enregistré');
 }
 mediaRevision=data.revision;
 audioTypes=Array.isArray(data.audioTypes)?data.audioTypes:audioTypes;
 globalMedia=globalMedia.map(item=>item.id===media.id?{...item,audioType:data.audioType}:item);
 if(!quiet){status.textContent='✓ Type audio : '+data.audioType;render()}
 return data.audioType;
}
async function createAudioType(){
 const name=String((await sitePrompt('Nom du nouveau type d’audio :'))||'').trim();
 if(!name)return;
 const response=await fetch('/api/editor-media?action=audio-type-create',{
  method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},
  body:JSON.stringify({name,expectedRevision:mediaRevision})
 });
 const data=await response.json().catch(()=>({}));
 if(!response.ok||!data.ok){
  if(response.status===409){mediaRevision=null;void refreshGlobalMedia()}
  siteNotice(data.error||'Impossible de créer ce type audio');return;
 }
 mediaRevision=data.revision;
 audioTypes=Array.isArray(data.audioTypes)?data.audioTypes:audioTypes;
 selectedAudioType=data.audioType;status.textContent='✓ Nouveau type audio : '+data.audioType;render();
}

const mediaCategoryOf=m=>mediaCatalogue.mediaCategoryOf(m);
async function refreshGlobalMedia(){
 if(remoteMediaLoading)return;
 remoteMediaLoading=true;
 try{
  const response=await fetch('/api/editor-media',{cache:'no-store'});
  if(!response.ok)throw Error('Bibliothèque distante indisponible');
  const result=await response.json();
  globalMedia=Array.isArray(result.items)?result.items:[];
  if(Array.isArray(result.audioTypes))audioTypes=result.audioTypes;
  if(Array.isArray(result.videoTypes))videoTypes=result.videoTypes;
  hiddenMediaUrls=new Set(Array.isArray(result.hiddenMediaUrls)?result.hiddenMediaUrls:[]);
  if(Number.isSafeInteger(result.revision))mediaRevision=result.revision;
  globalMediaLoaded=true;
  if(tab==='media')render();
 }catch{status.textContent='La médiathèque du serveur n’est pas accessible. Les fichiers existants sont conservés.'}
 finally{remoteMediaLoading=false}
}
function mediaUploadFeedback(percent,message){
 mediaUploadState={percent,message};
 const bar=document.getElementById('media-upload-progress');
 const label=document.getElementById('media-upload-feedback');
 if(bar){bar.hidden=false;bar.value=percent}
 if(label){label.hidden=false;label.textContent=message}
}
// M025: MP3s above the old 25 Mo form limit travel in 10 Mo R2 parts.
// Store only upload IDs and confirmed part ETags in this browser, not audio
// bytes, PINs or reusable credentials. Selecting the same file resumes them.
const MAX_MP3_UPLOAD=200_000_000;
const MP3_SINGLE_REQUEST=25_000_000;
async function uploadLargeMp3(file,onProgress){
 if(file.size>MAX_MP3_UPLOAD)throw Error('MP3 trop volumineux (200 Mo maximum).');
 const normalizedName=String(file.name||'');
 if(!/\.mp3$/i.test(normalizedName))throw Error('Choisissez un fichier MP3.');
 const identity=[normalizedName,file.size,file.lastModified].join('|');
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity));
 const fingerprint=[...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
 const localKey='celebrations-mp3-resume-v1:'+fingerprint;
 let saved=null;
 try{saved=JSON.parse(localStorage.getItem(localKey)||'null')}catch{}
 const endpoint=action=>'/api/editor-media?action='+action;
 async function command(action,payload){
  const response=await fetch(endpoint(action),{
   method:'POST',credentials:'same-origin',
   headers:{'content-type':'application/json'},
   body:JSON.stringify(payload)
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.ok){
   const error=Error(data.error||'Erreur du transfert MP3 ('+response.status+').');
   error.status=response.status;throw error;
  }
  return data;
 }
 function keep(){
  try{localStorage.setItem(localKey,JSON.stringify(saved))}catch{}
 }
 function finish(result){
  localStorage.removeItem(localKey);
  return result.item;
 }
 if(saved?.id&&saved?.uploadId){
  try{
   const info=await command('mpu-status',{id:saved.id,uploadId:saved.uploadId});
   if(info.completed)return {ok:true,item:finish(info),revision:info.revision};
   if(info.size!==file.size||info.name!==normalizedName){
    saved=null;try{localStorage.removeItem(localKey)}catch{}
   }
  }catch(error){
   if([404,410].includes(error.status)){
    saved=null;try{localStorage.removeItem(localKey)}catch{}
   }else throw error;
  }
 }
 if(!saved){
  saved=await command('mpu-start',{name:normalizedName,size:file.size,mime:file.type||'audio/mpeg'});
  saved.uploaded={};keep();
 }
 const count=Math.ceil(file.size/saved.chunkSize);
 if(saved.chunkSize!==10_000_000||saved.parts!==count||count>20)
  throw Error('Paramètres du transfert MP3 inattendus.');
 const verified=()=>Object.keys(saved.uploaded||{}).filter(key=>
  Number(key)>=1&&Number(key)<=count&&/^[a-f0-9]{32}$/i.test(saved.uploaded[key])).length;
 const progress=(number,loaded=0)=>{
  const already=Object.keys(saved.uploaded||{}).reduce((sum,key)=>{
   const index=Number(key);
   if(!Number.isInteger(index)||index<1||index>count||
      !/^[a-f0-9]{32}$/i.test(saved.uploaded[key]))return sum;
   return sum+Math.min(saved.chunkSize,file.size-(index-1)*saved.chunkSize);
  },0);
  const percent=Math.min(99,Math.floor((already+loaded)*100/file.size));
  if(onProgress)onProgress(percent);
  mediaUploadFeedback(percent,'MP3 : '+percent+' % envoyés ('+verified()+'/'+count+' morceaux confirmés).');
 };
 for(let number=1;number<=count;number++){
  if(saved.uploaded?.[number]){progress(number);continue;}
  const begin=(number-1)*saved.chunkSize;
  const chunk=file.slice(begin,Math.min(begin+saved.chunkSize,file.size));
  let error=null;
  for(let attempt=0;attempt<3;attempt++){
   try{
    const part=await new Promise((resolve,reject)=>{
     const xhr=new XMLHttpRequest();
     xhr.open('POST',endpoint('mpu-part'),true);
     xhr.withCredentials=true;xhr.responseType='json';
     xhr.setRequestHeader('content-type','application/octet-stream');
     xhr.setRequestHeader('x-mp3-upload-id',saved.id);
     xhr.setRequestHeader('x-mp3-r2-upload-id',saved.uploadId);
     xhr.setRequestHeader('x-mp3-part-number',String(number));
     xhr.upload.onprogress=event=>{
      if(event.lengthComputable)progress(number,Math.min(chunk.size,event.loaded));
     };
     xhr.onload=()=>{
      const data=xhr.response||{};
      if(xhr.status>=200&&xhr.status<300&&data.ok&&data.etag)
       resolve(data);
      else reject(Error(data.error||'Transfert du morceau '+number+' refusé.'));
     };
     xhr.onerror=()=>reject(Error('Connexion perdue pendant le transfert.'));
     xhr.onabort=()=>reject(Error('Transfert interrompu.'));
     xhr.send(chunk);
    });
    if(!/^[a-f0-9]{32}$/i.test(part.etag))throw Error('Réponse R2 invalide.');
    saved.uploaded[number]=part.etag;keep();progress(number);
    error=null;break;
   }catch(e){error=e;if(attempt<2)await new Promise(resolve=>setTimeout(resolve,600*(attempt+1)))}
  }
  if(error)throw Error(error.message+' Choisissez à nouveau ce même MP3 pour reprendre.');
 }
 const parts=Array.from({length:count},(_,index)=>({
  partNumber:index+1,etag:saved.uploaded[index+1]
 }));
 mediaUploadFeedback(99,'Tous les morceaux sont envoyés. Vérification du fichier de '+file.size+' octets…');
 let result;
 try{result=await command('mpu-complete',{id:saved.id,uploadId:saved.uploadId,parts})}
 catch(error){
  // R2 may have completed even when the response was lost. Never discard the
  // part manifest: reopening the same file can recheck and finalize safely.
  throw Error(error.message+' Choisissez à nouveau ce MP3 pour terminer.');
 }
 return {ok:true,item:finish(result),revision:result.revision};
}
async function uploadToMediaServer(file,onProgress=null){
 const mp3=/\.mp3$/i.test(String(file.name||''));
 if(mp3&&file.size>MAX_MP3_UPLOAD)
  throw Error('MP3 trop volumineux : 200 Mo maximum.');
 if(mp3&&file.size>MP3_SINGLE_REQUEST){
  const result=await uploadLargeMp3(file,onProgress);
  globalMedia=globalMedia.filter(x=>x.id!==result.item.id).concat({...result.item,canDelete:false});
  mediaRevision=result.revision;
  return result.item;
 }
 const form=new FormData();form.append('file',file);
 let result;
 if(onProgress){
  // A real upload event (not a timer) reports bytes transmitted to the server.
  result=await new Promise((resolve,reject)=>{
   const xhr=new XMLHttpRequest();
   xhr.open('POST','/api/editor-media?action=upload',true);
   xhr.responseType='json';
   xhr.withCredentials=true;
   xhr.upload.onprogress=e=>{
    if(e.lengthComputable&&e.total>0)onProgress(Math.min(99,Math.round(e.loaded*100/e.total)));
    if(e.lengthComputable&&e.loaded===e.total)mediaUploadFeedback(99,'Envoi terminé. Vérification de l’enregistrement par le serveur…');
   };
   xhr.onload=()=>{
    const data=xhr.response||{};
    if(xhr.status>=200&&xhr.status<300&&data.ok===true&&data.item)resolve(data);
    else reject(Error(data.error||'Envoi vers le serveur impossible ('+xhr.status+')'));
   };
   xhr.onerror=()=>reject(Error('Connexion interrompue pendant le transfert'));
   xhr.onabort=()=>reject(Error('Transfert annulé'));
   xhr.send(form);
  });
 }else{
  const response=await fetch('/api/editor-media?action=upload',{method:'POST',body:form});
  result=await response.json().catch(()=>({}));
  if(!response.ok||result.ok!==true||!result.item)throw Error(result.error||'Envoi vers le serveur impossible');
 }
 globalMedia=globalMedia.filter(x=>x.id!==result.item.id).concat(result.item);
 mediaRevision=result.revision;
 return result.item;
}
async function createExternalMedia(){
 const value=String((await sitePrompt('Lien HTTPS vers une vidéo, un PDF, une image, un audio ou une page :'))||'').trim();
 if(!/^https:\/\//i.test(value))return;
 let url;try{url=new URL(value)}catch{siteNotice('Adresse invalide');return}
 if(url.username||url.password){siteNotice('Adresse invalide');return}
 const choices=['Vidéo','PDF','Image','Audio'];
 const input=String((await sitePrompt('Type : 1 Vidéo, 2 PDF, 3 Image, 4 Audio','1'))||'').trim();
 const type=({1:'video',2:'pdf',3:'image',4:'audio'})[input];
 if(!type){siteNotice('Choisissez 1, 2, 3 ou 4.');return}
 const name=String((await sitePrompt('Nom du média :',url.hostname))||'').trim().slice(0,120);
 let videoCategory=null;
 if(type==='video'){
  const guess=videoTypeForMedia({name});
  const initial=String(DEFAULT_VIDEO_TYPES.indexOf(guess)+1);
  const chosen=await sitePrompt('Type de vidéo : 1 Conférences · 2 Rituels · 3 Explications · 4 Exercices',initial);
  if(chosen===null)return;
  videoCategory=DEFAULT_VIDEO_TYPES[Number(chosen)-1];
  if(!videoCategory){siteNotice('Choisissez 1, 2, 3 ou 4');return}
 }
 const response=await fetch('/api/editor-media?action=external',{method:'POST',
  headers:{'content-type':'application/json'},body:JSON.stringify({type,src:url.href,name:name||url.hostname})});
 const result=await response.json().catch(()=>({}));
 if(!response.ok){siteNotice(result.error||'Enregistrement impossible');return}
 mediaRevision=result.revision;
 globalMedia=globalMedia.filter(x=>x.id!==result.item.id).concat(result.item);
 if(type==='video'&&videoCategory){
  try{await saveVideoTypeForMedia(result.item,videoCategory,{quiet:true})}
  catch(error){siteNotice('Vidéo ajoutée mais classement non enregistré : '+error.message)}
 }
 status.textContent='✓ Lien conservé dans la médiathèque';render();
}
// M032 — a file's URL and sharing choice are independent of a celebration.
// Never publish anything automatically when it is uploaded or marked "Inutilisé".
async function copyPermanentMediaUrl(media){
 const full=new URL(media.src,location.origin).href;
 try{
  if(!navigator.clipboard?.writeText)throw Error('Clipboard absent');
  await navigator.clipboard.writeText(full);
  status.textContent='✓ Adresse du fichier copiée.';
 }catch{
  await sitePrompt('Copiez cette adresse du fichier :',full);
 }
}
async function setStandalonePublicLink(media,publicLink){
 if(!IS_STAGE||!LIVE_MEDIA_UPLOAD_HOST)return;
 if(mediaRevision===null||!Number.isSafeInteger(mediaRevision)){
  siteNotice('Rechargez l’administration pour retrouver la dernière version de la médiathèque.');return;
 }
 const accepted=await siteConfirm(publicLink?
  'Rendre « '+media.name+' » accessible à toute personne possédant son adresse Internet, même si la célébration est masquée ? Les contenus privés des membres restent protégés.':
  'Désactiver le lien public direct de « '+media.name+' » ? Le fichier sera conservé dans la médiathèque.');
 if(!accepted)return;
 const response=await fetch('/api/editor-media?action=public-link',{
  method:'POST',cache:'no-store',headers:{'content-type':'application/json'},
  body:JSON.stringify({id:media.id,publicLink,expectedRevision:mediaRevision})
 });
 const result=await response.json().catch(()=>({}));
 if(!response.ok){
  if(response.status===409)mediaRevision=null;
  siteNotice(result.error||'Changement du lien impossible. Aucun fichier supprimé.');return;
 }
 if(result.publicLink!==publicLink||!Number.isSafeInteger(result.revision)){
  siteNotice('Confirmation du serveur manquante, rechargez la médiathèque.');return;
 }
 mediaRevision=result.revision;
 globalMedia=globalMedia.map(item=>item.id===media.id?
  {...item,...result.item,publicLink,canDelete:false}:item);
 status.textContent=publicLink?
  '✓ Lien public direct activé. Il reste valable si la célébration est masquée.':
  '✓ Lien public direct désactivé. Le fichier est conservé.';
 render();
 // Refresh the server's conservative unused/delete badge after the toggle.
 void refreshGlobalMedia();
}
async function saveVideoTypeForMedia(media,type,{quiet=false}={}){
 if(!DEFAULT_VIDEO_TYPES.includes(type))throw Error('Type de vidéo inconnu.');
 const response=await fetch('/api/editor-media?action=set-video-type',{
  method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},
  body:JSON.stringify({id:media.id,videoType:type,expectedRevision:mediaRevision})
 });
 const data=await response.json().catch(()=>({}));
 if(!response.ok||!data.ok){
  if(response.status===409)void refreshGlobalMedia();
  throw Error(data.error||'Type vidéo non enregistré');
 }
 mediaRevision=data.revision;
 globalMedia=globalMedia.map(item=>item.id===media.id?{...item,videoType:type}:item);
 if(!quiet){status.textContent='✓ Vidéo classée : '+type;render()}
 return type;
}
async function renameMedia(media,newName=null,{quiet=false}={}){
 if(!media?.id)return false;
 const name=String(newName===null?(await sitePrompt('Renommer ce fichier dans toute la médiathèque :',media.name||'')):newName||'').trim().replace(/\s+/g,' ');
 if(!name||name===media.name)return false;
 if(name.length>120||/[<>\\\u0000-\u001f\u007f]/.test(name)){siteNotice('Nom invalide : 120 caractères maximum.');return false}
 const response=await fetch('/api/editor-media?action=rename',{
  method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},
  body:JSON.stringify({id:media.id,name,expectedRevision:mediaRevision})
 });
 const data=await response.json().catch(()=>({}));
 if(!response.ok||!data.ok){
  if(response.status===409)void refreshGlobalMedia();
  siteNotice(data.error||'Nom non enregistré');return false;
 }
 mediaRevision=data.revision;
 const existing=globalMedia.some(x=>x.id===media.id);
 globalMedia=existing?globalMedia.map(x=>x.id===media.id?{...x,name}:x):
  [...globalMedia,{...data.item,name}];
 if(!quiet){status.textContent='✓ Fichier renommé dans la médiathèque (adresse inchangée).';render()}
 return true;
}
async function renameMediaSource(src,defaultName='Image'){
 const known=globalMedia.find(x=>x.src===src&&x.type==='image');
 if(mediaRevision===null){await refreshGlobalMedia();}
 return renameMedia(known||{id:'image|'+src,src,type:'image',name:defaultName});
}
async function removeMediaFromAdmin(media,refs=[]){
 const used=refs.length>0||media.canDelete!==true;
 const prompt=used?
  'Êtes-vous sûr de vouloir supprimer « '+media.name+' » de la médiathèque ? '+(refs.length?'Cette image figure sur '+refs.length+' page(s). ':'')+
  'Pour ne pas casser le site, elle restera visible sur les pages qui l’utilisent. Vous pourrez la retirer des pages séparément.':
  'Êtes-vous sûr de vouloir supprimer définitivement « '+media.name+' » ?';
 if(!(await siteConfirm(prompt)))return;
 const action=used?'archive':'delete';
 const response=await fetch('/api/editor-media?action='+action,{
  method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},
  body:JSON.stringify({id:media.id,...(used?{expectedRevision:mediaRevision}:{})})
 });
 const result=await response.json().catch(()=>({}));
 if(!response.ok||!result.ok){
  if(response.status===409)void refreshGlobalMedia();
  siteNotice(result.error||'Retrait impossible');return;
 }
 mediaRevision=result.revision;
 globalMedia=globalMedia.filter(x=>x.id!==media.id);
 hiddenMediaUrls.add(media.src);
 status.textContent=used?'✓ Image retirée de la médiathèque. Les pages existantes sont conservées.':
  '✓ Fichier définitivement supprimé.';
 render();
}
async function deleteGlobalMedia(media){
 if(!(await siteConfirm('Êtes-vous sûr de vouloir supprimer « '+media.name+' » ?')))return;
 const response=await fetch('/api/editor-media?action=delete',{method:'POST',
  headers:{'content-type':'application/json'},body:JSON.stringify({id:media.id})});
 const result=await response.json().catch(()=>({}));
 if(!response.ok){siteNotice(result.error||'Suppression non autorisée');return}
 mediaRevision=result.revision;globalMedia=globalMedia.filter(x=>x.id!==media.id);
 status.textContent='✓ Média inutilisé supprimé du catalogue';render();
}

try{hiddenFileIds=new Set(JSON.parse(localStorage.getItem('celebrations-files-hidden-v1')||'[]'))}catch{}
if(IS_STAGE)fileSeeds.set(String(window.__PREPARATION_SEED__.celebrationId),window.__PREPARATION_SEED__);
function fileKey(r){return mediaCatalogue.fileKey(r)}
function filePageRef(seed,step){
 const page=seed.pages.find(p=>p.group==='celebration'&&p.name===step);
 if(!page)return null;
 const cid=String(seed.celebrationId);
 return {celebrationId:cid,name:seed.archangel+' '+seed.year,pageId:page.id,pageName:page.name,
  slug:page.id.endsWith('-'+cid)?page.id.slice(0,-cid.length-1):page.id};
}
function addCatalogueSeed(map,seed){
 for(const record of seed.files||[]){
  const key=fileKey(record);
  let file=map.get(key);
  if(!file){file={...record,uses:[]};map.set(key,file)}
  for(const name of record.pages||[]){
   const use=filePageRef(seed,name);
   if(use&&!file.uses.some(u=>u.celebrationId===use.celebrationId&&u.pageId===use.pageId))file.uses.push(use);
  }
 }
 // Draft attachments can reuse an archive in any celebration; only this device is scanned.
 let stored=null;
 try{stored=String(seed.celebrationId)===String(window.__PREPARATION_SEED__.celebrationId)?db:
  JSON.parse(localStorage.getItem('celebrations-demo-preparation-'+seed.celebrationId)||'null')}catch{}
 if(!stored?.pages)return;
 for(const p of stored.pages.filter(p=>p.group==='celebration')){
  const use=filePageRef(seed,p.name);if(!use)continue;
  for(const block of p.blocks||[]){
   const category=block.kind==='image'?'images':block.kind==='audio'?'audios':
    block.kind==='button'?'pdf':block.kind==='text'?'autres':'';
   if(!category)continue;
   const key=category+':'+String(block.src||block.remoteKey||block.href||'');
   let file=map.get(key);
   if(!file)continue;
   if(!file.uses.some(u=>u.celebrationId===use.celebrationId&&u.pageId===use.pageId))file.uses.push(use);
  }
 }
}
async function loadFileSeed(cid){
 cid=String(cid);
 if(fileSeeds.has(cid))return fileSeeds.get(cid);
 const response=await fetch('/__editor/demo-preparation?celebration='+encodeURIComponent(cid)+'&format=json',{credentials:'same-origin',cache:'no-store'});
 if(!response.ok)throw Error('Célébration indisponible');
 const payload=await response.json();
 if(!payload?.ok||String(payload.seed?.celebrationId)!==cid)throw Error('Célébration incorrecte');
 fileSeeds.set(cid,payload.seed);return payload.seed;
}
function loadGlobalFiles(){
 if(globalFilesLoading)return globalFilesLoading;
 globalFilesLoading=(async()=>{
  const map=new Map(),ids=celebrationEntries().map(x=>String(x.id));
  const settled=await Promise.allSettled(ids.map(id=>loadFileSeed(id)));
  globalFilesComplete=settled.every(result=>result.status==='fulfilled');
  for(let i=0;i<settled.length;i++)if(settled[i].status==='fulfilled')addCatalogueSeed(map,settled[i].value);
  globalFiles=[...map.values()];
  return globalFiles;
 })().catch(()=>{globalFiles=null;return null});
 return globalFilesLoading;
}
function fileUses(r){return mediaCatalogue.fileUses(r)}
function localCategory(r){return categoryOfLocal(r)}
// Historical public media are held in staging R2 and can only be physically
// deleted after their D1 references, including other audience views, are cleared.
// Never offer a misleading local-only "hide" action in place of deletion.
function makeLibraryBlock(r,time){return mediaCatalogue.makeLibraryBlock(r,time,uniqueBlockId())}
function cloudAudioUsages(key){
 const uses=[];
 for(const group of savedPageSets())for(const p of group.pages)
  if((p.blocks||[]).some(b=>b.kind==='audio'&&b.remoteKey===key))uses.push(p.name);
 return [...new Set(uses)];
}
const pageSlug=p=>editorPageModel.pageSlug(p,window.__PREPARATION_SEED__?.celebrationId);
async function createPage(group){
 const entered=await sitePrompt(group==='celebration'?'Nom de la page supplémentaire de la célébration :':group==='footer'?'Titre de la page de bas de page :':'Nom de la page hors célébration :');
 const name=String(entered||'').trim().slice(0,95);
 if(!name)return;
 if(dirty){save();if(dirty)return}
 const uid=crypto.randomUUID();
 const isCelebration=group==='celebration';
 const suffix=window.__PREPARATION_SEED__?.celebrationId||'demo';
 const q=editorPageModel.createPage(group,name,uid,suffix);
 db.pages.push(q);id=q.id;selectedBlockId=null;tab=isCelebration?'celebrations':group==='footer'?'footer':'pages';
 mark();save();render();
 // New pages are immediately written to the shared server as private drafts.
 if(IS_STAGE&&typeof serverSave==='function')void serverSave();
}


/* Colourways are limited to the current archangel and never colour body text. */
const pagePalettes=()=>window.__PREPARATION_SEED__?.palettes;
function selectedPalette(){
 const options=pagePalettes();
 if(!Array.isArray(options)||options.length!==5)return null;
 const index=Number.isInteger(db.themeIndex)&&db.themeIndex>=0&&db.themeIndex<5?db.themeIndex:0;
 return options[0];
}
function applyPalette(){
 const stage=document.querySelector('.stage-editor'),chosen=selectedPalette();
 if(!stage||!chosen||!Array.isArray(chosen.shades)||chosen.shades.length!==5)return;
 if(/^#[0-9a-f]{6}$/i.test(chosen.shades[3]))stage.style.setProperty('--frame-color',chosen.shades[3]);
}
const BLOCK_SIZES=[14,16,18,20,24,28,32,40],ALIGNMENTS=['left','center','right'];
function uniqueBlockId(){return 'block-'+crypto.randomUUID()}
const editorBlockModel=createBlockModel();
const editorBlockCommands=createEditorBlockCommands({model:editorBlockModel});
// Keep only bold, italic and strictly validated inline colours in saved drafts.
function inlineColor(value){
 const v=String(value||'').trim().toLowerCase();
 if(/^#[0-9a-f]{6}$/.test(v))return v;
 const match=v.match(/^rgb\(([^)]+)\)$/);
 if(!match)return '';
 const values=match[1].split(/[\s,]+/).filter(Boolean);
 if(values.length!==3||values.some(n=>!/^\d{1,3}$/.test(n)||Number(n)>255))return '';
 return '#'+values.map(n=>Number(n).toString(16).padStart(2,'0')).join('');
}
function pastedFontSize(node){
 const tag=node.tagName.toLowerCase();
 if(/^h[1-6]$/.test(tag))return [32,28,24,20,18,16][Number(tag[1])-1];
 const style=node.getAttribute('style')||'';
 const match=style.match(/(?:^|;)\s*font-size\s*:\s*(\d+(?:\.\d+)?)(px|pt|em|rem)(?:\s*;|$)/i);
 if(!match)return null;
 const n=Number(match[1]),unit=match[2].toLowerCase();
 const px=unit==='pt'?n*4/3:unit==='em'||unit==='rem'?n*16:n;
 return BLOCK_SIZES.reduce((best,size)=>Math.abs(size-px)<Math.abs(best-px)?size:best,16);
}
function htmlSafe(source){
 const temp=document.createElement('div');
 const raw=document.createElement('template');raw.innerHTML=String(source||'').slice(0,18000);
 let count=0;
 function copy(from,to){
  if(count++>15000)return;
  for(const node of from.childNodes){
   if(node.nodeType===3){to.append(document.createTextNode(node.textContent||''));continue}
   if(node.nodeType!==1)continue;
   const tag=node.tagName.toLowerCase();
   if(['script','style','iframe','svg','object','template'].includes(tag))continue;
   if(tag==='br'){to.append(document.createElement('br'));continue}
   if(['strong','b','em','i','u'].includes(tag)){
    const child=document.createElement(['strong','b'].includes(tag)?'strong':tag==='u'?'u':'em');
    copy(node,child);to.append(child);continue;
   }
   if(['div','p','h1','h2','h3','h4','h5','h6'].includes(tag)&&to.childNodes.length)to.append(document.createElement('br'));
   const raw=node.getAttribute('style')||'';
   const specified=raw.match(/(?:^|;)\s*color\s*:\s*([^;]+)(?:;|$)/i);
   const colour=inlineColor(tag==='font'?node.getAttribute('color')||node.style.color:(specified?.[1]||node.style.color));
   const size=pastedFontSize(node);
   const underline=/(?:^|;)\s*text-decoration(?:-line)?\s*:\s*underline(?:\s*;|$)/i.test(raw);
   const weight=/(?:^|;)\s*font-weight\s*:\s*(?:bold|[6-9]00)(?:\s*;|$)/i.test(raw);
   const italic=/(?:^|;)\s*font-style\s*:\s*italic(?:\s*;|$)/i.test(raw);
   const align=ALIGNMENTS.includes(node.style.textAlign)?node.style.textAlign:'';
   const aligned=align&&node.style.display==='inline-block'&&node.style.width==='100%';
   const wrap=colour||size||weight||italic||underline||aligned;
   let target=to;
   if(wrap){const span=document.createElement('span');if(colour)span.style.color=colour;if(size)span.style.fontSize=size+'px';if(aligned){span.style.display='inline-block';span.style.width='100%';span.style.textAlign=align}to.append(span);target=span}
   if(weight){const strong=document.createElement('strong');target.append(strong);target=strong}
   if(italic){const em=document.createElement('em');target.append(em);target=em}
   if(underline){const u=document.createElement('u');target.append(u);target=u}
   copy(node,target);
  }
 }
 copy(raw.content,temp);return temp.innerHTML;
}
// CSP-safe: restore only checked colours via DOM style properties after HTML parsing.
function restoreInlineColours(z){
 for(const span of z.querySelectorAll('span[style]')){
  const raw=span.getAttribute('style')||'';
  const m=raw.match(/(?:^|;)\s*color\s*:\s*([^;]+)(?:;|$)/i);
  const value=inlineColor(m?.[1]);
  const sizeMatch=raw.match(/(?:^|;)\s*font-size\s*:\s*(14|16|18|20|24|28|32|40)px(?:\s*;|$)/i);
  const align=ALIGNMENTS.includes(span.style.textAlign)?span.style.textAlign:'';
  const aligned=align&&span.style.display==='inline-block'&&span.style.width==='100%';
  span.removeAttribute('style');
  if(value)span.style.color=value;
  if(aligned){span.style.display='inline-block';span.style.width='100%';span.style.textAlign=align}
  if(sizeMatch)span.style.fontSize=sizeMatch[1]+'px';
 }
}
function saveRich(x,z){if(x.kind==='button'){x.text=z.innerText.slice(0,IS_STAGE?50000:5000)}else{
 const safe=htmlSafe(z.innerHTML).slice(0,18000);x.rich=safe;x.text=z.innerText.slice(0,5000)}
 mark();
}
function sizeOf(x){return BLOCK_SIZES.includes(Number(x.size))?Number(x.size):(x.kind==='heading'?28:16)}
function pageMainTitle(p){
 return p.blocks.flatMap(y=>y.kind==='section'
  ?[...(y.columns?.[0]||[]),...(y.columns?.[1]||[])]:[y]).find(y=>y.kind==='heading');
}
function displayedHeadingSize(x,p){
 if(!['heading','event'].includes(x.kind)||BLOCK_SIZES.includes(Number(x.size)))return sizeOf(x);
 return x.kind==='heading'&&pageMainTitle(p)===x?28:24;
}
function duplicateBlock(x,p,items=p.blocks){
 const copy=editorBlockCommands.duplicateInContainer(x,items,uniqueBlockId(),clone);
 if(!copy)return;
 // Keep exactly the displayed source size without making a second page title.
 if(['heading','event'].includes(x.kind)&&!BLOCK_SIZES.includes(Number(x.size)))
  copy.size=displayedHeadingSize(x,p);
 selectedBlockId=String(copy.id);
 mark();render();
}
// Keep the user's selection when a button or the native mobile colour picker takes focus.
let rememberedSelection=null;
function rangeInEditor(z){
 const sel=window.getSelection();
 if(sel&&sel.rangeCount&&!sel.isCollapsed&&z.contains(sel.anchorNode)&&z.contains(sel.focusNode))
  return sel.getRangeAt(0).cloneRange();
 if(rememberedSelection?.host===z&&z.isConnected&&!rememberedSelection.range.collapsed&&z.contains(rememberedSelection.range.startContainer)&&z.contains(rememberedSelection.range.endContainer))
  return rememberedSelection.range.cloneRange();
 return null;
}
document.addEventListener('selectionchange',()=>{
 const sel=window.getSelection();
 if(!sel||!sel.rangeCount)return;
 if(!sel.isCollapsed){
  const a=sel.anchorNode?.nodeType===1?sel.anchorNode:sel.anchorNode?.parentElement;
  const z=a?.closest?.('.ed[contenteditable="true"]');
  if(z&&z.contains(sel.focusNode))rememberedSelection={host:z,range:sel.getRangeAt(0).cloneRange()};
 }
});
function editorFormatToolbar(x,z,box){
 const bar=n('div','formatbar');
 const popups=new Set();
 bar.style.cssText='display:none;position:fixed;z-index:99999;max-width:calc(100vw - 20px);overflow-x:auto;white-space:nowrap;padding:8px;background:#fff;border:1px solid #cbd5e1;border-radius:10px;box-shadow:0 6px 24px #0003';
 let controlActive=false;
 // Keep the selection tools at the top of the viewport, away from the selected text.
 // Positioning is independent of the selection rectangle on mobile and desktop.
 const show=()=>{if(controlActive||bar.contains(document.activeElement))return;const sel=window.getSelection();const active=sel&&sel.rangeCount&&!sel.isCollapsed&&z.contains(sel.anchorNode)&&z.contains(sel.focusNode);if(!active){bar.style.display='none';return}
  bar.style.display='flex';bar.style.gap='5px';bar.style.right='auto';
  bar.style.width='max-content';bar.style.maxWidth='calc(100vw - 16px)';
  const canvas=document.querySelector('.stage-editor .canvas');
  const canvasRect=canvas?.getBoundingClientRect();
  const center=canvasRect?(canvasRect.left+canvasRect.right)/2:window.innerWidth/2;
  bar.style.left=Math.max(8,Math.min(center-bar.offsetWidth/2,window.innerWidth-bar.offsetWidth-8))+'px';
  const header=document.querySelector('.stage-editor .topbar');
  const headerRect=header?.getBoundingClientRect();
  const top=headerRect&&headerRect.bottom>0&&headerRect.bottom<window.innerHeight*0.4
   ?Math.max(8,Math.round(headerRect.bottom)+6):8;
  bar.style.top=Math.min(top,Math.max(8,window.innerHeight-bar.offsetHeight-8))+'px';
 };
 z.addEventListener('mouseup',()=>setTimeout(show,0));
 z.addEventListener('keyup',()=>setTimeout(show,0));
 z.addEventListener('touchend',()=>setTimeout(show,180));
 // Keep controls outside the editable block's pointer/selection handlers and stacking contexts.
 document.body.append(bar);
 const onSelection=()=>{if(controlActive)return;if(!z.isConnected){bar.remove();for(const popup of popups)popup.remove();popups.clear();document.removeEventListener('selectionchange',onSelection);return}setTimeout(show,0)};
 document.addEventListener('selectionchange',onSelection);
 bar.addEventListener('pointerdown',e=>{e.stopPropagation();const range=rangeInEditor(z);if(range)rememberedSelection={host:z,range:range.cloneRange()}});
 bar.addEventListener('click',e=>e.stopPropagation());
 // Native select and color popups must keep their focus and selection; do not
 // reposition or hide the toolbar while a control is being opened.
 bar.addEventListener('pointerdown',e=>{if(e.target.closest('select,input[type="color"]'))controlActive=true});
 bar.addEventListener('focusin',e=>{if(e.target.matches('select,input[type="color"]'))controlActive=true});
 bar.addEventListener('focusout',()=>{setTimeout(()=>{if(!bar.contains(document.activeElement)){controlActive=false;show()}},120)});
 for(const eventName of ['change','input'])bar.addEventListener(eventName,e=>{if(e.target.matches('select,input[type="color"]'))setTimeout(()=>{controlActive=false;show()},180)});
 const menu=(select)=>{
  const holder=n('div','format-menu-holder');holder.style.cssText='position:relative;display:inline-flex;flex-shrink:0';
  const trigger=n('button','sm format-button',select.options[select.selectedIndex]?.text||'Choisir');trigger.type='button';
  trigger.setAttribute('aria-label',select.getAttribute('aria-label')||'Choisir');
  const popup=n('div','format-menu-popup');popup.style.cssText='display:none;position:fixed;z-index:100001;min-width:130px;max-height:55vh;overflow-y:auto;background:white;border:1px solid #cbd5e1;border-radius:8px;box-shadow:0 8px 24px #0004;padding:4px';
  document.body.append(popup);popups.add(popup);
  const close=()=>{popup.style.display='none';controlActive=false};
  trigger.onclick=e=>{e.preventDefault();e.stopPropagation();controlActive=true;
   if(popup.style.display==='block'){close();return}
   popup.replaceChildren();
   for(const opt of select.options){const item=n('button','',opt.text);item.type='button';item.style.cssText='display:block;width:100%;padding:9px;text-align:left;background:white;border:0;color:#222';
    item.onclick=ev=>{ev.preventDefault();ev.stopPropagation();select.value=opt.value;trigger.textContent=opt.text;select.dispatchEvent(new Event('change',{bubbles:false}));close()};popup.append(item)}
   const rect=trigger.getBoundingClientRect();popup.style.left=Math.max(8,Math.min(rect.left,window.innerWidth-155))+'px';popup.style.top=Math.min(window.innerHeight-150,rect.bottom+4)+'px';popup.style.display='block';
  };
  holder.append(trigger);return holder;
 };
 const make=(label,title,fn)=>{
  const bt=b(label,fn,'sm format-button');bt.title=title;bt.setAttribute('aria-label',title);
  bt.addEventListener('mousedown',e=>e.preventDefault());
  bar.append(bt);return bt
 };
 function format(command,prop){
  const range=rangeInEditor(z);
  if(!range||range.collapsed)return;
  z.focus({preventScroll:true});
  const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
  // Native editing commands handle mixed/nested formatting and toggling,
  // unlike extractContents() which repeatedly nests conflicting wrappers.
  document.execCommand(command,false,null);
  const updated=window.getSelection();
  if(updated?.rangeCount&&!updated.isCollapsed)rememberedSelection={host:z,range:updated.getRangeAt(0).cloneRange()};
  saveRich(x,z);
 }
 make('G','Gras (sélection ou bloc)',()=>format('bold','bold'));
 make('I','Italique (sélection ou bloc)',()=>format('italic','italic'));
 make('S̲','Souligner la sélection',()=>format('underline','underline'));
 if(x.kind==='text'||x.kind==='heading'){
  const levels=n('select','format-select');levels.setAttribute('aria-label','Style du paragraphe');levels.title='Transformer le bloc en titre ou texte normal';
  for(const [value,name] of [['p','Texte normal'],['h1','Titre 1 (H1)'],['h2','Titre 2 (H2)'],['h3','Titre 3 (H3)']]){
   const option=n('option','',name);option.value=value;
   if(value===(x.kind==='heading'?(x.headingLevel||'h2'):'p'))option.selected=true;
   levels.append(option);
  }
  levels.onchange=()=>{
   const range=rangeInEditor(z);
   if(!range||range.collapsed)return;
   const value=levels.value;
   const span=document.createElement('span');
   span.style.fontSize=(value==='h1'?32:value==='h2'?24:value==='h3'?20:16)+'px';
   if(value!=='p')span.style.fontWeight='700';
   span.append(range.extractContents());range.insertNode(span);
   const selected=document.createRange();selected.selectNodeContents(span);
   rememberedSelection={host:z,range:selected};saveRich(x,z);
   show();
  };
  bar.append(menu(levels));
 }
 const sizes=n('select','format-select');sizes.setAttribute('aria-label','Taille du texte');sizes.title='Taille du paragraphe entier';
 for(const num of BLOCK_SIZES){const opt=n('option','',num+' px');opt.value=String(num);if(num===(Number.parseInt(z.style.fontSize,10)||sizeOf(x)))opt.selected=true;sizes.append(opt)}
 sizes.onchange=()=>{const range=rangeInEditor(z);if(!range||range.collapsed)return;const span=document.createElement('span');span.style.fontSize=sizes.value+'px';span.append(range.extractContents());range.insertNode(span);rememberedSelection={host:z,range:(()=>{const r=document.createRange();r.selectNodeContents(span);return r})()};saveRich(x,z)};bar.append(menu(sizes));
 const label=n('label','color-picker');label.title='Couleur de la sélection ou de tout le paragraphe';label.append(n('span','','Couleur '));
 const color=n('input');color.type='color';color.setAttribute('aria-label','Couleur du texte');color.value=validColor(x.color)?x.color:'#323744';
 let colourRange=null,colourSpan=null;
 const capture=()=>{colourRange=rangeInEditor(z);colourSpan=null};
 color.addEventListener('pointerdown',capture);
 color.addEventListener('focus',()=>{if(!colourRange)capture()});
 color.oninput=()=>{
  if(colourSpan&&z.contains(colourSpan)){colourSpan.style.color=color.value;saveRich(x,z);return}
  const range=colourRange||rangeInEditor(z);
  if(range&&!range.collapsed&&z.contains(range.commonAncestorContainer)){
   const span=document.createElement('span');span.style.color=color.value;
   span.append(range.extractContents());range.insertNode(span);
   colourSpan=span;
   const selected=document.createRange();selected.selectNodeContents(span);
   rememberedSelection={host:z,range:selected};
   saveRich(x,z);
  }
 };
 color.addEventListener('change',()=>{colourRange=null;colourSpan=null});
 label.append(color);bar.append(label);
 const align=n('select','format-select');align.setAttribute('aria-label','Alignement');
 for(const [value,name] of [['left','Gauche'],['center','Centré'],['right','Droite']]){const opt=n('option','',name);opt.value=value;if((x.align||'left')===value)opt.selected=true;align.append(opt)}
 align.onchange=()=>{
  const range=rangeInEditor(z);if(!range||range.collapsed)return;
  const wrapper=document.createElement('span');wrapper.style.display='inline-block';wrapper.style.width='100%';wrapper.style.textAlign=align.value;
  wrapper.append(range.extractContents());range.insertNode(wrapper);
  const selected=document.createRange();selected.selectNodeContents(wrapper);
  rememberedSelection={host:z,range:selected};saveRich(x,z);
 };bar.append(menu(align));
 return bar;
}

// Bounded local editor history. Ctrl+Z and the mobile arrow restore the
// previous authoring state without writing or publishing until Save is clicked.

// Server-side staging synchronization; deliberately separate from local autosave.
// Shared staging copy: a browser displays the last deliberately saved server version.
const SERVER_ENDPOINT='/api/editor-open-draft';
const SERVER_ID=String(window.__PREPARATION_SEED__?.celebrationId||'');
let serverRevision=null,serverBaseRevision=null,serverRemoteVersion=0,serverSaving=false,serverDiverged=false;
// M031: server-published R2 visibility is authoritative, not browser-local draft state.
let serverPublishedCelebrationVisibility=null;
let serverBaseRecord=null,serverBaseShared=null,serverBasePlans=null,serverBaseLocalization=null;
let serverSaveQueued=false,serverLocalEditCounter=0;
const serverSame=(a,b)=>editorSyncPolicy.same(a,b);
const serverHeaders=()=>({});
function serverMessage(message){
 status.textContent=message;
 const old=document.getElementById('server-login-link');if(old)old.remove();
}
const SERVER_BASE_KEY=KEY+'-last-confirmed-server-base-m045';
function rememberServerBase(revision,record,shared,plans,localization){
 if(!Number.isSafeInteger(revision)||revision<0)return false;
 try{
  localStorage.setItem(SERVER_BASE_KEY,JSON.stringify({revision,record,shared,plans,localization}));
  return true;
 }catch{return false}
}
function recoverServerBase(local){
 try{
  const base=JSON.parse(localStorage.getItem(SERVER_BASE_KEY)||'null');
  if(base&&Number.isSafeInteger(base.revision)&&base.revision===local?._serverRevision&&
     base.record&&base.shared&&Array.isArray(base.plans))return base;
 }catch{}
 return null;
}
async function serverLoad(){
 try{
  const response=await fetch(SERVER_ENDPOINT+'?celebration='+encodeURIComponent(SERVER_ID),{cache:'no-store'});
  if(!response.ok){
   serverMessage('Impossible de charger la version commune : vos modifications locales restent intactes.');return;
  }
  const payload=await response.json();
  if(payload.celebrationMetadata)celebrationMetadata=payload.celebrationMetadata;
  const publicStates=payload.publishedCelebrationVisibility;
  serverPublishedCelebrationVisibility=publicStates&&typeof publicStates==='object'&&!Array.isArray(publicStates)?{...publicStates}:null;
  globalMedia=Array.isArray(payload.mediaCatalogue)?payload.mediaCatalogue:globalMedia;
  const remote=payload.record;
  // The shared server draft is authoritative on every device.
  // Never auto-upload a pending local copy: the sync below backs it up
  // before loading the latest shared draft from the server.
  serverRevision=serverBaseRevision=payload.revision;
  serverBaseRecord=clone(remote);serverBaseShared=clone(payload.shared);
  serverBasePlans=clone(payload.plans||[]);
  serverBaseLocalization=clone(payload.localization??null);
  if(!remote){
   if(payload.localization){editorLocalization=normalizeLocalization(payload.localization);clearLocaleView();saveLocalizationLocal();}
   serverMessage('Aucune version commune enregistrée. Depuis l’appareil contenant les bonnes pages, cliquez sur Enregistrer.');
   return;
  }
  let local=null,localShared=null,localPlans=null;
  try{local=JSON.parse(localStorage.getItem(KEY)||'null')}catch{}
  try{localShared=JSON.parse(localStorage.getItem(SHARED_KEY)||'null')}catch{}
  try{localPlans=JSON.parse(localStorage.getItem(PLANS_KEY)||'null')}catch{}
  const changed=!!local&&JSON.stringify(local.pages?.filter(p=>p.group==='celebration'))!==JSON.stringify(remote.pages);
  const sharedChanged=!!localShared&&Array.isArray(payload.shared?.pages)&&
   JSON.stringify(localShared.pages)!==JSON.stringify(payload.shared.pages);
  let localLocalization=null;
  try{localLocalization=JSON.parse(localStorage.getItem(LOCALIZATION_KEY)||'null')}catch{}
  const localizationChanged=!!localLocalization&&
   JSON.stringify(localLocalization)!==JSON.stringify(payload.localization??emptyLocalization());
  if(changed||sharedChanged||localizationChanged){
   try{
    const key='celebrations-last-browser-draft-before-sync-v1';
    if(!localStorage.getItem(key))
     localStorage.setItem(key,JSON.stringify({celebration:SERVER_ID,record:local,shared:localShared,plans:localPlans,localization:localLocalization}));
   }catch{}
  }
  const shared=payload.shared;
  const general=Array.isArray(shared?.pages)?clone(shared.pages):
   db.pages.filter(p=>p.group==='page');
  const ids=new Set(general.map(p=>p.id));
  const homeId=ids.has(shared?.homeId)?shared.homeId:general.find(p=>p.id==='neutral-accueil-general')?.id||general[0]?.id||'neutral-accueil-general';
  db={...db,...clone(remote),pages:general.concat(clone(remote.pages)),
   siteHomeId:homeId,_serverRevision:payload.revision,_serverPending:false};
  if(Array.isArray(shared?.pages))
   localStorage.setItem(SHARED_KEY,JSON.stringify({...shared,pages:general,homeId}));
  editorLocalization=normalizeLocalization(payload.localization);
  clearLocaleView();saveLocalizationLocal();
  if(Array.isArray(payload.plans))localStorage.setItem(PLANS_KEY,JSON.stringify(payload.plans));
  try{localStorage.setItem(KEY,JSON.stringify(db))}catch{}
  rememberServerBase(payload.revision,remote,payload.shared,payload.plans||[],payload.localization??null);
  serverDiverged=false;
  serverMessage('✓ Version commune chargée depuis le serveur. Même contenu sur tous les appareils.');
 }catch{
  serverMessage('Connexion au serveur impossible. Votre brouillon sur cet appareil est conservé.');
 }
}
// Saving creates a private draft. Publication is an explicit second action
// and updates ONLY the chosen public page or celebration.
async function serverPublish(command,{flushContent=true}={}){
 if(serverSaving){serverMessage('Un enregistrement est en cours. Réessayez après confirmation.');return false;}
 // A visibility choice is not an implicit save of unsaved edits.
 const unsavedContent=dirty||!!db._serverPending;
 if(flushContent&&unsavedContent){
  if(dirty)save();
  await serverSave();
  if(db._serverPending||serverRevision===null)return false;
 }
 if(serverRevision===null){serverMessage('Rechargez la version du serveur avant de publier.');return false}
 try{
  // M031/2: the OFFICIAL celebration has a D1 private-release fence even when
  // it currently has ZERO private pages/spaces. Inspecting the visible pages
  // to decide the route incorrectly fell through to legacy publication (403).
  // Every official celebration visibility write now uses the existing PIN ->
  // short-lived D1 bearer -> canonical guarded command. No legacy fallback.
  if(command.kind==='celebration'&&IS_STAGE&&LIVE_MEDIA_UPLOAD_HOST){
   ensureMemberPanel();
   const confirmed=await memberPanel.commandContent('celebration-visibility',{visibility:command.visibility});
   if(confirmed.celebrationVisibility!==command.visibility||
      !Number.isSafeInteger(confirmed.revision))
    throw Error('La visibilité de la célébration n’a pas été confirmée par le serveur D1.');
   privateCatalogue=confirmed;serverRevision=confirmed.revision;db._serverRevision=serverRevision;
   let shared={};try{shared=JSON.parse(localStorage.getItem(SHARED_KEY)||'{}')}catch{}
   shared.celebrationVisibility={...shared.celebrationVisibility,[SERVER_ID]:command.visibility};
   try{localStorage.setItem(SHARED_KEY,JSON.stringify(shared))}catch{}
   serverPublishedCelebrationVisibility={...(serverPublishedCelebrationVisibility||{}),[SERVER_ID]:command.visibility};
   render();serverMessage('✓ Visibilité de la célébration confirmée par le serveur.');return true;
  }
  const response=await fetch('/api/editor-publication',{method:'POST',cache:'no-store',
   headers:{'content-type':'application/json'},
   body:JSON.stringify({celebration:SERVER_ID,expectedRevision:serverRevision,...command})});
  const result=await response.json().catch(()=>({}));
  if(!response.ok){
   if(response.status===409)serverRevision=null;
   serverMessage('❌ '+(result.error||'Publication impossible. Le brouillon reste enregistré.'));
   return false;
  }
  serverRevision=result.revision;
  db._serverRevision=serverRevision;
  if(!unsavedContent||flushContent)db._serverPending=false;
  if(command.kind==='page'){
   const item=db.pages.find(p=>p.id===command.pageId);if(item)item.visibility=command.visibility;
  }else if(command.kind==='celebration'){
   let shared={};try{shared=JSON.parse(localStorage.getItem(SHARED_KEY)||'{}')}catch{}
   shared.celebrationVisibility||={};
   shared.celebrationVisibility[SERVER_ID]=command.visibility;
   localStorage.setItem(SHARED_KEY,JSON.stringify(shared));
   serverPublishedCelebrationVisibility={...(serverPublishedCelebrationVisibility||{}),[SERVER_ID]:command.visibility};
   const plans=plannedEntries(),plan=plans.find(x=>x.id===SERVER_ID);
   if(plan){plan.visibility=command.visibility;localStorage.setItem(PLANS_KEY,JSON.stringify(plans));}
  }else if(command.kind==='media'){
   const item=globalMedia.find(x=>x.id===command.mediaId);if(item)item.general=command.general;
  }
  localStorage.setItem(KEY,JSON.stringify(db));
  serverMessage(command.kind==='language-registry'?'✓ Langues publiques actualisées.':
   command.kind==='translation'?'✓ Publication de la traduction actualisée.':
   command.visibility==='published'?'✓ Publié : les visiteurs voient cette version.':
   command.visibility==='hidden'||command.visibility==='draft'?'✓ Masqué du site public.':
   '✓ Médiathèque générale actualisée.');
  // Publication is a remote operation, not an undoable local edit. Reset
  // history here so Ctrl+Z can never roll back a published/hidden status.
  if(typeof resetUndoHistory==='function'&&(!unsavedContent||flushContent))resetUndoHistory();
  render();
  if(!flushContent&&unsavedContent)serverMessage('✓ Visibilité modifiée. Le contenu en cours reste à enregistrer.');
  return true;
 }catch(e){
  const reason=String(e?.message||'');
  serverMessage(command.kind==='celebration'&&IS_STAGE&&LIVE_MEDIA_UPLOAD_HOST?
   '❌ Visibilité non modifiée : commande D1 non confirmée. Vérifiez votre session administrateur et réessayez.'+(reason.includes('reconnecter')?' Réactivez les membres dans l’administration.':''):
   '❌ Connexion indisponible : aucun changement public effectué.');return false
 }
}
const serverFileAsDataURL=file=>new Promise((resolve,reject)=>{
 const reader=new FileReader();reader.onload=()=>resolve(reader.result);
 reader.onerror=()=>reject(Error('Lecture image impossible'));reader.readAsDataURL(file);
});
async function serverRecord(){
 const record=clone(db);
 record.pages=record.pages.filter(p=>p.group==='celebration'&&p.id.endsWith('-'+SERVER_ID));
 delete record._serverPending;delete record._serverRevision;
 async function persistImages(blocks){
  for(const block of blocks||[]){
   if(block.kind==='section'){
    for(const column of block.columns||[])await persistImages(column);
    continue;
   }
   for(const [field,source] of [['assetId','src'],['coverAssetId','cover']]){
    if(!block[field])continue;
    const file=fileRecords.get(block[field]);
    if(!file||!file.blob||!/^image\/(?:jpeg|png|webp)$/.test(file.type||'')||file.size>700000)
     throw Error('Une image est uniquement sur cet appareil. Téléchargez-la sur le site avant Enregistrer.');
    block[source]=await serverFileAsDataURL(file.blob);
    delete block[field];
   }
  }
 }
 for(const p of record.pages)await persistImages(p.blocks);
 const localization=clone(editorLocalization);
 for(const versions of Object.values(localization.pages||{}))
  for(const content of Object.values(versions||{}))
   await persistImages(content.blocks);
 return {record,localization};
}
async function serverSave(){
 if(privateEdit)return savePrivatePage();
 if(serverSaving){serverSaveQueued=true;return false}
 if(serverRevision===null||!serverBaseRecord||!serverBaseShared||!serverBasePlans){
  db._serverPending=true;
  serverMessage('❌ Aucun envoi sans version serveur confirmée : le brouillon local est conservé. Rechargez les données avant de reprendre la modification.');
  return false;
 }
 serverSaving=true;
 const button=el('save-btn');button.disabled=true;button.textContent='Enregistrement sur le serveur…';syncSecondarySave();
 button.classList.remove('save-confirmed','save-failed');
 serverMessage('Sauvegarde sécurisée en cours…');
 const started=serverLocalEditCounter;
 let confirmed=false,mergedFromRemote=false;
 try{
  let {record,localization}=await serverRecord(),plans=plannedEntries();
  let shared;
  try{shared=JSON.parse(localStorage.getItem(SHARED_KEY)||'null')}catch{}
  shared={...(shared||{}),pages:db.pages.filter(p=>p.group==='page'),
   homeId:db.siteHomeId||'neutral-accueil-general'};
  const selected=(tab==='pages'||tab==='celebrations')?page():null;
  const pageId=selected?.id||null;
  let response,payload={};
  for(let attempt=0;attempt<3;attempt++){
   response=await fetch(SERVER_ENDPOINT,{method:'POST',cache:'no-store',
    headers:{...serverHeaders(),'content-type':'application/json'},
    body:JSON.stringify({celebration:SERVER_ID,expectedRevision:serverRevision,
     record,plans,shared,localization,...(pageId?{publishPageId:pageId}:{})})});
   payload=await response.json().catch(()=>({}));
   if(response.ok)break;
   if(response.status!==409||attempt===2)
    throw Error(payload.error||('Le serveur a refusé la sauvegarde (HTTP '+response.status+').'));
   const reload=await fetch(SERVER_ENDPOINT+'?celebration='+encodeURIComponent(SERVER_ID),{cache:'no-store'});
   if(!reload.ok)throw Error('Impossible de vérifier la version de votre collègue : aucun enregistrement effectué.');
   const fresh=await reload.json();
   if(!Number.isSafeInteger(fresh.revision)||!fresh.record||!fresh.shared||!Array.isArray(fresh.plans))
    throw Error('Version commune invalide : sauvegarde bloquée.');
   // Three-way merge: only disjoint page changes can be combined. A page
   // edited by both admins NEVER gets silently replaced or auto-confirmed.
   const merged=editorSyncPolicy.mergeSnapshots(
    {record:serverBaseRecord,shared:serverBaseShared,plans:serverBasePlans,localization:serverBaseLocalization},
    {record,shared,plans,localization},fresh);
   if(!merged.ok){
    const places=merged.conflicts.slice(0,3).join(' ; ');
    throw Error('Conflit entre administrateurs ('+places+'). Aucun travail écrasé. Brouillon conservé dans ce navigateur. Demandez à votre collègue de terminer puis réconciliez les changements.');
   }
   ({record,shared,plans,localization}=merged);
   serverRevision=fresh.revision;
   mergedFromRemote=true;
  }
  if(!response?.ok)throw Error(payload.error||'Enregistrement refusé.');
  const savedRevision=payload.revision;
  const stillCurrent=editorSyncPolicy.noNewEdits(started,serverLocalEditCounter);
  db._serverRevision=savedRevision;
  db._serverPending=!stillCurrent;
  if(stillCurrent)dirty=false;
  if(!stillCurrent)serverSaveQueued=true;
  try{localStorage.setItem(KEY,JSON.stringify(db))}catch{}
  // A 200 is not a valid success indicator until server readback confirms
  // EVERY submitted page (not merely the selected one) and all translations.
  const check=await fetch(SERVER_ENDPOINT+'?celebration='+encodeURIComponent(SERVER_ID),{cache:'no-store'});
  if(check.ok){
   const saved=await check.json();
   confirmed=editorSyncPolicy.readbackConfirmed(saved,savedRevision,pageId,record,shared,localization,plans);
   if(confirmed){
    serverRevision=serverBaseRevision=saved.revision;
    serverBaseRecord=clone(saved.record);serverBaseShared=clone(saved.shared);
    serverBasePlans=clone(saved.plans||[]);serverBaseLocalization=clone(saved.localization??null);
    rememberServerBase(saved.revision,saved.record,saved.shared,saved.plans||[],saved.localization??null);
    if(stillCurrent&&(mergedFromRemote||saved.revision!==savedRevision)){
     // Refresh the other pages locally only AFTER confirmation; otherwise a
     // later Save could accidentally reintroduce stale pages.
     db={...db,...clone(saved.record),pages:clone(saved.shared.pages).concat(clone(saved.record.pages)),
      siteHomeId:saved.shared.homeId||db.siteHomeId,
      _serverRevision:saved.revision,_serverPending:false};
     editorLocalization=normalizeLocalization(saved.localization);
     saveLocalizationLocal();
     try{localStorage.setItem(SHARED_KEY,JSON.stringify(saved.shared))}catch{}
     try{localStorage.setItem(PLANS_KEY,JSON.stringify(saved.plans||[]))}catch{}
     resetUndoHistory();
     render();
    }
    db._serverRevision=saved.revision;
    try{localStorage.setItem(KEY,JSON.stringify(db))}catch{}
   }
  }
  if(!confirmed){
   db._serverPending=true;
   try{localStorage.setItem(KEY,JSON.stringify(db))}catch{}
   throw Error('Le serveur a reçu l’envoi, mais la relecture ne confirme pas toutes les pages. Brouillon local conservé.');
  }
  const live=!!payload.publishedPageId;
  const label=live?'✓ Enregistré et mis à jour sur le site public':'✓ Enregistré sur le serveur (brouillon)';
  const liveButton=el('save-btn')||button;
  liveButton.textContent=label;liveButton.classList.add('save-confirmed');syncSecondarySave();
  serverMessage(label+' — pages et traductions revérifiées après enregistrement.');
  clearTimeout(saveFeedbackTimer);
  saveFeedbackTimer=setTimeout(()=>{
   liveButton.classList.remove('save-confirmed');
   if(!dirty)liveButton.textContent='Enregistrer';
  },5000);
  return true;
 }catch(e){
  // A failed retry must not leave the client pointing at an unverified newer
  // revision: the next click needs to re-check for conflicts too.
  serverRevision=serverBaseRevision;
  const liveButton=el('save-btn')||button;
  liveButton.textContent='Échec — réessayer';liveButton.classList.add('save-failed');
  db._serverPending=true;
  try{localStorage.setItem(KEY,JSON.stringify(db))}catch{}
  serverMessage('❌ '+(e.message||'Erreur réseau')+' Modifications conservées sur cet appareil.');
  return false;
 }finally{
  serverSaving=false;
  const liveButton=el('save-btn')||button;liveButton.disabled=false;syncSecondarySave();
  if(serverSaveQueued){
   serverSaveQueued=false;
   if(confirmed&&db._serverPending&&started!==serverLocalEditCounter)
    queueMicrotask(()=>{save();void serverSave()});
  }
 }
}
const UNDO_STEPS=36,UNDO_BYTES=6000000;
const editorUndoPolicy=createEditorUndoPolicy({steps:UNDO_STEPS,bytes:UNDO_BYTES});
let undoStack=[],undoAnchor=null,lastTyping='',lastTypedAt=0,historyReplaying=false;
function undoSnapshot(){return editorUndoPolicy.snapshot(db)}
function updateUndoButton(){
 const bt=document.getElementById('undo-btn');
 if(bt){
  bt.disabled=preview||undoStack.length===0;
  bt.setAttribute('aria-label','Annuler la dernière action');
 }
}
function resetUndoHistory(){
 undoStack=[];privateRedo=[];undoAnchor=undoSnapshot();lastTyping='';lastTypedAt=0;
 updateUndoButton();
}
function typingField(){
 const e=document.activeElement;
 if(!e)return '';
 if(e.isContentEditable||e.closest?.('[contenteditable="true"]'))
  return id+':'+(selectedBlockId||'')+':texte';
 if(e.matches?.('textarea,input[type="text"],input[type="search"],input[type="url"],input:not([type])'))
  return id+':'+(selectedBlockId||'')+':'+(e.getAttribute('aria-label')||e.placeholder||e.type);
 return '';
}
function rememberUndoChange(){
 const current=undoSnapshot();
 if(undoAnchor===null){undoAnchor=current;return}
 if(current===undoAnchor)return;
 if(privateEdit&&!historyReplaying)privateRedo=[];
 const result=editorUndoPolicy.record(undoStack,undoAnchor,current,
  typingField(),Date.now(),lastTyping,lastTypedAt);
 undoAnchor=result.anchor;lastTyping=result.lastTyping;lastTypedAt=result.lastTypedAt;
 updateUndoButton();
}
function undoLastEditorAction(){
 if(preview||!undoStack.length)return false;
 if(editorDragState)editorDragFinish(editorDragState,false);
 if(privateEdit)privateRedo.push(undoSnapshot());
 const prior=JSON.parse(undoStack.pop());
 // Remote publication is NEVER undone; preserve current visibility.
 db.pages=editorUndoPolicy.restorePages(prior.pages,db.pages);
 db.siteHomeId=prior.siteHomeId;
 if(prior.celebrationDates===null)delete db.celebrationDates;
 else db.celebrationDates=prior.celebrationDates;
 if(prior.celebrationTimes===null)delete db.celebrationTimes;
 else db.celebrationTimes=prior.celebrationTimes;
 if(!db.pages.some(p=>p.id===id))
  id=db.pages.find(p=>p.group==='celebration')?.id||db.pages[0]?.id||'home';
 selectedBlockId=null;blockEditSession=null;undoAnchor=undoSnapshot();lastTyping='';lastTypedAt=0;
 historyReplaying=true;mark();historyReplaying=false;render();updateUndoButton();
 status.textContent='↶ Action annulée — cliquez sur Enregistrer pour la conserver.';
 return true;
}
function redoPrivateEditorAction(){
 if(!privateEdit||preview||!privateRedo.length)return false;
 const next=JSON.parse(privateRedo.pop());undoStack.push(undoSnapshot());
 db.pages=editorUndoPolicy.restorePages(next.pages,db.pages);
 db.siteHomeId=next.siteHomeId;
 if(next.celebrationDates===null)delete db.celebrationDates;
 else db.celebrationDates=next.celebrationDates;
 if(next.celebrationTimes===null)delete db.celebrationTimes;
 else db.celebrationTimes=next.celebrationTimes;
 selectedBlockId=null;blockEditSession=null;undoAnchor=undoSnapshot();
 historyReplaying=true;mark();historyReplaying=false;render();
 return true;
}
function ensureUndoButton(){
 const actions=document.querySelector('.stage-editor .topbar .actions');
 if(!actions)return;
 let bt=document.getElementById('undo-btn');
 if(!bt){
  bt=n('button','btn editor-undo-button','↶');
  bt.id='undo-btn';bt.type='button';bt.title='Annuler (Ctrl+Z)';
  bt.onclick=()=>undoLastEditorAction();actions.prepend(bt);
 }
 updateUndoButton();
 if(privateEdit){
  let redo=document.getElementById('redo-btn');
  if(!redo){redo=n('button','btn editor-redo-button','↷');redo.id='redo-btn';redo.type='button';redo.title='Rétablir (Ctrl+Y)';redo.onclick=redoPrivateEditorAction;actions.prepend(redo);}
  redo.disabled=preview||!privateRedo.length;
 }else document.getElementById('redo-btn')?.remove();
}
document.addEventListener('keydown',event=>{
 if(tab==='members-spaces'||preview||!(event.ctrlKey||event.metaKey)||event.altKey)return;
 const key=String(event.key||'').toLowerCase();
 if(privateEdit&&(key==='y'||key==='z'&&event.shiftKey)){
  event.preventDefault();redoPrivateEditorAction();return;
 }
 if(event.shiftKey||key!=='z')return;
 const focus=document.activeElement;
 // Text fields keep their familiar native Ctrl+Z. Outside them, page
 // operations (move, add, delete, format) use our own history.
 if(focus&&(focus.isContentEditable||focus.closest?.('[contenteditable="true"]')||
  focus.matches?.('input,textarea')))return;
 if(undoStack.length){event.preventDefault();undoLastEditorAction()}
});
function syncSecondarySave(){
 const secondary=document.querySelector('.stage-editor .m022-save'),primary=el('save-btn');
 if(secondary&&primary){secondary.disabled=primary.disabled;secondary.textContent=primary.textContent;}
}
function saveCurrentContent(){if(IS_STAGE){save();void serverSave()}else save(true)}
function mark(){
 commitLocalizedView();
 if(IS_STAGE&&!privateEdit){serverLocalEditCounter++;db._serverPending=true;}
 dirty=true;rememberUndoChange();el('save-btn').textContent='Enregistrer •';
 syncSecondarySave();status.textContent='Modifications non enregistrées';
}
let saveFeedbackTimer=null;
function save(explicit=false){
 // Private M005 pages must NEVER enter localStorage or legacy editor R2.
 if(privateEdit){if(explicit)void savePrivatePage();return;}
 try{
  localStorage.setItem(KEY,JSON.stringify(db));saveShared();saveLocalizationLocal();dirty=false;
  const button=el('save-btn');
  button.textContent='Enregistrer';button.classList.remove('save-failed');
  status.textContent='✓ Enregistré dans ce navigateur.';
  syncSecondarySave();refreshBlockEditBaseline();
  if(explicit===true){
   button.textContent='✓ Enregistré';button.classList.add('save-confirmed');
   const toast=el('editor-save-toast');if(toast){toast.textContent='✓ Enregistré';toast.hidden=false}
   clearTimeout(saveFeedbackTimer);
   saveFeedbackTimer=setTimeout(()=>{
    button.classList.remove('save-confirmed');
    if(!dirty)button.textContent='Enregistrer';
    if(toast)toast.hidden=true;
   },2800);
  }
 }catch{
  const button=el('save-btn');button.textContent='Échec';button.classList.add('save-failed');
  status.textContent='Enregistrement impossible : vérifiez l’espace disponible.';
 }
}
function enter(t,p){if(!adminMembersEnabled&&['members-spaces','participants','languages-categories'].includes(t))return;if(privateEdit){if(t==='members-spaces')closePrivatePage();return;}if(['members-spaces','participants','languages-categories'].includes(t))preview=false;if(dirty){save();if(dirty)return}if(p)id=p;clearLocaleView();selectedBlockId=null;blockEditSession=null;tab=t;render();}
let blockEditSession=null;
function refreshBlockEditBaseline(){
 if(!blockEditSession)return;
 const p=db.pages.find(p=>String(p.id)===blockEditSession.pageId);
 const location=p&&editorElementLocation(p,blockEditSession.blockId);
 if(!location){blockEditSession=null;return}
 blockEditSession.before=clone(location.block);
 blockEditSession.snapshot=undoSnapshot();
 blockEditSession.dirty=dirty;
 blockEditSession.pending=!!db._serverPending;
 blockEditSession.undoLength=undoStack.length;
}
function selectBlock(box){
 if(preview)return;
 const blockId=String(box.dataset.id),p=page();
 if(!blockEditSession||blockEditSession.blockId!==blockId||
    blockEditSession.pageId!==String(p.id)){
  const location=editorElementLocation(p,blockId);
  blockEditSession=location?{
   blockId,pageId:String(p.id),before:clone(location.block),
   snapshot:undoSnapshot(),dirty,pending:!!db._serverPending,
   undoLength:undoStack.length
  }:null;
 }
 selectedBlockId=blockId;
 const canvas=box.closest('.canvas');
 if(canvas)canvas.querySelectorAll('.block').forEach(el=>el.classList.toggle('is-selected',el===box));
}
function cancelBlockEdit(box){
 if(serverSaving){status.textContent='Enregistrement en cours : réessayez ensuite.';return}
 const session=blockEditSession,p=page();
 const location=editorElementLocation(p,box.dataset.id);
 if(session&&session.pageId===String(p.id)&&session.blockId===String(box.dataset.id)&&location){
  if(JSON.stringify(location.block)!==JSON.stringify(session.before)){
   location.array[location.index]=clone(session.before);
   if(undoSnapshot()===session.snapshot){
    // Reverting just this block must not create a phantom unsaved edit.
    dirty=session.dirty;
    db._serverPending=!!db._serverPending&&session.pending;
    if(undoStack.length>=session.undoLength)undoStack.length=session.undoLength;
    undoAnchor=undoSnapshot();lastTyping='';lastTypedAt=0;
    updateUndoButton();
    el('save-btn').textContent=dirty||db._serverPending?'Enregistrer •':'Enregistrer';
   }else{
    // Other edits remain untouched and are still saved through the normal path.
    mark();
   }
  }
 }
 selectedBlockId=null;blockEditSession=null;
 render();
 status.textContent='Modification de ce bloc annulée — vous restez dans l’administration.';
}
// New labels are visual hints, not text the visitor would see or save.
const STARTER_TEXT={heading:'Nouveau titre',text:'Votre paragraphe',button:'Mon bouton',event:'Titre de l’événement'};
async function validateBlock(box,button){
 if(button.disabled)return;
 // Important for the precise-time input: blur commits a freshly typed HH:MM.
 const focused=document.activeElement;
 if(focused&&box.contains(focused)&&focused!==button&&typeof focused.blur==='function')focused.blur();
 const needsSave=dirty||!!db._serverPending;
 button.disabled=true;button.textContent='Validation…';
 try{
  if(IS_STAGE&&typeof serverSave==='function'){
   if(dirty)save();
   if(dirty)return; // local persistence failed
   if(needsSave){
    await serverSave();
    // The server may refuse a conflict or be unreachable. Keep the editor open.
    if(db._serverPending)return;
   }
  }else{
   save(true);
   if(dirty)return;
  }
  // Do not hide an element the user has switched away from during the request.
  if(!box.isConnected||selectedBlockId!==String(box.dataset.id))return;
  selectedBlockId=null;blockEditSession=null;
  button.blur();
  // A full rerender removes the previously focused editor and its toolbar.
  // It can be re-opened with a new tap on the heading or paragraph.
  if(typeof render==='function')render();
  else box.classList.remove('is-selected');
 }finally{
  button.disabled=false;button.textContent='✓ Valider';
 }
}
// Pointer drag-and-drop moves the *original* block object between existing
// containers. No text/photo/video is copied, serialized or rewritten in transit.
const editorDragModel=createEditorDragModel({createSection:editorBlockModel.createSection});
function editorElementLocation(p,blockId){return editorDragModel.locate(p,blockId)}
function moveEditorElement(p,blockId,sectionId='',columnIndex=0,anchorId=null,after=false){
 return editorDragModel.move(p,blockId,sectionId,columnIndex,anchorId,after);
}
function moveEditorIntoBlock(p,sourceId,targetId,after=true){
 return editorDragModel.intoBlock(p,sourceId,targetId,after,()=>uniqueBlockId());
}
let editorDragState=null;
function editorDropTarget(p,x,y){
 const hit=document.elementFromPoint(x,y);
 const canvas=hit?.closest('.canvas');
 if(!canvas)return null;
 const block=hit.closest('.block[data-id]');
 if(block){
  const loc=editorElementLocation(p,block.dataset.id);
  if(!loc)return null;
  const rect=block.getBoundingClientRect(),after=y>=rect.top+rect.height/2;
  // Before this change, a drop over a historical standalone title or image
  // only moved ABOVE or BELOW it. The user expects it to go INSIDE the block.
  // Hover its central region to group both items into one editable zone.
  const edge=Math.min(16,rect.height*.18);
  if(!loc.sectionId&&y>rect.top+edge&&y<rect.bottom-edge){
   return {mode:'into-block',anchorId:block.dataset.id,after,
    indicator:block,indicatorClass:'editor-drop-into'};
  }
  return {sectionId:loc.sectionId,columnIndex:loc.columnIndex,
   anchorId:block.dataset.id,after,indicator:block,
   indicatorClass:after?'editor-drop-after':'editor-drop-before'};
 }
 const column=hit.closest('.section-column[data-column-index]');
 if(column){
  const section=column.closest('.content-section[data-section-id]');
  if(!section)return null;
  const col=Number(column.dataset.columnIndex);
  if(!Number.isInteger(col)||col<0||col>1)return null;
  const children=[...column.children].filter(el=>el.matches('.block[data-id]'));
  const next=children.find(el=>y<el.getBoundingClientRect().top+el.getBoundingClientRect().height/2);
  return {sectionId:section.dataset.sectionId,columnIndex:col,
   anchorId:next?.dataset.id||null,after:false,
   indicator:next||column,indicatorClass:next?'editor-drop-before':'editor-drop-column'};
 }
 const insert=hit.closest('.section-insert[data-insert-index]');
 if(insert){
  const index=Number(insert.dataset.insertIndex);
  if(Number.isInteger(index)&&index>=0&&index<=p.blocks.length){
   const anchor=p.blocks[index];
   return {sectionId:'',columnIndex:0,anchorId:anchor?.id??null,
    after:false,indicator:insert,indicatorClass:'editor-drop-insert'};
  }
 }
 const section=hit.closest('.content-section[data-section-id]');
 if(section){
  // Dropping over a zone header, the empty center or its layout tools should
  // target that zone rather than merely placing the element beside the zone.
  const rect=section.getBoundingClientRect(),isTwo=section.dataset.layout==='columns';
  const col=isTwo&&x>=rect.left+rect.width/2?1:0;
  const cell=section.querySelector('.section-column[data-column-index="'+col+'"]')||section;
  return {sectionId:section.dataset.sectionId,columnIndex:col,anchorId:null,
   after:false,indicator:cell,indicatorClass:'editor-drop-column'};
 }
 // Blank space in the page canvas is also a valid destination.
 const next=[...canvas.children].filter(el=>el.matches('.block[data-id],.content-section[data-section-id]'))
  .find(el=>y<el.getBoundingClientRect().top+el.getBoundingClientRect().height/2);
 return {sectionId:'',columnIndex:0,
  anchorId:next?.dataset.id||next?.dataset.sectionId||null,after:false,
  indicator:next||canvas,indicatorClass:next?'editor-drop-before':'editor-drop-column'};
}
function editorDragClearTarget(state){
 if(state?.target?.indicator)state.target.indicator.classList.remove(state.target.indicatorClass);
 state.target=null;
}
function editorDragShowTarget(state,target){
 if(state.target?.indicator===target?.indicator&&state.target?.indicatorClass===target?.indicatorClass)return;
 editorDragClearTarget(state);
 if(target?.indicator){
  state.target=target;
  target.indicator.classList.add(target.indicatorClass);
 }
}
function editorDragActivate(state){
 if(editorDragState!==state||state.active)return;
 state.active=true;
 if(state.timer)clearTimeout(state.timer);
const original=state.box;
 if(state.isTouch){
  // Mobile: a tap edits, but a long press turns into a drag, never both.
  // Suppress the synthetic click after a long press.
  original._suppressClickUntil=Date.now()+850;
  const active=document.activeElement;
  if(active&&original.contains(active)&&active.isContentEditable)active.blur();
  if(selectedBlockId===state.sourceId){
   selectedBlockId=null;blockEditSession=null;
   original.classList.remove('is-selected');
  }
 }
 if(document.getSelection)document.getSelection()?.removeAllRanges();
 original.classList.add('editor-drag-source');
 const label=original.querySelector('.ed,.editor-event-display,.picture img');
 const summary=String(label?.innerText||label?.alt||original.dataset.kind||'Élément')
  .replace(/\s+/g,' ').trim().slice(0,65);
 const ghost=document.createElement('div');ghost.className='editor-drag-ghost';
 ghost.textContent='⠿ '+(summary||'Élément');ghost.setAttribute('aria-hidden','true');
 document.body.append(ghost);state.ghost=ghost;
 document.body.classList.add('editor-reordering');
 editorDragUpdate(state,state.startX,state.startY);
}
function editorDragUpdate(state,x,y){
 if(!state.active)return;
 state.lastX=x;state.lastY=y;
 if(state.ghost)state.ghost.style.transform='translate('+Math.min(x+12,innerWidth-200)+'px,'+
   Math.min(y+15,innerHeight-62)+'px)';
 editorDragShowTarget(state,editorDropTarget(state.page,x,y));
 const margin=65;
 if(y<margin)window.scrollBy(0,-20);
 else if(y>innerHeight-margin)window.scrollBy(0,20);
}
function editorDragFinish(state,shouldMove=false){
 if(!state||editorDragState!==state)return false;
 editorDragState=null;
 if(state.timer)clearTimeout(state.timer);
 const destination=state.target;
 editorDragClearTarget(state);
 state.box?.classList.remove('editor-drag-source');
 state.ghost?.remove();
 document.body.classList.remove('editor-reordering');
 if(state.onMove)document.removeEventListener('pointermove',state.onMove);
 if(state.onUp)document.removeEventListener('pointerup',state.onUp);
 if(state.onCancel)document.removeEventListener('pointercancel',state.onCancel);
 try{
  if(state.handle?.hasPointerCapture?.(state.pointerId))
   state.handle.releasePointerCapture(state.pointerId);
 }catch{}
 if(!shouldMove||!state.active||!destination||preview)return false;
 const changed=destination.mode==='into-block'?
  moveEditorIntoBlock(state.page,state.sourceId,destination.anchorId,destination.after):
  moveEditorElement(state.page,state.sourceId,destination.sectionId,
   destination.columnIndex,destination.anchorId,destination.after);
 if(changed){
  selectedBlockId=null;blockEditSession=null;
  mark();render();
  status.textContent='Élément déplacé dans le brouillon — cliquez sur Enregistrer pour le conserver.';
 }
 return changed;
}
function startEditorPointerDrag(e,box,x,p,handle){
 if(!editorDragModel.pointerAllowed(e,preview))return;
 e.stopPropagation();
 if(editorDragState)editorDragFinish(editorDragState,false);
 const state={page:p,box,handle,sourceId:String(x.id),pointerId:e.pointerId,
  isTouch:e.pointerType==='touch'||e.pointerType==='pen',
  startX:e.clientX,startY:e.clientY,lastX:e.clientX,lastY:e.clientY,
  active:false,target:null,ghost:null,timer:null};
 editorDragState=state;
 try{handle.setPointerCapture?.(e.pointerId)}catch{}
 state.onMove=ev=>{
  if(editorDragState!==state||ev.pointerId!==state.pointerId)return;
  if(!state.active){
   const intent=editorDragModel.pointerIntent(state,ev);
   if(intent==='cancel'){editorDragFinish(state,false);return}
   if(intent==='wait')return;
   editorDragActivate(state);
  }
  if(ev.cancelable)ev.preventDefault();
  editorDragUpdate(state,ev.clientX,ev.clientY);
 };
 state.onUp=ev=>{
  if(ev.pointerId!==state.pointerId)return;
  if(state.active)editorDragUpdate(state,ev.clientX,ev.clientY);
  editorDragFinish(state,true);
 };
 state.onCancel=ev=>{if(ev.pointerId===state.pointerId)editorDragFinish(state,false)};
 document.addEventListener('pointermove',state.onMove,{passive:false});
 document.addEventListener('pointerup',state.onUp);
 document.addEventListener('pointercancel',state.onCancel);
 if(state.isTouch)state.timer=setTimeout(()=>{
  if(editorDragState===state)editorDragActivate(state);
 },430);
}
function editorMoveHandle(box,x,p){
 const handle=n('button','editor-move-handle','⠿');
 handle.type='button';handle.title='Glisser pour déplacer cet élément';
 handle.setAttribute('aria-label','Déplacer : glisser cet élément vers un autre bloc ou une autre colonne');
 handle.setAttribute('aria-grabbed','false');
 handle.draggable=false;handle.ondragstart=e=>e.preventDefault();
 handle.oncontextmenu=e=>e.preventDefault();
 handle.onpointerdown=e=>startEditorPointerDrag(e,box,x,p,handle);
 handle.onkeydown=e=>{if(e.key==='Escape'&&editorDragState){
  editorDragFinish(editorDragState,false);e.preventDefault()
 }};
 return handle;
}
function enableTouchLongPressDragging(box,x,p){
 // On devices without hover the whole unselected element is the drag target.
 // Keep ordinary taps and editing controls intact.
 box.addEventListener('pointerdown',e=>{
  if(preview||!['touch','pen'].includes(e.pointerType)||
     box.classList.contains('is-selected'))return;
  if(e.target.closest('.editor-move-handle,.tools,button,input,select,textarea,a,.existing-block-add,.formatbar,.custom-divider-settings,.block-validate-actions,.link-line,.block-edit-actions'))return;
  startEditorPointerDrag(e,box,x,p,box);
 });
 box.addEventListener('touchmove',e=>{
  // A held element can move without triggering page scrolling; ordinary scroll stays native.
  if(editorDragState?.box===box&&editorDragState.active&&e.cancelable)e.preventDefault();
 },{passive:false});
 box.addEventListener('contextmenu',e=>{
  if(editorDragState?.box===box&&editorDragState.isTouch)e.preventDefault();
 });
}
function visibilityEyeIcon(willHide){
 // Actual SVG eye (with an optional slash), never a device-dependent glyph.
 const ns='http://www.w3.org/2000/svg';
 const svg=document.createElementNS(ns,'svg');
 svg.setAttribute('class','visibility-eye-icon');
 svg.setAttribute('viewBox','0 0 24 24');
 svg.setAttribute('fill','none');
 svg.setAttribute('stroke','currentColor');
 svg.setAttribute('stroke-width','1.8');
 svg.setAttribute('stroke-linecap','round');
 svg.setAttribute('stroke-linejoin','round');
 svg.setAttribute('aria-hidden','true');
 const eye=document.createElementNS(ns,'path');
 eye.setAttribute('d','M2 12c2.4-4 5.8-6 10-6s7.6 2 10 6c-2.4 4-5.8 6-10 6S4.4 16 2 12Z');
 const iris=document.createElementNS(ns,'circle');
 iris.setAttribute('cx','12');iris.setAttribute('cy','12');iris.setAttribute('r','3');
 svg.append(eye,iris);
 if(willHide){
  const slash=document.createElementNS(ns,'path');
  slash.setAttribute('d','M3 21 21 3');
  slash.setAttribute('stroke-width','2.5');
  svg.append(slash);
 }
 return svg;
}
async function editBlockAudience(block){
 if(!adminMembersEnabled||!memberPanel)return;
 const types=(await memberPanel.categories()).filter(t=>!t.disabled);
 const dialog=n('dialog','editor-audience-dialog'),form=n('form');form.method='dialog';dialog.setAttribute('aria-label','Visibilité du bloc');
 form.append(n('h3','','Visibilité du bloc'));
 const checks=n('fieldset'),inputs=[];checks.append(n('legend','','Catégories autorisées'));
 const selected=new Set(block.accessPolicy?.mode==='SELECTED_TYPES'?block.accessPolicy.typeIds||[]:[]);
 for(const type of types){const check=n('input');check.type='checkbox';check.checked=selected.has(type.id);const label=n('label','',type.name);label.style.display='flex';label.style.alignItems='center';label.style.gap='8px';label.prepend(check);checks.append(label);inputs.push([type.id,check,type.name]);selected.delete(type.id)}
 for(const id of selected){const check=n('input');check.type='checkbox';check.checked=true;const label=n('label','','Catégorie indisponible ('+id+')');label.prepend(check);checks.append(label);inputs.push([id,check,'Catégorie indisponible'])}
 const summary=n('p');summary.setAttribute('aria-live','polite');const refresh=()=>{const names=inputs.filter(([,c])=>c.checked).map(([,c,name])=>name);summary.textContent=names.length?'Réservé aux inscrits : '+names.join(' ou '):'Visible par tout le monde'};for(const [,check] of inputs)check.onchange=refresh;refresh();
 const save=n('button','','Enregistrer'),cancel=n('button','','Annuler');save.type='submit';cancel.type='button';cancel.onclick=()=>dialog.close();
 const actions=n('div','editor-audience-actions');actions.append(cancel,save);form.append(checks,summary,actions);dialog.append(form);document.body.append(dialog);dialog.onclose=()=>dialog.remove();
 form.onsubmit=event=>{event.preventDefault();const ids=inputs.filter(([,c])=>c.checked).map(([id])=>id);block.accessPolicy=ids.length?{mode:'SELECTED_TYPES',typeIds:ids}:{mode:'PUBLIC'};dialog.close();mark();render()};dialog.showModal();
}
function block(x,p,items=p.blocks,section=null){
 const box=n('div','block');box.style.textAlign=ALIGNMENTS.includes(x.align)?x.align:'left';box.dataset.id=x.id;box.dataset.kind=x.kind;
 if(x.hideOnSite){
  box.classList.add('hidden-on-public');
  if(!preview)box.append(n('small','hidden-public-note','Invisible aux visiteurs'));
 }
 if(x.kind!=='event'&&x.atTime&&validTime(x.atTime))box.append(n('time','block-insert-time',x.atTime));
 if(!preview){
  // Desktop mouse hover shows the grip; mobile long press starts the same drag.
  // Editing controls and media are unchanged until an actual drop.
  box.append(editorMoveHandle(box,x,p));
  enableTouchLongPressDragging(box,x,p);
  const tools=n('div','tools'),i=items.indexOf(x);
  const buttons=[
   ['↑','Monter',()=>{if(i>0){items.splice(i,1);items.splice(i-1,0,x);mark();render()}}],
   ['↓','Descendre',()=>{if(i<items.length-1){items.splice(i,1);items.splice(i+1,0,x);mark();render()}}],
   ['⧉','Dupliquer',()=>duplicateBlock(x,p,items)],
   ['✕','Supprimer',async ()=>{if((await siteConfirm(x.kind==='image'?'Retirer cette image de la page ? Elle restera dans la bibliothèque de fichiers.':'Supprimer cet élément ?'))){items.splice(items.indexOf(x),1);mark();render()}}]
  ];
  buttons.splice(2,0,[null,
   x.hideOnSite===true?'Afficher cet élément aux visiteurs':'Masquer cet élément aux visiteurs',
   ()=>{
    x.hideOnSite=x.hideOnSite!==true;
    mark();render();
   }]);
  if(section&&section.layout==='columns'){
   const other=section.columns[0]===items?1:0;
   buttons.splice(2,0,[other===0?'←':'→','Déplacer '+(other===0?'à gauche':'à droite'),()=>{
    items.splice(items.indexOf(x),1);section.columns[other].push(x);mark();render();
   }]);
  }
  for(const [txt,title,fn] of buttons){
   const bt=n('button',title==='Supprimer'?'danger':'',txt===null?'':txt);
   if(txt===null)bt.append(visibilityEyeIcon(x.hideOnSite!==true));
   bt.type='button';bt.title=title;bt.setAttribute('aria-label',title);bt.onclick=fn;tools.append(bt);
  }
  if(adminMembersEnabled){const access=n('button','','🔒');access.type='button';access.title='Visibilité par catégorie';access.onclick=()=>void editBlockAudience(x);tools.append(access)}
  box._tools=tools;
 }
 if(['heading','text','button','event'].includes(x.kind)){
  const href=x.kind==='button'?buttonHref(x):'';
  if(x.kind==='button'&&preview&&href){
   const a=n('a','link-block',x.text||(x.download?'Télécharger le document':'Ouvrir'));
   a.href=href;a.target='_blank';a.rel='noopener noreferrer';
   if(x.download===true){a.classList.add('download-button');a.setAttribute('download',String(x.downloadName||''))}
   box.append(a)
  }
  else{
   const z=n('div','ed '+(x.kind==='heading'||x.kind==='event'?'heading':x.kind==='text'?'text':'link-block'));
   if(x.kind!=='button'&&typeof x.rich==='string'&&x.rich){z.innerHTML=htmlSafe(x.rich);restoreInlineColours(z)}else z.textContent=x.text||'';
   z.contentEditable=String(!preview);z.dataset.placeholder=STARTER_TEXT[x.kind]||'Touchez pour écrire…';z.setAttribute('role','textbox');
   if(x.kind!=='button'){
    // A single main heading per page; later headings are readable subheadings.
    const isPrimary=x.kind==='heading'&&pageMainTitle(p)===x;
    if(x.kind==='heading'||x.kind==='event')z.classList.add(isPrimary?'heading-primary':'heading-secondary');
    z.style.fontSize=displayedHeadingSize(x,p)+'px';
    if(x.bold)z.style.fontWeight='700';
    if(x.italic)z.style.fontStyle='italic';
    if(validColor(x.color))z.style.color=x.color;
   }
   z.onfocus=()=>{
    selectBlock(box);
    // Older drafts contain real starter labels. One tap selects the whole
    // label so the next keystroke replaces it, including on Android.
    if(!preview&&!x.rich&&x.text===STARTER_TEXT[x.kind])
     requestAnimationFrame(()=>{
      if(!z.isConnected||document.activeElement!==z||z.innerText!==STARTER_TEXT[x.kind])return;
      const range=document.createRange(),selection=window.getSelection();
      if(!selection)return;
      range.selectNodeContents(z);selection.removeAllRanges();selection.addRange(range);
     });
   };
   z.addEventListener('pointerdown',()=>{if(rememberedSelection?.host===z)rememberedSelection=null});
   z.addEventListener('keydown',()=>{if(rememberedSelection?.host===z)rememberedSelection=null});
   z.oninput=()=>{rememberedSelection=null;saveRich(x,z)};
   z.onpaste=e=>{
    const html=e.clipboardData?.getData('text/html')||'';
    if(!html)return;
    e.preventDefault();
    const safe=htmlSafe(html);
    if(safe)document.execCommand('insertHTML',false,safe);
    else document.execCommand('insertText',false,e.clipboardData.getData('text/plain'));
   };
   if(x.kind==='event'){
    const line=n('div','editor-event-display');
    if(validTime(x.atTime))line.append(n('time','editor-event-hour',x.atTime+' — '));
    line.append(z);box.append(line);
   }else box.append(z);
   if(x.kind!=='button'&&!preview)editorFormatToolbar(x,z,box);
   if(x.kind==='event'&&!preview){
    const timeRow=timeChooser(x.atTime,'Heure de l’événement',hour=>{
     x.atTime=hour;mark();
     // Do not recreate a focused contenteditable while its blur event fires.
     const line=box.querySelector('.editor-event-display');
     let marker=line?.querySelector('time.editor-event-hour');
     if(!hour){if(marker)marker.remove()}
     else if(marker)marker.textContent=hour+' — ';
     else if(line){marker=n('time','editor-event-hour',hour+' — ');line.prepend(marker)}
    });
    timeRow.classList.add('event-time');box.append(timeRow);
   }
  }
  if(x.kind==='button'&&!preview){
   const row=n('div','link-line'),inp=n('input','link-input');inp.type='url';inp.value=x.assetId?'':x.href||'';
   inp.placeholder='Coller le lien du PDF ou du document (https:// ou /media/…)';
   inp.setAttribute('aria-label','Adresse du bouton ou du document à télécharger');
   inp.onchange=()=>{
    const v=inp.value.trim();
    if(v&&!validHref(v)){
     siteNotice('Adresse incorrecte : utilisez https:// ou un chemin commençant par /');
     inp.value=x.href||'';return;
    }
    if(v!==x.href)delete x.downloadName;
    x.href=v;delete x.assetId;x.displayAsButton=true;delete x.cover;delete x.coverAssetId;
    mark();render();
   };
   row.append(inp);
   const pick=b(x.download===true?'📎 Choisir un fichier dans la médiathèque':'📎 Choisir un fichier',
    ()=>chooseFile(x),'sm');
   pick.dataset.action='choose-asset';row.append(pick);
   if(x.assetId)row.append(n('small','file-chosen','Fichier : '+(fileRecords.get(x.assetId)?.name||'introuvable')));
   box.append(row);
   const downloadOption=n('label','download-button-option');
   const checkbox=n('input');checkbox.type='checkbox';checkbox.checked=x.download===true;
   checkbox.setAttribute('aria-label','Télécharger ce document plutôt que simplement ouvrir le lien');
   checkbox.onchange=()=>{
    x.download=checkbox.checked;
    if(!checkbox.checked){delete x.downloadName;if(/^Télécharger (?:le document|:)/i.test(x.text||''))x.text='Ouvrir le document'}
    else if(!x.text||/^(Mon bouton|Ouvrir le document|Ouvrir :)/i.test(x.text))x.text='Télécharger le document';
    x.displayAsButton=true;mark();render();
   };
   downloadOption.append(checkbox,n('span','','Bouton de téléchargement (PDF, images, audios et documents)'));
   box.append(downloadOption);
   if(x.download===true)box.append(n('small','hint',
    'Choisissez un PDF, une image, un audio ou un document dans la médiathèque, ou collez son adresse. Les fichiers du site seront téléchargés ; les liens extérieurs dépendent de leur hébergeur.'));
   const actions=n('div','block-edit-actions');
   if(videoInfo(x.href)||/\.(?:mp4|webm|ogg)(?:[?#]|$)/i.test(String(x.href||''))){
    actions.append(b('Afficher comme vidéo avec titre',()=>{
     x.kind='video';delete x.displayAsButton;delete x.assetId;mark();render();
    },'sm'));
   }
   if(actions.childElementCount)box.append(actions);
   if(x.displayAsButton!==true&&validHref(x.href)&&/^https:\/\//.test(x.href)){
    const previewLink=n('div','editor-link-preview');
    const vi=videoInfo(x.href),cover=(x.coverAssetId?assetUrls.get(x.coverAssetId):x.cover)||vi?.thumbnail;
    if(cover){const img=n('img');img.src=cover;img.alt='Miniature';previewLink.append(img)}
    else previewLink.append(websiteThumb(x.href,x.text));
    box.append(previewLink);
   }
  }
 }
 if(x.kind==='audio'){
  const wrap=n('div','audio-block');
  const key=x.remoteKey;
  const src=key&&/^editor-trials\/audio\/[0-9a-f-]{36}\.mp3$/.test(key)
    ?'/api/editor-trial-audio?action=stream&key='+encodeURIComponent(key)
    :/^\/media\/(?!.*\.\.)[^?#]+\.mp3$/i.test(String(x.src||''))?x.src:'';
  if(src){
   const audio=n('audio','audio-player');audio.controls=true;audio.preload='none';audio.src=src;
   wrap.append(audio);box.append(wrap);
  }
  if(!preview){
   const title=n('label','audio-title-field','Titre de l’audio');
   const input=n('input');input.type='text';input.maxLength=180;
   input.value=String(x.text||'').replace(/^MP3 à choisir$/,'');
   input.setAttribute('aria-label','Titre du lecteur audio');
   input.onchange=()=>{x.text=input.value.trim().slice(0,180);mark()};
   title.append(input);box.append(title);
   const actions=n('div','block-edit-actions');
   actions.append(b('Choisir un MP3',e=>{
    e.stopPropagation();chooseFile(x);
   },'sm'));
   box.append(actions);
  }
 }
 if(x.kind==='video'){
  const href=validHref(x.href)?x.href:'',v=videoInfo(href),cover=(x.coverAssetId?(assetUrls.get(x.coverAssetId)||''):x.cover)||v?.thumbnail||'';
  const visual=n('div','editor-video-preview');
  const videoSize=Number.isInteger(x.widthPct)&&x.widthPct>=20&&x.widthPct<=100?x.widthPct:100;
  if(visual.style){visual.style.width=videoSize+'%';visual.style.maxWidth='100%';visual.style.marginInline='auto'}

  if(cover){const img=n('img');img.src=cover;img.alt=x.text||'Vidéo';img.loading='lazy';visual.append(img)}
  else if(href)visual.append(websiteThumb(href,x.text||'Lien vidéo'));
  else visual.append(n('span','','▶ Vidéo'));
  box.append(visual);
  // A video title is a plain caption below the thumbnail, never a link button.
  const videoCaption=n('div','editor-video-title',x.text||'');
  videoCaption.hidden=!String(x.text||'').trim();box.append(videoCaption);
  if(!preview){
   const row=n('div','link-line'),inp=n('input','link-input');inp.type='url';
   inp.value=x.href||'';inp.placeholder='Lien YouTube, Vimeo, site ou vidéo';
   inp.setAttribute('aria-label','Lien de la vidéo');
   inp.oninput=()=>{
    const entered=inp.value.trim();
    if(entered&&!validHref(entered))return;
    x.href=entered;mark();
    const v=videoInfo(entered),source=(x.coverAssetId?assetUrls.get(x.coverAssetId):x.cover)||v?.thumbnail;
    visual.replaceChildren();
    if(source){const img=n('img');img.src=source;img.alt=x.text||'Vidéo';img.loading='lazy';visual.append(img)}
    else if(entered)visual.append(websiteThumb(entered,x.text||'Lien vidéo'));
    else visual.append(n('span','','▶ Vidéo'));
   };
   inp.onchange=()=>{if(inp.value&&!validHref(inp.value)){siteNotice('Lien invalide');inp.value=x.href||''}};
   row.append(inp,b('📎 Choisir une vidéo du site',()=>chooseFile(x),'sm'));
   box.append(row);
   const title=n('input','link-input');title.value=x.text||'';title.placeholder='Titre de la vidéo';
   title.setAttribute('aria-label','Titre de la vidéo');
   title.oninput=()=>{x.text=title.value;videoCaption.textContent=x.text;
    videoCaption.hidden=!String(x.text||'').trim();mark()};
   box.append(title);
   const sizeRow=n('label','video-size-control','Taille de la vidéo');
   const sizeInput=n('input','video-size-slider');sizeInput.type='range';sizeInput.min='20';sizeInput.max='100';sizeInput.step='5';sizeInput.value=String(videoSize);
   const sizeValue=n('output','video-size-value',videoSize+' %');
   sizeInput.setAttribute('aria-label','Taille de la vidéo en pourcentage');
   sizeInput.oninput=()=>{const width=Number(sizeInput.value);x.widthPct=width;if(visual.style)visual.style.width=width+'%';sizeValue.textContent=width+' %';mark()};
   sizeRow.append(sizeInput,sizeValue);box.append(sizeRow);
   const actions=n('div','block-edit-actions');
   actions.append(b('Miniature',()=>showImagePicker(x,true),'sm'));box.append(actions);
  }
 }
if(x.kind==='divider'){
  const color=validColor(x.color)?x.color:'#858c94';
  const thickness=Number.isInteger(x.thickness)&&x.thickness>=1&&x.thickness<=8?x.thickness:1;
  const lineWidth=Number.isInteger(x.widthPct)&&x.widthPct>=20&&x.widthPct<=100?x.widthPct:60;
  const previewLine=n('div','custom-divider-line');
  previewLine.style.backgroundColor=color;
  previewLine.style.height=thickness+'px';previewLine.style.width=lineWidth+'%';
  previewLine.setAttribute('role','separator');previewLine.setAttribute('aria-label','Trait de séparation');
  const holder=n('div','custom-divider-preview');holder.append(previewLine);box.append(holder);
  if(!preview){
   const settings=n('div','custom-divider-settings');
   const colorInput=n('input');colorInput.type='color';colorInput.value=color;
   colorInput.setAttribute('aria-label','Couleur du trait de séparation');
   colorInput.oninput=()=>{
    x.color=colorInput.value;previewLine.style.backgroundColor=x.color;mark();
   };
   const thicknessInput=n('select');thicknessInput.setAttribute('aria-label','Épaisseur du trait de séparation');
   for(let i=1;i<=8;i++){
    const option=n('option','',i+' px');option.value=String(i);option.selected=i===thickness;
    thicknessInput.append(option);
   }
   thicknessInput.onchange=()=>{
    x.thickness=Number(thicknessInput.value);previewLine.style.height=x.thickness+'px';mark();
   };
   const lengthInput=n('input');lengthInput.type='range';lengthInput.min='20';lengthInput.max='100';
   lengthInput.step='5';lengthInput.value=String(lineWidth);
   lengthInput.setAttribute('aria-label','Longueur du trait de séparation en pourcentage');
   const lengthText=n('span','divider-length-label',lineWidth+' %');
   lengthInput.oninput=()=>{
    x.widthPct=Number(lengthInput.value);
    previewLine.style.width=x.widthPct+'%';lengthText.textContent=x.widthPct+' %';mark();
   };
   const label=(caption,input)=>{
    const field=n('label','custom-divider-field',caption);field.append(input);return field;
   };
   settings.append(label('Couleur',colorInput),label('Épaisseur',thicknessInput),
    label('Longueur',lengthInput),lengthText);
   box.append(settings);
  }
}
if(x.kind==='image'){
  const pic=n('div','picture');
  // A stale browser-local ID MUST NOT shadow an existing hosted photo URL.
  // This was one reason a photo could appear live but look blank in the editor.
  const localUrl=x.assetId?(assetUrls.get(x.assetId)||''):'';
  const hostedUrl=typeof x.src==='string'&&validHref(x.src)?x.src:'';
  const src=localUrl||hostedUrl;
  const imageSize=Number.isInteger(x.widthPct)&&x.widthPct>=20&&x.widthPct<=100?x.widthPct:100;
  pic.style.width=imageSize+'%';pic.style.maxWidth='100%';
  pic.style.minHeight='0';pic.style.background='none';pic.style.marginInline='auto';
  if(src){
   const img=n('img');img.src=src;img.alt=x.text||'Image';img.loading='eager';
   img.style.width='100%';img.style.height='auto';img.style.maxHeight='none';img.style.objectFit='contain';
   img.onerror=()=>{
    // Retry the durable server image when a device-only blob is stale.
    if(localUrl&&hostedUrl&&img.src!==new URL(hostedUrl,location.href).href){
     img.src=hostedUrl;return;
    }
    pic.classList.add('image-load-error');
    img.hidden=true;
    if(pic.querySelector('.image-load-note'))return;
    const info=n('div','image-load-note');
    info.append(n('strong','','L’image n’a pas pu se charger dans l’administration.'));
    info.append(n('p','','Vous pouvez la réutiliser depuis la version du site ou choisir une autre image.'));
    info.append(b('Reprendre l’image du site',e=>{
     e.stopPropagation();void restorePageImageFromPublished(p,x);
    },'sm'));
    pic.append(info);
   };
   pic.append(img);
  }else{
   pic.append(n('span','','＋ Image'));
   if(!preview&&x.assetId){
    const restore=b('Reprendre l’image du site',e=>{
     e.stopPropagation();void restorePageImageFromPublished(p,x);
    },'sm');restore.className+=' image-restore';pic.append(restore);
   }
  }
  box.append(pic);
  if(!preview){
   pic.classList.add('image-choose');
   pic.title=src?'Ajuster la taille de l’image':'Choisir une image';
   pic.setAttribute('role','button');pic.tabIndex=0;
   pic.setAttribute('aria-label',src?'Sélectionner l’image pour régler sa taille':'Choisir une image');
   const activate=e=>{e.stopPropagation();if(src)selectBlock(box);else showImagePicker(x)};
   pic.onclick=activate;
   pic.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();activate(e)}};
   if(src){
    const sizing=n('div','image-size-control'),label=n('label','image-size-label','Taille de l’image');
    const input=n('input','image-size-slider'),value=n('output','image-size-value',imageSize+' %');
    input.type='range';input.min='20';input.max='100';input.step='5';input.value=String(imageSize);
    input.id='image-size-'+String(x.id).replace(/[^a-z0-9-]/gi,'-');
    input.setAttribute('aria-label','Taille de l’image en pourcentage');
    label.htmlFor=input.id;value.htmlFor=input.id;
    const resize=()=>{
     const size=Number(input.value);
     if(!Number.isFinite(size)||size<20||size>100)return;
     x.widthPct=Math.round(size);pic.style.width=size+'%';value.textContent=size+' %';
     mark();
     status.textContent='Taille réglée à '+size+' % dans le brouillon. Pour voir le changement sur le site public, utilisez « Publier cette taille ».';
    };
    input.oninput=resize;input.onchange=resize;
    sizing.append(label,input,value);
    // Full-width is an explicit, reusable image setting on EVERY page.
    // The normal 20–100% slider is still available independently.
    const fullLabel=n('label','m036-full-bleed-field');
    const full=n('input');full.type='checkbox';full.checked=x.fullBleed===true;
    full.setAttribute('aria-label','Image sur toute la largeur de la page');
    full.onchange=()=>{
     x.fullBleed=full.checked;
     if(x.fullBleed){x.widthPct=100;input.value='100';value.textContent='100 %';pic.style.width='100%'}
     mark();
     status.textContent=full.checked?
      '✓ L’image prendra toute la largeur de la page, sans marge, après publication.':
      '✓ Largeur ordinaire rétablie pour cette image après publication.';
    };
    fullLabel.append(full,n('span','','Prendre toute la largeur de la page (sans marge)'));
    sizing.append(fullLabel);
    // Publishing remains a separate explicit action; the Validate button
    // continues to save privately without altering the visitor site.
    if(IS_STAGE){
     const publish=b('Publier cette taille',async e=>{
      e.stopPropagation();publish.disabled=true;
      const success=await serverPublish({kind:'page',pageId:p.id,visibility:'published'});
      publish.disabled=false;
      if(success){
       selectedBlockId=null;render();
       status.textContent='✓ Taille publiée : la page visible par les visiteurs est mise à jour.';
      }
     },'sm image-publish-size');
     publish.setAttribute('aria-label','Publier cette nouvelle taille sur le site des visiteurs');
     publish.title='Enregistrer la taille et mettre à jour la page publique';
     sizing.append(publish);
    }
    box.append(sizing);
   }
   const actions=n('div','block-edit-actions image-direct-actions');
   const upload=b('Télécharger une image',e=>{e.stopPropagation();startImageUpload(x)},'sm');
   upload.dataset.action='upload-image';actions.append(upload);
   const pick=b('Images du site',e=>{e.stopPropagation();showImagePicker(x)},'sm');
   pick.dataset.action='choose-asset';actions.append(pick);
   if(src){
    const remove=b('Supprimer l’image',e=>{e.stopPropagation();removeImageFromBlock(x)},'block-remove-image');
    remove.dataset.action='remove-image';actions.append(remove);
   }
   box.append(actions);
  }
 }
 if(box._tools)box.append(box._tools);
 if(!preview){
  const row=n('div','block-validate-actions');
  row.setAttribute('role','group');row.setAttribute('aria-label','Terminer la modification');
  // Image removal is shown directly under the picture, not in the Validate dock.
  const validate=b('✓ Valider',e=>{e.stopPropagation();void validateBlock(box,validate)},'block-validate-button');
  validate.setAttribute('aria-label','Valider cet élément et enregistrer le brouillon');
  const cancel=b('Annuler',e=>{e.stopPropagation();cancelBlockEdit(box)},'block-cancel-button');
  cancel.setAttribute('aria-label','Annuler les modifications de cet élément sans quitter l’administration');
  row.append(cancel,validate);box.append(row);
 }
 // Older single-element blocks get the green plus without losing any data.
 // The actual section conversion only occurs after choosing a new item.
 if(!preview&&!section&&items===p.blocks&&p.blocks.includes(x))
   box.append(existingBlockAddControls(x,p,box));
 if(!preview){
   box.onclick=e=>{
    if(Date.now()<(box._suppressClickUntil||0)){e.preventDefault();e.stopPropagation();return}
    selectBlock(box);
   };
   if(selectedBlockId===String(x.id))box.classList.add('is-selected');
 }
 return box;
}
function videoInfo(href){
 try{
  const u=new URL(String(href||'')),host=u.hostname.toLowerCase();
  let id='';
  if(['youtu.be','www.youtu.be'].includes(host))id=u.pathname.split('/')[1];
  else if(['youtube.com','www.youtube.com','m.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com'].includes(host))
   id=u.searchParams.get('v')||(u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})/)||[])[1];
  if(/^[\w-]{11}$/.test(id||''))return {provider:'youtube',id,thumbnail:'https://i.ytimg.com/vi/'+id+'/hqdefault.jpg',embed:'https://www.youtube-nocookie.com/embed/'+id};
  if(['vimeo.com','www.vimeo.com','player.vimeo.com'].includes(host)){
   const m=u.pathname.match(/(?:\/video)?\/(\d{6,12})(?:\/|$)/);
   if(m)return {provider:'vimeo',id:m[1],thumbnail:'https://vumbnail.com/'+m[1]+'.jpg',embed:'https://player.vimeo.com/video/'+m[1]};
  }
 }catch{}
 return null;
}
function websiteThumb(href,title){
 const card=n('div','site-thumbnail');
 try{
  const url=new URL(href);
  const favicon=n('img','site-preview-icon');favicon.src=url.origin+'/favicon.ico';favicon.alt='';
  favicon.onerror=()=>favicon.remove();card.append(favicon);
  card.append(n('span','site-preview-domain',url.hostname));
 }catch{}
 card.append(n('strong','site-preview-title',title||'Site'));return card;
}
function startImageUpload(x,cover=false){
 target=x;imageCoverTarget=cover;
 const picker=el('image-input');
 if(picker)picker.click();
}
// A draft may still hold a local device-only assetId while the original
// public photo already has a stable /media/ URL. Do not silently overwrite the
// draft: offer an explicit restoration button using the published/archived page.
const mediaBlocks=blocks=>{
 const output=[];
 for(const item of blocks||[]){
  if(item?.kind==='section'){for(const column of item.columns||[])output.push(...mediaBlocks(column))}
  else if(item)output.push(item);
 }
 return output;
};
function findImageByHeading(page,image,source){
 if(!page||!source)return '';
 const current=mediaBlocks(page.blocks),target=mediaBlocks(source.blocks);
 const pos=current.indexOf(image);
 const before=pos<0?current:current.slice(0,pos);
 const heading=before.slice().reverse().find(b=>b.kind==='heading')?.text;
 if(heading){
  const at=target.findIndex(b=>b.kind==='heading'&&String(b.text||'').trim()===String(heading).trim());
  if(at>=0){
   const next=target.slice(at+1).findIndex(b=>b.kind==='heading');
   const group=target.slice(at+1,next>=0?at+1+next:undefined);
   const found=group.find(b=>b.kind==='image'&&validHref(b.src));
   if(found)return found.src;
  }
 }
 const same=target.find(b=>String(b.id)===String(image.id)&&b.kind==='image'&&validHref(b.src));
 return same?.src||'';
}
async function restorePageImageFromPublished(page,image){
 let url='';
 for(const candidate of window.__PREPARATION_SEED__?.pages||[]){
  if(candidate.id===page.id){url=findImageByHeading(page,image,candidate);if(url)break}
 }
 if(!url){
  try{
   const cid=String(window.__PREPARATION_SEED__?.celebrationId||'101');
   const res=await fetch('/api/editor-publication?celebration='+encodeURIComponent(cid),{cache:'no-store'});
   if(res.ok){
    const result=await res.json();
    const published=[...(result.record?.pages||[]),...(result.shared?.pages||[])];
    const same=published.find(p=>p.id===page.id);
    if(same)url=findImageByHeading(page,image,same);
   }
  }catch{}
 }
 if(!url){siteNotice('Impossible de retrouver automatiquement cette image. Choisissez-la dans « Images du site ».');return}
 image.src=url;delete image.assetId;
 mark();render();
}
async function removeImageFromBlock(x){
 if(!(await siteConfirm('Retirer cette image de la page ? Elle restera dans la médiathèque.')))return;
 x.src='';delete x.assetId;x.text='';delete x.widthPct;
 mark();render();
}
function showImagePicker(x,cover=false){
 const dialog=n('dialog','image-picker-dialog');
 const header=n('div','image-picker-header');
 const title=n('h3','image-picker-title',cover?'Choisir une miniature':'Images du site');
 title.id='image-picker-heading';
 dialog.setAttribute('aria-labelledby',title.id);
 const close=b('×',()=>dialog.close(),'image-picker-close');
 close.setAttribute('aria-label','Fermer la fenêtre');
 close.title='Fermer';header.append(title,close);dialog.append(header);
 const grid=n('div','image-picker-grid');
 grid.setAttribute('role','group');grid.setAttribute('aria-label','Images disponibles');
 dialog.append(grid);
 const actions=n('div','file-actions image-picker-footer');
 actions.append(b('Télécharger une image',()=>{
  dialog.close();startImageUpload(x,cover);
 },'primary sm'));
 // A web image keeps its external URL. Nothing is copied or removed remotely.
 actions.append(b('Lien d’une image web',async ()=>{
  const entered=String((await sitePrompt('Adresse HTTPS de l’image :'))||'').trim();
  if(!entered)return;
  let url;try{url=new URL(entered)}catch{siteNotice('Adresse invalide');return}
  if(url.protocol!=='https:'||url.username||url.password){siteNotice('Lien HTTPS requis');return}
  if(cover){x.cover=url.href;delete x.coverAssetId}
  else{x.src=url.href;delete x.assetId}
  mark();dialog.close();render();
 },'sm'));
 actions.append(b('Annuler',()=>dialog.close(),'sm'));
 dialog.append(actions);
 const choose=(source)=>{
  editorMediaCommands.chooseImage(x,source,cover);
  mark();dialog.close();render();
 };
 const populate=()=>{
  grid.replaceChildren();
  const {entries,local}=mediaCatalogue.imageItems({
   historical:[...(globalFiles||[]),...publicFiles()],
   pages:[...(db.pages||[]),...(window.__PREPARATION_SEED__?.pages||[])],
   globalMedia,hiddenMediaUrls,fileRecords:[...fileRecords.values()],assetUrls
  });
  function imageCard(name,url,onChoose){
   const item=b('',onChoose,'sm image-picker-card');
   item.title=name;item.setAttribute('aria-label','Choisir '+name);
   const preview=n('span','image-picker-thumbnail');
   const thumb=n('img');thumb.src=url;thumb.alt=name;thumb.loading='eager';
   // A card has one bounded thumbnail and one separately readable filename.
   // Raw image + text children in an implicit grid produced stacked fragments.
   thumb.onerror=()=>{preview.classList.add('image-picker-unavailable')};
   preview.append(thumb);
   const label=n('span','image-picker-filename',name);
   item.append(preview,label);
   return item;
  }
  for(const image of entries){
   const wrap=n('div','image-picker-item');
   wrap.append(imageCard(image.name,image.src,()=>choose({src:image.src})));
   if(image.src.startsWith('/media/')){
    const rename=b('✎ Renommer',async()=>{
     const done=await renameMediaSource(image.src,image.name);
     if(done&&dialog.open)populate();
    },'sm');
    rename.setAttribute('aria-label','Renommer dans la médiathèque : '+image.name);
    wrap.append(rename);
   }
   grid.append(wrap);
  }
  for(const record of local){
   grid.append(imageCard(record.name,record.src,()=>choose({assetId:record.assetId})));
  }
  if(!grid.childElementCount)grid.append(n('p','image-picker-empty','Aucune image disponible'));
 };
 document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();
 populate();if(!globalFiles)loadGlobalFiles().then(()=>{if(dialog.open)populate()});
 if(IS_STAGE&&!globalMediaLoaded)void refreshGlobalMedia().then(()=>{
  if(dialog.open)populate();
 });
}
function createContent(kind){return editorBlockModel.createContent(kind,uniqueBlockId(),STARTER_TEXT)}
function add(kind){const p=page(),x=createContent(kind);selectedBlockId=String(x.id);p.blocks.push(x);mark();render()}
function toggleInsertionMenu(menu,trigger,title){
 const mobile=window.matchMedia('(max-width:650px), (hover:none), (pointer:coarse)').matches;

 const open=document.querySelector('dialog.editor-insert-dialog[open]');
 if(open)open.close();
 const modal=n('dialog','editor-insert-dialog');
 if(!mobile){
  modal.style.cssText='position:fixed;inset:0;margin:auto;width:min(680px,calc(100vw - 32px));max-width:calc(100vw - 32px);max-height:calc(100dvh - 24px);padding:16px;box-sizing:border-box;overflow:auto';
 }
 modal.setAttribute('aria-label',title);
 const header=n('div','editor-insert-dialog-header');
 header.append(n('h3','',title),
  b('Fermer',()=>modal.close(),'editor-insert-dialog-close'));
 const options=n('div','editor-insert-dialog-options');
 const parent=menu.parentNode,next=menu.nextSibling;
 menu.hidden=false;
 if(!mobile){
  menu.style.cssText='position:static;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;width:100%;max-width:none;max-height:none;overflow:visible;transform:none;box-sizing:border-box';
  for(const button of menu.querySelectorAll('button'))button.style.cssText='white-space:normal;min-width:0;width:100%;min-height:36px';
 }
 options.append(menu);modal.append(header,options);
 document.body.append(modal);
 trigger.setAttribute('aria-expanded','true');
 const onChoice=event=>{
  if(event.target.closest('button'))
   queueMicrotask(()=>{if(modal.open)modal.close()});
 };
 menu.addEventListener('click',onChoice,true);
 modal.addEventListener('click',event=>{
  if(event.target===modal)modal.close();
 });
 modal.addEventListener('close',()=>{
  menu.removeEventListener('click',onChoice,true);
  menu.hidden=true;
  if(!mobile){menu.removeAttribute('style');for(const button of menu.querySelectorAll('button'))button.removeAttribute('style');}
  if(parent.isConnected)parent.insertBefore(menu,next?.parentNode===parent?next:null);
  trigger.setAttribute('aria-expanded','false');
  modal.remove();
 },{once:true});
 modal.showModal();
}
function existingBlockAddControls(original,p,box){
 const controls=n('div','existing-block-add'),menu=n('div','existing-block-add-menu');
 const add=b('＋',event=>{
  event.stopPropagation();
  toggleInsertionMenu(menu,add,'Ajouter un élément dans ce bloc');
 },'section-add-green existing-block-add-button');
 add.title='Ajouter dans ce bloc';
 add.setAttribute('aria-label','Ajouter dans ce bloc');
 add.setAttribute('aria-expanded','false');
 menu.hidden=true;
 for(const [label,kind] of [['Titre','heading'],['Image','image'],['Texte','text'],
   ['Titre événement','event'],['Bouton','button'],['⬇ Bouton de téléchargement','download'],['Vidéo','video'],['Lecteur audio','audio'],['Trait de séparation','divider']]){
  menu.append(b(label,event=>{
   event.stopPropagation();
   const index=p.blocks.indexOf(original);
   if(index<0)return;
   const added=createContent(kind);
   // Keep the original item and its saved rich text, photos and formatting.
   const section=editorBlockCommands.wrapRootBlock(p,original,added,uniqueBlockId());
   if(!section)return;
   selectedBlockId=String(added.id);
   mark();render();
  },'sm'));
 }
 controls.append(add,menu);
 return controls;
}
function addSection(p,index,layout){
 const section=editorBlockModel.createSection(uniqueBlockId(),layout,[[],[]]);
 p.blocks.splice(index,0,section);selectedBlockId=null;mark();render();
}
// Presets are ordinary editable sections, not separate locked widgets:
function addResourcePreset(p,index,kind='resource'){
 const {section,selectedIndex}=editorBlockModel.createResourcePreset(kind,uniqueBlockId(),createContent);
 p.blocks.splice(index,0,section);
 selectedBlockId=String(section.columns[selectedIndex][0].id);
 mark();render();
}
function sectionMenu(p,index){
 const wrap=n('div','section-insert'),menu=n('div','section-insert-choices');
 wrap.dataset.insertIndex=String(index);
 const toggle=b('＋',event=>{event.stopPropagation();toggleInsertionMenu(menu,toggle,'Ajouter un bloc')},'section-add-blue');
 toggle.title='Ajouter une zone';toggle.setAttribute('aria-label','Ajouter une zone');
 menu.hidden=true;
 menu.append(b('Bloc seul',()=>addSection(p,index,'single'),'sm'),
             b('Deux colonnes',()=>addSection(p,index,'columns'),'sm'),
             b('Ressource : image + document',()=>addResourcePreset(p,index,'resource'),'sm'),
             b('Vidéo : titre + lecteur',()=>addResourcePreset(p,index,'video'),'sm'),
             b('Lecteur audio',()=>{
              const audio=createContent('audio');
              const section=editorBlockModel.createSection(uniqueBlockId(),'single',[[audio],[]]);
              p.blocks.splice(index,0,section);selectedBlockId=String(audio.id);mark();render();
             },'sm'),
             b('Document : titre + PDF à télécharger',()=>addResourcePreset(p,index,'documents'),'sm'),
             b('⬇ Bouton de téléchargement',()=>{
              const link=createContent('download');
              const section=editorBlockModel.createSection(uniqueBlockId(),'single',[[link],[]]);
              p.blocks.splice(index,0,section);selectedBlockId=String(link.id);mark();render();
             },'sm'),
             b('Trait de séparation',()=>{
              const divider=createContent('divider');p.blocks.splice(index,0,divider);
              selectedBlockId=String(divider.id);mark();render();
             },'sm'));
 menu.addEventListener('click',e=>e.stopPropagation());
 wrap.append(toggle,menu);return wrap;
}
function sectionStyle(section){return editorBlockModel.sectionStyle(section,validColor)}
function sectionFrame(box,section){
 const st=sectionStyle(section);box.dataset.frame=st.border;
 if(st.border!=='none'){
  box.style.border=st.width+'px solid '+st.color;
  box.style.borderRadius=st.border==='round'?'16px':'0';
 }
 if(st.shadow)box.style.boxShadow='0 5px 19px #16243329';
}
// Keep native settings panels inside the visible viewport, without moving the page.
function fitSettingsPanel(details,fields){
 const summary=details.querySelector('summary');
 function place(){
  if(!details.open||!details.isConnected)return;
  const v=window.visualViewport,w=v?.width||window.innerWidth,h=v?.height||window.innerHeight;
  const ox=v?.offsetLeft||0,oy=v?.offsetTop||0,pad=12;
  const a=summary.getBoundingClientRect();
  Object.assign(fields.style,{position:'fixed',right:'auto',bottom:'auto',left:ox+pad+'px',top:oy+pad+'px',minWidth:'0',maxWidth:Math.max(1,w-2*pad)+'px',maxHeight:Math.max(1,h-2*pad)+'px',overflowY:'auto',boxSizing:'border-box',zIndex:'10000'});
  const b=fields.getBoundingClientRect(),touch=window.matchMedia('(hover:none),(pointer:coarse)').matches;
  const below=oy+h-pad-a.bottom-8,above=a.top-oy-pad-8;
  const top=touch?oy+(h-b.height)/2:below>=b.height?a.bottom+8:above>=b.height?a.top-b.height-8:oy+(h-b.height)/2;
  const left=touch?ox+(w-b.width)/2:a.right-b.width;
  fields.style.left=Math.max(ox+pad,Math.min(left,ox+w-pad-b.width))+'px';
  fields.style.top=Math.max(oy+pad,Math.min(top,oy+h-pad-b.height))+'px';
 }
 details.addEventListener('toggle',()=>{if(details.open)requestAnimationFrame(place)});
}
function sectionSettings(section){
 const details=n('details','section-settings'),summary=n('summary','','⚙');
 summary.title='Présentation du bloc';summary.setAttribute('aria-label','Présentation du bloc');details.append(summary);
 const fields=n('div','section-settings-fields'),current=sectionStyle(section);
 const line=(label,input)=>{const row=n('label','',label);row.append(input);fields.append(row)};
 const presentation=n('select');presentation.setAttribute('aria-label','Présentation du bloc');
 for(const [key,label] of [['','Classique'],['resource','Ressource : image et texte'],
  ['video','Vidéo'],['documents','Liste de documents'],
  ['intro','Introduction'],['text','Section de texte']]){
  const option=n('option','',label);option.value=key;
  option.selected=(section.presentation||'')===key;presentation.append(option);
 }
 presentation.onchange=()=>{section.presentation=presentation.value||undefined;mark();render()};
 line('Présentation',presentation);
 const border=n('select');border.setAttribute('aria-label','Forme du cadre');
 for(const [value,label] of [['none','Sans cadre'],['round','Cadre arrondi'],['square','Cadre carré']]){
  const option=n('option','',label);option.value=value;option.selected=value===current.border;border.append(option)
 }
 border.onchange=()=>{section.style=editorBlockModel.patchSectionStyle(section,{border:border.value},validColor);mark();render()};
 line('Cadre',border);
 const color=n('input');color.type='color';color.value=current.color;color.setAttribute('aria-label','Couleur du cadre');
 color.onchange=()=>{section.style=editorBlockModel.patchSectionStyle(section,{color:color.value},validColor);mark();render()};
 line('Couleur',color);
 const width=n('select');width.setAttribute('aria-label','Épaisseur du trait');
 for(let i=1;i<=5;i++){const option=n('option','',i+' px');option.value=String(i);option.selected=i===current.width;width.append(option)}
 width.onchange=()=>{section.style=editorBlockModel.patchSectionStyle(section,{width:Number(width.value)},validColor);mark();render()};
 line('Épaisseur',width);
 const shadow=n('input');shadow.type='checkbox';shadow.checked=current.shadow;shadow.setAttribute('aria-label','Ombrage');
 shadow.onchange=()=>{section.style=editorBlockModel.patchSectionStyle(section,{shadow:shadow.checked},validColor);mark();render()};
line('Ombre',shadow);
 if(section.layout==='columns'){
  for(const [index,side] of [[0,'gauche'],[1,'droite']]){
   const input=n('input');input.type='number';input.min='0';input.max='500';input.step='1';
   input.value=String(Math.max(0,Math.min(500,Number(section.columnTopMargins?.[index])||0)));
   input.setAttribute('aria-label','Marge haute colonne '+side+' (px)');
   input.onchange=()=>{const margins=Array.isArray(section.columnTopMargins)?section.columnTopMargins.slice(0,2):[0,0];margins[index]=Math.max(0,Math.min(500,Math.round(Number(input.value)||0)));section.columnTopMargins=margins;mark();render()};
   line('Marge haute '+side+' (px, ordinateur)',input);
  }
 }
 const hidden=section.hideOnSite===true;
 const visibility=b('',event=>{
  event.stopPropagation();
  section.hideOnSite=section.hideOnSite!==true;
  mark();render();
 },'section-visibility-toggle');
 visibility.setAttribute('aria-label',hidden?'Afficher le bloc entier aux visiteurs':'Masquer le bloc entier aux visiteurs');
 visibility.append(visibilityEyeIcon(!hidden),
  n('span','',hidden?'Afficher ce bloc entier':'Masquer ce bloc entier'));
 fields.append(visibility);
 if(adminMembersEnabled){const access=n('button','','Visibilité par catégorie');access.type='button';access.onclick=()=>void editBlockAudience(section);fields.append(access)}
 details.append(fields);fitSettingsPanel(details,fields);return details;
}
// The default is top for free columns; historical image/resource cards remain
// centered unless the owner chooses an explicit alignment. These values are
// stored on the section, not on its headings, images, or buttons.
function columnVerticalAlign(section,index){return editorBlockModel.columnVerticalAlign(section,index)}
function columnButtonLayout(section,index){return editorBlockModel.columnButtonLayout(section,index)}
function columnPresentationSettings(section,index){
 const details=n('details','section-column-presentation');
 const side=index===0?'gauche':'droite';
 const summary=n('summary','','↕');
 summary.title='Disposition de la colonne '+side;
 summary.setAttribute('aria-label','Disposition de la colonne '+side);
 details.append(summary);
 const fields=n('div','section-column-presentation-fields');
 const makeChoice=(title,choices,current,commit)=>{
  const line=n('label','',title),select=n('select');
  select.setAttribute('aria-label',title+' — colonne '+side);
  for(const [value,name] of choices){
   const option=n('option','',name);option.value=value;option.selected=value===current;
   select.append(option);
  }
  select.onchange=()=>{commit(select.value);mark();render()};
  line.append(select);fields.append(line);
 };
 if(section.layout==='columns')makeChoice('Alignement vertical',
  [['top','Haut'],['center','Centre'],['bottom','Bas']],
  columnVerticalAlign(section,index),value=>{
   section.columnAlignments=[columnVerticalAlign(section,0),columnVerticalAlign(section,1)];
   section.columnAlignments[index]=value;
  });
 makeChoice('Disposition des boutons',
  [['stack','Les uns sous les autres'],['row','Côte à côte']],
  columnButtonLayout(section,index),value=>{
   section.columnButtonLayouts=[columnButtonLayout(section,0),columnButtonLayout(section,1)];
   section.columnButtonLayouts[index]=value;
  });
 details.append(fields);fitSettingsPanel(details,fields);return details;
}
function sectionColumn(section,p,index,single=false){
 const items=section.columns[index],cell=n('div','section-column');
 cell.dataset.columnIndex=String(index);cell.dataset.sectionId=String(section.id);
 cell.dataset.verticalAlign=columnVerticalAlign(section,index);
 cell.dataset.buttonLayout=columnButtonLayout(section,index);
 cell.style.setProperty('--column-desktop-top',Math.max(0,Math.min(500,Number(section.columnTopMargins?.[index])||0))+'px');
 let controls=null;
 if(!preview&&!single){
  controls=n('div','section-column-actions');const menu=n('div','section-element-menu');
  const add=b('＋',event=>{
   event.stopPropagation();
   toggleInsertionMenu(menu,add,'Ajouter un élément à '+(index===0?'gauche':'droite'));
  },'section-add-green');
  add.title='Ajouter un élément';add.setAttribute('aria-label','Ajouter '+(index===0?'à gauche':'à droite'));
  menu.hidden=true;
  for(const [label,kind] of [['Titre','heading'],['Image','image'],['Texte','text'],
   ['Titre événement','event'],['Bouton','button'],['⬇ Bouton de téléchargement','download'],['Vidéo','video'],['Lecteur audio','audio'],['Trait de séparation','divider']]){
   menu.append(b(label,()=>{
    const x=createContent(kind);items.push(x);selectedBlockId=String(x.id);mark();render();
   },'sm'));
  }
  controls.append(add,columnPresentationSettings(section,index));controls.append(menu);
 }
 for(const x of items)cell.append(block(x,p,items,section));
 if(controls)cell.append(controls);
 return cell;
}
function renderSection(section,p){
 if(!Array.isArray(section.columns))section.columns=[[],[]];
const wrap=n('div','content-section');wrap.dataset.sectionId=section.id;
 if(section.hideOnSite===true){
  wrap.classList.add('hidden-on-public');
  if(!preview)wrap.append(n('small','hidden-public-note','Bloc entier invisible aux visiteurs'));
 }
 wrap.dataset.layout=section.layout==='columns'?'columns':'single';
 wrap.dataset.presentation=['resource','video','documents','intro','text'].includes(section.presentation)?section.presentation:'';
 sectionFrame(wrap,section);
 if(!preview){
  const tools=n('div','section-root-actions');
  const layoutButton=b('▣',()=>{
   section.layout=editorBlockModel.nextLayout(section.layout);mark();render();
  },'sm section-layout-toggle');
  layoutButton.title='Passer à '+(section.layout==='columns'?'un bloc seul':'deux colonnes');
  layoutButton.setAttribute('aria-label',layoutButton.title);tools.append(layoutButton);
  tools.append(sectionSettings(section));
  if(section.layout==='columns'){
   for(const [index,side] of [[0,'Gauche'],[1,'Droite']]){
    const details=n('details','section-settings column-margin-settings');
    const summary=n('summary','','⚙ '+side);
    summary.title='Paramètres colonne '+side.toLowerCase();
    summary.setAttribute('aria-label',summary.title);details.append(summary);
    const fields=n('div','section-settings-fields');
    const label=n('label','','Marge haute sur ordinateur (px)');
    const input=n('input');input.type='number';input.min='0';input.max='500';input.step='1';
    input.value=String(Math.max(0,Math.min(500,Number(section.columnTopMargins?.[index])||0)));
    input.setAttribute('aria-label','Marge haute colonne '+side.toLowerCase());
    input.onchange=()=>{const margins=Array.isArray(section.columnTopMargins)?section.columnTopMargins.slice(0,2):[0,0];margins[index]=Math.max(0,Math.min(500,Math.round(Number(input.value)||0)));section.columnTopMargins=margins;mark();render()};
    label.append(input);fields.append(label);details.append(fields);fitSettingsPanel(details,fields);tools.append(details);
   }
  }
  tools.append(b('✕',async ()=>{if((await siteConfirm('Supprimer cette zone et son contenu ?'))){p.blocks=p.blocks.filter(x=>x!==section);mark();render()}},'sm'));
  wrap.append(tools);
 }
 const grid=n('div','section-columns');
 if(section.layout==='columns'){
  grid.append(sectionColumn(section,p,0),sectionColumn(section,p,1));
 }else{
  const only=sectionColumn(section,p,0);
  for(const x of section.columns[1])only.append(block(x,p,section.columns[1],section));
  grid.append(only);
 }
 wrap.append(grid);return wrap;
}
async function removeCustomPage(q){
 if(!IS_STAGE||!q||!db.pages.some(p=>p.id===q.id))return;
 const plan=editorPageCommands.deletionPlan(db,q,STAGE_SEED?.celebrationId);
 const {general}=plan;
 if(!plan.allowed){siteNotice('Cette page est protégée et ne peut pas être supprimée.');return}
 if(!(await siteConfirm('Supprimer la page « '+q.name+' » ? Cette suppression sera enregistrée sur le serveur.')))return;
 if(stateOfPage(q)==='published'){
  const hidden=await serverPublish({kind:'page',pageId:q.id,visibility:'hidden'});
  if(!hidden){siteNotice('La page est encore publique. Suppression annulée.');return}
 }
 if(general){
  let original={};try{original=JSON.parse(localStorage.getItem(SHARED_KEY)||'{}')}catch{}
  const deleted=editorPageCommands.rememberDeletedPage(original,q.id);
  localStorage.setItem(SHARED_KEY,JSON.stringify({...original,deletedPageIds:deleted}));
 }
 const next=editorPageCommands.removeConfirmedPage(db,q,id,plan);
 if(next===null)return;
 id=next;
 if(general&&typeof editorLocalization!=='undefined')delete editorLocalization.pages[q.id];
 if(typeof clearLocaleView==='function')clearLocaleView();selectedBlockId=null;mark();save();render();
 void serverSave();
}
function moveGeneralPage(p,dir){
 if(dirty){save();if(dirty)return}
 if(!editorPageCommands.moveGeneralPage(db,p,dir))return;
 mark();save();render();
}
// The homepage is always Accueil général: it is no longer user-reassignable.

// Saving a draft never makes new pages public. These actions publish or hide
// a single chosen page, or the entire celebration, on the server.
const VISIBILITY_LABELS=editorPageModel.visibilityLabels;
function stateOfPage(p){return editorPageModel.pageVisibility(p)}
function sharedVisibility(){
 // An authenticated current server status wins over a stale local browser draft.
 if(IS_STAGE&&serverPublishedCelebrationVisibility!==null)return serverPublishedCelebrationVisibility;
 try{return JSON.parse(localStorage.getItem(SHARED_KEY)||'{}').celebrationVisibility||{}}catch{return {}}
}
function celebrationState(entry){
 return editorPageModel.celebrationVisibility(entry,sharedVisibility());
}
function historicallyPrivate(kind,q){
 const policy=kind==='celebration'?
  (privateCatalogue?.celebrationAccessPolicy||q?.accessPolicy):
  (privateCatalogue?.record?.pages?.find(p=>p.id===q?.id)?.accessPolicy||q?.accessPolicy);
 return q?.privateManaged===true||(policy&&policy.mode!=='PUBLIC');
}
function publicationActions(kind,q){
 if(!adminMembersEnabled&&historicallyPrivate(kind,q))
  return n('p','m021-private-warning','Ce contenu est déjà privé. Réactivez la gestion des membres dans Paramètres pour modifier sa publication ou ses autorisations.');
 const outer=n('div','publication-status-controls');
 const current=kind==='page'?stateOfPage(q):celebrationState(q);
 const badge=n('span','publication-badge state-'+current);
 badge.setAttribute('role','img');badge.setAttribute('aria-label',VISIBILITY_LABELS[current]);outer.append(badge);
 const field=n('label','editor-language-choice','Visibilité'),select=n('select');
 select.setAttribute('aria-label','Visibilité '+(kind==='page'?'de la page':'de la célébration'));
 for(const [value,label]of [['draft','Brouillon'],['published','Visible'],['hidden','Masqué']]){
  const option=n('option','',label);option.value=value;select.append(option);
 }
 select.value=current;
 select.onchange=async()=>{
  const chosen=select.value;
  if(chosen===current)return;
  if(chosen==='hidden'&&!await siteConfirm('Masquer ce contenu pour les visiteurs ?')){
   select.value=current;return;
  }
  select.disabled=true;badge.textContent='En cours…';
  const success=await serverPublish(editorPageModel.publicationIntent(kind,q,chosen),{flushContent:false});
  if(success){q.visibility=chosen;render();}
  else{select.value=current;badge.textContent='';select.disabled=false;}
 };
 field.append(select);outer.append(field);
 return outer;
}
// M034: the page's menu text is a separate field. Page name, URL, headings,
// translations, rights and unpublished content NEVER change in this command.
async function changePageMenuLabel(p){
 if(!IS_STAGE||privateEdit||preview||!p)return;
 const label=await sitePrompt('Nom affiché dans le menu (indépendant du titre de la page) :',
  p.menuLabel||p.name);
 if(label===null)return;
 const valid=editorPageCommands.renameMenuLabel(db,p,label);
 if(!valid.ok){siteNotice(valid.error);return}
 if(!valid.changed)return;
 mark();save();
 // First persist the private draft, then use a specifically scoped server
 // action that updates ONLY the published menu label. No hidden block, body
 // text, media or private category can be accidentally published.
 await serverSave();
 if(db._serverPending||serverRevision===null){
  siteNotice('Le nom est conservé en brouillon, mais pas encore confirmé sur le serveur. Enregistrez avant de réessayer.');
  render();return;
 }
 try{
  const response=await fetch('/api/editor-publication',{
   method:'POST',cache:'no-store',headers:{'content-type':'application/json'},
   body:JSON.stringify({kind:'page-menu-label',celebration:SERVER_ID,
    pageId:p.id,menuLabel:p.menuLabel,expectedRevision:serverRevision})
  });
  const answer=await response.json().catch(()=>({}));
  if(!response.ok){
   if(response.status===409)serverRevision=null;
   siteNotice(answer.error||'Le nom du menu n’a pas été confirmé sur le serveur. Le brouillon reste conservé.');
   render();return;
  }
  if(!Number.isSafeInteger(answer.revision)||answer.menuLabel!==p.menuLabel)
   throw Error('La confirmation du nom de menu est invalide.');
  serverRevision=answer.revision;db._serverRevision=serverRevision;
  save();
  render();
  status.textContent='✓ Nom du menu modifié, sans changer le titre, le contenu ni les droits de la page.';
 }catch(error){siteNotice('Nom du menu conservé en brouillon : '+(error.message||error));render()}
}
function attachPagePublicationControls(list,group){
 if(!IS_STAGE||preview)return;
 // M033: one row, one ... menu per page. The old general pages received
 // a second details widget here for visibility; reuse the existing widget
 // that already handles moving, deleting and choosing the home instead.
 for(const p of editorPageModel.groupPages(db.pages,group)){
  const choose=[...list.querySelectorAll('button.item')].find(x=>x.dataset.pageId===p.id);
  if(!choose)continue;
  let row=choose.closest('.general-page-row');
  if(!row){row=n('div','general-page-row');choose.replaceWith(row);row.append(choose)}
  let opts=row.querySelector(':scope > details.page-options');
  if(!opts){
   opts=n('details','page-options');
   const summary=n('summary','','⋯');
   summary.setAttribute('aria-label','Actions pour la page '+p.name);
   summary.title='Modifier et gérer la page';
   opts.append(summary,n('div','page-options-menu'));
   row.append(opts);
  }
  const menu=opts.querySelector(':scope > .page-options-menu');
  // Ensure the page editor and publication controls appear in THIS single
  // panel, before the retained ordering/duplication/deletion actions.
  const actions=n('div','m033-single-page-menu-actions');
  actions.append(b('Modifier le nom',()=>void changePageMenuLabel(p),'sm'));
  actions.append(publicationActions('page',p));
  if(group==='celebration'){
   const deletion=editorPageCommands.deletionPlan(db,p,STAGE_SEED?.celebrationId);
   if(deletion.allowed){
    const remove=b('Supprimer la page',()=>removeCustomPage(p),'sm');
    remove.classList.add('danger');actions.append(remove);
   }else{
    actions.append(n('small','page-options-protected',
     'Page historique protégée : utilisez « Masqué » pour la retirer du site.'));
   }
  }
  menu.prepend(actions);
  const state=stateOfPage(p);
  const badge=n('span','inline-page-state state-'+state);
  badge.setAttribute('role','img');
  badge.setAttribute('aria-label',VISIBILITY_LABELS[state]);
  badge.title=VISIBILITY_LABELS[state];
  row.insertBefore(badge,opts);
 }
}
// M035: one optional welcome CTA, editable in the EXISTING page settings
// gear. Config is a display preference, never a membership/publication rule.
function m035EntrySettings(homePage){
 const values={enabled:true,label:'Bienvenue',background:'#28483D',
  color:'#FFFFFF',borderColor:'#F3E5C9',borderWidth:2,radius:16,width:0,height:0,positionY:0,
  desktopImage:'/assets/home/automne-ordinateur.webp',
  mobileImage:'/assets/home/automne-telephone.webp',
  ...(homePage.homeEntryButton||{})};
 const controls=n('details','m035-entry-settings');
 const summary=n('summary','','✏ Modifier le bouton « Bienvenue »');
 summary.title='Modifier le texte, les couleurs et la position du bouton';
 controls.open=true;
 controls.append(summary);
 const body=n('div','m035-entry-fields');
 body.append(n('p','hint','Le titre du site reste visible. Les deux images s’adaptent aux écrans sans modifier les autres pages.'));
 const imageFields=n('div','m048-home-images');
 for(const [key,title,ratio] of [
  ['desktopImage','Image d’accueil — ordinateur','16:9 (ex. 1920 × 1080)'],
  ['mobileImage','Image d’accueil — téléphone','9:16 (ex. 1080 × 1920)']
 ]){
  const group=n('div','m048-image-field');
  group.append(n('strong','',title),n('small','hint','Proportion conseillée : '+ratio));
  // Match the actual published viewport: 1440×900 desktop or 390×844
  // phone, minus the corresponding 76px/62px site header. The public hero
  // uses object-fit:cover and object-position:center top, not a 16:9/9:16
  // thumbnail. This preview deliberately uses the same crop.
  const desktop=key==='desktopImage';
  const frame=n('div','m049-home-viewport '+(desktop?'is-desktop':'is-mobile'));
  frame.setAttribute('role','img');
  frame.setAttribute('aria-label','Aperçu du cadrage réel : '+title);
  const thumb=n('img','m048-image-preview');
  thumb.alt='';
  thumb.loading='lazy';
  const fallback=homePage.blocks?.find(x=>x.kind==='image')?.src||'';
  const updateImage=()=>{thumb.src=values[key]||fallback;};
  updateImage();
  frame.append(thumb);
  group.append(frame,n('small','hint',desktop?
   'Simulation ordinateur : écran 1440 × 900, en-tête 76 px. Image recadrée comme sur le site.':
   'Simulation téléphone : écran 390 × 844, en-tête 62 px. Image recadrée comme sur le site.'));
  const actions=n('div','file-actions');
  actions.append(b('Choisir / Remplacer',()=>{
   const imageTarget={
    get src(){return values[key]},
    set src(url){values[key]=url;updateImage();modify()},
    kind:'image'
   };
   showImagePicker(imageTarget);
  },'sm'));
  actions.append(b('Utiliser l’image de la page',()=>{
   values[key]='';modify();render();
  },'sm'));
  group.append(actions);imageFields.append(group);
 }
 body.append(imageFields);
 body.append(n('small','hint','Les images se changent ici, indépendamment. Une image déjà utilisée sur une autre page reste intacte.'));
 const preview=n('span','m035-entry-preview',values.label);
 const paint=()=>{
  preview.textContent=values.label||'Bienvenue';
  preview.style.color=values.color;preview.style.backgroundColor=values.background;
  preview.style.borderColor=values.borderColor;
  preview.style.borderWidth=values.borderWidth+'px';
  preview.style.borderRadius=values.radius+'px';
  preview.style.width=values.width?values.width+'px':'';
  preview.style.minHeight=values.height?values.height+'px':'';
  preview.style.top=(values.positionY||85)+'%';
  preview.hidden=!values.enabled;
 };
 const modify=()=>{homePage.homeEntryButton={...values};mark();paint()};
 const toggle=n('label','m035-entry-check');
 const checkbox=n('input');checkbox.type='checkbox';checkbox.checked=values.enabled;
 checkbox.setAttribute('aria-label','Afficher le bouton Bienvenue sur l’image d’accueil');
 checkbox.onchange=()=>{values.enabled=checkbox.checked;modify()};
 toggle.append(checkbox,n('span','','Afficher le bouton sur l’image'));body.append(toggle);
 const label=n('label','m035-entry-field','Texte du bouton'),text=n('input');
 text.type='text';text.maxLength=64;text.value=values.label; text.placeholder='Bienvenue';
 text.setAttribute('aria-label','Texte du bouton d’accueil');
 text.oninput=()=>{values.label=text.value;modify()};
 label.append(text);body.append(label);
 const colors=n('div','m035-entry-colors');
 for(const [key,title]of [['background','Couleur du bouton'],
  ['color','Couleur du texte'],['borderColor','Couleur du contour']]){
  const field=n('label','m035-entry-field',title),picker=n('input');
  picker.type='color';picker.value=values[key];
  picker.setAttribute('aria-label',title);
  picker.oninput=()=>{values[key]=picker.value.toUpperCase();modify()};
  field.append(picker);colors.append(field);
 }
 body.append(colors);
 const shapes=n('div','m035-entry-colors');
 const border=n('label','m035-entry-field','Épaisseur du contour'),width=n('select');
 width.setAttribute('aria-label','Épaisseur du contour du bouton');
 for(let i=0;i<=5;i++){const opt=n('option','',i+' px');opt.value=String(i);width.append(opt)}
 width.value=String(values.borderWidth);
 width.onchange=()=>{values.borderWidth=Number(width.value);modify()};
 border.append(width);shapes.append(border);
 const rounding=n('label','m035-entry-field','Forme des angles'),radius=n('select');
 radius.setAttribute('aria-label','Arrondi du bouton');
 for(const [size,text]of [[0,'Carré'],[8,'Léger'],[16,'Arrondi'],[28,'Très arrondi']]){
  const opt=n('option','',text);opt.value=String(size);radius.append(opt)
 }
 radius.value=String(values.radius);
 radius.onchange=()=>{values.radius=Number(radius.value);modify()};
 rounding.append(radius);shapes.append(rounding);body.append(shapes);
 const sizes=n('div','m035-entry-colors');
 for(const [key,title,min,max] of [
  ['width','Largeur (pixels)',160,500],['height','Hauteur (pixels)',44,140]
 ]){
  const field=n('label','m035-entry-field',title),input=n('input');
  input.type='number';input.inputMode='numeric';input.min=String(min);
  input.max=String(max);input.step='1';input.placeholder='Automatique';
  input.value=values[key]||'';
  input.setAttribute('aria-label',title+' du bouton d’accueil');
  input.onchange=()=>{
   const value=input.value.trim()===''?0:Number(input.value);
   if(!Number.isInteger(value)||(value!==0&&(value<min||value>max))){
    siteNotice('Dimensions autorisées : '+min+' à '+max+' pixels, ou vide pour automatique.');
    input.value=values[key]||'';return;
   }
   values[key]=value;modify();
  };
  field.append(input);sizes.append(field);
 }
 body.append(sizes,n('small','hint','Laissez un champ vide pour conserver la dimension automatique.'));
 const position=n('label','m035-entry-field m043-entry-position','↕ Déplacer le bouton de haut en bas sur l’image');
 const slider=n('input');slider.type='range';slider.min='10';slider.max='90';slider.step='1';
 slider.value=String(values.positionY||85);
 slider.setAttribute('aria-label','Position verticale du bouton sur l’image');
 const posHelp=n('small','hint','Glissez le curseur ou déplacez le bouton dans l’aperçu ci-dessous.');
 const posValue=n('span','m043-entry-position-value',values.positionY?'Position : '+values.positionY+' %':'Position initiale');
 slider.oninput=()=>{values.positionY=Number(slider.value);posValue.textContent='Position : '+values.positionY+' %';modify()};
 position.append(slider,posValue);body.append(position,posHelp);
 const reset=b('Revenir à la position initiale',()=>{
  values.positionY=0;slider.value='85';posValue.textContent='Position initiale';modify();
 },'sm');
 body.append(reset);
 const sample=n('div','m035-entry-preview-wrap');
 sample.setAttribute('role','group');sample.setAttribute('aria-label','Aperçu de l’emplacement du bouton');
 sample.append(preview);body.append(sample);
 const movePreview=e=>{
  const rect=sample.getBoundingClientRect();if(!rect.height)return;
  values.positionY=Math.max(10,Math.min(90,Math.round((e.clientY-rect.top)*100/rect.height)));
  slider.value=String(values.positionY);posValue.textContent='Position : '+values.positionY+' %';
  modify();
 };
 preview.style.touchAction='none';
 preview.onpointerdown=e=>{
  if(!e.isPrimary)return;
  e.preventDefault();preview.setPointerCapture(e.pointerId);movePreview(e);
 };
 preview.onpointermove=e=>{if(preview.hasPointerCapture(e.pointerId))movePreview(e)};
 preview.onpointerup=e=>{
  if(preview.hasPointerCapture(e.pointerId))preview.releasePointerCapture(e.pointerId);
 };
 paint();
 const apply=b('Appliquer l’accueil sur le site',async()=>{
  const label=String(values.label||'').trim();
  if(!label||label.length>64||/[<>\u0000-\u001f\u007f]/.test(label)){
   siteNotice('Écrivez un texte de 1 à 64 caractères pour le bouton.');return;
  }
  if(serverSaving){siteNotice('Un enregistrement est en cours.');return}
  const btn=apply;btn.disabled=true;
  try{
   if(dirty)save();
   await serverSave();
   if(db._serverPending||serverRevision===null){
    siteNotice('Le brouillon du bouton n’a pas encore été confirmé par le serveur.');return;
   }
   const response=await fetch('/api/editor-publication',{
    method:'POST',cache:'no-store',headers:{'content-type':'application/json'},
    body:JSON.stringify({kind:'home-entry-button',celebration:SERVER_ID,
     pageId:homePage.id,expectedRevision:serverRevision,
     button:{...values,label}})
   });
   const result=await response.json().catch(()=>({}));
   if(!response.ok){
    if(response.status===409)serverRevision=null;
    siteNotice(result.error||'Impossible de publier ce bouton. Aucun autre contenu n’a été publié.');
    return;
   }
   if(!Number.isSafeInteger(result.revision)||result.pageId!==homePage.id||
      result.button?.label!==label)
    throw Error('Le serveur n’a pas confirmé les réglages du bouton.');
   serverRevision=result.revision;db._serverRevision=serverRevision;
   homePage.homeEntryButton={...values,label};db._serverPending=false;
   save();render();status.textContent='✓ Bouton d’accueil mis à jour sur le site public.';
  }catch(error){
   siteNotice('Le bouton reste en brouillon : '+(error.message||error));
  }finally{if(btn.isConnected)btn.disabled=false}
 },'sm primary m035-entry-apply');
 body.append(apply);
 controls.append(body);return controls;
}
function pageWorkspace(group,mount=w){
 if(!privateEdit&&IS_STAGE){ensureMemberPanel();if(adminMembersEnabled)privatePageButtons(group,mount);}
 const listed=editorPageModel.groupPages(db.pages,group);
 if(!listed.length){
  if(group!=='footer'){const empty=n('section','panel');empty.append(n('h2','',group==='celebration'?'Pages de la célébration':'Pages'),n('p','','Aucune page pour le moment.'),b('＋ Ajouter une page',()=>createPage(group),'sm primary'));mount.append(empty);}
  if(group==='footer'){
   const empty=n('section','panel footer-page-empty');
   empty.append(n('h2','','Pages de bas de page'),
    n('p','','Créez une page (mentions légales, confidentialité…) ; son titre deviendra un lien en bas du site une fois publiée.'),
    b('＋ Page de bas de page',()=>createPage('footer'),'sm primary'));
   mount.append(empty);return;
  }
  return;
 }
 if(!listed.some(q=>q.id===id)){
  id=editorPageModel.activePageId(db.pages,group,id);
 }
 const p=page(),layout=n('div','layout'),side=n('aside','panel');
 if(group==='footer')side.append(n('h2','','Pages de bas de page'));
 const list=n('div',group==='celebration'?'list':'list general-pages-list');
 if(group==='celebration'){
  for(const q of editorPageModel.groupPages(db.pages,'celebration')){
   const label='✧ '+localizedLabel(q);
   const choose=b(label,()=>enter('celebrations',q.id));
   choose.className='item'+(q.id===p.id?' active':'');choose.dataset.pageId=q.id;list.append(choose);
  }
  if(!privateEdit)attachPagePublicationControls(list,'celebration');side.append(list);
  if(!privateEdit){const actions=n('div','foot');actions.append(b('＋ Page',()=>createPage('celebration')));side.append(actions);}
 }else{
  for(const q of editorPageModel.groupPages(db.pages,group)){
   const row=n('div','general-page-row'),
     choose=b(localizedLabel(q),()=>enter(group==='footer'?'footer':'pages',q.id));
   choose.className='item page-name'+(q.id===p.id?' active':'');choose.dataset.pageId=q.id;row.append(choose);
   if(IS_STAGE&&!preview){
    const options=n('details','page-options'),summary=n('summary','','⋯');
    summary.setAttribute('aria-label','Options de la page '+q.name);
    summary.title='Options';options.append(summary);
    const commands=n('div','page-options-menu');
    const up=b('Monter',()=>moveGeneralPage(q,-1),'sm');up.disabled=editorPageModel.groupPages(db.pages,group)[0]===q;
    const down=b('Descendre',()=>moveGeneralPage(q,1),'sm');down.disabled=editorPageModel.groupPages(db.pages,group).at(-1)===q;
    commands.append(up,down);
    if(/^neutral-[0-9a-f-]{30,45}$/.test(q.id)){
     const remove=b('Supprimer la page',()=>removeCustomPage(q),'sm');
     remove.classList.add('danger');commands.append(remove);
    }
    options.append(commands);row.append(options);
   }
   list.append(row);
  }
  attachPagePublicationControls(list,group);side.append(list);
  const actions=n('div','foot');actions.append(b(group==='footer'?'＋ Page de bas de page':'＋ Page',()=>createPage(group)));
  side.append(actions);
 }
 layout.append(side);
 const right=n('section'),head=n('div','editor-head'),info=n('div');
 head.append(info);right.append(head);
 if(IS_STAGE&&!privateEdit&&!preview&&['page','celebration'].includes(p.group)){
  const row=n('div','editor-language-row m020-settings');
  row.append(n('strong','','Réglages de la page'));
  row.append(publicationActions('page',canonicalPage()));
  if(adminMembersEnabled)row.append(accessControls('page',canonicalPage()));
  if(adminLanguagesVisible){
   const label=n('label','editor-language-choice','Langue'),picker=n('select');picker.setAttribute('aria-label','Langue');
   for(const lang of editorLocalization.registry.languages){const opt=n('option','',lang.name);opt.value=lang.id;picker.append(opt)}picker.value=editingLanguageId;
   picker.onchange=()=>{if(dirty){save();if(dirty)return}editingLanguageId=picker.value;clearLocaleView();selectedBlockId=null;render()};
   label.append(picker);row.append(label);
  }
   // The celebration already has a clear “＋ Page” action.
   if(p.group!=='celebration')row.append(b('Dupliquer',()=>m018DuplicatePage(canonicalPage()),'sm'));
   row.append(b('Enregistrer',saveCurrentContent,'sm m022-save'));
   right.append(row);
  if(p.id==='neutral-accueil-general'&&editingLanguageId==='fr')
   right.append(m035EntrySettings(canonicalPage()));
  if(editingLanguageId!=='fr'){
   const field=n('label','editor-language-title','Titre de la page dans cette langue');
   const input=n('input');input.type='text';input.maxLength=180;input.value=p.name;
   input.setAttribute('aria-label','Titre traduit de la page');
   input.onchange=()=>{
    const next=input.value.trim();
    if(!next){input.value=p.name;return}
    page().name=next;mark();render();
   };
   field.append(input);right.append(field);
   const exists=!!editorLocalization.pages[p.id]?.[editingLanguageId];
   right.append(n('small','editor-language-note','Cette version sera publiée avec sa page.'));
  }
 }
 const outer=n('div','canvas-wrap'),canvas=n('div','canvas');

 if(!preview)canvas.append(sectionMenu(p,0));
 p.blocks.forEach((x,index)=>{
  const element=x.kind==='section'?renderSection(x,p):block(x,p);
  // The insertion target belongs to this block: moving the pointer onto
  // its blue + keeps the parent hovered and the control clickable.
  if(!preview)element.append(sectionMenu(p,index+1));
  canvas.append(element);
 });
 outer.append(canvas);right.append(outer);

 layout.append(right);mount.append(layout);
}
// M018-C: only the editorial content is copied, never participant entitlements.
 function m018DuplicatePage(q){
  if(!IS_STAGE||privateEdit||preview||!q)return;
  if(dirty){save();if(dirty)return}
  const group=q.placement==='footer'?'footer':q.group;
  const copy=editorPageModel.createPage(group,String(q.name||'Page')+' (copie)',crypto.randomUUID(),STAGE_SEED.celebrationId);
  copy.blocks=clone(q.blocks||[]);
  db.pages.splice(db.pages.indexOf(q)+1,0,copy);
  if(editorLocalization.pages[q.id])editorLocalization.pages[copy.id]=clone(editorLocalization.pages[q.id]);
  id=copy.id;tab=group==='page'?'pages':group;
  editingLanguageId='fr';clearLocaleView();selectedBlockId=null;
  mark();save();render();void serverSave();
  status.textContent='Copie en brouillon : aucun droit ni inscription transféré.';
 }
 async function m018CopyContentVersion(target){
  if(!IS_STAGE||privateEdit||target==='fr'||target===editingLanguageId)return;
  if(dirty){save();if(dirty)return}
  const canonical=canonicalPage();
  if(!canonical||!editorLocalization.registry.languages.some(lang=>lang.id===target))return;
  const source=editingLanguageId==='fr'?
   {name:canonical.name,blocks:clone(canonical.blocks||[])}:
   editorLocalization.pages[canonical.id]?.[editingLanguageId];
  if(!source){siteNotice('Cette version ne contient pas encore de contenu enregistré.');return}
  const current=editorLocalization.pages[canonical.id]||{};
  if(current[target]&&!(await siteConfirm('Remplacer le contenu de cette langue par une copie ?')))return;
  try{
   const next=setPageTranslation({...canonical,translations:current},
    editorLocalization.registry,target,{name:source.name,blocks:clone(source.blocks||[])});
   editorLocalization.pages[canonical.id]=next.translations;
   editingLanguageId=target;clearLocaleView();mark();save();render();void serverSave();
   status.textContent='Contenu copié dans cette langue, sans nouveaux droits.';
  }catch(error){siteNotice(error.message||String(error))}
 }
function pages(){pageWorkspace('page')}
function footerPages(){pageWorkspace('footer')}
// Only the reserved yearly slot may become a new D1 identity.
// The backend validates the 14-cycle key and a real D1 UNIQUE index.
async function prepareCanonicalCelebration(slot){
 if(!IS_STAGE||privateEdit||!slot||!cycleRegistry.validCycleYear(slot.cycleYear))return;
 if(dirty){save();if(dirty)return}
 try{
  ensureMemberPanel();
  if(db._serverPending){await serverSave();if(db._serverPending)return}
  const result=await memberPanel.commandContent('create-celebration',{
   archangel:slot.archangel,cycleYear:slot.cycleYear
  });
  if(result?.targetCelebration)location.assign(editorPageModel.editorUrl(result.targetCelebration));
  else siteNotice('Aucune nouvelle célébration créée.');
 }catch(error){siteNotice('Préparation impossible : '+(error.message||error))}
}
function celebrations(){
 if(!IS_STAGE){pageWorkspace('celebration');return}
 const selector=n('label','celebration-choice-field'),select=n('select','celebration-select');
 select.setAttribute('aria-label','Choisir la célébration');
 for(const entry of celebrationEntries()){
  const option=n('option','',celebrationLabel(entry));
  option.value=entry.id;option.selected=entry.id===String(window.__PREPARATION_SEED__.celebrationId);select.append(option);
 }
 select.onchange=()=>openCelebration(select.value);
 selector.append(select);w.append(selector);
 const selectedEntry=celebrationEntries().find(x=>x.id===String(window.__PREPARATION_SEED__.celebrationId));
 if(selectedEntry&&!preview){
  const publication=n('div','celebration-publication-controls');
  publication.append(n('strong','','Visibilité de cette célébration'));
  publication.append(publicationActions('celebration',selectedEntry));
if(adminMembersEnabled){
  publication.append(accessControls('celebration',selectedEntry));
  publication.append(b('Versions par catégorie',()=>showContentVersions(),'sm'));
 }
   publication.append(b('Dupliquer',()=>duplicateChoice(selectedEntry),'sm'));
   const versions=celebrationMetadata[String(STAGE_SEED.celebrationId)]?.versions||[];
   const versionList=n('details','m030-version-list');
   versionList.append(n('summary','','Versions de cette célébration (1'+(versions.length?' + '+versions.length:'')+')'));
   const baseline=n('p','m030-version-entry',celebrationLabel(selectedEntry)+' — Public — Français');
   versionList.append(baseline);
   for(const version of versions){
    const publicLabel=version.audience?.scope==='PUBLIC'?'Public':
      version.audience?.scope==='ALL_PRIVATE_TYPES'?'Privé — Tous les inscrits':
      'Privé — catégorie '+(availableCategories.find(c=>c.id===version.audience?.categoryId)?.name||version.audience?.categoryId||'');
    const lang=editorLocalization.registry.languages.find(l=>l.id===version.languageId)?.name||version.languageId;
    versionList.append(n('p','m030-version-entry',version.name+' — '+publicLabel+' — '+lang+' — Brouillon'));
   }
   publication.append(versionList);
  w.append(publication);
 }
 const workspace=n('div','celebration-editor');
 w.append(workspace);
 pageWorkspace('celebration',workspace);
 // Four archangels × 14 years: virtual, initially hidden slots.
 const catalogue=celebrationCatalog();
 const box=n('details','m030-planned-cycles'),summary=n('summary','','Célébrations prévues (2026–2039)');
 box.append(summary,n('p','hint','Les célébrations futures sont masquées. Préparez uniquement celle dont vous avez besoin.'));
 for(let year=cycleRegistry.CELEBRATION_CYCLE_START;year<=cycleRegistry.CELEBRATION_CYCLE_END;year++){
  const group=n('details','m030-cycle-group');
  group.append(n('summary','','Cycle '+year));
  for(const slot of catalogue.slots.filter(x=>x.cycleYear===year)){
   const line=n('div','m030-cycle-row');
   line.append(n('span','',slot.title),
    n('small','',slot.visibility==='published'?'Visible':'Masquée'));
   const action=slot.provisioned?
    b('Ouvrir',()=>openCelebration(slot.id),'sm'):
    b('Préparer',()=>void prepareCanonicalCelebration(slot),'sm');
   action.setAttribute('aria-label',(slot.provisioned?'Ouvrir ':'Préparer ')+slot.title);
   line.append(action);group.append(line);
  }
  box.append(group);
 }
 if(catalogue.duplicates.length||catalogue.unsupported.length)
  box.prepend(n('p','m030-catalogue-warning','D’anciennes célébrations en double sont encore présentes. Le nettoyage doit être terminé avant de préparer un nouveau cycle.'));
 w.append(box);
}
// Media usage is obtained from the shared server's draft AND published pages.
// Local scans cover edits not yet sent to the server.
function mediaLinksFor(record,related=[]){
 const entries=[],seen=new Set(),currentId=String(window.__PREPARATION_SEED__?.celebrationId||'101');
 function push(use){
  if(!use||!use.pageName)return;
  const cid=String(use.celebrationId||currentId),slug=String(use.slug||use.pageId||'');
  const key=(use.group==='page'?'page:':'celebration:'+cid+':')+String(use.pageId||slug);
  if(!slug||seen.has(key))return;
  seen.add(key);
  const general=use.group==='page';
  const knownCelebration=celebrationEntries().find(entry=>String(entry.id)===cid);
  const celebrationName=general?'Pages générales':
   String(use.name|| (knownCelebration?celebrationLabel(knownCelebration):'Célébration '+cid));
  entries.push({name:general?use.pageName:celebrationName+' · '+use.pageName,
   celebrationId:general?'general':cid,celebrationName,
   pageId:String(use.pageId||slug),pageName:String(use.pageName),
   usageStatus:['published','hidden','draft'].includes(use.usageStatus)?
    use.usageStatus:'published',
   href:'/__editor/voir-le-site?celebration='+encodeURIComponent(cid)+'&page='+encodeURIComponent(slug)});
 }
 for(const use of record.uses||[])push(use);
 for(const use of related)push(use);
 function visit(blocks,page,cid){
  for(const block of blocks||[]){
   if(block?.kind==='section'){for(const col of block.columns||[])visit(col,page,cid);continue}
   if(block?.src===record.src||block?.href===record.src||block?.cover===record.src)
    push({pageId:page.id,pageName:page.name,celebrationId:cid,group:page.group,
     slug:page.group==='page'?page.id:(page.id.endsWith('-'+cid)?page.id.slice(0,-cid.length-1):page.id),
     name:String(window.__PREPARATION_SEED__?.archangel||'Célébration')+' '+String(window.__PREPARATION_SEED__?.year||''),
     usageStatus:page.visibility==='hidden'?'hidden':page.visibility==='draft'?'draft':'published'});
  }
 }
 for(const page of db.pages||[])visit(page.blocks,page,currentId);
 return entries;
}
function libraryTypeLabel(record){
 const name=String(record.name||'')+' '+String(record.src||'');
 if(/\.pdf(?:[?#\s]|$)/i.test(name))return 'PDF';
 if(/\.txt(?:[?#\s]|$)/i.test(name))return 'Texte';
 if(/\.csv(?:[?#\s]|$)/i.test(name))return 'Tableau CSV';
 if(/\.(?:doc|docx|odt|rtf)(?:[?#\s]|$)/i.test(name))return 'Document';
 if(/\.zip(?:[?#\s]|$)/i.test(name))return 'Archive ZIP';
 if(/\.json(?:[?#\s]|$)/i.test(name))return 'Données';
 return 'Fichier';
}
function libraryTitle(card,name,src){
 const heading=n('h3','media-card-title');
 if(src){
  const link=n('a','media-open-link',name);link.href=src;
  link.target='_blank';link.rel='noopener noreferrer';heading.append(link);
 }else heading.textContent=name;
 card.append(heading);
}
function libraryPicture(card,name,src,unused){
 if(!src)return;
 // Every thumbnail stays a regular clickable link, including files no longer
 // referenced by a visible page. Do not cover the preview with a ribbon.
 const link=n('a','media-picture-link');link.href=src;
 link.target='_blank';link.rel='noopener noreferrer';link.title='Ouvrir '+name;
 const img=n('img','library-thumb');img.src=src;img.alt=name;img.loading='lazy';link.append(img);
 card.append(link);
}
function libraryUnusedText(card,unused,hasImage){
 // No "Inutilisé" badge: accurate page references appear below the image.
}
function libraryLocationLinks(card,links,usageUnknown=false){
 const box=n('div','file-usage-links');
 if(!links.length)box.append(n('span','file-location-nowhere',
  usageUnknown?'Référence à vérifier':'N’apparaît nulle part'));
 for(const item of links){
  const state=['hidden','draft','published'].includes(item.usageStatus)?
    item.usageStatus:'published';
  const suffix=state==='hidden'?' (masquée)':state==='draft'?' (brouillon)':'';
  const link=n('a','file-location-link file-location-'+state,item.name+suffix+' ↗');
  link.href=item.href;link.target='_blank';link.rel='noopener noreferrer';
  box.append(link);
 }
 card.append(box);
}
function attachChosenAudio(record){
 if(!chosenBlock||chosenBlock.kind!=='audio')return false;
 const src=String(record.src||'');
 if(!/^\/media\/(?!.*\.\.)[^?#]+\.(?:mp3|wav)$/i.test(src)){
  status.textContent='Choisissez un MP3 ou WAV hébergé sur le site.';
  return false;
 }
 chosenBlock.src=src;delete chosenBlock.remoteKey;
 if(!chosenBlock.text||chosenBlock.text==='MP3 à choisir')chosenBlock.text=String(record.name||'Enregistrement audio').slice(0,180);
 chosenBlock=null;selectedBlockId=null;
 mark();tab=mediaReturnTab;render();
 status.textContent='✓ Lecteur audio ajouté. Enregistrez puis publiez la page.';
 return true;
}
// Preview the existing URL: same cookies, ACL and Range gateway as the site.
function libraryPreview(card,name,src,category){
 if(!src||!['audios','videos','pdf'].includes(category))return;
 const box=n('div','library-preview');
 if(category==='pdf'){
  const url=new URL(src,location.href);
  if(url.origin===location.origin||url.protocol==='blob:'){
  const details=n('details'),summary=n('summary','','Prévisualiser le PDF');
  details.append(summary);
  details.addEventListener('toggle',()=>{
   if(!details.open||details.dataset.loaded)return;
   // Embedded documents stay on the authenticated origin. External PDFs open by link.
   const url=new URL(src,location.href);
   if(url.origin!==location.origin&&url.protocol!=='blob:')return;
   const frame=n('iframe');frame.title='Aperçu : '+name;frame.src=src;
   frame.loading='lazy';details.append(frame);details.dataset.loaded='true';
  });box.append(details);
  }
 }else{
  const player=n(category==='audios'?'audio':'video');
  player.controls=true;player.preload='metadata';player.src=src;
  player.setAttribute('aria-label',name);
  if(category==='videos')player.playsInline=true;
  player.addEventListener('play',()=>document.querySelectorAll('.library-preview audio,.library-preview video').forEach(other=>{if(other!==player)other.pause()}));
  player.addEventListener('error',()=>{
   if(!box.querySelector('.hint'))box.append(n('p','hint','Lecture indisponible : vérifiez votre connexion, votre accès ou le format du fichier.'));
  });box.append(player);
 }
 const open=n('a','media-open-link','Ouvrir '+(category==='pdf'?'le PDF':'le fichier')+' ↗');
 open.href=src;open.target='_blank';open.rel='noopener noreferrer';box.append(open);card.append(box);
}
let mediaSearch='',mediaCelebrationFilter='all',mediaPageFilter='all',mediaVideoTypeFilter='all',mediaSort='recent';
function media(){
 if(IS_STAGE&&!remoteMediaLoading&&!globalMediaLoaded)void refreshGlobalMedia();
 if(!globalFilesLoading)
  loadGlobalFiles().then(()=>{if(tab==='media'&&!document.querySelector('.audio-import-section[open]'))render()});
 // Ignore historical inline paragraphs, obsolete descriptions and navigation links.
 const historical=(globalFiles||publicFiles().map(r=>({...r,uses:
  (r.pages||[]).map(name=>filePageRef(window.__PREPARATION_SEED__,name)).filter(Boolean)})))
  .filter(r=>typeof r.src==='string'&&r.src.length>0&&r.category!=='links'&&!hiddenMediaUrls.has(r.src));
 const {local,remote,usedUrls,countFor}=mediaCatalogue.libraryCollections(
  historical,[...fileRecords.values()],globalMedia);
 const tabs=n('div','file-category-tabs');
 for(const [value,label] of [['all','Tous'],['images','Images'],['autres','Documents'],['audios','Audios'],['videos','Vidéos']]){
  const count=value==='all'?['images','audios','videos','autres','pdf'].reduce((sum,key)=>sum+countFor(key),0):countFor(value)+(value==='autres'?countFor('pdf'):0);
  const button=b(label+' ('+count+')',()=>{mediaCategory=value;render()},
   mediaCategory===value?'primary sm':'sm');
  button.dataset.fileCategory=value;button.setAttribute('aria-pressed',String(mediaCategory===value));tabs.append(button);
 }
 w.append(n('h2','page-title','Médiathèque'));
 w.append(tabs);
 const external=b('＋ Référencer un média externe',()=>void createExternalMedia(),'sm');
 w.append(external);
 
 
 if(mediaCategory==='audios'){
  const row=n('div','audio-type-upload-selector'),label=n('label','','Type de MP3 : ');
  const select=n('select','audio-type-select');
  select.setAttribute('aria-label','Type de MP3 à importer');
  for(const type of currentAudioTypes()){
   const opt=n('option','',type);opt.value=type;select.append(opt);
  }
  if(!currentAudioTypes().includes(selectedAudioType))selectedAudioType='Autres';
  select.value=selectedAudioType;select.onchange=()=>{selectedAudioType=select.value};
  const add=b('＋ Créer un type',()=>void createAudioType(),'sm');
  add.dataset.action='create-audio-type';
  label.append(select);row.append(label,add);w.append(row);
 }
 if(mediaCategory==='videos'){
  const row=n('div','audio-type-upload-selector'),label=n('label','','Type de vidéo : ');
  const select=n('select','audio-type-select');
  select.setAttribute('aria-label','Filtrer les vidéos par type');
  for(const type of ['all',...DEFAULT_VIDEO_TYPES]){
   const opt=n('option','',type==='all'?'Tous les types':type);opt.value=type;select.append(opt);
  }
  select.value=mediaVideoTypeFilter;select.onchange=()=>{mediaVideoTypeFilter=select.value;render()};
  label.append(select);row.append(label);w.append(row);
 }
 const importButton=b(mediaCategory==='audios'?'＋ Importer un MP3':'＋ Importer',()=>{
  const picker=el('asset-file-picker');
  picker.accept=mediaCategory==='audios'?'.mp3,audio/mpeg':
   '.pdf,.txt,.docx,.jpg,.jpeg,.png,.webp,.mp3,.wav';
  picker.click();
 },'sm');
 importButton.disabled=!IS_STAGE&&!storageReady;importButton.dataset.action='upload-file';w.append(importButton);
 {
  const label=n('p','media-upload-feedback',mediaUploadState?.message||'');
  label.id='media-upload-feedback';label.setAttribute('role','status');label.setAttribute('aria-live','polite');w.append(label);
  const bar=n('progress','media-upload-progress');
  bar.id='media-upload-progress';bar.max=100;
  bar.value=mediaUploadState?.percent||0;bar.hidden=!mediaUploadState;
  bar.setAttribute('aria-label','Progression de l’import');w.append(bar);
 }
 const search=n('input','media-search');search.type='search';search.placeholder='Rechercher un fichier';
 search.setAttribute('aria-label','Rechercher un fichier');search.value=mediaSearch;w.append(search);
 // Saved pages AND published pages count, including hidden and drafts.
 const allUses=[...remote.flatMap(item=>mediaLinksFor(item)),
  ...historical.flatMap(item=>{
   const source=remote.find(x=>x.src===item.src);
   return mediaLinksFor(source||item,fileUses(item));
  })];
 const celebrations=new Map([['general','Pages générales']]);
 for(const use of allUses)
  if(use?.celebrationId)celebrations.set(use.celebrationId,use.celebrationName);
 const filterRow=n('div','audio-type-upload-selector media-page-filters');
 const celebrationField=n('label','','Célébration / site : ');
 const celebrationSelect=n('select');celebrationSelect.setAttribute('aria-label','Filtrer par célébration ou pages générales');
 const choices=[['all','Toutes les célébrations et pages'],...celebrations.entries()];
 if(!choices.some(([key])=>key===mediaCelebrationFilter))mediaCelebrationFilter='all';
 for(const [value,label] of choices){
  const option=n('option','',label);option.value=value;celebrationSelect.append(option);
 }
 celebrationSelect.value=mediaCelebrationFilter;celebrationField.append(celebrationSelect);
 const pageField=n('label','','Page : ');
 const pageSelect=n('select');pageSelect.setAttribute('aria-label','Filtrer les fichiers par page');
 const refreshPages=()=>{
  pageSelect.replaceChildren();const options=new Map();
  for(const use of allUses)
   if(use?.pageId&&(mediaCelebrationFilter==='all'||use.celebrationId===mediaCelebrationFilter))
    options.set(use.celebrationId+'|'+use.pageId,use.name);
  if(mediaPageFilter!=='all'&&!options.has(mediaPageFilter))mediaPageFilter='all';
  for(const [value,label] of [['all','Toutes les pages'],...options.entries()]){
   const option=n('option','',label);option.value=value;pageSelect.append(option);
  }
  pageSelect.value=mediaPageFilter;
 };
 refreshPages();pageField.append(pageSelect);filterRow.append(celebrationField,pageField);const filters=n('details','media-filters');filters.append(n('summary','','Filtres et tri'),filterRow);filters.open=mediaCelebrationFilter!=='all'||mediaPageFilter!=='all';w.append(filters);
 const sorting=n('label','audio-type-upload-selector','Trier : '),sort=n('select');
 sort.setAttribute('aria-label','Trier les fichiers de la médiathèque');
 for(const [key,label] of [['name','Nom A → Z'],['recent','Date : récent d’abord'],['oldest','Date : ancien d’abord']]){
  const o=n('option','',label);o.value=key;sort.append(o);
 }
 sort.value=mediaSort;sort.onchange=()=>{mediaSort=sort.value;render()};sorting.append(sort);filters.append(sorting);
 const cards=n('div','cards');
 const filterCards=()=>{
  const query=mediaSearch.trim().toLocaleLowerCase('fr');let visible=0;
  for(const card of cards.children){
   const uses=card._mediaUses||[];
   const byPlace=(mediaCelebrationFilter==='all'&&mediaPageFilter==='all')||
    uses.some(use=>(mediaCelebrationFilter==='all'||use.celebrationId===mediaCelebrationFilter)&&
     (mediaPageFilter==='all'||use.celebrationId+'|'+use.pageId===mediaPageFilter));
   const byType=mediaCategory!=='videos'||mediaVideoTypeFilter==='all'||card._videoType===mediaVideoTypeFilter;
   const byName=(card.querySelector('h3')?.textContent||'').toLocaleLowerCase('fr').includes(query)||
    uses.some(use=>String(use.name||'').toLocaleLowerCase('fr').includes(query));
   card.hidden=!(byPlace&&byType&&byName);if(!card.hidden)visible++;
  }
  empty.hidden=visible>0;
 };
 celebrationSelect.onchange=()=>{mediaCelebrationFilter=celebrationSelect.value;mediaPageFilter='all';refreshPages();filterCards()};
 pageSelect.onchange=()=>{mediaPageFilter=pageSelect.value;filterCards()};
 search.oninput=()=>{mediaSearch=search.value;filterCards()};
 const matches=category=>mediaCategory==='all'||category===mediaCategory||mediaCategory==='autres'&&category==='pdf';
 for(const record of remote.filter(x=>matches(mediaCategoryOf(x))&&!usedUrls.has(x.src))){
  const refs=mediaLinksFor(record);
  const unused=record.canDelete===true&&refs.length===0;
  const hasImage=record.type==='image';
  const card=n('article','card global-media-card'+(unused?' unused-file':''));
  card.dataset.mediaId=record.id;card.dataset.usage=unused?'unused':'used';
  libraryTitle(card,record.name,record.src);
  card.append(n('small','media-format-label',
   ({image:'Image',pdf:'PDF',audio:'Audio',video:'Vidéo'})[record.type]||'Fichier'));
  if(hasImage)libraryPicture(card,record.name,record.src,unused);
  if(mediaCategory==='audios'&&record.type==='audio'){
   const row=n('div','audio-type-file-selector'),label=n('label','','Type : ');
   const select=n('select','audio-type-select');
   select.setAttribute('aria-label','Type de l’audio '+record.name);
   for(const type of currentAudioTypes()){
    const opt=n('option','',type);opt.value=type;select.append(opt);
   }
   select.value=currentAudioTypes().includes(record.audioType)?record.audioType:inferredAudioType(record.name);
   select.onchange=()=>void saveAudioTypeForMedia(record,select.value).catch(e=>{
    siteNotice(e.message||'Type non enregistré');render();
   });
   label.append(select);row.append(label);card.append(row);
  }
  libraryPreview(card,record.name,record.src,record.category||mediaCategoryOf(record));
  if(mediaCategory==='videos'&&record.type==='video'){
   const label=n('label','audio-type-file-selector','Type : ');
   const select=n('select','audio-type-select');
   select.setAttribute('aria-label','Type de vidéo '+record.name);
   for(const type of DEFAULT_VIDEO_TYPES){const opt=n('option','',type);opt.value=type;select.append(opt)}
   select.value=videoTypeForMedia(record);
   select.onchange=()=>void saveVideoTypeForMedia(record,select.value).catch(e=>{
    siteNotice(e.message||'Type vidéo non enregistré');render();
   });
   label.append(select);card.append(label);
  }
  libraryUnusedText(card,unused,hasImage);
  libraryLocationLinks(card,refs,record.usageUnknown===true);
  const controls=n('div','file-actions');
  if(chosenBlock&&mediaCategory==='audios'&&record.type==='audio')
   controls.append(b('Insérer dans le lecteur',()=>attachChosenAudio(record),'sm primary'));
  controls.append(b('Renommer',()=>void renameMedia(record),'sm'));
  if(record.type==='image')
   controls.append(b('Supprimer',()=>void removeMediaFromAdmin(record,refs),'sm'));
  else if(record.canDelete===true)
   controls.append(b('Supprimer',()=>void deleteGlobalMedia(record),'sm'));
  card.append(controls);
  card._mediaUses=refs;card._videoType=record.type==='video'?videoTypeForMedia(record):'';
  card._sortName=String(record.name||'');card._sortDate=String(record.createdAt||'');
  cards.append(card);
 }
 for(const record of historical.filter(x=>matches(x.category))){
  const remoteCopy=remote.find(x=>x.src===record.src&&matches(mediaCategoryOf(x)));
  const refs=mediaLinksFor(remoteCopy||record,fileUses(record));
  // The historical collection is not an authoritative inventory of every
  // unpublished, multilingual or private reference. Never mark it unused.
  const unused=false;
  const hasImage=record.category==='images';
  const card=n('article','card historic-file'+(unused?' unused-file':''));
  card.dataset.publicFileId=record.id;card.dataset.fileCategory=record.category;
  card.dataset.usage=unused?'unused':'used';
  const displayName=remoteCopy?.name||record.name;
  libraryTitle(card,displayName,record.src);
  if(record.category==='autres')
   card.append(n('small','media-format-label',libraryTypeLabel(record)));
  if(hasImage)libraryPicture(card,displayName,record.src,unused);
  libraryPreview(card,displayName,record.src,record.category||mediaCategoryOf(record));
  libraryUnusedText(card,unused,hasImage);
  libraryLocationLinks(card,refs);
  if(chosenBlock&&mediaCategory==='audios'&&record.category==='audios')
   card.append(b('Insérer dans le lecteur',()=>attachChosenAudio(record),'sm primary'));
  const historicalActions=n('div','file-actions');
  const known=remoteCopy||{id:(record.category==='images'?'image':record.category==='audios'?'audio':record.category==='videos'?'video':record.category==='pdf'?'pdf':'file')+'|'+record.src,
   name:displayName,src:record.src,type:record.category==='images'?'image':record.category==='audios'?'audio':record.category==='videos'?'video':record.category==='pdf'?'pdf':'file'};
  historicalActions.append(b('Renommer',()=>void renameMedia(known),'sm'));
  if(hasImage)historicalActions.append(b('Supprimer',()=>void removeMediaFromAdmin(known,refs),'sm'));
  if(mediaCategory==='videos'&&known.type==='video'){
   const label=n('label','audio-type-file-selector','Type : ');
   const sel=n('select','audio-type-select');
   sel.setAttribute('aria-label','Type de vidéo '+displayName);
   for(const type of DEFAULT_VIDEO_TYPES){const opt=n('option','',type);opt.value=type;sel.append(opt)}
   sel.value=videoTypeForMedia(known);
   sel.onchange=()=>void saveVideoTypeForMedia(known,sel.value).catch(error=>{
    siteNotice(error.message||'Type non enregistré');render();
   });
   label.append(sel);card.append(label);
  }
  card.append(historicalActions);
  card._mediaUses=refs;card._videoType=known.type==='video'?videoTypeForMedia(known):'';
  card._sortName=String(displayName||'');card._sortDate=String(record.createdAt||'');
  cards.append(card);
 }
 for(const record of local.filter(x=>matches(localCategory(x))&&!hiddenFileIds.has(x.id))){
  const localUrl=assetUrls.get(record.id)||'';
  const refs=fileUsages(record.id),unused=refs.length===0,hasImage=localCategory(record)==='images';
  const card=n('article','card'+(unused?' unused-file':''));card.dataset.fileId=record.id;
  card.dataset.usage=unused?'unused':'used';
  libraryTitle(card,record.name,localUrl);
  card.append(n('small','media-origin-label',Math.round(record.size/1024)+' Ko'));
  if(mediaCategory==='autres')
   card.append(n('small','media-format-label',libraryTypeLabel(record)));
  if(hasImage)libraryPicture(card,record.name,localUrl,unused);
  libraryPreview(card,record.name,localUrl,String(record.type||'').startsWith('video/')?'videos':localCategory(record));
  libraryUnusedText(card,unused,hasImage);
  const locations=n('div','file-usage-links');
  for(const use of refs)locations.append(n('p','',use.page));
  card.append(locations);
  const actions=n('div','file-actions');
  actions.append(b('Renommer',async()=>{
   const name=String((await sitePrompt('Renommer ce fichier :',record.name))||'').trim();
   if(!name||name.length>120)return;
   const changed={...record,name};await fileOperation('put',changed);
   fileRecords.set(record.id,changed);render();
  },'sm'));
  if(unused){
   const del=b('Supprimer',()=>deleteFile(record),'sm');
   del.dataset.action='delete-unused-file';actions.append(del);
  }else if(hasImage){
   actions.append(b('Supprimer',async()=>{
    if(!(await siteConfirm('Retirer cette image de la médiathèque locale ? Elle restera sur les pages qui l’utilisent pour éviter une image cassée.')))return;
    hiddenFileIds.add(record.id);
    try{localStorage.setItem('celebrations-files-hidden-v1',JSON.stringify([...hiddenFileIds]))}catch{}
    render();
   },'sm'));
  }
  card.append(actions);
  card._mediaUses=refs.map(x=>({celebrationId:'general',pageId:x.page,pageName:x.page,name:x.page}));
  card._sortName=String(record.name||'');card._sortDate=String(record.createdAt||'');
  cards.append(card);
 }
 // Visual sorting only: no storage URL, page or publication is changed.
 for(const card of [...cards.children].sort((a,b)=>mediaSort==='name'?
  (a._sortName||'').localeCompare(b._sortName||'','fr',{numeric:true}):
  mediaSort==='recent'?(b._sortDate||'').localeCompare(a._sortDate||''):
  (a._sortDate||'').localeCompare(b._sortDate||'')))cards.append(card);
 const empty=n('p','hint','Aucun fichier ne correspond à votre recherche.');w.append(cards,empty);filterCards();
 if(mediaCategory==='audios'&&window.__STAGING_AUDIO__&&!LIVE_MEDIA_UPLOAD_HOST){
  const details=n('details','audio-import-section'),summary=n('summary','','Importer MP3 / WAV');
  details.append(summary);w.append(details);
  details.addEventListener('toggle',()=>{
   if(!details.open||details.dataset.loaded)return;
   details.dataset.loaded='true';
   // The file library manages files; insertion takes place only from a page editor.
   window.__STAGING_AUDIO__.render(details,{usages:cloudAudioUsages});
  });
 }
 if(globalFilesLoading&&!globalFiles)w.append(n('p','file-loading','Chargement…'));
}
/* Entire administration guide: static instructions, no remote services or writes.
   Each topic documents controls that exist in the live editor. */
const GUIDE_TOPICS=[
 {
  "group": "Démarrer",
  "title": "Ouvrir l’administration",
  "info": "Tout se gère dans le site existant, sans second tableau de bord.",
  "steps": [
   "Sur le site, cliquez sur « Administration », en bas de page.",
   "Entrez votre code d’accès. L’œil permet de l’afficher pendant la saisie.",
   "Utilisez le menu de gauche pour ouvrir Pages, Célébrations, Médiathèque, Paramètres ou Mode d’emploi."
  ],
  "note": "L’étoile en haut ouvre le site public dans un autre onglet. Gardez votre code personnel privé."
 },
 {
  "group": "Démarrer",
  "title": "Enregistrer, prévisualiser, publier",
  "info": "Enregistrer un brouillon ne le rend pas public.",
  "steps": [
   "Modifiez le contenu, puis cliquez sur « Enregistrer ».",
   "Vérifiez que le serveur confirme la sauvegarde. Le message « enregistré dans ce navigateur » seul ne suffit pas pour retrouver le travail ailleurs.",
   "Utilisez « Aperçu du brouillon » pour vérifier le résultat avant de le publier.",
   "Dans les réglages de la page, choisissez « Visible » et publiez explicitement lorsque c’est prêt.",
   "Le bouton « Annuler » revient sur la dernière modification de l’éditeur."
  ],
  "note": "Une page masquée ou en brouillon n’apparaît pas comme page publique. L’enregistrement et la publication sont deux actions différentes."
 },
 {
  "group": "Pages",
  "title": "Choisir et organiser ses pages",
  "info": "L’accueil, les pages ordinaires, les pages du bas et les célébrations se gèrent de la même manière.",
  "steps": [
   "Ouvrez Pages, Pages de bas de page ou Célébrations, puis choisissez la page dans la liste.",
   "Cliquez sur « + Page » pour en créer une. Dans Célébrations, choisissez d’abord la célébration concernée.",
   "Le menu ⋯ à côté d’une page permet notamment de modifier son nom dans le menu, de la déplacer, de la dupliquer ou de supprimer une page autorisée.",
   "Le nom du menu est indépendant des titres et textes écrits dans la page.",
   "Le titre « Ronde des Archanges Universelle » ramène le visiteur à l’accueil."
  ],
  "note": "« Accueil général » reste la page d’accueil. Les pages de bas de page sont liées en bas du site."
 },
 {
  "group": "Pages",
  "title": "Visible, masquée ou brouillon",
  "info": "Le réglage de visibilité se trouve dans la roue dentée ⚙ de la page.",
  "steps": [
   "« Visible » : la page publiée peut être consultée par les personnes autorisées.",
   "« Masquée » : la page ne s’affiche plus aux visiteurs mais reste dans l’administration.",
   "« Brouillon » : vous préparez la page sans publier ce contenu.",
   "Cliquez hors de la roue dentée (ou appuyez sur Échap sur ordinateur) pour fermer les réglages."
  ],
  "note": "Les permissions « Public / Privé » sont différentes de la visibilité. Une page visible mais privée reste réservée aux membres autorisés."
 },
 {
  "group": "Pages",
  "title": "Construire une page avec les + bleu et vert",
  "info": "Le + bleu ajoute une zone, le + vert ajoute un élément dans une zone.",
  "steps": [
   "Utilisez le + bleu pour ajouter une zone simple ou à deux colonnes.",
   "Utilisez le + vert dans la zone pour ajouter un titre, du texte, une image, un bouton, un audio ou une vidéo.",
   "Touchez un élément pour l’éditer, le déplacer, le dupliquer ou le supprimer.",
   "Utilisez les commandes de la zone pour changer les colonnes, les bordures et les espacements.",
   "Sur téléphone, les deux colonnes se présentent l’une sous l’autre."
  ],
  "note": "Supprimer un bloc de page ne supprime pas automatiquement son image du stockage."
 },
 {
  "group": "Pages",
  "title": "Mettre en forme les textes et les images",
  "info": "Le contenu se modifie directement dans la page.",
  "steps": [
   "Cliquez sur un texte pour l’écrire et utiliser les réglages de gras, italique, taille, couleur ou alignement.",
   "Pour une image, utilisez « Télécharger une image » ou « Images du site » pour réemployer une image existante.",
   "Choisissez la taille de l’image avec le réglage de largeur.",
   "Cochez « Prendre toute la largeur de la page (sans marge) » pour une image directement dans la page.",
   "Enregistrez puis vérifiez le résultat sur ordinateur et téléphone."
  ],
  "note": "Les images conservent leurs proportions. Dans une colonne, l’image ne dépasse pas la largeur de la colonne."
 },
 {
  "group": "Pages",
  "title": "Personnaliser l’accueil",
  "info": "La page d’accueil utilise les mêmes éléments que les autres pages.",
  "steps": [
   "Modifiez librement les textes, les photos et les zones de « Accueil général ».",
   "Si un titre ou une image ne vous convient plus, vous pouvez le retirer : il n’est pas automatiquement recréé.",
   "Dans la roue dentée de l’accueil, ouvrez « Bouton sur l’image d’accueil » pour modifier son texte et son aspect.",
   "Le bouton placé sur l’image mène à la page suivante du site."
  ],
  "note": "La photo d’accueil s’affiche entièrement, sans recadrage, avec une mise en page adaptée au téléphone."
 },
 {
  "group": "Célébrations",
  "title": "Créer et publier une célébration",
  "info": "Chaque célébration possède ses propres pages et son programme.",
  "steps": [
   "Ouvrez « Célébrations » et choisissez une célébration existante.",
   "Dans « Célébrations prévues », ouvrez une année et choisissez « Préparer » pour son cycle.",
   "Modifiez les pages de la célébration, puis enregistrez.",
   "Publiez la célébration et ses pages uniquement lorsque le contenu est prêt."
  ],
  "note": "Une célébration préparée ne devient pas publique automatiquement."
 },
 {
  "group": "Médiathèque",
  "title": "Retrouver une image ou un document",
  "info": "Les fichiers téléchargés sont conservés dans la médiathèque même après retrait d’une page.",
  "steps": [
   "Ouvrez « Médiathèque » dans l’administration.",
   "Choisissez Images, Audios, Vidéos ou Documents et utilisez la recherche par nom.",
   "Cliquez directement sur la miniature ou le nom d’un fichier pour l’ouvrir.",
   "Sous le fichier, les pages où il se trouve sont listées et cliquables.",
   "Vert : page visible ; gris avec « (masquée) » : page masquée ; orange avec « (brouillon) » : page non publiée."
  ],
  "note": "« N’apparaît nulle part » signifie qu’aucune utilisation n’est retrouvée. « Référence à vérifier » signale une utilisation ancienne ou privée qu’on ne peut pas localiser avec certitude."
 },
 {
  "group": "Médiathèque",
  "title": "Importer et réutiliser des fichiers",
  "info": "Un fichier importé peut servir dans plusieurs pages sans avoir à être téléchargé plusieurs fois.",
  "steps": [
   "Dans la médiathèque, choisissez une catégorie puis « + Importer ».",
   "Pour placer une image dans une page, ajoutez un élément Image puis utilisez « Images du site ».",
   "Pour associer un son, ajoutez un lecteur audio puis choisissez le fichier enregistré.",
   "Les MP3 peuvent être importés jusqu’à 200 Mo. Pour les fichiers volumineux, une barre indique la progression.",
   "Enregistrez la page après avoir choisi le fichier."
  ],
  "note": "Un fichier conservé dans l’administration n’est pas automatiquement accessible au public : les accès privés sont respectés."
 },
 {
  "group": "Médiathèque",
  "title": "Faire de la place sans perdre ses images",
  "info": "La médiathèque distingue les fichiers réellement inutilisés de ceux qui restent nécessaires.",
  "steps": [
   "Regardez les pages indiquées sous l’image avant de supprimer quoi que ce soit.",
   "Les images retirées d’une page, ou d’une page supprimée, restent dans la médiathèque.",
   "Lorsque la suppression est sans danger et autorisée, le bouton « Supprimer » apparaît.",
   "Cliquez sur « Supprimer », puis confirmez « Êtes-vous sûr de vouloir supprimer… ? ».",
   "Si le bouton n’apparaît pas, le fichier est utilisé, partagé ou encore protégé contre une suppression incertaine."
  ],
  "note": "La suppression définitive d’un fichier est différente du retrait de ce fichier d’une page."
 },
 {
  "group": "Membres et langues",
  "title": "Gérer le public et les membres",
  "info": "Vous pouvez garder des pages publiques et réserver d’autres contenus à des inscrits.",
  "steps": [
   "Dans Paramètres, activez « Gestion des membres et des accès privés » pour voir ces commandes.",
   "Ouvrez « Membres et espaces » pour gérer les personnes et les espaces accessibles.",
   "Choisissez « Public » pour les visiteurs, ou « Privé » et les catégories autorisées pour une page réservée.",
   "Une célébration privée peut afficher son titre sans dévoiler ses contenus.",
   "Masquer l’interface de gestion des membres ne transforme pas les contenus privés en contenus publics."
  ],
  "note": "Ne changez pas les droits d’accès lorsque vous souhaitez seulement masquer une page."
 },
 {
  "group": "Membres et langues",
  "title": "Préparer d’autres langues",
  "info": "Les langues sont facultatives : l’éditeur reste simple en français par défaut.",
  "steps": [
   "Dans Paramètres, ouvrez « Gestion des langues (facultatif) ».",
   "Activez l’affichage des outils de traduction uniquement si vous en avez besoin.",
   "Choisissez la langue et préparez le texte correspondant à la page ou célébration.",
   "Enregistrez puis publiez explicitement la version destinée aux visiteurs."
  ],
  "note": "Aucune traduction automatique n’est réalisée ; les textes manquants utilisent le contenu de repli prévu par le site."
 },
 {
  "group": "Aide",
  "title": "Si une modification n’apparaît pas",
  "info": "Les situations les plus fréquentes se règlent sans supprimer de données.",
  "steps": [
   "Vérifiez que vous êtes sur la bonne page et la bonne langue.",
   "Confirmez que « Enregistrer » a bien enregistré sur le serveur.",
   "Vérifiez la visibilité (visible, masquée ou brouillon) et l’accès (public ou privé).",
   "Actualisez ensuite le site public ; essayez l’aperçu du brouillon si la page n’est pas encore publiée.",
   "Si un fichier ne s’ouvre pas, vérifiez que vous êtes connecté à l’administration et que vous disposez de l’autorisation."
  ],
  "note": "Ne supprimez pas des images ou des pages pour résoudre un simple problème d’affichage."
 }
];

function userGuide(){
 const root=n('section','editor-guide'),header=n('header','guide-intro');
 header.append(n('h1','','Mode d’emploi du site'),n('p','',
  'L’essentiel pour gérer les pages, les célébrations et la médiathèque. Choisissez une rubrique ou recherchez un mot.'));
 const bar=n('div','guide-controls'),input=n('input','guide-search');
 input.type='search';input.placeholder='Rechercher : image, colonne, PDF, enregistrement…';
 input.setAttribute('aria-label','Rechercher dans le mode d’emploi');
 const count=n('span','guide-count');
 const all=b('Tout ouvrir',()=>setAll(true),'sm'),none=b('Tout fermer',()=>setAll(false),'sm');
 bar.append(input,all,none,count);root.append(header,bar);
 const results=n('div','guide-results'),empty=n('p','guide-empty','Aucune rubrique trouvée. Essayez un autre mot.');
 root.append(results,empty);w.append(root);
 const fold=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const topics=[];
 for(const topic of GUIDE_TOPICS){
  const details=n('details','guide-topic'),summary=n('summary','guide-topic-title',topic.title);
  const description=n('p','guide-topic-info',topic.info);
  const ordered=n('ol','guide-topic-steps');
  for(const step of topic.steps)ordered.append(n('li','',step));
  details.append(summary,description,ordered);
  if(topic.note)details.append(n('p','guide-topic-note','À retenir : '+topic.note));
  topics.push({topic,details,haystack:fold([topic.group,topic.title,topic.info,
    ...topic.steps,topic.note||''].join(' '))});
 }
 function setAll(open){
  for(const x of topics)if(!x.details.hidden)x.details.open=open;
 }
 function display(){
  const query=fold(input.value.trim()),words=query.split(/\s+/).filter(Boolean);
  results.replaceChildren();
  let shown=0,group='',groupRoot=null;
  for(const item of topics){
   const visible=words.every(word=>item.haystack.includes(word));
   item.details.hidden=!visible;
   if(!visible)continue;
   if(group!==item.topic.group){
    group=item.topic.group;
    const wrapper=n('section','guide-group');
    const heading=n('h2','',group);
    groupRoot=n('div','guide-group-topics');
    wrapper.append(heading,groupRoot);results.append(wrapper);
   }
   item.details.open=words.length>0;
   groupRoot.append(item.details);shown++;
  }
  count.textContent=shown+' rubrique'+(shown>1?'s':'');
  empty.hidden=shown>0;
 }
 input.addEventListener('input',display);
 display();
}

// Preserve an unsaved menu label if an unrelated editor hydration rerenders Settings.
let navLabelDraft=null;
function settings(){
 // A single persisted switch; changing it never writes access policies.
 const mode=n('section','settings-actions m021b-admin-mode');
 const modeCss=n('style');modeCss.nonce=document.querySelector('script[nonce]')?.nonce||'';
 modeCss.textContent='.m021b-admin-mode{border:1px solid #cad7d8;border-radius:12px;padding:14px;margin:0 0 16px;max-width:790px}.m021b-mode-choice{display:flex;align-items:center;gap:12px;min-height:46px;cursor:pointer;font-weight:600}.m021b-mode-choice input{flex:0 0 auto;min-width:22px;min-height:22px;accent-color:#246a59}.m021b-admin-mode p{margin:.4rem 0;line-height:1.45}.m021-private-warning{color:#805316;background:#fff7dd;padding:.6rem;border-radius:8px;font-size:.93rem}.stage-editor [data-tab="members-spaces"][hidden]{display:none!important}@media(max-width:600px){.m021b-admin-mode{padding:12px}.m021b-mode-choice{align-items:flex-start}}';
 const modeTitle=n('h2','','Mode de l’administration'),modeLabel=n('label','m021b-mode-choice');
 const modeCheck=n('input');modeCheck.type='checkbox';modeCheck.checked=adminMembersEnabled;
 modeCheck.disabled=!adminModeLoaded;
 modeCheck.setAttribute('aria-label','Activer la gestion des membres et des accès privés');
 modeLabel.append(modeCheck,n('span','','Activer la gestion des membres et des accès privés'));
 const modeHelp=n('p','',adminMembersEnabled?
  'Mode complet : membres, catégories et autorisations privées accessibles.':
  'Mode simplifié : uniquement les fonctions nécessaires au site public.');
 const modeStatus=n('p');modeStatus.setAttribute('role','status');
 if(!adminModeLoaded)modeStatus.textContent='Réglage indisponible : actualisez la page avant de le modifier.';
 mode.append(modeCss,modeTitle,modeLabel,modeHelp,modeStatus);
 w.append(mode);
 modeCheck.onchange=async()=>{
  const desired=modeCheck.checked;
  modeCheck.disabled=true;modeStatus.textContent='Enregistrement du mode…';
  try{
   // Obtain the current revision, refusing to overwrite newer editor data.
   const fresh=await fetch('/api/site-identity',{credentials:'same-origin',cache:'no-store'});
   const snapshot=await fresh.json();
   if(!fresh.ok||!snapshot.ok)throw Error(snapshot.error||'Réglage indisponible');
   if(snapshot.memberAccessUiEnabled!==adminMembersEnabled)
    throw Error('Le mode a changé sur un autre appareil. Actualisez les paramètres.');
   const response=await fetch('/api/site-identity',{method:'POST',credentials:'same-origin',
    headers:{'content-type':'application/json'},
    body:JSON.stringify({expectedRevision:snapshot.revision,memberAccessUiEnabled:desired})});
   const result=await response.json();
   if(!response.ok||!result.ok)throw Error(result.error||'Enregistrement refusé');
   adminModeRevision=result.revision;adminMembersEnabled=result.memberAccessUiEnabled===true;
   modeStatus.textContent='✓ Mode enregistré.';
   render(); // Existing menu and form commands update immediately.
  }catch(error){
   modeCheck.checked=adminMembersEnabled;
   modeStatus.textContent='❌ '+(error.message||error);
  }finally{modeCheck.disabled=false;}
 };

 // Native disclosure reuses the existing multilingual editor under Settings.
 // Changing this local display setting never calls serverSave().
 const languagesBox=n('details','settings-actions m028-language-settings');
 // Keep the panel visible after adding/renaming a language, which rerenders Settings.
 languagesBox.open=adminLanguagesVisible;
 const summary=n('summary','','🌍 Gestion des langues (facultatif)');
 const languageHelp=n('p','','Les langues déjà publiées restent accessibles. Cette préférence affiche seulement les outils sur cet appareil.');
 const languageLabel=n('label','m021b-mode-choice');
 const languageCheck=n('input');languageCheck.type='checkbox';languageCheck.checked=adminLanguagesVisible;
 languageCheck.setAttribute('aria-label','Afficher les outils de traduction');
 languageLabel.append(languageCheck,n('span','','Afficher les outils de traduction dans les pages'));
 const languageStatus=n('p','');languageStatus.setAttribute('role','status');
 const languageTools=n('div','m028-language-tools');languageTools.hidden=!adminLanguagesVisible;
 m018LanguagesCategories(languageTools);
 languageCheck.onchange=()=>{
  adminLanguagesVisible=languageCheck.checked;
  if(!adminLanguagesVisible){
   // A hidden picker must never leave the page editing an invisible translation.
   commitLocalizedView();editingLanguageId='fr';clearLocaleView();
  }
  try{localStorage.setItem(LANGUAGE_TOOLS_PREF,adminLanguagesVisible?'1':'0')}
  catch{languageStatus.textContent='Préférence temporaire : stockage local indisponible.';languageTools.hidden=!adminLanguagesVisible;return}
  languageTools.hidden=!adminLanguagesVisible;
  languageStatus.textContent=adminLanguagesVisible?
   '✓ Outils multilingues affichés sur cet appareil.':
   '✓ Outils multilingues masqués sur cet appareil. Les contenus restent inchangés.';
 };
 languagesBox.append(summary,languageHelp,languageLabel,languageStatus,languageTools);
 w.append(languagesBox);
 // Desktop-only label in the existing visitor menu bar. It does not create
 // another header and never changes the title entered in page content.
 const navPanel=n('section','settings-actions m027-navigation-settings');
 navPanel.append(n('h2','','Titre dans la barre du menu'));
 const label=n('label','m027-nav-field','Titre affiché sur ordinateur');
 const title=n('input');title.type='text';title.maxLength=110;
 title.setAttribute('aria-label','Titre dans la barre du menu');title.placeholder='Ronde des Archanges Universelle';
 label.append(title);
 const alignLabel=n('label','m027-nav-field','Position du titre');
 const select=n('select');select.setAttribute('aria-label','Position du titre');
 for(const [value,text]of [['left','À gauche'],['center','Au centre'],['right','À droite']]){
  const option=n('option','',text);option.value=value;select.append(option);
 }
 alignLabel.append(select);
 const keepNavDraft=()=>{navLabelDraft={title:title.value,position:select.value}};
 title.oninput=keepNavDraft;
 select.onchange=keepNavDraft;
 const saveTitle=b('Enregistrer le titre',async()=>{
  const requested={title:title.value.trim(),position:select.value};
  saveTitle.disabled=true;navStatus.textContent='Enregistrement…';
  try{
   const current=await fetch('/api/site-identity',{credentials:'same-origin',cache:'no-store'});
   const preferences=await current.json();
   if(!current.ok||!preferences.ok)throw Error(preferences.error||'Paramètres indisponibles');
   const response=await fetch('/api/site-identity',{
    method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},
    body:JSON.stringify({expectedRevision:preferences.revision,
     navigation:requested})
   });
   const result=await response.json().catch(()=>({}));
   if(!response.ok||!result.ok)throw Error(result.error||'Enregistrement refusé');
   serverRevision=result.revision;
   navLabelDraft=null;navStatus.textContent='✓ Titre enregistré sur toutes les pages du site.';
  }catch(error){navStatus.textContent='❌ '+(error.message||String(error))}
  finally{saveTitle.disabled=false}
 },'sm primary');
 // Avoid an async GET overwriting text entered before the form is loaded.
 // Inputs are enabled only after the persisted values have been hydrated.
 title.disabled=true;select.disabled=true;saveTitle.disabled=true;
 const navStatus=n('p');navStatus.setAttribute('role','status');
 const style=n('style');style.nonce=document.querySelector('script[nonce]')?.nonce||'';
 style.textContent='.m027-navigation-settings{display:grid;gap:12px;max-width:790px;padding:14px;border:1px solid #cad7d8;border-radius:12px}.m027-nav-field{display:grid;gap:7px;font-weight:600}.m027-nav-field input,.m027-nav-field select{width:100%;max-width:100%;min-height:44px;padding:8px;border:1px solid #b7c2c8;border-radius:9px}.m027-navigation-settings button{justify-self:start}';
 navPanel.append(style,label,alignLabel,saveTitle,navStatus);
 w.append(navPanel);
 void fetch('/api/site-identity',{credentials:'same-origin',cache:'no-store'}).then(async response=>{
  const value=await response.json();if(!response.ok||!value.ok)throw Error(value.error||'Paramètres indisponibles');
  if(!navPanel.isConnected)return;
  title.value=navLabelDraft?.title??value.navigation?.title??'';
  select.value=navLabelDraft?.position??(['left','center','right'].includes(value.navigation?.position)?value.navigation.position:'center');
  title.disabled=false;select.disabled=false;saveTitle.disabled=false;
 }).catch(error=>{if(navPanel.isConnected)navStatus.textContent='❌ '+(error.message||String(error))});
}
function m018LanguagesCategories(parent=w){
  const panel=n('section','m018-language-panel');
  panel.append(n('h2','','Langues'));
  panel.append(n('p','','Les huit langues sont prêtes. Une langue apparaît sur le site dès qu’un contenu publié est accessible. Les textes des pages sont rédigés par l’administrateur.'));
  const form=n('form','m018-language-form');
  const input=n('input');input.type='text';input.required=true;input.maxLength=120;
  input.placeholder='Nom de la langue';input.setAttribute('aria-label','Nom de la nouvelle langue');
  const add=n('button','btn sm','＋ Ajouter une langue');add.type='submit';
  form.append(input,add);
  form.onsubmit=event=>{
   event.preventDefault();const name=input.value.trim();if(!name)return;
   const labels={francais:'fr',anglais:'en',espagnol:'es',allemand:'de',italien:'it',
    portugais:'pt',neerlandais:'nl',polonais:'pl',russe:'ru',arabe:'ar',chinois:'zh'};
   const key=name.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
   const code=labels[key]||'und-'+crypto.randomUUID().replaceAll('-','').slice(0,8);
   try{
    editorLocalization.registry=addLanguage(editorLocalization.registry,{id:code,name,flag:'',active:true});
    mark();save();void serverSave();render();
   }catch(e){siteNotice(e.message||String(e))}
  };
  panel.append(form);
  const rows=n('div','m018-language-list');
  for(const language of editorLocalization.registry.languages){
   const row=n('div','m018-language-entry');
   const name=n('input');name.value=language.name;name.maxLength=120;
   name.setAttribute('aria-label','Renommer '+language.name);
   const rename=b('Renommer',()=>{
    try{
     editorLocalization.registry=renameLanguage(editorLocalization.registry,language.id,name.value.trim());
     mark();save();void serverSave();render();
    }catch(e){siteNotice(e.message||String(e))}
   },'sm');
   row.append(name,rename);rows.append(row);
  }
  panel.append(rows);
  parent.append(panel);

 }
let privateCatalogue=null,availableCategories=[];
function ensureMemberPanel(){
 if(memberPanel)return;
 memberPanelRoot=n('div','real-member-spaces');
 memberPanel=M012B.mount(memberPanelRoot,{celebrations:celebrationEntries(),currentCelebrationId:String(STAGE_SEED.celebrationId),
  styleNonce:document.querySelector('script[nonce]')?.nonce,css:M012B.css,onEditPage:openPrivatePage,
  onCategories:types=>{availableCategories=types;},
  onSessionChange:active=>{if(!active&&privateEdit)closePrivatePage(true);}});
 void memberPanel.readContent().then(value=>{privateCatalogue=value;if(['pages','footer','celebrations'].includes(tab))render()}).catch(()=>{});
}
function memberSpaces(){
 if(!IS_STAGE||typeof M012B==='undefined')return;
 if(!adminMembersEnabled)return;
 ensureMemberPanel();
 // The existing complete-mode entry now shows categories only.
 if(tab==='languages-categories')memberPanel.showCategories();
 else memberPanel.showMembers();
 w.append(memberPanelRoot);
}
async function refreshPrivateCatalogue(){
 privateCatalogue=await memberPanel.readContent();
}
async function editAccess(kind,p){
 try{
  ensureMemberPanel();
  if(dirty||db._serverPending){save();await serverSave();if(db._serverPending)return}
  const current=await memberPanel.readContent(),types=await memberPanel.categories();
  const old=kind==='celebration'?current.celebrationAccessPolicy:p.accessPolicy||{mode:'PUBLIC'};
  const active=types.filter(t=>!t.disabled);
  const fields=[{name:'mode',label:'Accès',radio:true,value:old.mode==='PUBLIC'?'PUBLIC':'PRIVATE',options:[['PUBLIC','Public'],['PRIVATE','Privé']]}];
  if(active.length)fields.push({name:'scope',label:'Si privé',radio:true,value:old.mode==='SELECTED_TYPES'?'selected':'registered',options:[['registered','Tous les inscrits à cette célébration'],['selected','Catégories sélectionnées']]},{name:'types',label:'Catégories',multiple:true,value:old.typeIds||[],options:active.map(t=>[t.id,t.name])});
  const result=await siteDialog({title:kind==='celebration'?'Accès à la célébration':'Accès à la page',fields,confirm:'Enregistrer'});
  if(!result)return;
  const accessPolicy=result.mode==='PUBLIC'?{mode:'PUBLIC'}:result.scope==='selected'?{mode:'SELECTED_TYPES',typeIds:result.types}:{mode:'ALL_PRIVATE_TYPES'};
  if(accessPolicy.mode==='SELECTED_TYPES'&&!accessPolicy.typeIds.length){siteNotice('Choisissez au moins une catégorie.');return}
  await memberPanel.commandContent(kind==='celebration'?'celebration-access':'page-access',{...(kind==='page'?{id:p.id}:{}),accessPolicy});
  await serverLoad();await refreshPrivateCatalogue();render();
  status.textContent=kind==='page'?'Accès enregistré. Publiez la page quand elle sera prête.':'Accès enregistré.';
 }catch(e){siteNotice('Enregistrement impossible : '+e.message)}
}
function privatePageButtons(group,mount){
 for(const p of privateCatalogue?.record?.pages||[]){
  if(!p.privateManaged)continue;
  const pg=p.group==='page'?(p.placement==='footer'?'footer':'page'):'celebration';
  if(pg!==group)continue;
  const row=n('div','general-page-row');row.append(b(p.name+' · Privé',()=>openManagedPage(p.id)),b('Accès',()=>editAccess('page',p),'sm'));mount.append(row);
 }
}
async function openManagedPage(pageId,language='fr'){
 try{
  await refreshPrivateCatalogue();
  const canonical=()=>privateCatalogue.record.pages.find(x=>x.id===pageId);
  const localized=()=>language==='fr'?clone(canonical()):{...clone(canonical()),name:canonical().translations?.[language]?.name||'Titre à rédiger',blocks:clone(canonical().translations?.[language]?.blocks||[])};
  if(!canonical())return;
  const command=async(action,fields)=>{privateCatalogue=await memberPanel.commandContent(action,fields);return localized()};
  openPrivatePage({languageId:language,page:localized(),
   save:async({name,blocks})=>{const original=clone(canonical());if(language==='fr'){original.name=name;original.blocks=blocks}else original.translations={...original.translations,[language]:{name,blocks}};return command('save',{pages:[original]})},
   reload:async()=>{await refreshPrivateCatalogue();return localized()},
   publish:()=>command('publish',{kind:'page',id:pageId}),unpublish:(visibility='draft')=>command('unpublish',{kind:'page',id:pageId,visibility}),
   isPublished:()=>privateCatalogue.pageReleases.some(r=>r.pageId===pageId)});
 }catch(e){siteNotice(e.message)}
}
async function showContentVersions(){
 try{
  ensureMemberPanel();if(dirty){save();await serverSave();if(db._serverPending)return}
  availableCategories=await memberPanel.categories();await refreshPrivateCatalogue();
  w.replaceChildren();w.append(b('← Célébrations',()=>{tab='celebrations';render()}));
  memberPanel.showSpaces();w.append(memberPanelRoot);
 }catch(e){siteNotice('Versions indisponibles : '+e.message)}
}
// One dialog and one server command for public/private language versions.
async function duplicateChoice(entry){
 if(!entry||privateEdit||preview)return;
 if(dirty||db._serverPending){
  siteNotice('Enregistrez les changements avant de créer une nouvelle version.');
  return;
 }
 try{
  ensureMemberPanel();
  const categories=(await memberPanel.categories()).filter(t=>!t.disabled);
  // No unpublished version may be made until a real category exists,
  // including extra PUBLIC languages (M030 owner rule).
  if(!categories.length){
   siteNotice('Pour créer une autre version, commencez par définir une catégorie dans « Catégories ». Michaël Public / Français reste inchangée.');
   return;
  }
  const audienceOptions=[
   ['PUBLIC','Public — accessible à tous'],
   ...(categories.length?[['ALL_PRIVATE_TYPES','Privé — tous les inscrits']]:[]),
   ...categories.map(c=>['CATEGORY:'+c.id,'Privé — '+c.name])
  ];
  const languages=editorLocalization.registry.languages;
  const answer=await siteDialog({
   title:'Nouvelle version de '+celebrationLabel(entry),
   message:'Donnez un nom différent, puis choisissez les destinataires et la langue. Une combinaison déjà existante sera refusée. Cette copie restera en brouillon.',
   fields:[
    {name:'name',label:'Nom distinct de la version',required:true,
     value:celebrationLabel(entry)+' — nouvelle version',maxLength:120},
    {name:'audience',label:'Destinataires',required:true,
     value:'PUBLIC',options:audienceOptions},
    {name:'languageId',label:'Langue',required:true,value:'fr',
     options:languages.map(l=>[l.id,l.name])}
   ],confirm:'Créer la version en brouillon'
  });
  if(!answer)return;
  const selected=String(answer.audience||'PUBLIC');
  const scope=selected.startsWith('CATEGORY:')?'SELECTED_TYPES':selected;
  const categoryId=selected.startsWith('CATEGORY:')?selected.slice(9):'';
  const existing=[{name:celebrationLabel(entry),key:'PUBLIC|fr'},
   ...(celebrationMetadata[String(STAGE_SEED.celebrationId)]?.versions||[])];
  // Instant feedback, but the R2 CAS + canonical server validation is authoritative.
  const version=cycleRegistry.validateNewCelebrationVersion({
   name:answer.name,audience:{scope,categoryId},languageId:answer.languageId
  },{
   celebrationTitle:celebrationLabel(entry),existing,categories,languages
  });
  const result=await memberPanel.commandContent('duplicate-version',{
   name:version.name,scope:version.audience.scope,
   categoryId:version.audience.categoryId,languageId:version.languageId
  });
  if(!result?.createdVersion)throw Error('Création non confirmée par le serveur.');
  serverRevision=result.revision;
  db._serverRevision=result.revision;
  celebrationMetadata[String(STAGE_SEED.celebrationId)]||={title:celebrationLabel(entry)};
  celebrationMetadata[String(STAGE_SEED.celebrationId)].versions=result.versions;
  await serverLoad();
  render();
  status.textContent='✓ Nouvelle version « '+version.name+' » créée en brouillon, sans nouveaux droits.';
 }catch(error){siteNotice('Nouvelle version impossible : '+(error.message||error))}
}
function accessControls(kind,p){
 const box=n('div','m020-access'),label=n('label','editor-language-choice','Accès'),select=n('select');
 select.setAttribute('aria-label','Accès '+(kind==='page'?'de la page':'à la célébration'));
 const currentSpace=p.spaceId?privateCatalogue?.record.spaces.find(s=>s.id===p.spaceId):null;
 const original=currentSpace?
  (currentSpace.visibility==='PUBLIC'?{mode:'PUBLIC'}:
   currentSpace.accessPolicy.mode==='PUBLIC'?{mode:'ALL_PRIVATE_TYPES'}:currentSpace.accessPolicy):
  kind==='celebration'?privateCatalogue?.celebrationAccessPolicy:p.accessPolicy;
 let confirmed=clone(original||{mode:'PUBLIC'}),busy=false;
 for(const [value,title]of [['PUBLIC','Public'],['PRIVATE','Privé']]){
  const option=n('option','',title);option.value=value;select.append(option);
 }
 const categories=n('fieldset');categories.append(n('legend','','Catégories'));
 const all=n('input');all.type='checkbox';
 const allLabel=n('label','','Tous les inscrits à cette célébration');allLabel.prepend(all);categories.append(allLabel);
 const checks=[];
 for(const type of availableCategories.filter(t=>!t.disabled)){
  const check=n('input');check.type='checkbox';check.value=type.id;
  const item=n('label','',type.name);item.prepend(check);categories.append(item);checks.push(check);
 }
 const toggle=()=>{categories.hidden=select.value!=='PRIVATE'};
 const restore=()=>{
  select.value=confirmed.mode==='PUBLIC'?'PUBLIC':'PRIVATE';
  all.checked=confirmed.mode!=='SELECTED_TYPES';
  checks.forEach(c=>{c.checked=!!confirmed.typeIds?.includes(c.value)});
  toggle();
 };
 const policyFromFields=()=>{
  const typeIds=checks.filter(c=>c.checked).map(c=>c.value);
  return select.value==='PUBLIC'?{mode:'PUBLIC'}:
   all.checked?{mode:'ALL_PRIVATE_TYPES'}:
   typeIds.length?{mode:'SELECTED_TYPES',typeIds}:null;
 };
 const widens=(before,after)=>
  before.mode!=='PUBLIC'&&(after.mode==='PUBLIC'||
   before.mode==='SELECTED_TYPES'&&(after.mode==='ALL_PRIVATE_TYPES'||
    after.mode==='SELECTED_TYPES'&&after.typeIds.some(id=>!before.typeIds?.includes(id))));
 async function autoSaveAccess(){
  if(busy)return;
  const next=policyFromFields();
  if(!next){status.textContent='Sélectionnez une catégorie ou « Tous les inscrits ». ';return}
  if(JSON.stringify(next)===JSON.stringify(confirmed))return;
  // Access changes must not trigger a hidden content save or discard local edits.
  if(dirty||db._serverPending||privateBusy){
   restore();siteNotice('Enregistrez d’abord vos modifications de contenu avant de changer les accès.');return;
  }
  if(widens(confirmed,next)&&!await siteConfirm('Cette modification élargit les accès au contenu. Confirmer ?')){
   restore();return;
  }
  busy=true;for(const input of [select,all,...checks])input.disabled=true;
  try{
   ensureMemberPanel();
   if(currentSpace){
    const spaces=clone(privateCatalogue.record.spaces);
    const target=spaces.find(s=>s.id===currentSpace.id);
    if(!target)throw Error('Espace introuvable');
    target.visibility=next.mode==='PUBLIC'?'PUBLIC':'PRIVATE';
    target.accessPolicy=next.mode==='ALL_PRIVATE_TYPES'?{mode:'PUBLIC'}:next;
    await memberPanel.commandContent('save',{spaces});
   }else{
    await memberPanel.commandContent(kind==='page'?'page-access':'celebration-access',{
     ...(kind==='page'?{id:p.id}:{}),accessPolicy:next
    });
   }
   confirmed=clone(next);
   if(privateEdit)await closePrivatePage(true);
   else await serverLoad();
   await refreshPrivateCatalogue();render();
   status.textContent='✓ Accès enregistré automatiquement.';
  }catch(error){
   restore();
   status.textContent='❌ Changement d’accès refusé : '+(error.message||error);
  }finally{
   busy=false;for(const input of [select,all,...checks])input.disabled=false;
  }
 }
 select.onchange=()=>{toggle();void autoSaveAccess()};
 all.onchange=()=>{if(all.checked)checks.forEach(c=>c.checked=false);void autoSaveAccess()};
 checks.forEach(check=>{check.onchange=()=>{
  if(check.checked)all.checked=false;
  void autoSaveAccess();
 }});
 restore();label.append(select);box.append(label,categories);
 return box;
}
async function openPrivatePage(controller){
 if(privateEdit||!controller?.page||dirty)return;
 try{await refreshPrivateCatalogue()}catch(e){siteNotice(e.message);return}
 if(privateEdit)return;
 privateReturn={db,id,tab};privateEdit=controller;
 db={...db,pages:[{...clone(controller.page),group:controller.page.group||'celebration'}],_serverPending:false};
 id=controller.page.id;tab='celebrations';preview=false;dirty=false;
 selectedBlockId=null;blockEditSession=null;clearLocaleView();editingLanguageId='fr';
 resetUndoHistory();render();
}
async function closePrivatePage(force=false){
 if(!privateEdit||privateBusy)return;
 if(!force&&dirty&&!(await siteConfirm('Abandonner les modifications de cette page non enregistrées ?')))return;
 db=privateReturn.db;id=privateReturn.id;tab=privateReturn.tab;
 privateReturn=null;privateEdit=null;dirty=false;preview=false;
 selectedBlockId=null;blockEditSession=null;clearLocaleView();resetUndoHistory();
 await serverLoad();await refreshPrivateCatalogue();render();
}
async function savePrivatePage(){
 if(!privateEdit||privateBusy)return false;
 const current=page();
 privateBusy=true;
 try{
  const saved=await privateEdit.save({name:current.name,blocks:clone(current.blocks)});
  if(!saved||saved.id!==id)throw Error('Confirmation de page invalide');
  db.pages=[{...clone(saved),group:saved.group||'celebration'}];dirty=false;db._serverPending=false;
  resetUndoHistory();render();status.textContent='✓ Page enregistrée.';
  return true;
 }catch(e){status.textContent='❌ Enregistrement canonique refusé : '+(e.message||e);return false}
 finally{privateBusy=false;render();}
}
async function reloadPrivatePage(){
 if(!privateEdit||privateBusy||dirty&&!(await siteConfirm('Abandonner les modifications non enregistrées ?')))return;
 privateBusy=true;
 try{const loaded=await privateEdit.reload();db.pages=[{...clone(loaded),group:loaded.group||'celebration'}];dirty=false;resetUndoHistory();render();status.textContent='✓ Page rechargée.';}
 catch(e){status.textContent='❌ Rechargement refusé : '+(e.message||e)}
 finally{privateBusy=false;render();}
}
async function publishPrivatePage(action,visibility='draft'){
 if(!privateEdit||privateBusy)return;
 if(dirty&&!await savePrivatePage())return;
 privateBusy=true;
 try{await privateEdit[action](visibility);if(action==='unpublish')page().visibility=visibility;render();status.textContent=action==='publish'?'✓ Page publiée explicitement.':'✓ Page dépubliée.';}
 catch(e){status.textContent='❌ Publication refusée : '+(e.message||e)}
 finally{privateBusy=false;render();}
}
function privatePageWorkspace(){
 const selectors=n('div','editor-language-row');
 const langLabel=n('label','editor-language-choice','Langue'),lang=n('select');lang.setAttribute('aria-label','Langue');
 lang.value=privateEdit.languageId||'fr';
 lang.onchange=async()=>{if(dirty&&!await savePrivatePage())return;const language=lang.value,title=page().name,type=privateCatalogue.record.spaces.find(s=>s.id===page().spaceId)?.accessPolicy.typeIds?.[0]||'',pid=page().id,sid=page().spaceId;await closePrivatePage(true);if(sid)await memberPanel.openVersion(type,language,title);else await openManagedPage(pid,language)};
 langLabel.append(lang);selectors.append(langLabel);
 if(adminMembersEnabled)selectors.append(accessControls('page',page()));
 else selectors.append(n('p','m021-private-warning','Page privée existante : les droits sont conservés. Réactivez le mode complet pour les modifier.'));
 const visibilityLabel=n('label','editor-language-choice','Visibilité'),visibility=n('select');visibility.setAttribute('aria-label','Visibilité de la page');
 for(const [value,label]of [['draft','Brouillon'],['published','Visible'],['hidden','Masqué']]){const option=n('option','',label);option.value=value;visibility.append(option)}visibility.value=privateEdit.isPublished()?'published':page().visibility==='hidden'?'hidden':'draft';
 visibility.onchange=()=>void publishPrivatePage(visibility.value==='published'?'publish':'unpublish',visibility.value);visibilityLabel.append(visibility);selectors.prepend(visibilityLabel);w.append(selectors);
 const actions=n('div','member-spaces-actions');
 const back=b('← Célébrations',()=>closePrivatePage());
 const saveButton=b('Enregistrer',()=>void savePrivatePage());
 const reload=b('Recharger',()=>void reloadPrivatePage());
 const publish=b('Publier cette page',()=>void publishPrivatePage('publish'));
 const unpublish=b('Dépublier cette page',()=>void publishPrivatePage('unpublish'));
 back.disabled=privateBusy;saveButton.disabled=privateBusy;
 reload.disabled=privateBusy;publish.disabled=privateBusy;unpublish.disabled=privateBusy;
 actions.append(back,saveButton,reload);
 w.append(actions,n('h2','',page().name));
 const editor=n('div','celebration-editor');w.append(editor);pageWorkspace(page().group==='page'?(page().placement==='footer'?'footer':'page'):'celebration',editor);
}
// M031/4: same responsive workspace pattern as Espace Jeunesse, preserving
// the real original editor controls, publication callbacks, D1 rules and Undo.
let m031SettingsOpen=false,m031BreakpointsBound=false,m036SettingsDismissBound=false;
const m031Desktop=()=>window.matchMedia('(min-width:1051px)').matches;
function m031ReflowRail(){
 const shell=document.querySelector('.stage-editor'),panel=shell?.querySelector('.m031-rail-pages');
 const layout=document.querySelector('#workspace .layout'),rail=shell?.querySelector('.rail');
 if(!panel||!layout||!rail)return;
 if(m031Desktop()){if(panel.parentElement!==rail)rail.append(panel);}
 else if(panel.parentElement!==layout)layout.prepend(panel);
}
function m031AdminMenuHover(){
 if(!IS_STAGE)return;
 const finePointer=window.matchMedia('(hover:hover) and (pointer:fine)').matches;
 for(const options of document.querySelectorAll('.stage-editor .page-options')){
  const summary=options.querySelector(':scope > summary');
  const menu=options.querySelector(':scope > .page-options-menu');
  if(!summary||!menu||options.dataset.m031MenuReady==='1')continue;
  options.dataset.m031MenuReady='1';
  if(m031Desktop()&&typeof menu.showPopover==='function'){
   menu.classList.add('m031-page-flyout');menu.setAttribute('popover','auto');
   menu.addEventListener('toggle',event=>{
    if(event.newState==='closed'&&options.open)options.open=false;
   });
   options.addEventListener('toggle',()=>{
    if(!options.open){
     if(menu.matches(':popover-open'))menu.hidePopover();
     return;
    }
    document.querySelectorAll('.m031-page-flyout:popover-open').forEach(other=>{
     if(other!==menu)other.hidePopover();
    });
    if(!menu.isConnected||menu.matches(':popover-open'))return;
    menu.showPopover();
    const anchor=summary.getBoundingClientRect(),box=menu.getBoundingClientRect();
    const left=Math.max(12,Math.min(anchor.right+10,innerWidth-box.width-12));
    const top=Math.max(12,Math.min(anchor.top-10,innerHeight-box.height-12));
    menu.style.setProperty('left',left+'px','important');
    menu.style.setProperty('top',top+'px','important');
   });
  }
  if(!finePointer)continue;
  let closing=0;
  const cancel=()=>clearTimeout(closing);
  const defer=()=>{
   cancel();
   closing=window.setTimeout(()=>{
    if(!summary.matches(':hover')&&!menu.matches(':hover')&&!options.matches(':focus-within'))
     options.open=false;
   },260);
  };
  summary.addEventListener('pointerenter',event=>{
   if(event.pointerType==='touch')return;
   cancel();options.open=true;
  });
  options.addEventListener('pointerenter',cancel);
  options.addEventListener('pointerleave',defer);
  menu.addEventListener('pointerenter',cancel);
  menu.addEventListener('pointerleave',defer);
 }
}
function m031UpgradeAdmin(){
 if(!IS_STAGE)return;
 const shell=document.querySelector('.stage-editor'),rail=shell?.querySelector('.rail');
 const main=shell?.querySelector('.main'),nav=rail?.querySelector('nav');
 if(!shell||!rail||!main||!nav)return;
 shell.classList.add('m031-compact');
 const editTab=['pages','footer','celebrations'].includes(tab);
 shell.classList.toggle('m031-wide-page',editTab&&!privateEdit);
 const siteLink=document.getElementById('view-site-btn');
 if(siteLink&&siteLink.parentElement!==nav){
  siteLink.classList.add('m031-site-link');
  nav.append(siteLink);
 }
 let workbar=main.querySelector(':scope > .m031-workbar');
 if(!workbar){
  workbar=n('div','m031-workbar');
  const head=n('div','m031-workbar-head'),title=n('span','m031-workbar-title','Réglages et actions');
  const dot=n('span','m031-state-dot');dot.setAttribute('role','img');
  const details=n('details','m031-settings-details');
  const summary=n('summary','','⚙');
  summary.setAttribute('aria-label','Réglages de la page et de la célébration');
  summary.title='Réglages';
  details.append(summary,n('div','m031-settings-fields'));
  details.addEventListener('toggle',()=>{if(details.isConnected)m031SettingsOpen=details.open});
  const slot=n('div','m031-toolbar-slot');
  head.append(title,dot,details,slot);
  workbar.append(head);main.prepend(workbar);
 }
 const settings=workbar.querySelector('.m031-settings-details');
 // M036: click outside or press Escape closes Settings, matching Espace
 // Jeunesse. Bound once to the document to survive normal editor redraws.
 if(!m036SettingsDismissBound){
  m036SettingsDismissBound=true;
  const closeSettings=()=>{const current=document.querySelector('.m031-settings-details');
   if(current?.open){current.open=false;m031SettingsOpen=false}
  };
  document.addEventListener('pointerdown',event=>{
   const current=document.querySelector('.m031-settings-details');
   if(current?.open&&!current.contains(event.target))closeSettings();
  },true);
  document.addEventListener('keydown',event=>{
   if(event.key==='Escape')closeSettings();
  });
 }
 const settingsBody=workbar.querySelector('.m031-settings-fields');
 const dot=workbar.querySelector('.m031-state-dot');
 const toolbar=main.querySelector('.topbar')||shell.querySelector('.topbar');
 const slot=workbar.querySelector('.m031-toolbar-slot');
 if(toolbar&&toolbar.parentElement!==slot)slot.append(toolbar);
 settingsBody.replaceChildren();
 if(editTab&&!privateEdit&&!preview){
  // Move the actual settings and publication controls, never copy them.
  const publication=w.querySelector('.celebration-publication-controls');
  if(publication)settingsBody.append(publication);
  const pageSettings=w.querySelector('.editor-language-row.m020-settings');
  if(pageSettings)settingsBody.append(pageSettings);
 }
 const hasSettings=settingsBody.children.length>0;
 settings.hidden=!hasSettings;
 settings.open=hasSettings&&m031SettingsOpen;
 const state=editTab&&!privateEdit?tab==='celebrations'?
  celebrationState(celebrationEntries().find(e=>e.id===SERVER_ID)||{id:SERVER_ID,visibility:'hidden'}):
  stateOfPage(canonicalPage()):null;
 dot.hidden=!state;
 if(state){
  dot.className='m031-state-dot state-'+state;
  dot.setAttribute('aria-label',VISIBILITY_LABELS[state]||state);
  dot.title=VISIBILITY_LABELS[state]||state;
 }
 let panel=w.querySelector('.layout > aside.panel');
 if(editTab&&!privateEdit&&panel){
  panel.classList.add('m031-rail-pages');
  if(m031Desktop())rail.append(panel);
 }
 if(!m031BreakpointsBound){
  m031BreakpointsBound=true;
  const mq=window.matchMedia('(min-width:1051px)');
  mq.addEventListener?.('change',m031ReflowRail);
 }
 m031AdminMenuHover();
}
function render(){
 // The previous rail panel survives #workspace.replaceChildren on desktop.
 document.querySelector('.stage-editor .rail > .m031-rail-pages')?.remove();
 if(!adminMembersEnabled&&['members-spaces','participants','languages-categories'].includes(tab))tab='pages';
 applyAdminMenu();
 const inMembers=['members-spaces','participants','languages-categories'].includes(tab);
 document.querySelector('.stage-editor')?.classList.toggle('is-catalogue',inMembers);
 const result=renderEditorFrame({IS_STAGE,document,STAGE_SEED,page,pageSlug,stateOfPage,editorDragState,editorDragFinish,undoAnchor,resetUndoHistory,ensureUndoButton,applyPalette,w,tab,preview,el,pages,footerPages,celebrations:privateEdit?privatePageWorkspace:celebrations,media,userGuide,settings,memberSpaces});
 m031UpgradeAdmin();
 for(const key of ['save-btn','preview-btn','undo-btn','status']){
  const control=el(key);if(control)control.hidden=inMembers||!!privateEdit&&key==='save-btn';
 }
 if((inMembers||privateEdit)&&el('view-site-btn'))el('view-site-btn').hidden=true;
 syncSecondarySave();
 return result;
}
bindEditorShell({document,window,el,enter,onPreview:()=>{preview=!preview;selectedBlockId=null;blockEditSession=null;render()},isPreview:()=>preview,deselect:()=>{selectedBlockId=null;blockEditSession=null;document.querySelectorAll('.canvas .block.is-selected').forEach(box=>box.classList.remove('is-selected'))},shouldWarnBeforeUnload:()=>{if(memberPanel?.changed)return true;if(dirty||(IS_STAGE&&(db._serverPending||serverSaving)))return true;return false}});
el('save-btn').onclick=saveCurrentContent;
el('image-input').onchange=async function(){
 const file=this.files&&this.files[0],x=target;this.value='';
 if(!file||!x)return;
 if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>8000000){
  siteNotice('Image JPG, PNG ou WebP de moins de 8 Mo.');return;
 }
 const source=URL.createObjectURL(file),img=new Image();
 try{
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=source});
  const ratio=Math.min(1,1200/Math.max(img.width,img.height)),canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(img.width*ratio));
  canvas.height=Math.max(1,Math.round(img.height*ratio));
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.84));
  if(!blob)throw Error('Conversion de l’image impossible');
  if(IS_STAGE&&LIVE_MEDIA_UPLOAD_HOST){
   const currentName=file.name.replace(/\.[^.]+$/,'');
   const requested=await sitePrompt('Nom de cette image dans la médiathèque (facultatif) :',currentName);
   const chosen=String(requested||currentName).trim().replace(/[<>\\/\u0000-\u001f]/g,'').slice(0,110)||currentName;
   const record=await uploadToMediaServer(new File([blob],chosen.replace(/\.jpe?g$/i,'')+'.jpg',{type:'image/jpeg'}));
   if(imageCoverTarget){x.cover=record.src;delete x.coverAssetId}
   else{x.src=record.src;delete x.assetId;x.text=file.name}
   mark();render();
  }else{
   const record={id:crypto.randomUUID(),name:file.name,type:'image/jpeg',size:blob.size,
    createdAt:new Date().toISOString(),blob};
   await fileOperation('put',record);rememberFile(record);
   if(imageCoverTarget){x.coverAssetId=record.id;x.cover=''}
   else{x.assetId=record.id;x.src='';x.text=file.name}
   mark();render();
  }
 }catch(e){siteNotice('L’image n’a pas été ajoutée : '+(e.message||e)+'. Le contenu précédent est intact.')}
 finally{URL.revokeObjectURL(source);target=null;imageCoverTarget=false}
};

const uploadPicker=n('input');uploadPicker.id='asset-file-picker';uploadPicker.type='file';uploadPicker.accept=IS_STAGE&&LIVE_MEDIA_UPLOAD_HOST?'.pdf,.txt,.docx,.jpg,.jpeg,.png,.webp,.mp3,.wav':'.pdf,.txt,.doc,.docx,.odt,.rtf,.csv,image/*,audio/*,video/*';uploadPicker.multiple=true;uploadPicker.hidden=true;document.body.append(uploadPicker);
uploadPicker.onchange=async()=>{const files=[...uploadPicker.files];uploadPicker.value='';await importFiles(files)};
if(IS_STAGE){await loadAdminMode();await serverLoad();}
render();loadFiles();

})();