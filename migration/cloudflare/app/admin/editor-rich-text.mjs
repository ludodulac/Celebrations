// The editor only rebuilds formatting inside its own editable host. Content is
// represented as paragraphs and text runs; styles are independent properties.
export function createRichTextEditor({document,window,sizes,alignments,readDeclarations}){
 const levels=['p','h1','h2','h3'];
 const defaults={p:16,h1:32,h2:24,h3:20};
 const blocked=new Set(['script','style','iframe','svg','object','template','math','noscript']);
 const markKeys=['size','color','bold','italic','underline'];
 const runKeys=[...markKeys,'legacyAlign'];
 const tagOf=node=>node.localName;
 function colorOf(value){
  const v=String(value||'').trim().toLowerCase();
  if(/^#[0-9a-f]{6}$/.test(v))return v;
  if(/^#[0-9a-f]{3}$/.test(v))return '#'+[...v.slice(1)].map(c=>c+c).join('');
  const m=v.match(/^rgb\(\s*(\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})\s*\)$/);
  return m&&m.slice(1).every(x=>Number(x)<=255)?'#'+m.slice(1).map(x=>Number(x).toString(16).padStart(2,'0')).join(''):'';
 }
 function readMarks(el,paste=false){
  const tag=tagOf(el),style=readDeclarations(el),out={};
  const color=colorOf(style.color||(tag==='font'&&el.getAttribute('color')));
  if(color)out.color=color;
  const size=String(style.fontSize||'').match(/^(\d+(?:\.\d+)?)(px|pt|em|rem)$/);
  if(size){
   const px=Number(size[1])*({px:1,pt:4/3,em:16,rem:16}[size[2]]);
   if(sizes.includes(px)&&size[2]==='px')out.size=px;
   else if(paste&&px>0)out.size=sizes.reduce((a,b)=>Math.abs(a-px)<=Math.abs(b-px)?a:b,16);
  }
  if(/^(?:bold|[6-9]00)$/.test(style.fontWeight)||['b','strong'].includes(tag))out.bold=true;
  if(/^(?:normal|[1-5]00)$/.test(style.fontWeight))out.bold=false;
  if(style.fontStyle==='italic'||style.fontStyle==='oblique'||['i','em'].includes(tag))out.italic=true;
  if(style.fontStyle==='normal')out.italic=false;
  if(tag==='u'||String(style.textDecorationLine||style.textDecoration||'').split(/\s+/).includes('underline'))out.underline=true;
  return out;
 }
 function makeRun(text,marks){
  let node=document.createTextNode(text);
  for(const [key,tag] of [['underline','u'],['italic','em'],['bold','strong']]){
   if(marks[key]===true){const el=document.createElement(tag);el.append(node);node=el}
  }
  if(marks.color||marks.size||marks.bold===false||marks.italic===false||marks.legacyAlign){
   const span=document.createElement('span');
   if(marks.color)span.style.color=marks.color;
   if(marks.size)span.style.fontSize=marks.size+'px';
   if(marks.bold===false)span.style.fontWeight='normal';
   if(marks.italic===false)span.style.fontStyle='normal';
   if(marks.legacyAlign){span.style.textAlign=marks.legacyAlign;span.style.display='inline-block';span.style.width='100%'}
   span.append(node);node=span;
  }
  return node;
 }
 const safeAlign=v=>alignments.includes(v)?v:'';
 const legacyAlignment=el=>{
  if(tagOf(el)!=='span')return '';
  const style=readDeclarations(el);
  return style.display==='inline-block'&&style.width==='100%'?safeAlign(style.textAlign):'';
 };
 // Allowlist only editor markup. Never attach the parsed, untrusted nodes.
 // Reapply validated values through CSSOM, so the same path works under CSP.
 function appendClean(source,target,paste,depth=0){
  if(depth>128)return;
  for(const node of source.childNodes){
   if(node.nodeType===3){target.append(document.createTextNode(node.data));continue}
   if(node.nodeType!==1||node.namespaceURI!=='http://www.w3.org/1999/xhtml'||blocked.has(tagOf(node)))continue;
   const tag=tagOf(node);
   if(tag==='br'){target.append(document.createElement('br'));continue}
   const level=levels.includes(tag)?tag:tag==='div'||/^h[4-6]$/.test(tag)?'p':'';
   const marks=readMarks(node,paste);
   const child=document.createDocumentFragment();
   appendClean(node,child,paste,depth+1);
   let outer=document.createDocumentFragment();
   let slot=outer;
   const alignment=level?safeAlign(readDeclarations(node).textAlign):legacyAlignment(node);
   if(level||alignment){
    const wrapper=document.createElement(level||'span');
    if(alignment){
     wrapper.style.textAlign=alignment;
     if(!level){wrapper.style.display='inline-block';wrapper.style.width='100%'}
    }
    outer.append(wrapper);slot=wrapper;
   }
   if(Object.keys(marks).length&&child.hasChildNodes()){
    const styled=makeRun('',marks);
    let at=styled;while(at.firstChild&&at.firstChild.nodeType!==3)at=at.firstChild;
    at.replaceChildren(child);slot.append(styled);
   }else slot.append(child);
   target.append(outer);
  }
 }
 function clean(source,paste=false){
  const raw=document.createElement('template');raw.innerHTML=String(source||'').slice(0,18000);
  const out=document.createElement('div');appendClean(raw.content,out,paste);return out;
 }
 function load(host,source){host.replaceChildren(...clean(source).childNodes)}
 const html=(source,paste=false)=>clean(source,paste).innerHTML;
 function rangeIn(host,range){
  return !!range&&host.isConnected&&host.contains(range.startContainer)&&host.contains(range.endContainer);
 }
 const series=values=>{const s=new Set(values);return s.size===1?s.values().next().value:s.size?'mixed':null};
 function analyse(host,range,options={}){
  if(!rangeIn(host,range)||range.collapsed)return null;
  const measuring=document.createRange();measuring.selectNodeContents(host);measuring.setEnd(range.startContainer,range.startOffset);
  const start=measuring.toString().length;
  measuring.setEnd(range.endContainer,range.endOffset);
  const end=measuring.toString().length;
  if(end<=start)return null;
  const rootStyle=window.getComputedStyle(host);
  const state={size:Number.parseFloat(rootStyle.fontSize)||16,color:colorOf(rootStyle.color)||'#323744',
   align:safeAlign(rootStyle.textAlign)||'left',bold:Number(rootStyle.fontWeight)>=600,italic:rootStyle.fontStyle!=='normal',underline:false};
  const paragraphs=[];
  const paragraph=(type=null,align='',source=null)=>({type,align,source,runs:[]});
  let implicit=paragraph(),pos=0;
  const flush=()=>{if(implicit.runs.length){paragraphs.push(implicit);implicit=paragraph()}};
  function visit(node,line,marks={}){
   if(node.nodeType===3){
    const s=node.data;if(!s)return;
    const a=pos;pos+=s.length;line.runs.push({s,marks,start:a,end:pos,node});return;
   }
   if(node.nodeType!==1||blocked.has(tagOf(node)))return;
   if(tagOf(node)==='br'){line.runs.push({br:true});return}
   const next={...marks,...readMarks(node)};
   const legacyAlign=legacyAlignment(node);if(legacyAlign)next.legacyAlign=legacyAlign;
   for(const child of node.childNodes)visit(child,line,next);
  }
  for(const node of host.childNodes){
   const tag=tagOf(node);
   const isStructure=levels.includes(tag)||tag==='div';
   const aligned=node.nodeType===1?legacyAlignment(node):'';
   if(isStructure||aligned){
    flush();const line=paragraph(isStructure?(tag==='div'?'p':tag):null,
     aligned||(isStructure?safeAlign(readDeclarations(node).textAlign):''),node);
    const marks=readMarks(node);
    for(const child of node.childNodes)visit(child,line,marks);
    paragraphs.push(line);
   }else visit(node,implicit);
  }
  flush();
  const effective=(p,r,k)=>{
   if(k==='type')return p.type||options.legacyType||'p';
   if(k==='align')return r.marks.legacyAlign||p.align||state.align;
   if(r.marks[k]!==undefined)return r.marks[k];
   if(k==='size'&&p.type)return defaults[p.type];
   if(k==='bold'&&p.type)return p.type!=='p'||options.baseBold===true;
   return state[k];
  };
  const relevant=paragraphs.flatMap(p=>p.runs.filter(r=>!r.br&&r.start<end&&r.end>start).map(r=>[p,r]));
  if(!relevant.length)return null;
  const values=Object.fromEntries(['type','align',...markKeys].map(k=>[k,series(relevant.map(([p,r])=>effective(p,r,k)))]));
  return {paragraphs,relevant,values,start,end,state,effective};
 }
 function apply(host,range,property,value,options={}){
  const data=analyse(host,range,options);
  if(!data)return null;
  if(property==='type'&&!levels.includes(value)||property==='size'&&!sizes.includes(value)
   ||property==='align'&&!safeAlign(value)||property==='color'&&!colorOf(value)
   ||['bold','italic','underline'].includes(property)&&typeof value!=='boolean'
   ||!['type','align',...markKeys].includes(property))return null;
  const {paragraphs,start,end,state}=data;
  const out=document.createDocumentFragment();
  function appendRuns(p,slot,replaceAlignment){
   let last=null;
   const flush=()=>{if(last){slot.append(makeRun(last.s,last.marks));last=null}};
   const write=(s,marks)=>{
    if(!s)return;
    if(last&&runKeys.every(k=>last.marks[k]===marks[k]))last.s+=s;
    else{flush();last={s,marks}}
   };
   for(const r of p.runs){
    if(r.br){flush();slot.append(document.createElement('br'));continue}
    const from=Math.max(0,start-r.start),to=Math.min(r.s.length,end-r.start);
    if(!markKeys.includes(property)||from>=to){
     if(replaceAlignment&&r.marks.legacyAlign){const marks={...r.marks};delete marks.legacyAlign;write(r.s,marks)}
     else write(r.s,r.marks);
     continue
    }
    const changed={...r.marks};
    delete changed[property];
    if(property==='underline'){if(value)changed[property]=true}
    else if(property==='bold'||property==='italic'){
     const inherited=property==='bold'&&p.type?p.type!=='p'||options.baseBold===true:state[property];
     if(value||inherited)changed[property]=value;
    }else changed[property]=value;
    write(r.s.slice(0,from),r.marks);write(r.s.slice(from,to),changed);write(r.s.slice(to),r.marks);
   }
   flush();
  }
  for(const p of paragraphs){
   const hit=p.runs.some(r=>!r.br&&r.start<end&&r.end>start);
   const nextType=property==='type'&&hit?value:p.type;
   const nextAlign=property==='align'&&hit?value:p.align;
   const element=nextType?document.createElement(nextType):nextAlign?document.createElement('span'):null;
   if(element&&nextAlign){
    element.style.textAlign=nextAlign;
    if(!nextType){element.style.display='inline-block';element.style.width='100%'}
   }
   appendRuns(p,element||out,property==='align'&&hit);
   if(element)out.append(element);
  }
  // Reject over-limit updates before replacing the authored DOM. Do not silently
  // cut off a closing tag or the text the administrator just formatted.
  const rendered=document.createElement('div');rendered.append(out);
  if(rendered.innerHTML.length>18000)return null;
  host.replaceChildren(...rendered.childNodes);
  const next=document.createRange(),walker=document.createTreeWalker(host,4);
  let offset=0,a=null,b=null,node;
  while((node=walker.nextNode())){
   const prev=offset;offset+=node.length;
   if(!a&&start>=prev&&start<offset)a=[node,start-prev];
   if(!b&&end>prev&&end<=offset){b=[node,end-prev];break}
  }
  if(!a||!b)return null;
  next.setStart(...a);next.setEnd(...b);return next;
 }
 return {html,load,analyse,apply,rangeIn,colorOf};
}
