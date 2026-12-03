// One directory, using the existing authenticated, audited server commands.
import {adminDialog} from './admin-dialog.mjs';
export function mountMemberDirectoryAdmin(root,{transport,celebrations=[]}={}){
 const doc=root.ownerDocument;
 const n=(tag,text)=>{const e=doc.createElement(tag);if(text!==undefined)e.textContent=text;return e};
 const b=(text,action)=>{const e=n('button',text);e.type='button';e.className='btn';e.onclick=action;return e};
 const label=(text,input)=>{input.setAttribute('aria-label',text);const e=n('label');e.className='field';e.append(n('span',text),input);return e};
 const input=(type='text',value='')=>{const e=n('input');e.type=type;e.value=value;e.maxLength=120;return e};
 const select=(items,value='')=>{const e=n('select');for(const [id,name]of items){const o=n('option',name);o.value=id;e.append(o)}e.value=value;return e};
 const names=[...new Map(celebrations.filter(c=>/^\d+$/.test(String(c.id))).map(c=>[String(c.id),c.title||[c.archangel,c.year].filter(Boolean).join(' ')])).entries()];
 const verificationMethods=[['','Choisir'],['in_person','En personne'],['independent_records','Documents indépendants'],['video_verified','En vidéo']];
 const verificationField={name:'method',label:'Vérification effectuée',required:true,options:verificationMethods};
 const celebrationName=id=>names.find(x=>x[0]===String(id))?.[1]||'Célébration archivée';
 let members=[],search='',celebrationId='',cursor='',cursors=[],next=null,busy=false,destroyed=false,epoch=0;
 const demoHost=globalThis.location?.hostname==='celebrations-m016-admin-preprod.rondes.workers.dev';
 let demoMembers=[],demoLoaded=false;
 const shell=n('section');shell.className='member-directory-009b';
 const status=n('p','Chargement…');status.setAttribute('role','status');
 const people=n('section');people.className='m019-people';
 shell.append(status,people);root.replaceChildren(shell);
 const call=async command=>{const r=await transport(command);if(!r?.ok)throw Object.assign(Error(r?.error||'Enregistrement impossible. Réessayez.'),{status:r?.status});return r.data??r.result??r};
 async function run(action,message='Enregistré.',errorStatus=status){
  if(busy)return;busy=true;shell.inert=true;shell.setAttribute('aria-busy','true');status.textContent='Enregistrement…';
  try{await action();await reload();status.textContent=message;return true}
  catch(e){status.textContent='';errorStatus.textContent=e.message;return false}finally{busy=false;shell.inert=false;shell.removeAttribute('aria-busy')}
 }
 async function reload(){
  const attempt=++epoch;
  const data=await call({method:'GET',action:'snapshot',search,cursor,celebrationId,limit:50,sort:'name'});
  if(destroyed||attempt!==epoch)return;
  members=data.members;next=data.nextCursor;
  renderPeople();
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
  const celebrations=n('fieldset');celebrations.append(n('legend','Célébrations accessibles'));
  const checks=[];
  for(const [id,title] of names){
   const check=input('checkbox');check.value=id;checks.push(check);
   celebrations.append(label(title,check));
  }
  if(checks.length)checks[0].checked=true;
  const add=b('Créer ce compte fictif');add.type='submit';
  form.append(label('Prénom fictif',given),label('Nom fictif',family),
   celebrations,add);
  form.onsubmit=e=>{e.preventDefault();if(!form.reportValidity())return;
   const celebrationIds=checks.filter(c=>c.checked).map(c=>c.value);
   if(!celebrationIds.length){status.textContent='Choisissez au moins une célébration.';return;}
   void run(()=>call({method:'POST',action:'m021_demo_create',givenName:given.value,
    familyName:family.value,celebrationIds}),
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
  people.replaceChildren();
  const heading=n('div');heading.className='m019-member-header';
  const title=n('h2','Membres');
  const addMember=b('+ Ajouter un membre',()=>{
    form.hidden=!form.hidden;
    addMember.setAttribute('aria-expanded',String(!form.hidden));
    if(!form.hidden){given.focus();form.scrollIntoView?.({block:'nearest'});}
  });
  addMember.setAttribute('aria-expanded','false');
  heading.append(title,addMember);people.append(heading);

  // Creation remains available but never occupies the everyday directory.
  const form=n('form');form.className='m019-member-form card';form.hidden=true;
  const given=input(),family=input(),email=input('email');
  given.required=family.required=email.required=true;
  const celebration=select([['','Choisir une célébration'],...names]);celebration.required=true;
  const save=b('Enregistrer');save.type='submit';
  form.append(label('Prénom',given),label('Nom',family),label('E-mail',email),
    label('Célébration',celebration),save);
  form.onsubmit=event=>{event.preventDefault();if(!form.reportValidity())return;
   if(!given.value.trim()||!family.value.trim()){status.textContent='Renseignez le prénom et le nom.';return;}
   void run(async()=>{
    const command={method:'POST',action:'create_person',givenName:given.value.trim(),familyName:family.value.trim(),email:email.value.trim(),displayName:'',typeIds:[],celebrationId:celebration.value};
    try{await call(command)}catch(error){
      if(error.status&&error.status<500||/e-mail existe déjà/.test(error.message))throw error;
      // Lost server responses must never create duplicate people.
      const check=await call({method:'GET',action:'snapshot',search:command.email,limit:50});
      const member=check.members.find(p=>p.emailNormalized===command.email.trim().toLowerCase());
      if(!member)throw error;
      const detail=await call({method:'GET',action:'person_detail',personId:member.id});
      if(detail.person.givenName!==command.givenName||detail.person.familyName!==command.familyName||
        !detail.celebrations.some(c=>String(c.celebrationId)===command.celebrationId))throw error;
    }
    search='';cursor='';cursors=[];
    celebrationId=celebration.value;
   },'Membre enregistré et inscrit.');
  };
  people.append(form);
  renderDemoMembers();

  const filter=n('form');filter.className='m019-filters';
  const query=input('search',search);
  query.className='m019-search';query.placeholder='Nom, prénom ou e-mail';
  query.setAttribute('aria-label','Rechercher un membre');
  const selectedCelebration=select([['','Toutes les célébrations'],...names],celebrationId);
  const apply=async(restoreFocus=false)=>{
    if(busy)return;
    const shouldRefocus=restoreFocus&&doc.activeElement===query;
    const caret=shouldRefocus?query.selectionStart:null;
    search=query.value.trim();celebrationId=selectedCelebration.value;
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
  const reset=b('Effacer les filtres',()=>{
    query.value='';selectedCelebration.value='';
    clearTimeout(typingTimer);void apply();
  });
  const first=n('div');first.className='m019-filter-search';
  const find=b('Rechercher');find.type='submit';first.append(query,find);
  filter.append(first,label('Célébration',selectedCelebration),
    reset);
  people.append(filter);

  const pageInfo=n('p','Page '+(cursors.length+1)+' · '+members.length+
    (members.length>1?' membres affichés':' membre affiché'));
  pageInfo.className='m019-page-info';pageInfo.setAttribute('aria-live','polite');
  people.append(pageInfo);
  const list=n('div');list.className='m019-member-list';
  if(!members.length){
    list.append(n('p',search||celebrationId
      ?'Aucun membre ne correspond à cette recherche.':'Aucun membre inscrit.'));
  }
  for(const member of members){
    const row=b('',()=>void showAssignments(member.id).catch(e=>status.textContent=e.message));
    row.className='m019-member-row';row.setAttribute('aria-label','Ouvrir la fiche de '+(member.name||member.emailNormalized));
    const identity=n('span');identity.className='m019-member-identity';
    identity.append(n('strong',member.name||member.emailNormalized),
      n('small',member.emailNormalized));
    row.append(identity);

    list.append(row);
  }
  people.append(list);
  if(cursors.length||next){
    const pager=n('div');pager.className='m019-pager';
    const back=b('Précédent',()=>{
      cursor=cursors.pop()||'';void reload().catch(e=>status.textContent=e.message);
    });back.disabled=!cursors.length;
    const forward=b('Suivant',()=>{
      cursors.push(cursor);cursor=next;void reload().catch(e=>status.textContent=e.message);
    });forward.disabled=!next;
    pager.append(back,forward);people.append(pager);
  }
 }
 async function editPerson(id){
  if(busy)return;
  try{
   const detail=await call({method:'GET',action:'person_detail',personId:id});if(destroyed)return;
   const person=detail.person;
   const result=await adminDialog(doc,{title:'Modifier le membre',fields:[
    {name:'givenName',label:'Prénom',value:person.givenName,required:true},{name:'familyName',label:'Nom',value:person.familyName,required:true},
    {name:'email',label:'E-mail',type:'email',value:person.emailNormalized,required:true}],confirm:'Enregistrer'});
   if(!result)return;
   await run(()=>call({method:'POST',action:'update_person',personId:id,expectedRevision:person.revision,changes:result}),'Fiche enregistrée.');
   // A single expandable sheet keeps advanced multiple assignments out of creation.
   await showAssignments(id);
  }catch(e){status.textContent=e.message}
 }
 async function showAssignments(id){
  const data=await call({method:'GET',action:'person_detail',personId:id});
  const old=people.querySelector('.m019-assignments');old?.remove();
  const card=n('section');card.className='card m019-assignments';card.tabIndex=-1;
  card.append(n('h3','Inscriptions de '+(data.person.givenName||data.person.emailNormalized)),b('Modifier',()=>void editPerson(id)),b('Fermer',()=>card.remove()));
  const stateLabel={not_invited:'Invitation à préparer',invited:'Invitation à activer',active:'Compte activé',historical_unlinked:'Ancien compte à récupérer',revoked:'Accès révoqué'};
  const access=n('p','Accès : '+(stateLabel[data.access?.status]||'Invitation à préparer'));access.setAttribute('role','status');card.append(access);
  {
   const historical=data.access?.status==='historical_unlinked';
   const reset=historical||data.access?.status==='active';
   const renewal=data.access?.status==='invited';
   const action=historical?'restore_historical_member':reset?'reset_member_password':'invite_member';
   const inviteLabel=historical?'Récupérer l’ancien compte':reset?'Générer un lien de réinitialisation':
    renewal?'Renouveler le lien d’activation':'Générer le lien d’activation';
   const inviteError=n('p');inviteError.setAttribute('role','alert');
   const invite=b(inviteLabel,async()=>{
    const checked=await adminDialog(doc,{
     title:historical?'Récupérer l’ancien compte':'Vérification administrative',
     message:historical?
      'Vérifiez par un autre moyen que la fiche et l’ancien compte appartiennent à la même personne. Son mot de passe ne changera que si elle utilise le lien de réinitialisation.':
      'Confirmez que vous avez vérifié l’identité de cette personne, au-delà de son adresse e-mail.'+
      (renewal?' Le nouveau lien annulera le précédent.':''),
     fields:historical?[verificationField]:[],confirm:historical?'Rattacher et générer le lien':'Générer le lien'});
    if(!checked)return;
    inviteError.textContent='';
    let link='',alreadyActive=false;
    const completed=await run(async()=>{
     const response=await call({method:'POST',action,personId:id,verified:true,
      ...(historical?{expectedEmail:data.person.emailNormalized,verificationMethod:checked.method}:{})});
     const result=response.result??response;
     if(result.status==='active'&&!reset){alreadyActive=true;return;}
     if(!/^[a-f0-9]{64}$/.test(result.activationToken||'')||!result.email)throw Error('Lien indisponible');
     link=doc.location.origin+'/?page=member-area#'+(reset?'reset':'activate')+'='+result.activationToken+'&email='+encodeURIComponent(result.email);
    },reset?'Lien de réinitialisation prêt.':'Lien d’activation prêt.',inviteError);
    if(!completed)return;
    if(alreadyActive)status.textContent='Ce compte est déjà actif. Utilisez le lien de réinitialisation si nécessaire.';
    await showAssignments(id);
    if(link){
     const current=people.querySelector('.m019-assignments');
     if(current){const field=input();field.value=link;field.readOnly=true;current.append(label('Lien personnel valable 24 heures : à transmettre uniquement à cette personne',field),b('Copier le lien',async()=>{try{await doc.defaultView.navigator.clipboard.writeText(link);status.textContent='Lien copié.'}catch{field.select();status.textContent='Sélectionnez et copiez le lien.'}}));}
    }
   });
   card.append(invite,inviteError);
  }
  if(data.access?.status==='active'||data.access?.status==='invited'){
   card.append(b('Révoquer l’accès',async()=>{
    const yes=await adminDialog(doc,{title:'Révoquer l’accès',message:'Les sessions en cours seront invalidées immédiatement. Les inscriptions historiques seront préservées.',confirm:'Révoquer'});
    if(!yes)return;
    await run(()=>call({method:'POST',action:'revoke_member',personId:id}),'Accès révoqué.');await showAssignments(id);
   }));
  }
  for(const link of data.celebrations){const row=n('p',celebrationName(link.celebrationId));row.append(b('Retirer l’inscription',async()=>{
   if(!await adminDialog(doc,{title:'Retirer l’inscription',message:'Ce membre perdra l’accès à '+celebrationName(link.celebrationId)+'.',confirm:'Retirer'}))return;
   await run(()=>call({method:'POST',action:'remove_celebration',personId:id,expectedRevision:data.person.revision,celebrationId:link.celebrationId}),'Inscription retirée pour cette célébration.');await showAssignments(id);
  }));card.append(row)}
  const available=names.filter(([cid])=>!data.celebrations.some(l=>String(l.celebrationId)===cid));
  if(available.length){const addForm=n('form'),target=select(available),add=b('Ajouter une inscription');add.type='submit';addForm.append(label('Célébration',target),add);addForm.onsubmit=e=>{e.preventDefault();void run(()=>call({method:'POST',action:'add_celebration',personId:id,expectedRevision:data.person.revision,celebrationId:target.value}),'Inscription ajoutée.').then(()=>showAssignments(id))};card.append(addForm)}
  const claims=await call({method:'GET',action:'pending_claims'});
  for(const claim of claims.filter(c=>c.personId===id)){
   const row=n('p','Connexion en attente : '+claim.participantEmail);
   row.append(b('Vérifier l’identité',async()=>{
    const decision=await adminDialog(doc,{title:'Vérifier l’identité',message:'Une adresse e-mail identique ne suffit pas. Confirmez uniquement après une vérification indépendante.',fields:[verificationField],confirm:'Confirmer l’identité'});
    if(decision)await run(()=>call({method:'POST',action:'review_claim',claimId:claim.claimId,approve:true,verificationMethod:decision.method}),'Identité vérifiée.');
   }),b('Refuser',()=>void run(()=>call({method:'POST',action:'review_claim',claimId:claim.claimId,approve:false}),'Demande refusée.')));card.append(row);
  }
  people.append(card);card.focus();
 }

 reload().then(()=>{status.textContent='';}).catch(e=>status.textContent='Chargement impossible : '+e.message);
 return {reload,destroy(){destroyed=true;++epoch;root.replaceChildren()}};
}
