import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {IMPORT_ACCEPT,IMPORT_EXTENSIONS,requireImportExtension,fileKind} from '../src/import/limits.ts';
import {readDocument} from '../src/import/reader.ts';
test('picker policy preserves only text and structured document formats',()=>{
 assert.equal(IMPORT_ACCEPT,'.pdf,.xlsx,.xls,.csv,.docx,.txt');
 for(const ext of IMPORT_EXTENSIONS)assert.doesNotThrow(()=>requireImportExtension(ext));
 for(const ext of ['png','jpg','jpeg','webp','bmp','gif','tiff','heic','svg','avif'])assert.throws(()=>fileKind(new Uint8Array([1]),ext),/Images non prises en charge/);
 for(const ext of ['exe','zip','mp3','wav',''])assert.throws(()=>requireImportExtension(ext),/format non pris en charge/);
});
test('image and audio rejected before reading payload',async()=>{
 for(const [name,re] of [['photo.png',/Images non prises en charge/],['voice.wav',/format non pris en charge/]]){
  let read=false;
  await assert.rejects(readDocument({name,size:10,arrayBuffer(){read=true;throw Error('unexpected read')}}),re);
  assert.equal(read,false);
 }
});
test('no retired vendored resources or vendor lock entries',()=>{
 const lock=JSON.parse(fs.readFileSync(new URL('../vendor-lock.json',import.meta.url),'utf8'));
 assert.equal(lock.length,5);
 assert.ok(lock.every(x=>x.path.startsWith('public/vendor/')&&!x.path.includes('tesseract')));
 assert.equal(fs.existsSync(new URL('../public/ocr',import.meta.url)),false);
 assert.equal(fs.existsSync(new URL('../public/vendor/tesseract.esm.min.js',import.meta.url)),false);
});
