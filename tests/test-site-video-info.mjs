import assert from 'node:assert/strict';
import test from 'node:test';
import {siteVideoInfo} from '../migration/cloudflare/app/domain/site-video-info.mjs';
import {TRIAL_SITE_CLIENT} from '../migration/cloudflare/editor-trial-site-client.mjs';

const id='Test_Media-123456789';
const preview='https://drive.google.com/file/d/'+id+'/preview';

test('normalizes Drive share and legacy links to the official embedded player',()=>{
 const expected={provider:'drive',embed:preview};
 for(const href of [
  'https://drive.google.com/file/d/'+id+'/view?usp=sharing',
  'https://drive.google.com/open?id='+id,
  preview,
 ])assert.deepEqual(siteVideoInfo(href),expected);
 assert.deepEqual(siteVideoInfo('https://drive.google.com/open?id='+id+'&resourcekey=0-test_Key'),{provider:'drive',embed:preview+'?resourcekey=0-test_Key'});
});

test('rejects impostors, non-HTTPS Drive, folders and malformed IDs or access keys',()=>{
 for(const href of [
  'https://drive.google.com.example.com/file/d/'+id+'/view',
  'http://drive.google.com/file/d/'+id+'/view',
  'https://fake@drive.google.com/file/d/'+id+'/view',
  'https://drive.google.com:1234/file/d/'+id+'/view',
  'https://drive.google.com/drive/folders/'+id,
  'https://drive.google.com/file/d/123/view',
  'https://drive.google.com/file/d/'+id+'/view/path',
  'https://drive.google.com/open?id='+id+'%2Fetc',
  'https://drive.google.com/open?id='+id+'&resourcekey=%2F',
 ])assert.equal(siteVideoInfo(href),null,href);
});

test('preserves YouTube, Vimeo and direct-video fallback behavior',()=>{
 assert.equal(siteVideoInfo('https://youtu.be/Q1MIdKnAwAc').embed,'https://www.youtube-nocookie.com/embed/Q1MIdKnAwAc');
 assert.equal(siteVideoInfo('https://vimeo.com/123456789').embed,'https://player.vimeo.com/video/123456789');
 assert.equal(siteVideoInfo('https://example.com/example.mp4'),null);
});

test('the compiled visitor renderer includes the same provider and keeps a Drive fallback',()=>{
 assert.match(TRIAL_SITE_CLIENT,/function siteVideoInfo\(/);
 assert.match(TRIAL_SITE_CLIENT,/toggle.replaceWith\(iframe\)/);
 assert.match(TRIAL_SITE_CLIENT,/Ouvrir dans Google Drive/);
 assert.doesNotThrow(()=>new Function(TRIAL_SITE_CLIENT));
});
