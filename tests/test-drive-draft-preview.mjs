import assert from 'node:assert/strict';
import test from 'node:test';
import {DEMO_CLIENT} from '../migration/cloudflare/editor-demo-client.mjs';
import {mountDriveDraftPreview} from '../migration/cloudflare/app/admin/drive-draft-preview.mjs';

const href='https://drive.google.com/file/d/Fictional_Example123/view?resourcekey=0-fictional';
const embed='https://drive.google.com/file/d/Fictional_Example123/preview?resourcekey=0-fictional';
class Node{
 constructor(tag){this.tagName=tag;this.children=[];this.handlers={};}
 append(...nodes){for(const node of nodes)node.parentNode=this;this.children.push(...nodes);}
 prepend(node){node.parentNode=this;this.children.unshift(node);}
 addEventListener(event,fn){this.handlers[event]=fn;}
 replaceWith(node){this.parentNode.children.splice(this.parentNode.children.indexOf(this),1,node);}
}

test('editor draft Drive preview loads only after click and retains a fallback',()=>{
 const root=new Node('div');
 root.ownerDocument={createElement:tag=>new Node(tag)};
 mountDriveDraftPreview(root,href,embed,'Vidéo de test','');
 const [button,fallback]=root.children;
 assert.equal(button.tagName,'button');
 assert.equal(button.src,undefined);
 assert.ok(button.textContent.includes('Lire la vidéo'));
 assert.equal(fallback.href,href);
 assert.equal(fallback.rel,'noopener noreferrer');
 button.handlers.click();
 const [frame,retainedFallback]=root.children;
 assert.equal(frame.tagName,'iframe');
 assert.equal(frame.src,embed);
 assert.equal(frame.title,'Vidéo de test');
 assert.equal(retainedFallback,fallback);
});

test('compiled admin renderer invokes Drive embedded player only in draft preview',()=>{
 assert.match(DEMO_CLIENT,/const drivePreview=preview\?siteVideoInfo\(href\):null/);
 assert.match(DEMO_CLIENT,/drivePreview\?\.provider==='drive'\)mountDriveDraftPreview/);
 assert.match(DEMO_CLIENT,/else if\(href\)visual\.append\(websiteThumb/);
 assert.match(DEMO_CLIENT,/function mountDriveDraftPreview/);
 assert.doesNotThrow(()=>new Function(DEMO_CLIENT));
});
