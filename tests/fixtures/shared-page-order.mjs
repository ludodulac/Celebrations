export const host='https://ronde-des-archanges-universelle.eu';
export const ids={home:'neutral-accueil-general',a:'neutral-'+ 'a'.repeat(36),
 b:'neutral-'+ 'b'.repeat(36),c:'neutral-'+ 'c'.repeat(36),d:'neutral-'+ 'd'.repeat(36),
 hidden:'neutral-'+ 'e'.repeat(36),private:'neutral-'+ 'f'.repeat(36)};
const page=(id,name,extra={})=>({id,name,group:'page',visibility:'published',
 blocks:[{id:1,kind:'text',text:name}],...extra});
const home=page(ids.home,'Accueil général'),a=page(ids.a,'Page A'),
 b=page(ids.b,'Page B'),c=page(ids.c,'Pied C',{placement:'footer'}),
 d=page(ids.d,'Pied D',{placement:'footer'}),
 hidden=page(ids.hidden,'Page cachée',{visibility:'draft'}),
 reserved=page(ids.private,'Page privée',{accessPolicy:{mode:'ALL_PRIVATE_TYPES'}});
const general={homeId:ids.home,pages:[home,a,c,d,b,hidden,reserved]};
const record={pages:[{id:'accueil-celebration-102',name:'Gabriel',group:'celebration',visibility:'published',
 blocks:[{id:1,kind:'text',text:'CONTENU PUBLIC DE TEST'}]}],celebrationDates:{},celebrationTimes:{}};
export function fixture(extraPages=[]){
 let snapshot={version:8,shared:structuredClone(general),drafts:{'102':structuredClone(record)},plans:[],
  published:{shared:{homeId:ids.home,pages:[home,a,c,d,b]},drafts:{'102':record},plans:[],
   celebrationVisibility:{'102':'published'},privatePageReleases:{[ids.private]:{celebrationId:'102'}}}};
 snapshot.shared.pages.find(p=>p.id===ids.a).blocks[0].text='Brouillon non publié';
 snapshot.drafts['102'].pages.push(...structuredClone(extraPages));
 let etag=8,blockNext=false;
 const env={DB:{},ADMIN_PASSWORD_HASH:'7'.repeat(64),EDITOR_BUCKET:{
  async get(){return {etag:String(etag),body:true,text:async()=>JSON.stringify(snapshot)};},
  async put(_key,value,{onlyIf}){
   if(blockNext){blockNext=false;return null}
   if(onlyIf.etagMatches!==String(etag))return null;
   snapshot=JSON.parse(value);return {etag:String(++etag)};
  }
 }};
 return {env,get:()=>structuredClone(snapshot),conflict:()=>{blockNext=true}};
}
export async function testCookie(env){
 const payload=Date.now()+'.'+'9'.repeat(32),enc=new TextEncoder();
 const key=await crypto.subtle.importKey('raw',enc.encode(env.ADMIN_PASSWORD_HASH),
  {name:'HMAC',hash:'SHA-256'},false,['sign']);
 const token=await crypto.subtle.sign('HMAC',key,enc.encode('site-editor-v1:'+payload));
 return 'celebrations_editor_access='+payload+'.'+Buffer.from(token).toString('hex');
}

export {hidden};
