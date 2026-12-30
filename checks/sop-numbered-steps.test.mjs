import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const h=fs.readFileSync(new URL('../site/sop/index.html',import.meta.url),'utf8');
test('Every original operation screenshot provides an on-image step number and actionable instruction, with an adjacent matching step explanation',()=>{
 const imgs=[...h.matchAll(/<img[^>]+src="assets\/([^"\n]+\.png)"[^>]*>/g)];
 assert.ok(imgs.length>=35);
 for(const im of imgs){const before=h.slice(Math.max(0,im.index-450),im.index);const after=h.slice(im.index,im.index+2500);assert.match(before,/class="annotated-frame"[^>]*data-step="[^"]+"/);assert.match(after,/class="step-callout"[^>]*>/);assert.match(after,/<text[^>]*>[^<]+<\/text>/);assert.match(after,/class="image-instruction"[^>]*>/);}
});
test('Actual native file chooser with selected workbook and import result, required proximity and source proof',()=>{
 const root=new URL('../site/sop/assets/',import.meta.url);
 const receipt=JSON.parse(fs.readFileSync(new URL('native-picker-capture.json',root),'utf8'));
 assert.equal(receipt.run,52689080475);assert.equal(receipt.realNativeChooser,true);assert.equal(receipt.constructionSelected,true);assert.equal(receipt.publicRows,4);assert.equal(receipt.privateFieldsBlank,true);
 assert.deepEqual(receipt.images.map(x=>x.name),['construction-native-file.png','construction-native-selected.png']);
 for(const item of receipt.images){const b=fs.readFileSync(new URL(item.name,root));assert.equal(b.readUInt32BE(16),item.width);assert.equal(b.readUInt32BE(20),item.height);assert.ok(h.includes(item.name));assert.match(h,new RegExp('class="annotated-frame"[^>]*data-source="'+item.name+'"'));}
 assert.ok(h.indexOf('step1-upload.png')<h.indexOf('construction-native-file.png')&&h.indexOf('construction-native-file.png')<h.indexOf('construction-native-selected.png')&&h.indexOf('construction-native-selected.png')<h.indexOf('step1-result.png'));
});
test('Red action text is local to each actual highlighted target, without a shared red instruction banner',()=>{
  assert.doesNotMatch(h,/fill="white" stroke="#c00000" stroke-width="2"/u,'explanatory text is not a second framed banner');
  for(const svg of h.matchAll(/<svg class="step-callout"[^>]*>([\s\S]*?)<\/svg>/g)){assert.match(svg[1],/<text[^>]*>[^<]+<\/text>/);assert.match(svg[1],/<path[^>]*stroke="#c00000"/);}
});
test('All six actual spreadsheet states replace earlier teaching schematics and retain original workflow order',()=>{
 const receipt=JSON.parse(fs.readFileSync(new URL('../site/sop/assets/actual-spreadsheet-capture.json',import.meta.url),'utf8'));
 assert.equal(receipt.publicRows,4);assert.equal(receipt.privateFieldsBlank,true);assert.equal(receipt.realApp,'LibreOffice Calc');assert.equal(receipt.actualSpreadsheetOperations,true);
 assert.equal(receipt.images.length,6);assert.doesNotMatch(h,/class="synthetic-sheet"/);
 for(const item of receipt.images){assert.ok(h.includes(item.name));assert.match(h,new RegExp('class="annotated-frame"[^>]*data-source="'+item.name+'"'));}
});

test('red action annotations state actual operation purpose',async()=>{const redHTML=(await import('node:fs/promises')).readFile;const red=await redHTML(new URL('../site/sop/index.html',import.meta.url),'utf8');assert.ok(red.includes(">1-2b  開啟所選報表<"));assert.ok(!red.includes(">1-2b  點選「開啟」<"));});
