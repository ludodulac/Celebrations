import {test} from 'node:test';
import assert from 'node:assert/strict';
import {projectPublicPage} from '../migration/cloudflare/app/domain/editor-public-projection-security.mjs';
import {formattedText,richHasParagraphs} from '../migration/cloudflare/app/domain/public-rich-text.mjs';
import {TRIAL_SITE_CLIENT} from '../migration/cloudflare/editor-trial-site-client.mjs';

const sourceNode=(tag,style={},children=[],attrs={})=>({
 nodeType:1,tagName:tag,namespaceURI:'http://www.w3.org/1999/xhtml',
 style,childNodes:children,getAttribute:key=>key==='style'?Object.entries(style).map(([k,v])=>k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())+':'+v).join(';'):attrs[key]??null
});
const text=value=>({nodeType:3,textContent:value});
function renderFixture(nodes){
 const fragment={nodeType:11,childNodes:nodes};
 const doc={
  createElement(tag){return tag==='template'?{content:fragment}:
    {tag,style:{},children:[],append(node){this.children.push(node)}}},
  createTextNode:text,
 };
 const host={ownerDocument:doc,children:[],append(node){this.children.push(node)}};
 formattedText(host,{rich:'fixture'});
 return host.children;
}

test('published rich text keeps paragraph hierarchy, size, alignment and inline overrides',()=>{
 const nodes=renderFixture([
  sourceNode('H1',{textAlign:'center'},[text('Un')]),
  sourceNode('H2',{},[text('Deux')]),
  sourceNode('H3',{},[text('Trois')]),
  sourceNode('P',{},[sourceNode('U',{},[sourceNode('SPAN',{
   fontSize:'28px',fontWeight:'normal',fontStyle:'normal',color:'rgb(10, 20, 30)',
  },[text('Normal')])])]),
 ]);
 assert.deepEqual(nodes.map(n=>[n.tag,n.style.fontSize,n.style.margin]),[
  ['h1','32px','0'],['h2','24px','0'],['h3','20px','0'],['p','16px','0'],
 ]);
 assert.equal(nodes[0].style.textAlign,'center');
 assert.equal(nodes[3].children[0].tag,'u');
 assert.deepEqual(nodes[3].children[0].children[0].style,{
  fontSize:'28px',fontWeight:'normal',fontStyle:'normal',color:'rgb(10, 20, 30)',
 });
});

test('visitor reconstructs only declared formatting and projects only allowed heading levels',()=>{
 const [span]=renderFixture([sourceNode('SPAN',{
  fontSize:'100px',position:'absolute',color:'red',fontWeight:'100',
  display:'inline-block',width:'100%',textAlign:'right',
 },[text('Historique')],{class:'untrusted-class',id:'custom'})]);
 assert.deepEqual(span.style,{display:'inline-block',width:'100%',textAlign:'right'});
 assert.equal(span.id,undefined);
 const page={id:'extra-test-1',group:'celebration',name:'Page',visibility:'published',blocks:[
  {id:1,kind:'heading',headingLevel:'h3',text:'Titre'},
  {id:2,kind:'heading',headingLevel:'h4',text:'Titre'},
  {id:3,kind:'text',headingLevel:'h1',text:'Texte'},
 ]};
 assert.deepEqual(projectPublicPage(page).blocks.map(b=>b.headingLevel),['h3',undefined,undefined]);
 assert.ok(richHasParagraphs({rich:'<h2>Titre</h2><p>Texte</p>'}));
 assert.ok(!richHasParagraphs({rich:'<span style="font-size:24px">Texte</span>'}));
 assert.doesNotThrow(()=>new Function(TRIAL_SITE_CLIENT));
});

test('independent edits merge by page, while same-page rich-text edits conflict without overwriting',async()=>{
 const {createEditorSyncPolicy}=await import('../migration/cloudflare/app/application/editor-sync-policy.mjs');
 const policy=createEditorSyncPolicy();
 const snapshot=(a,b)=>({record:{pages:[{id:'a',blocks:[{rich:a}]},{id:'b',blocks:[{rich:b}]}]},shared:{pages:[]},plans:[]});
 const base=snapshot('<p>A</p>','<p>B</p>');
 const local=snapshot('<h1>A</h1>','<p>B</p>');
 const remote=snapshot('<p>A</p>','<p><strong>B</strong></p>');
 const merged=policy.mergeSnapshots(base,local,remote);
 assert.equal(merged.ok,true);
 assert.deepEqual(merged.record.pages.map(p=>p.blocks[0].rich),['<h1>A</h1>','<p><strong>B</strong></p>']);
 const collision=policy.mergeSnapshots(base,local,snapshot('<h2>A</h2>','<p>B</p>'));
 assert.equal(collision.ok,false);
 assert.deepEqual(collision.conflicts,['célébration/pages/a']);
});
