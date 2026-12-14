// Read only supported declarations from the inert HTML. With a nonce-only
// style policy node.style can be empty, even when getAttribute() retains the
// authored value. Callers still validate every value before using the CSSOM.
export function readRichDeclarations(node){
 const properties={color:'color','font-size':'fontSize','font-style':'fontStyle',
  'font-weight':'fontWeight','text-decoration':'textDecoration',
  'text-decoration-line':'textDecorationLine','text-align':'textAlign',display:'display',width:'width'};
 const out={};
 for(const part of (node.getAttribute('style')||'').split(';')){
  const colon=part.indexOf(':');if(colon<0)continue;
  const key=part.slice(0,colon).trim().toLowerCase();
  if(Object.hasOwn(properties,key))out[properties[key]]=part.slice(colon+1).trim().toLowerCase();
 }
 return out;
}

// Serialized into the nonce-bearing visitor script. Keep this function self-contained.
export function formattedText(host, block) {
 const source=block.rich;
 if(typeof source!=='string'||!source){host.textContent=String(block.text||'');return}
 const doc=host.ownerDocument, template=doc.createElement('template');
 template.innerHTML=source.slice(0,18000);
 const tags=new Map([['B','strong'],['STRONG','strong'],['I','em'],['EM','em'],['U','u'],
  ['BR','br'],['SPAN','span'],['FONT','span'],['P','p'],['H1','h1'],['H2','h2'],['H3','h3']]);
 const sizes={P:'16px',H1:'32px',H2:'24px',H3:'20px'};
 const alignment=['left','center','right','justify'];
 let count=0;
 function copy(node,target,depth){
  if(count++>=12000||depth>128)return;
  if(node.nodeType===3){target.append(doc.createTextNode(node.textContent||''));return}
  if(node.nodeType!==1&&node.nodeType!==11)return;
  const tag=node.nodeType===1?node.tagName:'';
  if(node.nodeType===1&&node.namespaceURI!=='http://www.w3.org/1999/xhtml')return;
  if(['SCRIPT','STYLE','SVG','IFRAME','OBJECT','TEMPLATE'].includes(tag))return;
  const name=tags.get(tag);
  const el=name?doc.createElement(name):target;
  if(name&&tag!=='BR'){
   const style=readRichDeclarations(node);
   if(sizes[tag]){
    el.style.fontSize=sizes[tag];
    el.style.margin='0';
    el.style.fontWeight=tag==='P'&&!block.bold?'normal':'bold';
    if(alignment.includes(style.textAlign))el.style.textAlign=style.textAlign;
   }else if(tag==='SPAN'||tag==='FONT'){
    const color=(tag==='FONT'?node.getAttribute('color')||style.color:style.color)||'';
    const rgb=/^rgb\(\s*(\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})\s*\)$/i.exec(color);
    if(/^#[0-9a-f]{6}$/i.test(color)||rgb&&rgb.slice(1).every(n=>Number(n)<=255))
     el.style.color=color;
    if(/^(14|16|18|20|24|28|32|40)px$/.test(style.fontSize))el.style.fontSize=style.fontSize;
    if(/^(normal|bold|400|[6-9]00)$/.test(style.fontWeight))el.style.fontWeight=style.fontWeight;
    if(['normal','italic'].includes(style.fontStyle))el.style.fontStyle=style.fontStyle;
    if(style.display==='inline-block'&&style.width==='100%'&&alignment.includes(style.textAlign)){
     el.style.display='inline-block';el.style.width='100%';el.style.textAlign=style.textAlign;
    }
   }
  }
  for(const child of node.childNodes)copy(child,el,depth+1);
  if(name)target.append(el);
 }
 copy(template.content,host,0);
}

export function richHasParagraphs(block){
 return typeof block.rich==='string'&&/<(?:p|h[123])(?:\s|>)/i.test(block.rich.slice(0,18000));
}
