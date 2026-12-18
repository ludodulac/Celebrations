/** A per-field, local-only toggle. Keep the original input and its form attributes. */
export function memberSecretVisibility(input,labels){
 // The input can briefly become type=text. Do not send its content to a
 // spell checker or let the keyboard change it while revealed.
 input.spellcheck=false;input.setAttribute('autocorrect','off');input.setAttribute('autocapitalize','none');
 const wrap=document.createElement('div');wrap.className='member-secret-field';
 const button=document.createElement('button');button.type='button';button.className='member-secret-toggle';
 button.setAttribute('aria-controls',input.id);
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
 for(const d of ['M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Z','M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z']){
  const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',d);svg.append(path);
 }
 const slash=document.createElementNS(svg.namespaceURI,'path');slash.setAttribute('d','M3 3l18 18');svg.append(slash);
 function update(){
  const shown=input.type==='text',label=shown?labels.hide:labels.show;
  slash.setAttribute('visibility',shown?'visible':'hidden');button.setAttribute('aria-label',label);button.title=label;
 }
 button.addEventListener('click',()=>{input.type=input.type==='password'?'text':'password';update()});
 update();button.append(svg);wrap.append(input,button);return wrap;
}
