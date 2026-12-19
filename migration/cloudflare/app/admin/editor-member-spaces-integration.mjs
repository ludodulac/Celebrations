// M011-C — the existing admin panel mounts the existing M007-B/M010-B directory.
// Space preparation uses M005 inside a disposable editor draft; no new dashboard,
// storage API, private routes, publication, migrations or real member fixtures.
import {adminDialog} from './admin-dialog.mjs';
import {mountMemberDirectoryAdmin} from './member-directory-admin-integration.mjs';
import {createSpacesDraftWorkspace} from './editor-spaces-draft.mjs';
import {ACCESS_MODES,SPACE_VISIBILITIES} from '../domain/member-access.mjs';

export function mountExistingEditorMemberSpaces(root,{
  transport,privateTransport,isConnected=()=>false,celebrations=[],currentCelebrationId=null,allocateId,onEditPage
}={}) {
  if(!root?.ownerDocument||typeof root.replaceChildren!=='function' ||
     typeof transport!=='function')throw new TypeError('Existing editor root and admin transport required');
  const doc=root.ownerDocument;
  const node=(tag,text)=>{
    const el=doc.createElement(tag);
    if(text!==undefined)el.textContent=text;
    return el;
  };
  const button=(text)=>{const el=node('button',text);el.type='button';el.className='btn';return el;};
  const label=(text,control)=>{control.setAttribute('aria-label',text);const el=node('label');el.className='field';
    el.append(node('span',text),control);return el;};
  const field=(type,placeholder='',maxLength=120)=>{
    const el=node('input');el.type=type;el.placeholder=placeholder;el.maxLength=maxLength;return el;};
  const clone=items=>JSON.parse(JSON.stringify(items));
  const selected=()=>currentCelebrationId!=null &&
    workspace.list().some(x=>String(x.id)===String(currentCelebrationId))
    ? String(currentCelebrationId):String(workspace.list()[0]?.id??'');
  const canonical=typeof privateTransport==='function';
  const catalogue=clone(celebrations).map(({id,archangel,year,title})=>({id,archangel,year,title}));
  const newWorkspace=items=>createSpacesDraftWorkspace(clone(items),allocateId?{allocateId}:{});
  let workspace=newWorkspace(canonical?catalogue:celebrations);
  let snapshot=null,busy=false,needsReload=false,epoch=0;
  const ready=()=>canonical&&isConnected()&&snapshot!==null&&!needsReload&&!busy;
  let celebrationId=selected(),memberMount=null,destroyed=false;
  const container=node('section');container.className='admin-member-spaces-011c';
  const header=node('div');header.className='admin-view-head';
  header.append(node('h1','Membres'));
  const tabs=node('div');tabs.className='member-spaces-tabs';
  const peopleTab=button('Membres');
  const spacesTab=button('Versions des célébrations');
  peopleTab.setAttribute('aria-controls','member-spaces-directory');
  spacesTab.setAttribute('aria-controls','member-spaces-workspace');
  tabs.append(peopleTab,spacesTab);
  const warning=node('p',canonical?'Les droits sont vérifiés à chaque consultation.':'Les espaces se préparent ici sans sauvegarde. '+
    'La publication et les politiques de pages restent désactivées tant que '+
    'leur écriture sécurisée côté serveur n’est pas raccordée.');
  warning.className='notice';warning.setAttribute('role','note');
  const directory=node('section');directory.id='member-spaces-directory';
  const spaces=node('section');spaces.id='member-spaces-workspace';spaces.hidden=true;
  container.append(header,tabs,warning,directory,spaces);
  root.replaceChildren(container);
  // Mount only once: the existing M007-B component owns member and enrollment changes.
  function refreshMembers(){
    if(destroyed)return;
    memberMount?.destroy();
    memberMount=mountMemberDirectoryAdmin(directory,{transport,celebrations});
  }
  refreshMembers();
  function activate(showSpaces) {
    if(destroyed)return;
    directory.hidden=showSpaces;spaces.hidden=!showSpaces;
    peopleTab.classList.toggle('primary',!showSpaces);
    spacesTab.classList.toggle('primary',showSpaces);
    peopleTab.setAttribute('aria-pressed',String(!showSpaces));
    spacesTab.setAttribute('aria-pressed',String(showSpaces));
    if(showSpaces){
      renderSpaces();
      if(canonical&&isConnected()){
        if(!snapshot&&!busy&&!needsReload)void loadCanonical();
      }
    }
  }
  peopleTab.addEventListener('click',()=>activate(false));
  spacesTab.addEventListener('click',()=>activate(true));

  function applySnapshot(result){
    if(!result?.ok||!Number.isSafeInteger(result.revision)||!result.record||!Array.isArray(result.record.spaces??[]))
      throw Error('Réponse canonique non confirmée');
    if(!catalogue.some(c=>String(c.id)===celebrationId))throw Error('Célébration inconnue');
    workspace=newWorkspace(catalogue.map(c=>String(c.id)===celebrationId?{...c,spaces:result.record.spaces??[]}:c));
    snapshot=result;needsReload=false;
  }
  async function loadCanonical(){
    if(!canonical||!isConnected()||busy||!celebrationId)return;
    if(workspace.changed&&!await adminDialog(doc,{title:'Recharger',message:'Abandonner les modifications non enregistrées ?'}))return;
    const attempt=++epoch;busy=true;renderSpaces('Chargement canonique…');
    let message,loaded=null;
    try{
      const result=await privateTransport({method:'GET',celebration:celebrationId});
      if(attempt!==epoch)return;
      if(!result.ok)throw Error(result.error||'Chargement refusé');
      applySnapshot(result);loaded=snapshot;
      message='Contenus chargés.';
    }catch(e){if(attempt!==epoch)return;needsReload=true;message='Chargement impossible : '+e.message;}
    finally{if(attempt===epoch){busy=false;renderSpaces(message);}}
    return loaded;
  }
  async function mutate(action,fields={}){
    if(!ready())return;
    const attempt=++epoch;busy=true;renderSpaces('Commande serveur en cours…');
    let message,outcome={ok:false,error:'Commande interrompue'};
    try{
      const result=await privateTransport({method:'POST',action,celebration:celebrationId,expectedRevision:snapshot.revision,...fields});
      if(attempt!==epoch)return;
      if(!result.ok){
        needsReload=true;
        throw Error((result.saved?'Le brouillon est enregistré, mais la publication n’est pas confirmée. ':'')+(result.error||'Commande refusée')+' — Rechargez avant toute nouvelle tentative.');
      }
      applySnapshot(result);outcome=result;
      message=action==='save'?'Brouillon enregistré.':
        'Modification enregistrée.';
    }catch(e){if(attempt!==epoch)return;needsReload=true;message='Commande non confirmée : '+e.message;outcome={ok:false,error:e.message};}
    finally{if(attempt===epoch){busy=false;renderSpaces(message);}}
    return outcome;
  }

  // The visual editor owns the block controls. This adapter only exposes the
  // already-authorized canonical R2 command, with server revision arbitration.
  function openCanonicalPage(spaceId,pageId,languageId='fr') {
    if(!ready()||workspace.changed||typeof onEditPage!=='function')return;
    const cid=celebrationId;
    const find=()=>workspace.spaces(cid).find(s=>s.id===spaceId)?.pages.find(p=>p.id===pageId);
    const page=find();
    if(!page||page.id.startsWith('draft-page:'))return;
    if(languageId!=='fr'&&!snapshot?.languageRegistry?.languages?.some(x=>x.id===languageId))
      throw Error('Langue non créée par l’administrateur');
    // The existing visual block editor handles each manually authored variant.
    // Never copy French blocks into a missing language variant.
    const localized=canonical=>{
      const copy={...clone(canonical),group:canonical.group||'celebration'};
      if(languageId==='fr')return copy;
      const content=copy.translations?.[languageId];
      return {...copy,name:content?.name??'Titre à rédiger',
        blocks:clone(content?.blocks??[])};
    };
    const check=()=>{
      if(destroyed||cid!==celebrationId||!ready()||workspace.changed||!find())
        throw Error('Session ou révision indisponible : rechargez les espaces.');
    };
    const command=async(action,fields)=>{
      check();
      const result=await mutate(action,fields);
      if(!result?.ok)throw Error(result?.error||'Commande canonique non confirmée');
      return clone(find());
    };
    onEditPage({
      languageId,
      page:localized(page),
      save:async({name,blocks})=>{
        check();
        if(typeof name!=='string'||!name.trim()||!Array.isArray(blocks))
          throw Error('Page ou blocs invalides');
        const spaces=workspace.spaces(cid);
        const space=spaces.find(s=>s.id===spaceId);
        const position=space?.pages.findIndex(p=>p.id===pageId);
        if(position<0||position===undefined)throw Error('Page inconnue');
        // Replace only the canonical page content, never its identity or ACL.
        const original=space.pages[position];
        if(languageId==='fr'){
          space.pages[position]={...original,name:name.trim(),blocks:clone(blocks)};
        }else{
          space.pages[position]={...original,translations:{
            ...(original.translations||{}),[languageId]:{name:name.trim(),blocks:clone(blocks)}
          }};
        }
        await command('save',{spaces});
        return localized(find());
      },
      reload:async()=>{
        if(!isConnected()||cid!==celebrationId)throw Error('Session expirée');
        const result=await loadCanonical();
        if(!result||!find())throw Error('Rechargement impossible');
        return localized(find());
      },
      renameMenu:label=>command('rename-menu',{id:pageId,spaceId,menuLabel:label}),
      publish:async()=>{if(!snapshot.spaceReleases.some(s=>s.spaceId===spaceId))await command('publish',{kind:'space',id:spaceId});return command('publish',{kind:'page',id:pageId,spaceId})},
      unpublish:(visibility='draft')=>command('unpublish',{kind:'page',id:pageId,spaceId,visibility}),
      isPublished:()=>!!snapshot?.pageReleases?.some(x=>x.pageId===pageId)
    });
  }
  function sessionChanged(active){
    if(!canonical)return;
    ++epoch;busy=false;needsReload=false;snapshot=null;workspace=newWorkspace(catalogue);
    if(!spaces.hidden){renderSpaces();if(active)void loadCanonical();}
    else spaces.replaceChildren();
  }
  async function createVersion(source=null,sourceLanguage='fr',sourceSpace=null){
    if(!ready())return;
    const languages=snapshot.languageRegistry.languages;
    const fields=[{name:'title',label:'Titre de la page',value:source?.name||'',required:true,maxLength:160},
      {name:'language',label:'Langue',options:languages.map(l=>[l.id,l.name]),value:sourceLanguage}];
    if(source){
      const options=[[source.id+'|fr',source.name+' — Français']];
      for(const [id,version] of Object.entries(source.translations||{}))
        options.push([source.id+'|'+id,version.name+' — '+(languages.find(l=>l.id===id)?.name||id)]);
      if(!options.some(o=>o[0]===source.id+'|'+sourceLanguage))options.unshift([source.id+'|'+sourceLanguage,source.name+' — version ouverte']);
      fields.unshift({name:'source',label:'Version à copier',value:source.id+'|'+sourceLanguage,options});
    }
    const answer=await adminDialog(doc,{title:source?'Dupliquer en brouillon':'Ajouter une version',fields,confirm:'Créer le brouillon'});
    if(!answer)return;
    try{
      // A copy must keep the original space and page restrictions.
      const draft=newWorkspace(workspace.list());
      let target=sourceSpace&&draft.spaces(celebrationId).find(s=>s.id===sourceSpace.id);
      if(source&&!target)throw Error('La version source a changé. Rechargez avant de réessayer.');
      const enrolledSpace=s=>s.visibility===SPACE_VISIBILITIES.PRIVATE&&
        s.accessScope==='CELEBRATION'&&s.accessPolicy.mode===ACCESS_MODES.ALL_PRIVATE_TYPES;
      if(!target)target=draft.spaces(celebrationId).find(enrolledSpace);
      if(!target){
        const id=draft.addSpace(celebrationId,{name:'Tous les inscrits',visibility:SPACE_VISIBILITIES.PRIVATE,
          mode:ACCESS_MODES.ALL_PRIVATE_TYPES,accessScope:'CELEBRATION'});
        target=draft.getSpace(celebrationId,id);
      }
      const [,sourceLang]=answer.source?.split('|')||[];
      const content=sourceLang==='fr'?source:source?.translations?.[sourceLang];
      const next=draft.spaces(celebrationId);
      const targetSpace=next.find(s=>s.id===target.id);
      let page=targetSpace.pages.find(p=>p.name.trim().toLocaleLowerCase()===answer.title.trim().toLocaleLowerCase());
      if(page&&source&&page.id!==source.id)throw Error('Choisissez un titre distinct pour conserver les droits de la source.');
      if(page&&(answer.language==='fr'?(page.blocks.length>0||!Object.keys(page.translations||{}).length):page.translations?.[answer.language]))
        throw Error('Cette version existe déjà. Choisissez un autre titre ou une autre langue.');
      if(!page){page={id:'draft-page:'+crypto.randomUUID(),name:answer.title,group:source?.group||'celebration',...(source?.placement?{placement:source.placement}:{}),blocks:[],accessPolicy:clone(source?.accessPolicy||{mode:ACCESS_MODES.PUBLIC})};targetSpace.pages.push(page)}
      if(answer.language==='fr')page.blocks=clone(content?.blocks||[]);
      else page.translations={...page.translations,[answer.language]:{name:answer.title,blocks:clone(content?.blocks||[])}};
      const result=await mutate('save',{spaces:next});
      if(!result?.ok)return;
      const saved=snapshot.record.spaces.find(s=>s.id===(result.idMap?.[targetSpace.id]||targetSpace.id));
      const savedPage=saved?.pages.find(p=>p.id===(result.idMap?.[page.id]||page.id));
      if(savedPage)openCanonicalPage(saved.id,savedPage.id,answer.language);
    }catch(e){renderSpaces(e.message)}
  }
  function renderSpaces(message=''){
    if(destroyed)return;
    spaces.replaceChildren();
    const status=node('p',message);status.setAttribute('role','status');spaces.append(status);
    const choice=node('select');choice.hidden=true;choice.setAttribute('aria-label','Célébration');
    for(const c of workspace.list()){const o=node('option',c.title||[c.archangel,c.year].filter(Boolean).join(' '));o.value=String(c.id);choice.append(o)}
    choice.value=celebrationId;choice.disabled=busy;
    choice.onchange=()=>{celebrationId=choice.value;snapshot=null;needsReload=false;workspace=newWorkspace(catalogue);renderSpaces();void loadCanonical()};
    const heading=label('Célébration',choice);heading.hidden=true;spaces.append(heading);
    spaces.append(node('h2',catalogue.find(c=>String(c.id)===celebrationId)?.title||'Versions de la célébration'));
    if(!snapshot){
      spaces.append(node('p',isConnected()?'Chargement des versions…':'Connectez-vous pour consulter les versions.'));
      return;
    }
    const search=field('search','Rechercher une version');search.setAttribute('aria-label','Rechercher une version');spaces.append(search);
    search.oninput=()=>{const query=search.value.trim().toLocaleLowerCase();for(const card of spaces.querySelectorAll('.member-spaces-card')){for(const row of card.querySelectorAll('.member-spaces-version'))row.hidden=!row.textContent.toLocaleLowerCase().includes(query);card.hidden=!!query&&![...card.querySelectorAll('.member-spaces-version')].some(row=>!row.hidden)}};
    const add=button('＋ Ajouter une version');add.disabled=!ready();add.onclick=()=>void createVersion();spaces.append(add);

    if(!snapshot.privateReleaseReady&&snapshot.pageReleases.length){
      spaces.append(node('p','La publication doit encore être confirmée avant de donner accès aux membres.'));
      const retry=button('Terminer la publication');retry.onclick=()=>void mutate('reconcile');spaces.append(retry);
    }
    if(needsReload){const retry=button('Recharger');retry.onclick=()=>void loadCanonical();spaces.append(retry)}
    const places=Array.isArray(snapshot.places)?snapshot.places:[];
    const main=places.find(p=>p.spaceId===null);
    const placesHeader=node('section');placesHeader.className='card';
    placesHeader.append(node('h3','Lieux de cette célébration'),
      node('p','Même titre et même inscription. Chaque copie reste en brouillon.'));
    async function placeAction(source,rename=false){
      const fields=[{name:'name',label:'Sous-titre du lieu',value:rename?(source?.name||''):'',required:true,maxLength:95}];
      if(!rename&&!main)fields.unshift({name:'originalName',label:'Sous-titre du lieu d’origine',required:true,maxLength:95});
      const answer=await adminDialog(doc,{title:rename?'Modifier le sous-titre':'Dupliquer un lieu',
        confirm:rename?'Enregistrer':'Créer un brouillon',fields});
      if(!answer)return;
      if(rename)await mutate('rename-place',{spaceId:source?.spaceId??null,name:answer.name});
      else await mutate('duplicate-place',{sourceSpaceId:source?.spaceId??null,name:answer.name,
        ...(main?{}:{originalName:answer.originalName})});
    }
    const rootLabel=button(main?'Modifier le sous-titre : '+main.name:'Donner un sous-titre au lieu d’origine');
    rootLabel.disabled=!ready();rootLabel.onclick=()=>void placeAction(main,true);
    const rootCopy=button('Dupliquer le lieu d’origine');rootCopy.disabled=!ready();
    rootCopy.onclick=()=>void placeAction(main);
    function placeVisibility(place){
      const toggle=button(place.hidden?'Réafficher ce lieu':'Masquer ce lieu');
      toggle.disabled=!ready();toggle.onclick=async()=>{
        const action=place.hidden?'Réafficher':'Masquer';
        if(await adminDialog(doc,{title:action+' ce lieu',message:'Les autres lieux et les inscriptions ne changent pas.',confirm:action}))
          await mutate('place-visibility',{spaceId:place.spaceId,hidden:!place.hidden});
      };
      return toggle;
    }
    placesHeader.append(rootLabel,rootCopy);
    if(main)placesHeader.append(placeVisibility(main));
    spaces.append(placesHeader);
    for(const space of workspace.spaces(celebrationId)){
      const card=node('section');card.className='card member-spaces-card';card.append(node('h3',space.name));
      const place=places.find(p=>p.spaceId===space.id);
      if(place){
        const copyPlace=button('Dupliquer ce lieu'),renamePlace=button('Modifier le sous-titre');
        copyPlace.disabled=renamePlace.disabled=!ready();
        copyPlace.onclick=()=>void placeAction(place);
        renamePlace.onclick=()=>void placeAction(place,true);
        const live=snapshot.spaceReleases.some(r=>r.spaceId===space.id);
        card.append(copyPlace,renamePlace);
        if(live)card.append(placeVisibility(place));
      }
      for(const page of space.pages){
        const langs=snapshot.languageRegistry.languages.filter(l=>l.id==='fr'?(page.blocks.length>0||!Object.keys(page.translations||{}).length):!!page.translations?.[l.id]);
        for(const lang of langs){
          const released=snapshot.pageReleases.some(p=>p.pageId===page.id);
          const row=node('div');row.className='member-spaces-version';
          const name=lang.id==='fr'?page.name:page.translations[lang.id].name;
          const adminName=(catalogue.find(c=>String(c.id)===celebrationId)?.title||'Célébration')+' — '+(space.name)+' — '+lang.name;
          const open=button(adminName+' · '+name+' · '+(released?'Publiée':'Brouillon'));
          open.onclick=()=>openCanonicalPage(space.id,page.id,lang.id);open.disabled=!ready();row.append(open);

          const release=button(released?'Dépublier':'Publier');release.disabled=!ready();
          release.onclick=async()=>{
            if(!await adminDialog(doc,{title:released?'Dépublier la page':'Publier la page',message:released?'Retirer cette page et ses versions du site ?':'Publier les versions rédigées de cette page ?',confirm:released?'Dépublier':'Publier'}))return;
            if(released){await mutate('unpublish',{kind:'page',id:page.id,spaceId:space.id});return}
            if(snapshot.celebrationVisibility!=='published'){renderSpaces('Publiez d’abord la célébration depuis Célébrations.');return}
            if(!snapshot.spaceReleases.some(s=>s.spaceId===space.id)){
              const r=await mutate('publish',{kind:'space',id:space.id});if(!r?.ok)return;
            }
            await mutate('publish',{kind:'page',id:page.id,spaceId:space.id});
          };
          const duplicate=button('Dupliquer');duplicate.disabled=!ready();duplicate.onclick=()=>void createVersion(page,lang.id,space);
          const change=button('Modifier la langue');change.disabled=!ready();change.onclick=async()=>{
           const answer=await adminDialog(doc,{title:'Modifier la langue',fields:[{name:'language',label:'Langue',value:lang.id,options:snapshot.languageRegistry.languages.map(l=>[l.id,l.name])}]});
           if(!answer||answer.language===lang.id)return;
           if(!await adminDialog(doc,{title:'Confirmer le changement',message:'La version modifiée restera en brouillon. Ses droits d’accès seront conservés.',confirm:'Modifier'}))return;
           await mutate('change-version',{spaceId:space.id,pageId:page.id,languageId:lang.id,targetLanguageId:answer.language});
          };
          row.append(release,duplicate,change);card.append(row);
        }
      }
      spaces.append(card);
    }
    if(!workspace.spaces(celebrationId).length)spaces.append(node('p','Aucune version privée. Les pages générales restent dans l’éditeur.'));
  }
  activate(false);
  return {
    getDraft:()=>workspace.list(),
    refreshMembers,sessionChanged,
    get changed(){return workspace.changed;},
    showSpaces(){activate(true);},
    async openVersion(spaceId,pageId,languageId='fr'){
      directory.hidden=true;spaces.hidden=false;
      if(await loadCanonical())openCanonicalPage(spaceId,pageId,languageId);
    },
    showMembers(){activate(false);},
    destroy(){destroyed=true;++epoch;memberMount?.destroy();root.replaceChildren();}
  };
}
