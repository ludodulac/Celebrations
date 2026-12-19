import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../migration/cloudflare/editor-demo-client-source.js',import.meta.url),'utf8');
const block=source.slice(source.indexOf('async function uploadLargeMedia('),
 source.indexOf('async function createExternalMedia('));
test('ordinary large MP3 and MP4 filenames select the same multipart upload',()=>{
 const found=block.match(/const format=String\(file\.name\|\|''\)\.match\((\/[^\n;]+\/i)\)/);
 assert.ok(found);
 const route=new RegExp(found[1].slice(1,-2),'i');
 for(const name of ['Enregistrement 90 Mo.mp3','Mon conte.MP3','Teaser Gabriel.MP4','teaser.test.mp4'])
  assert.ok(route.test(name),name);
 for(const name of ['livre.pdf','partage.wav','fichier.mp4.pdf'])
  assert.equal(route.test(name),false,name);
 assert.match(block,/if\(format&&file\.size>MP3_SINGLE_REQUEST\)\{\s*const result=await uploadLargeMedia\(file,onProgress\)/);
 assert.match(block,/xhr\.open\('POST',endpoint\('mpu-part'\),true\)/);
});
test('document access policy stays protected: public PDFs only if released, not private/drafts',()=>{
 const gateway=readFileSync(new URL('../migration/cloudflare/public-upload-gateway.mjs',import.meta.url),'utf8');
 assert.match(gateway,/if\(!state\.published\)return false/);
 assert.match(gateway,/if\(referencedByRestrictedOwner\(state,src\)\)return false/);
 assert.match(gateway,/if\(publishedPageReferences\(state,src,blocked\)\)return true/);
 assert.ok(gateway.indexOf('if(referencedByRestrictedOwner(state,src))return false')<
  gateway.indexOf('if(publishedPageReferences(state,src,blocked))return true'));
});
