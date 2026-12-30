import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const h=fs.readFileSync(new URL('../site/sop/index.html',import.meta.url),'utf8');
test('Every original operation screenshot provides an on-image step number and actionable instruction, with an adjacent matching step explanation',()=>{
 const imgs=[...h.matchAll(/<img[^>]+src="assets\/([^"\n]+\.png)"[^>]*>/g)];
 assert.ok(imgs.length>=35);
 for(const im of imgs){const before=h.slice(Math.max(0,im.index-450),im.index);const after=h.slice(im.index,im.index+2500);assert.match(before,/class="annotated-frame"[^>]*data-step="[^"]+"/);assert.match(after,/class="step-callout"[^>]*>/);assert.match(after,/<text[^>]*>[^<]+<\/text>/);assert.match(after,/class="image-instruction"[^>]*>/);}
});
