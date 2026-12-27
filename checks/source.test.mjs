
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {exactRedFrame} from './png-red-proof.mjs';

const site=fileURLToPath(new URL('../site/',import.meta.url));
const read=p=>fs.readFileSync(path.join(site,p));
const app=read('index.html').toString();
const sop=read('sop/index.html').toString();
const sha=b=>createHash('sha256').update(b).digest('hex');
const receipt=()=>JSON.parse(read('sop/assets/capture.json'));
// Existing daily workflow screenshots never open either of the two settings
// dialogs. Reuse their exact prior capture only for this immutable CSS-only
// change confined to those closed dialog IDs on narrow/touch screens.
const mobileRuleStyle=app.match(/<style id="rule-settings-mobile-fit">[\s\S]*?<\/style>\n/)?.[0];
const exactPriorApp=mobileRuleStyle&&sha(mobileRuleStyle)==='a664ac7239b3180a431b7aef2fb3499f265afbc851caf982b1585c126212c6a3'?sha(app.replace(mobileRuleStyle,'')):null;
assert.equal(exactPriorApp,'260f2535f0bf3b26d9f5c712be6d44445c6b1f1960202815d599372597f64d08');


test('standalone single HTML is self-contained; no private seed or destructive foreign storage cleanup',()=>{
 assert.ok(app.length>1_000_000);
 assert.doesNotMatch(app,/<script[^>]+src\s*=/i);
 assert.doesNotMatch(app,/<link[^>]+href\s*=/i);
 assert.doesNotMatch(app,/localStorage\.clear\s*\(/);
 assert.doesNotMatch(app,/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/);
 assert.doesNotMatch(app,/\b(?:gh[pousr]_[a-zA-Z0-9]{30,}|github_pat_[a-zA-Z0-9_]{30,})/);
 assert.doesNotMatch(app,/\bsk-(?:proj-)?[a-zA-Z0-9_-]{30,}/);
 assert.match(app,/key: "erc_site_rules_v4"/);
 assert.match(app,/defaults:\s*\{\s*person:\s*\{\}/);
 assert.doesNotMatch(app,/if\(a==="[^"]+"(?: \|\| a==="[^"]+")+\) return "P[12]"/);
 assert.match(app,/localStorage\.getItem\(this\.key\)/);
 assert.match(app,/localStorage\.setItem\(this\.key, JSON\.stringify\(rules\)\)/);
 assert.match(app,/function importSiteRules\(/);
 assert.match(app,/function exportSiteRules\(/);
 assert.match(app,/個別申請人規則請在設定中自行新增/);
 assert.match(app,/<input id="file" type="file" accept="\.xlsx"\s*\/>/);
 assert.match(app,/<input id="mergeFile" type="file" accept="\.xlsx"\s*\/>/);
 assert.equal(fs.existsSync(path.join(site,'index.single.html')),false,'keep one offline HTML, not a second duplicated bundle');
});

test('real overlay editor closes once even when saving re-enters blur',()=>{
 const m=app.match(/\/\/ 關閉邏輯\s*([\s\S]*?)\n\s*\/\/ 失去焦點時儲存並關閉/);assert.ok(m,'actual editor close block exists');
 let writes=0,focus=0,removes=0,ctx;
 const input={value:'P3',parentNode:{removeChild(){removes++;input.parentNode=null}},remove(){removes++;input.parentNode=null}};
 ctx=vm.createContext({input,cell:{setValue(){writes++;if(writes===1)ctx.closeEditor(true)}},window:{table:{element:{focus(){focus++}}}},setTimeout});
 vm.runInContext(m[1]+'\ncloseEditor(true);',ctx);
 assert.deepEqual({writes,focus,removes},{writes:1,focus:1,removes:1});
 // Closed editor cannot write again through a late blur.
 vm.runInContext('closeEditor(true);',ctx);
 assert.deepEqual({writes,focus,removes},{writes:1,focus:1,removes:1});
});

const exactActions=[
 ['step1-upload.png','1-1','label.uploader:has(#file) span',/拖曳或選擇 .xlsx 檔/],
 ['step1-result.png','1-2','#stats',/筆數:\s*2/],
 ['step1-result-row.png','1-3','#table .tabulator-row:nth-child(2) [tabulator-field="Site"]',/P2/],
 ['step2-pending.png','2-1','#btnPendingCheck',/待檢查/],
 ['step2-edit.png','2-2','#erc-overlay-editor',/^P[34]$/],
 ['step3-site-rules.png','3-1','#btnReviewPendingOverrides',/^批次確認Site$/],
 ['step3-site-row.png','3-2','#ercSiteBatchTbody tr td:nth-child(2)',/P[34]/],
 ['step3-site-batch.png','3-3','#ercSiteBatchModal button[onclick="ercConfirmSelectedPending()"]',/^確認並記憶$/],
 ['step3-site-export.png','3-4','#btnExportOverrides',/匯出 Site 覆寫規則/],
 ['step4-site-summary.png','4-1','#ercCatSummary summary',/Site 統計/],
 ['step4-permit-menu.png','4-2','#ercCategorySelect',/\S/],
 ['step4-statistics.png','4-3','#ercSummaryContainer .erc-summary-table th',/單位/],
 ['step5-export-controls.png','5-1','#btnDownload',/^下載處理結果.xlsx$/],
 ['step5-filtered-export.png','5-2','#btnDownloadFiltered',/^下載篩選處理結果.xlsx$/],
 ['step5-copy-control.png','5-3','#btnCopyPhaseToFire',/複製 ISEP~消防中斷欄位/],
];

test('exact current paired screenshots: actual target not generic toolbar, usable crop and source custody',()=>{
 const restore=app.match(/<!-- BEGIN exact local file-only restore -->[\s\S]*?<!-- END exact local file-only restore -->\n/)?.[0];
 assert.ok(restore);
 const sharedCore=read('migration/restore.mjs').toString('utf8').replaceAll('export ','');
 const sharedPage=read('migration/page.mjs').toString('utf8').split('\n').slice(1).join('\n').replace(/getElementById\('(backup|status|restore)'\)/g,(_m,id)=>"getElementById('offline-legacy-"+id+"')");
 assert.ok(restore.includes('// BEGIN exact shared restore core\n'+sharedCore+'// END exact shared restore core'));
 assert.ok(restore.includes('// BEGIN exact shared restore UI\n'+sharedPage+'// END exact shared restore UI'));
 assert.match(restore,/if\(location\.protocol!=='file:'\)return;/);
 const screenshots=[];
 for(const [device,prefix,receiptFile] of [['desktop','','capture.json'],['mobile','mobile-','mobile-capture.json']]){
  const r=JSON.parse(read('sop/assets/'+receiptFile));
  assert.equal(r.schema,'construction-exact-action-capture-v2');assert.ok(r.appSha256===sha(read('index.html'))||r.appSha256===exactPriorApp,'unchanged daily workflow exact capture custody');
  assert.equal(r.syntheticOnly,true);assert.equal(r.externalRequestsAllowed,false);assert.equal(r.siteRuleConfirmed,true);assert.equal(r.siteRuleExported,true);assert.equal(r.filteredExportOnlyL1,true);assert.equal(r.exportedBothTitles,true);assert.equal(r.isolatedCopyBothTitles,true);assert.equal(r.pageErrors,0);assert.equal(r.rawRows,2);assert.equal(r.parsedRows,2);assert.equal(r.visibleRows,2);
  assert.match(r.device,device==='desktop'?/Desktop Chromium/:/iPhone 13 WebKit/);assert.equal(r.viewport.width,device==='desktop'?1440:390);
  assert.match(r.sourceCommit,/^[0-9a-f]{40}$/);assert.ok(Number.isSafeInteger(r.captureRun));assert.match(r.artifactDigest,/^sha256:[0-9a-f]{64}$/);
  assert.equal(r.images.length,exactActions.length);
  for(const [name,step,selector,label] of exactActions){
   const im=r.images.find(x=>x.name===prefix+name);assert.ok(im,device+step);assert.equal(im.selector,selector,'exact action selector must not be a whole toolbar');assert.equal(im.step,step);assert.match(im.label,label);assert.equal(im.geometryVerified,true);
   if(step==='4-2'){assert.match(im.sourceCommit,/^[0-9a-f]{40}$/);assert.ok(Number.isSafeInteger(im.captureRun));assert.match(im.artifactDigest,/^sha256:[0-9a-f]{64}$/);assert.match(im.originalReceiptSha256,/^[0-9a-f]{64}$/);assert.notEqual(im.captureRun,r.captureRun,'corrected category image must retain its independent exact targeted capture');}
   const {rect,clip}=im;assert.ok(rect.width>=12&&rect.height>=12&&rect.width<=rect.viewportWidth&&rect.height<=rect.viewportHeight);
   assert.ok(rect.x>=clip.x&&rect.y>=clip.y&&rect.x+rect.width<=clip.x+clip.width+1&&rect.y+rect.height<=clip.y+clip.height+1,'red target fully inside contextual screenshot');
   assert.equal(im.width,clip.width);assert.equal(im.height,clip.height);
   if(device==='desktop')assert.deepEqual([im.width,im.height,clip.x,clip.y],[1440,900,0,0],'original workflow desktop view must show whole actual viewport');
   else assert.equal(im.width,390);
   if(step==='3-1'){assert.ok(rect.width<250&&rect.height<90,'batch confirm must mark only its actual button');}
   const png=read('sop/assets/'+im.name);assert.equal(sha(png),im.sha256);assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[im.width,im.height]);assert.deepEqual(im.redFrame,[true,true,true,true]);assert.deepEqual(exactRedFrame(png,rect,clip),[true,true,true,true],im.name+' actual red frame');
   screenshots.push(im.name);
  }
 }
 const imageRefs=[...sop.matchAll(/<img[^>]+src="assets\/([^"]+)"/g)].map(m=>m[1]).filter(n=>!/(?:^|-)appendix-/.test(n));
 assert.deepEqual([...imageRefs].sort(),screenshots.sort());
 assert.equal(fs.readdirSync(path.join(site,'sop/assets')).filter(n=>n.endsWith('.png')&&!/(?:^|-)appendix-/.test(n)).length,screenshots.length);
 assert.match(sop,/手機操作/);assert.doesNotMatch(sop,/iPhone 操作|iPhone：/);
 assert.match(sop,/紅框只標示「批次確認Site」按鈕/);assert.match(sop,/確認並記憶/);
 assert.match(sop,/合成教學示意（非 Excel 實拍）/);assert.doesNotMatch(sop,/<img[^>]+(?:實拍|真實|公版Step)/);
 for(const n of screenshots)assert.match(sop,new RegExp('href="assets/'+n.replaceAll('.','\\.')+'"'));
});

test('restore authored six-step workflow and complete original sixteen figure purposes',()=>{
 const prep=sop.match(/<section id="prep"[\s\S]*?<\/section>/)?.[0];assert.ok(prep);
 assert.match(prep,/data-original-figure="1"/,'initial overview belongs before Step 1');
 const steps=[...sop.matchAll(/<article class="step">([\s\S]*?)<\/article>/g)];
 assert.equal(steps.length,6);
 const expected=[[2],[3],[4,5],[6,7,8],[9,10,11],[12,13,14,15,16]];
 steps.forEach((m,i)=>assert.deepEqual([...m[1].matchAll(/data-original-figure="(\d+)"/g)].map(x=>Number(x[1])),expected[i]));
 assert.match(sop,/在上傳區放入 ESP 匯出的施工報表。/);
 assert.match(sop,/確認畫面已載入資料列與欄位數。/);
 assert.match(sop,/先看是否有明顯異常（例如筆數明顯不對）。/);
 assert.match(sop,/data-layout="authored-workflow"/);
 // Canonical original LYWU 705866f6:general-count-v4-app/sop/index.html.
 // Step 2–6, rules and daily checklist: same authored HTML excluding images
 // and inter-tag whitespace; no private original screenshot data is copied.
 const preserved=steps.slice(1).map(m=>m[1]).concat([...sop.matchAll(/<section id="(?:logic|daily)" class="panel">([\s\S]*?)<\/section>/g)].map(m=>m[1]));
 const digests=preserved.map(x=>sha(x.replace(/<figure(?:\s+[^>]*)?>[\s\S]*?<\/figure>/g,'').replace(/>[\s]+</g,'><').trim()));
 assert.deepEqual(digests,[
 '0ddabe845d5988baee82e335fcc4f554b93d16f1d8afdeeddd9e7e6e7e30753f',
 'b7d1db9b678b8309089dbbb7ae4b13b37e532b34d667aa142c623fe284099022',
 '376f8c8a40bb9074f37b1f26600c494ec9cca8292d033a6b82ce1800535901ee',
 'e131a793e966854be1eeb8d7e2fe885c49fc97b4fb719b64b60411c50b88fb49',
 '8e0d2662fb08c028f406dcd3eb3e200837881393812f9a701d3c5ff36758ab6d',
 'f1ec08076e10487f96ddbce110bd2a902339e0e388a2a1f66c666c813ad8fedd',
 '5182a6e0bc7c0d1246d18948b35da88f9cfd095f1cd24e13fcb9f0b053069913']);

});


test('every remaining control has practical purpose and a numbered frame within one real context image',()=>{
 const tasks=JSON.parse(fs.readFileSync(new URL('./appendix-controls.json',import.meta.url),'utf8'));
 const groups=JSON.parse(fs.readFileSync(new URL('./appendix-groups.json',import.meta.url),'utf8'));
 assert.equal(tasks.length,54);assert.equal(groups.length,16);
 assert.deepEqual(groups.flatMap(g=>g[2]).sort(),tasks.map(x=>x[2]).sort());
 const appendix=sop.match(/<section id="appendix-controls"[\s\S]*?<\/section>/)?.[0];assert.ok(appendix);
 assert.ok(sop.indexOf('id="appendix-controls"')>sop.indexOf('id="daily"'));
 assert.doesNotMatch(appendix,/<a[^>]+href="assets\//,'context images are direct, not tiny crop links');
 const groupIds=[...appendix.matchAll(/data-group-id="([^"]+)"/g)].map(m=>m[1]);assert.deepEqual(groupIds,groups.map(x=>x[0]));
 const figures=[...appendix.matchAll(/data-control-id="([^"]+)"/g)].map(m=>m[1]);assert.deepEqual(figures.sort(),tasks.map(x=>x[0]).sort());
 const expectedNames=[];
 for(const [device,prefix,receiptName] of [['desktop','','appendix-capture.json'],['mobile','mobile-','mobile-appendix-capture.json']]){
  const r=JSON.parse(read('sop/assets/'+receiptName));assert.equal(r.appSha256,sha(read('index.html')));assert.equal(r.syntheticOnly,true);assert.equal(r.externalRequestsAllowed,false);assert.equal(r.pageErrors,0);assert.equal(r.images.length,groups.length);assert.match(r.sourceCommit,/^[0-9a-f]{40}$/);assert.ok(Number.isSafeInteger(r.captureRun));assert.match(r.artifactDigest,/sha256:[0-9a-f]{64}/);
  for(const [id,title,slugs] of groups){
   const name=prefix+'appendix-group-'+id+'.png';expectedNames.push(name);
   const im=r.images.find(x=>x.name===name);assert.ok(im,id);assert.equal(im.group,id);assert.equal(im.geometryVerified,true);
   const png=read('sop/assets/'+name);assert.equal(sha(png),im.sha256);
   assert.deepEqual([im.width,im.height,im.clip.x,im.clip.y],device==='desktop'?[1440,900,0,0]:[390,664,0,0]);
   assert.deepEqual(im.targets.map(t=>t.slug),slugs);
   for(const t of im.targets){
    const [number,label,,selector,why,how]=tasks.find(x=>x[2]===t.slug);
    assert.ok(appendix.includes(label)&&appendix.includes(why)&&appendix.includes(how),'actual control purpose and steps: '+number);
    assert.equal(t.step,number);assert.equal(t.selector,selector);assert.deepEqual(exactRedFrame(png,t.rect,im.clip),[true,true,true,true],name+' '+number);
    const b=t.badge;assert.ok(b.x>=0&&b.y>=0&&b.x+b.width<=im.width&&b.y+b.height<=im.height,'annotation label must fit actual frame');
   }
  }
 }
 const refs=[...appendix.matchAll(/<img[^>]+src="assets\/([^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual(refs.sort(),expectedNames.sort());
 assert.equal(fs.readdirSync(path.join(site,'sop/assets')).filter(n=>/(?:^|-)appendix-.*\.png$/.test(n)).length,expectedNames.length,'no redundant button crop gallery');
});
