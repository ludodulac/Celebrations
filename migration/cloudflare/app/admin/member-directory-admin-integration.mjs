// One directory, using the existing authenticated, audited server commands.
import {adminDialog} from './admin-dialog.mjs';
export function categoryAbbreviation(name){
 return String(name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').split(/[^a-zA-Z0-9]+/).filter(Boolean).map(word=>word[0]).join('').toUpperCase().slice(0,16);
}
export function mountMemberDirectoryAdmin(root,{transport,styleNonce,celebrations=[],onCategories=()=>{}}={}){
 const doc=root.ownerDocument;
 const n=(tag,text)=>{const e=doc.createElement(tag);if(text!==undefined)e.textContent=text;return e};
 const b=(text,action)=>{const e=n('button',text);e.type='button';e.className='btn';e.onclick=action;return e};
 const label=(text,input)=>{input.setAttribute('aria-label',text);const e=n('label');e.className='field';e.append(n('span',text),input);return e};
 const input=(type='text',value='')=>{const e=n('input');e.type=type;e.value=value;e.maxLength=120;return e};
 const select=(items,value='')=>{const e=n('select');for(const [id,name]of items){const o=n('option',name);o.value=id;e.append(o)}e.value=value;return e};
 const names=[...new Map(celebrations.filter(c=>/^\d+$/.test(String(c.id))).map(c=>[String(c.id),c.title||[c.archangel,c.year].filter(Boolean).join(' ')])).entries()];
 const celebrationName=id=>names.find(x=>x[0]===String(id))?.[1]||'Célébration archivée';
 let types=[],members=[],memberships=[],selected='',search='',celebrationId='',typeId='',cursor='',cursors=[],next=null,busy=false,destroyed=false,epoch=0;
 const demoHost=globalThis.location?.hostname==='celebrations-m016-admin-preprod.rondes.workers.dev';
 let demoMembers=[],demoLoaded=false,detailEpoch=0,loadingMore=false;
 const workspace=n('div'),directory=n('div'),detailPane=n('section');workspace.className='member-workspace';directory.className='member-list-pane';detailPane.className='member-detail-pane';
 const shell=n('section');shell.className='member-directory-009b';
 const status=n('p','Chargement…');status.setAttribute('role','status');
 const people=n('section');people.className='m019-people';
 const categories=n('section');categories.className='m019-categories';
 shell.append(status,people,categories);root.replaceChildren(shell);
 const call=async command=>{const r=await transport(command);if(!r?.ok)throw Object.assign(Error(r?.error||'Enregistrement impossible. Réessayez.'),{status:r?.status});return r.data??r.result??r};
 const activeTypes=()=>types.filter(t=>!t.disabled).map(t=>[t.id,t.name]);
 async function run(action,message='Enregistré.'){
  if(busy)return;busy=true;shell.inert=true;shell.setAttribute('aria-busy','true');status.textContent='Enregistrement…';
  try{await action();await reload();status.textContent=message;return true}catch(e){status.textContent=e.message;return false}finally{busy=false;shell.inert=false;shell.removeAttribute('aria-busy')}
 }
 async function reload(){
  const attempt=++epoch;
  const data=await call({method:'GET',action:'snapshot',search,cursor:'',celebrationId,typeId,limit:50,sort:'name'});
  if(destroyed||attempt!==epoch)return;
  types=data.types;members=data.members;memberships=data.memberships||[];next=data.nextCursor;onCategories(types);
  renderPeople();renderCategories();
  if(demoHost&&!demoLoaded){demoLoaded=true;void loadDemoMembers();}
 }
 async function loadDemoMembers(){
  try{demoMembers=await call({method:'GET',action:'m021_demo_list'});if(!destroyed)renderPeople();}
  catch(e){demoMembers=[];if(!destroyed)status.textContent='Comptes de démonstration indisponibles : '+e.message;}
 }
 function renderDemoMembers(){
  if(!demoHost)return;
  const card=n('section');card.className='card m021-demo-members';
  card.append(n('h3','Comptes fictifs · préproduction'),
   n('p','Ces identités n’existent que sur la base de test. Mot de passe commun : poule. Ne renseignez jamais de véritables données.'));
  const form=n('form');form.className='m019-member-form m021-demo-form';
  const given=input('text','Marie'),family=input('text','Test');
  given.required=family.required=true;
  const type=select([['','Choisir une catégorie'],...activeTypes()]);
  type.required=true;
  const celebrations=n('fieldset');celebrations.append(n('legend','Célébrations accessibles'));
  const checks=[];
  for(const [id,title] of names){
   const check=input('checkbox');check.value=id;checks.push(check);
   celebrations.append(label(title,check));
  }
  if(checks.length)checks[0].checked=true;
  const add=b('Créer ce compte fictif');add.type='submit';
  form.append(label('Prénom fictif',given),label('Nom fictif',family),
   label('Catégorie',type),celebrations,add);
  form.onsubmit=e=>{e.preventDefault();if(!form.reportValidity())return;
   const celebrationIds=checks.filter(c=>c.checked).map(c=>c.value);
   if(!celebrationIds.length){status.textContent='Choisissez au moins une célébration.';return;}
   void run(()=>call({method:'POST',action:'m021_demo_create',givenName:given.value,
    familyName:family.value,typeId:type.value,celebrationIds}),
    'Compte fictif créé. Connectez-vous avec son e-mail et « poule ».').then(loadDemoMembers);
  };
  const list=n('div');list.className='m021-demo-list';
  for(const member of demoMembers){
   const row=n('div');row.className='m021-demo-row';
   row.append(n('strong',[member.givenName,member.familyName].filter(Boolean).join(' ')),
    n('small',member.email),
    n('small',member.celebrations.map(celebrationName).join(' · ')));
   row.append(b('Supprimer',async()=>{
    const yes=await adminDialog(doc,{title:'Supprimer ce compte fictif ?',
     message:'Le membre et ses sessions de test seront définitivement supprimés.',
     confirm:'Supprimer le compte'});
    if(yes)await run(()=>call({method:'POST',action:'m021_demo_delete',personId:member.personId}),
     'Compte fictif supprimé.').then(loadDemoMembers);
   }));
   list.append(row);
  }
  if(!demoMembers.length)list.append(n('p','Aucun compte fictif créé.'));
  const visit=n('a','Ouvrir la connexion des membres ↗');visit.href='/?page=member-area';
  visit.target='_blank';visit.rel='noopener noreferrer';visit.className='btn';
  card.append(form,list,visit);people.append(card);
 }
 function renderPeople(){
  const scroll=directory.querySelector('.m019-member-list')?.scrollTop||0;
  people.replaceChildren();directory.replaceChildren();
  const heading=n('div');heading.className='m019-member-header';
  const title=n('h2','Membres');
  const addMember=b('+ Ajouter un membre',()=>{
    ++detailEpoch;detailPane.replaceChildren(form);workspace.classList.add('member-detail-open');form.hidden=false;
    addMember.setAttribute('aria-expanded',String(!form.hidden));
    if(!form.hidden){given.focus();form.scrollIntoView?.({block:'nearest'});}
  });
  addMember.setAttribute('aria-expanded','false');
  heading.append(title,addMember);people.append(heading);

  // Creation remains available but never occupies the everyday directory.
  const form=n('form');form.className='m019-member-form card member-compact-form';form.hidden=true;
  const given=input(),family=input(),email=input('email');
  given.required=family.required=email.required=true;
  const category=n('fieldset');category.append(n('legend','Catégories'));const creationChecks=activeTypes().map(([id,name])=>{const check=input('checkbox');category.append(label(name,check));return [id,check]});
  const celebration=select([['','Choisir une célébration'],...names]);celebration.required=false;
  const save=b('Enregistrer');save.type='submit';save.onclick=()=>{if(!form.reportValidity()){status.textContent='Vérifiez les champs obligatoires.';}};
  form.append(label('Prénom',given),label('Nom',family),label('E-mail',email),
    category,label('Célébration (facultative)',celebration),save,b('Annuler',()=>{++detailEpoch;detailPane.replaceChildren(n('p','Sélectionnez un membre.'));workspace.classList.remove('member-detail-open')}));
  form.onsubmit=event=>{event.preventDefault();if(!form.reportValidity())return;
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())){status.textContent='Adresse e-mail invalide : indiquez une adresse complète.';email.focus();return;}
   if(!given.value.trim()||!family.value.trim()){status.textContent='Renseignez le prénom et le nom.';return;}
   selected='';
   void run(async()=>{
    const command={method:'POST',action:'create_person',givenName:given.value.trim(),familyName:family.value.trim(),email:email.value.trim(),displayName:'',typeIds:creationChecks.filter(([,check])=>check.checked).map(([id])=>id),celebrationId:celebration.value};
    let result;
    try{result=await call(command)}catch(error){
      if(error.status&&error.status<500||/e-mail existe déjà/.test(error.message))throw error;
      // Lost server responses must never create duplicate people.
      const check=await call({method:'GET',action:'snapshot',search:command.email,limit:50});
      const member=check.members.find(p=>p.emailNormalized===command.email.trim().toLowerCase());
      if(!member)throw error;
      const detail=await call({method:'GET',action:'person_detail',personId:member.id});
      if(detail.person.givenName!==command.givenName||detail.person.familyName!==command.familyName||
        (command.celebrationId&&!detail.celebrations.some(c=>String(c.celebrationId)===command.celebrationId))||
        !command.typeIds.every(id=>detail.types.some(t=>t.typeId===id)))throw error;
      result={result:member};
    }
    selected=result.id||result.result?.id||'';search='';cursor='';cursors=[];
    celebrationId='';typeId='';
   },'Membre enregistré.').then(ok=>{if(ok&&selected)void showAssignments(selected).catch(e=>status.textContent=e.message);else if(!ok){const note=n('p',status.textContent);note.setAttribute('role','alert');form.prepend(note);}});
  };
  if(!detailPane.childNodes.length)detailPane.append(n('p','Sélectionnez un membre ou ajoutez-en un.'));
  renderDemoMembers();

  const filter=n('form');filter.className='m019-filters';
  const query=input('search',search);
  query.className='m019-search';query.placeholder='Nom, prénom ou e-mail';
  query.setAttribute('aria-label','Rechercher un membre');
  const selectedCelebration=select([['','Toutes les célébrations'],...names],celebrationId);
  const selectedCategory=select([['','Toutes les catégories'],...types.map(t=>[t.id,t.name+(t.disabled?' (désactivée)':'')])],typeId);
  const apply=async(restoreFocus=false)=>{
    if(busy)return;
    const shouldRefocus=restoreFocus&&doc.activeElement===query;
    const caret=shouldRefocus?query.selectionStart:null;
    search=query.value.trim();celebrationId=selectedCelebration.value;typeId=selectedCategory.value;
    cursor='';cursors=[];
    try{
      await reload();status.textContent='';
      if(shouldRefocus){
        const current=people.querySelector('.m019-search');current?.focus();
        if(caret!=null)current?.setSelectionRange(caret,caret);
      }
    }catch(e){status.textContent=e.message;}
  };
  let typingTimer;
  query.addEventListener('input',()=>{
    clearTimeout(typingTimer);
    typingTimer=setTimeout(()=>void apply(true),280);
  });
  filter.onsubmit=e=>{e.preventDefault();clearTimeout(typingTimer);void apply(true);};
  selectedCelebration.onchange=()=>void apply();
  selectedCategory.onchange=()=>void apply();
  const reset=b('Effacer les filtres',()=>{
    query.value='';selectedCelebration.value='';selectedCategory.value='';
    clearTimeout(typingTimer);void apply();
  });
  const first=n('div');first.className='m019-filter-search';
  const find=b('Rechercher');find.type='submit';first.append(query,find);
  filter.append(first,label('Célébration',selectedCelebration),
    label('Catégorie',selectedCategory),reset);
  people.append(filter);

  const pageInfo=n('p',members.length+
    (members.length>1?' membres affichés':' membre affiché'));
  pageInfo.className='m019-page-info';pageInfo.setAttribute('aria-live','polite');
  directory.append(pageInfo);
  const list=n('div');list.className='m019-member-list';
  if(!members.length){
    list.append(n('p',search||celebrationId||typeId
      ?'Aucun membre ne correspond à cette recherche.':'Aucun membre inscrit.'));
  }
  const categoryLabels=new Map(types.map(t=>[t.id,t.name]));
  for(const member of members){
    const row=b('',()=>void showAssignments(member.id).catch(e=>status.textContent=e.message));
    row.className='m019-member-row';row.setAttribute('aria-label','Ouvrir la fiche de '+(member.name||member.emailNormalized));
    const identity=n('span');identity.className='m019-member-identity';
    identity.append(n('strong',member.name||member.emailNormalized));
    row.append(identity);
    const belonging=new Set((memberships||[]).filter(t=>t.memberId===member.id)
      .map(t=>categoryLabels.get(t.typeId)).filter(Boolean));
    if(belonging.size)row.title=[...belonging].join(' · ');
    list.append(row);
  }
  directory.append(list);
  const loadMore=async()=>{
   if(!next||loadingMore||busy||destroyed)return;
   loadingMore=true;const attempt=epoch,requestedCursor=next;
   try{
    const data=await call({method:'GET',action:'snapshot',search,cursor:requestedCursor,celebrationId,typeId,limit:50,sort:'name'});
    if(destroyed||attempt!==epoch)return;
    const known=new Set(members.map(p=>p.id));
    members=members.concat(data.members.filter(p=>!known.has(p.id)));
    memberships=memberships.concat(data.memberships||[]);
    next=data.nextCursor===requestedCursor?null:data.nextCursor;
    renderPeople();
   }catch(e){status.textContent=e.message;}finally{loadingMore=false;}
  };
  if(next){
   const more=b('Charger plus de membres',()=>void loadMore());more.className='m019-load-more';list.append(more);
   list.addEventListener('scroll',()=>{if(list.scrollHeight-list.scrollTop-list.clientHeight<80)void loadMore();},{passive:true});
  }
  workspace.replaceChildren(directory,detailPane);people.append(workspace);list.scrollTop=scroll;
 }
 async function editPerson(id){
  if(busy)return;
  try{
   const detail=await call({method:'GET',action:'person_detail',personId:id});if(destroyed)return;
   const person=detail.person;
   const result=await adminDialog(doc,{title:'Modifier le membre',fields:[
    {name:'givenName',label:'Prénom',value:person.givenName,required:true},{name:'familyName',label:'Nom',value:person.familyName,required:true},
    {name:'email',label:'E-mail',type:'email',value:person.emailNormalized,required:true},{name:'typeIds',label:'Catégories',multiple:true,options:activeTypes(),value:detail.types.map(t=>t.typeId)}],confirm:'Enregistrer'});
   if(!result)return;
   const {typeIds,...changes}=result;
   await run(async()=>{await call({method:'POST',action:'update_person',personId:id,expectedRevision:person.revision,changes});const fresh=await call({method:'GET',action:'person_detail',personId:id});await call({method:'POST',action:'set_person_types',personId:id,expectedRevision:fresh.person.revision,typeIds:[...new Set([...typeIds,...fresh.types.filter(t=>types.find(x=>x.id===t.typeId)?.disabled).map(t=>t.typeId)])]});},'Fiche enregistrée.');
   // A single expandable sheet keeps advanced multiple assignments out of creation.
   await showAssignments(id);
  }catch(e){status.textContent=e.message}
 }
 async function showAssignments(id){
  const attempt=++detailEpoch;
  const data=await call({method:'GET',action:'person_detail',personId:id});if(attempt!==detailEpoch||destroyed)return;
  selected=id;
  const card=n('section');card.className='card m019-assignments';card.tabIndex=-1;
  card.append(n('h3','Inscriptions de '+(data.person.givenName||data.person.emailNormalized)),b('Retour à la liste',()=>{++detailEpoch;detailPane.replaceChildren(n('p','Sélectionnez un membre.'));workspace.classList.remove('member-detail-open')}));
  const stateLabel={not_invited:'Invitation à préparer',invited:'Invitation à activer',active:'Compte activé',revoked:'Accès révoqué'};
  const access=n('p','Accès : '+(stateLabel[data.access?.status]||'Invitation à préparer'));access.setAttribute('role','status');card.append(access);
  {
   const reset=data.access?.status==='active';
   const invite=b(reset?'Générer un lien de réinitialisation':data.access?.status==='invited'?'Renouveler le lien d’activation':'Générer le lien d’activation',async()=>{
    const checked=await adminDialog(doc,{title:'Vérification administrative',message:'Confirmez que vous autorisez précisément cette personne et avez vérifié son identité indépendamment de la seule adresse e-mail.',confirm:'Générer le lien'});
    if(!checked)return;
    let link='';
    await run(async()=>{
     const response=await call({method:'POST',action:reset?'reset_member_password':'invite_member',personId:id,verified:true});
     const result=response.result??response;
     if(result.status==='active'&&!reset)return;
     if(!/^[a-f0-9]{64}$/.test(result.activationToken||'')||!result.email)throw Error('Lien indisponible');
     link=doc.location.origin+'/?page=member-area#'+(reset?'reset':'activate')+'='+result.activationToken+'&email='+encodeURIComponent(result.email);
    },'Invitation préparée.');
    if(!link){await adminDialog(doc,{title:'Activation du membre',message:status.textContent,confirm:'Fermer',cancel:'Retour'});return;}
    await showAssignments(id);
    if(link){
     const current=people.querySelector('.m019-assignments');
     if(current){
      const dialog=n('dialog');dialog.className='admin-dialog';
      const field=input();field.value=link;field.readOnly=true;field.maxLength=2048;
      const duration=reset?'24 heures':'7 jours';
      const subject=reset?'Réinitialisation de votre mot de passe':'Activation de votre espace membre';
      const greeting=data.person.givenName?'Bonjour '+data.person.givenName+',':'Bonjour,';
      const message=[greeting,'',reset?'Pour choisir un nouveau mot de passe pour votre espace membre, cliquez sur le lien ci-dessous :':'Votre espace membre est prêt sur le site de la Ronde des Archanges Universelle. Pour activer votre compte et choisir votre mot de passe, cliquez sur le lien ci-dessous :','',link,'','Ce lien personnel est valable '+duration+' et ne peut être utilisé qu’une seule fois.','','À bientôt !'].join('\n');
      const preview=n('textarea');preview.value=message;preview.readOnly=true;preview.rows=10;preview.setAttribute('aria-label','Message à transmettre');
      const copyValue=async(value,button,fallback)=>{try{await doc.defaultView.navigator.clipboard.writeText(value);button.textContent='Copié'}catch{fallback.focus();fallback.select()}};
      const copy=b('Copier uniquement le lien',()=>copyValue(link,copy,field));
      const copyMessage=b('Copier le message complet',()=>copyValue(message,copyMessage,preview));
      const gmail=b('Ouvrir dans Gmail',()=>{const url='https://mail.google.com/mail/?view=cm&fs=1&to='+encodeURIComponent(data.person.emailNormalized)+'&su='+encodeURIComponent(subject)+'&body='+encodeURIComponent(message);doc.defaultView.open(url,'_blank','noopener,noreferrer')});
      const mail=b('Autre messagerie',()=>{doc.defaultView.location.href='mailto:'+encodeURIComponent(data.person.emailNormalized)+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(message)});
      dialog.append(n('h2',subject),label('Lien personnel — valable '+duration,field),label('Message',preview),copy,copyMessage,gmail,mail,b('Fermer',()=>dialog.close()));
      dialog.addEventListener('close',()=>dialog.remove(),{once:true});doc.body.append(dialog);dialog.showModal();
     }
    }
   });
   card.append(invite);
  }
  if(data.access?.status==='active'||data.access?.status==='invited'){
   card.append(b('Révoquer l’accès',async()=>{
    const yes=await adminDialog(doc,{title:'Révoquer l’accès',message:'Les sessions en cours seront invalidées immédiatement. Les inscriptions historiques seront préservées.',confirm:'Révoquer'});
    if(!yes)return;
    await run(()=>call({method:'POST',action:'revoke_member',personId:id}),'Accès révoqué.');await showAssignments(id);
   }));
  }
  const form=n('form'),checks=[],enrollments=[];form.className='member-compact-form';
  const given=input('text',data.person.givenName),family=input('text',data.person.familyName),email=input('email',data.person.emailNormalized);
  given.required=family.required=email.required=true;
  form.append(label('Prénom',given),label('Nom',family),label('E-mail',email));
  const typeBox=n('fieldset');typeBox.append(n('legend','Catégories'));
  for(const type of types){const check=input('checkbox');check.checked=data.types.some(t=>t.typeId===type.id);check.disabled=!!type.disabled;checks.push([type,check]);typeBox.append(label(type.name+(type.disabled?' (désactivée)':''),check))}
  const celebrationBox=n('fieldset');celebrationBox.append(n('legend','Célébrations'));
  for(const [cid,title] of names){const check=input('checkbox');const before=data.celebrations.some(l=>String(l.celebrationId)===cid);check.checked=before;enrollments.push({cid,check,before});celebrationBox.append(label(title,check))}
  const save=b('Enregistrer les modifications');save.type='submit';const choices=n('div');choices.className='member-choices';choices.append(typeBox,celebrationBox);form.append(choices,save);
  form.onsubmit=e=>{e.preventDefault();if(!form.reportValidity())return;
   void run(async()=>{
    let fresh=data;
    const mutate=async command=>{await call({method:'POST',personId:id,expectedRevision:fresh.person.revision,...command});fresh=await call({method:'GET',action:'person_detail',personId:id})};
    if(given.value.trim()!==data.person.givenName||family.value.trim()!==data.person.familyName||email.value.trim()!==data.person.emailNormalized)await mutate({action:'update_person',changes:{givenName:given.value.trim(),familyName:family.value.trim(),email:email.value.trim()}});
    const ids=checks.filter(([,c])=>c.checked).map(([t])=>t.id);
    if(JSON.stringify(ids.slice().sort())!==JSON.stringify(data.types.map(t=>t.typeId).sort()))await mutate({action:'set_person_types',typeIds:ids});
    for(const {cid,check,before} of enrollments)if(check.checked!==before)await mutate({action:check.checked?'add_celebration':'remove_celebration',celebrationId:cid});
   },'Fiche enregistrée.').then(ok=>{if(ok)return showAssignments(id)});
  };card.append(form);
  const claims=await call({method:'GET',action:'pending_claims'});
  for(const claim of claims.filter(c=>c.personId===id)){
   const row=n('p','Connexion en attente : '+claim.participantEmail);
   row.append(b('Vérifier l’identité',async()=>{
    const decision=await adminDialog(doc,{title:'Vérifier l’identité',message:'Une adresse e-mail identique ne suffit pas. Confirmez uniquement après une vérification indépendante.',fields:[{name:'method',label:'Vérification effectuée',required:true,options:[['','Choisir'],['in_person','En personne'],['independent_records','Documents indépendants'],['video_verified','En vidéo']]}],confirm:'Confirmer l’identité'});
    if(decision)await run(()=>call({method:'POST',action:'review_claim',claimId:claim.claimId,approve:true,verificationMethod:decision.method}),'Identité vérifiée.');
   }),b('Refuser',()=>void run(()=>call({method:'POST',action:'review_claim',claimId:claim.claimId,approve:false}),'Demande refusée.')));card.append(row);
  }
  if(attempt!==detailEpoch||destroyed)return;detailPane.replaceChildren(card);workspace.classList.add('member-detail-open');card.focus({preventScroll:true});
 }
 function renderCategories(){
  categories.replaceChildren(n('h2','Catégories'));
  const form=n('form'),name=input();name.required=true;name.placeholder='Nouvelle catégorie';name.setAttribute('aria-label','Nouvelle catégorie');
  const abbreviation=input();abbreviation.maxLength=16;abbreviation.setAttribute('aria-label','Sigle administratif');abbreviation.placeholder='Sigle administratif';let manual=false;abbreviation.oninput=()=>{manual=true};name.oninput=()=>{if(!manual)abbreviation.value=categoryAbbreviation(name.value)};
  const add=b('Ajouter');add.type='submit';form.append(label('Nom de la catégorie',name),label('Sigle administratif',abbreviation),add);form.onsubmit=e=>{e.preventDefault();void run(()=>call({method:'POST',action:'create_type',name:name.value.trim(),abbreviation:abbreviation.value.trim()||categoryAbbreviation(name.value)}),'Catégorie ajoutée.');};categories.append(form);
  const disabled=n('details');disabled.append(n('summary','Catégories désactivées ('+types.filter(t=>t.disabled).length+')'));
  for(const type of types){const row=n('div');row.className='card';row.append(n('strong',type.name+' — '+(type.abbreviation||categoryAbbreviation(type.name))),n('span',type.disabled?' · Désactivée':''),b('Renommer',async()=>{const r=await adminDialog(doc,{title:'Renommer la catégorie',fields:[{name:'name',label:'Nom',value:type.name,required:true,maxLength:120},{name:'abbreviation',label:'Sigle administratif',value:type.abbreviation||categoryAbbreviation(type.name),required:true,maxLength:16}]});if(r)await run(()=>call({method:'POST',action:'rename_type',typeId:type.id,expectedRevision:type.revision,name:r.name,abbreviation:r.abbreviation}));}),b(type.disabled?'Activer':'Désactiver',()=>void run(()=>call({method:'POST',action:'disable_type',typeId:type.id,expectedRevision:type.revision,disabled:!type.disabled}),'Catégorie actualisée. Les inscriptions sont conservées.')));(type.disabled?disabled:categories).append(row)}
  if(types.some(t=>t.disabled))categories.append(disabled);
 }
 reload().then(()=>{status.textContent='';}).catch(e=>status.textContent='Chargement impossible : '+e.message);
 return {reload,destroy(){destroyed=true;++epoch;root.replaceChildren()}};
}
