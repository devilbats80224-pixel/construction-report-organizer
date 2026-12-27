
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import vm from 'node:vm';

const site=fileURLToPath(new URL('../site/',import.meta.url));
const read=p=>fs.readFileSync(path.join(site,p));
const app=read('index.html').toString();
const sop=read('sop/index.html').toString();
const sha=b=>createHash('sha256').update(b).digest('hex');
const receipt=()=>JSON.parse(read('sop/assets/capture.json'));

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

test('correct actual upload geometry, current synthetic screenshots and no production photos',()=>{
 const r=receipt();
 assert.equal(r.syntheticOnly,true);
 // Historical desktop screenshots used the exact previous source, not a
 // relabeled current capture. Only the independently reviewed local restore
 // entrance was inserted; every original application byte must still match.
 const restoreLink='\n      <a href="./migration/" id="legacySettingsRestore">舊版完整設定還原（本機）</a>';
 assert.equal(app.split(restoreLink).length,2,'exact sole compatibility link');
 const localRestore=app.match(/<!-- BEGIN exact local file-only restore -->[\s\S]*?<!-- END exact local file-only restore -->\n/)?.[0];
 assert.ok(localRestore,'single file actual restore module exists');
 const sharedCore=read('migration/restore.mjs').toString('utf8').replaceAll('export ','');
 const sharedPage=read('migration/page.mjs').toString('utf8').split('\n').slice(1).join('\n').replace(/getElementById\('(backup|status|restore)'\)/g,(_m,id)=>"getElementById('offline-legacy-"+id+"')");
 assert.ok(localRestore.includes('// BEGIN exact shared restore core\n'+sharedCore+'// END exact shared restore core'));
 assert.ok(localRestore.includes('// BEGIN exact shared restore UI\n'+sharedPage+'// END exact shared restore UI'));
 assert.match(localRestore,/if\(location\.protocol!=='file:'\)return;/);
 const hostedCaptureApp=app.replace(localRestore,'');
 let captureApp=hostedCaptureApp.replace(restoreLink,'');
 // Only exact changes to lazy persistence of fresh generated defaults may be
 // reversed for the historical desktop screenshot; tested separately below.
 const lazyChanges=[["      if(hasStoredFilterSetting(ERC_FILTER_BUTTON_ORDER_KEY)) saveFilterButtonOrder(FILTER_BUTTON_ORDER);\n    }\n    var orderMap", "      saveFilterButtonOrder(FILTER_BUTTON_ORDER);\n    }\n    var orderMap"], ["  // Reading generated defaults on first open must not occupy legacy restore keys.\n  function hasStoredFilterSetting(key){\n    try{ return localStorage.getItem(key) !== null; }catch(_){ return false; }\n  }\n\n  function saveFilterRules(map){", "  function saveFilterRules(map){"], ["    applyDeptGroupMigrations(defaults);", "    if(applyDeptGroupMigrations(defaults)) saveDeptGroups(defaults);"], ["    if(prevStr !== nextStr && hasStoredFilterSetting(ERC_FILTER_RULES_KEY)){\n      saveFilterRules(FILTER_RULES);", "    if(prevStr !== nextStr){\n      saveFilterRules(FILTER_RULES);"], ["    if(prevOrder !== nextOrderStr && hasStoredFilterSetting(ERC_FILTER_BUTTON_ORDER_KEY)){\n      saveFilterButtonOrder(FILTER_BUTTON_ORDER);", "    if(prevOrder !== nextOrderStr){\n      saveFilterButtonOrder(FILTER_BUTTON_ORDER);"]];
 for(const [current,previous] of lazyChanges){assert.equal(captureApp.split(current).length,2);captureApp=captureApp.replace(current,previous);}
 let mobileSource=hostedCaptureApp;for(const [current,previous] of lazyChanges){assert.equal(mobileSource.split(current).length,2);mobileSource=mobileSource.replace(current,previous);}
 const desktop=captureApp.replace(/<style id="construction-mobile-sop">[\s\S]*?<\/style>\n/,'')
 .replace('    // 雙擊／觸控雙點：共用外掛編輯器\n    const handleCellDoubleActivation = function(e, cell){','    // 雙擊：開啟外掛編輯器\n    table.on("cellDblClick", function(e, cell){')
 .replace('        showOverlayEditor(cell);\n      }catch(err){}\n    };\n    table.on("cellDblClick", handleCellDoubleActivation);\n    table.on("cellDblTap", handleCellDoubleActivation);\n\n    // 同步 Row Checkbox','        showOverlayEditor(cell);\n      }catch(err){}\n    });\n\n    // 同步 Row Checkbox')
 .replace('    document.removeEventListener("mousedown", onDoc, true);\n    document.removeEventListener("touchstart", onDoc, true);\n    document.removeEventListener("keydown", onEscape, true);\n  }\n\n  function onEscape(e) {\n    if (e.key === "Escape") close();\n  }','    document.removeEventListener("mousedown", onDoc, true);\n  }')
 .replace('  document.addEventListener("mousedown", onDoc, true);\n  document.addEventListener("touchstart", onDoc, true);\n  document.addEventListener("keydown", onEscape, true);\n\n  // 搜尋即時過濾','  document.addEventListener("mousedown", onDoc, true);\n\n  // 搜尋即時過濾');
 assert.equal(r.appSha256,sha(Buffer.from(desktop)),'desktop capture source unchanged except exact reviewed restore/touch responsiveness');
 assert.match(app,/table\.on\("cellDblTap", handleCellDoubleActivation\)/);
 assert.match(app,/document\.addEventListener\("touchstart", onDoc, true\)/);
 const mobile=JSON.parse(read('sop/assets/mobile-capture.json'));
 assert.equal(mobile.appSha256,sha(Buffer.from(mobileSource)),'mobile capture source unchanged except exact lazy default persistence');
 assert.equal(mobile.sourceCommit,'6fd4ac8d1189bc99f12b214ade2a0ce431f98183');assert.equal(mobile.captureRun,52094970788);
 assert.match(mobile.device,/iPhone 13 WebKit/);assert.equal(mobile.viewport.width,390);
 assert.equal(mobile.syntheticOnly,true);assert.equal(mobile.externalRequestsAllowed,false);
 assert.equal(mobile.exportedBothTitles,true);assert.equal(mobile.isolatedCopyBothTitles,true);assert.equal(mobile.pageErrors,0);
 assert.match(sop,/非實體 iPhone 截圖/);

 assert.equal(r.externalRequestsAllowed,false);
 const step=sop.match(/<article class="step">\s*<div class="tag">Step 1<\/div>[\s\S]*?<\/article>/)?.[0];
 assert.ok(step);assert.match(step,/拖曳或選擇 \.xlsx 檔（上限 200MB）/);
 assert.match(step,/不要點下方的「合併新報表/);
 assert.match(step,/施工報表管理/);
 assert.match(step,/兩筆合成教學示例/);
 assert.ok(step.indexOf('step1-upload.png')>=0&&step.indexOf('step1-upload.png')<step.indexOf('step1-result.png'));
 const a=r.images.find(x=>x.filename==='step1-upload.png'), b=r.images.find(x=>x.filename==='step1-result.png'), f=r.images.find(x=>x.filename==='step2-pending.png');
 assert.equal(a.selector,'#file');assert.ok(a.rect.y+a.rect.height+10<a.excludedRect.y);
 assert.equal(b.rawRows,2);assert.equal(b.parsedRows,2);assert.equal(b.visibleRows,2);
 assert.ok(b.titleRects.every(t=>t.x>=b.rect.x&&t.x+t.width<=b.rect.x+b.rect.width+1&&t.y>=b.rect.y&&t.y+t.height<=b.rect.y+b.rect.height+1));
 assert.equal(f.selector,'#btnPendingCheck');assert.ok(f.rect.y>=f.headerBottom+8);assert.equal(f.active,1);
 const imageRefs=[...sop.matchAll(/<img[^>]+src="assets\/([^"]+)"/g)].map(m=>m[1]);
 const all=[...r.images,...mobile.images.map(i=>({...i,filename:i.name}))];
 assert.deepEqual([...imageRefs].sort(),all.map(x=>x.filename).sort());
 for(const im of all){
  const png=read('sop/assets/'+im.filename);
  assert.equal(sha(png),im.sha256);
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[im.width,im.height]);
 }
 assert.equal(r.downloadEvidence?.emitted,true); // Full actual workbook content is independently checked by checks/browser.mjs.
 assert.ok(r.copyEvidence?.bothTitles);
 assert.match(r.copyEvidence.message,/已複製 2 筆/);
 assert.match(sop,/合成教學示意（非 Excel 實拍）/);
 assert.doesNotMatch(sop,/<img[^>]+(?:實拍|真實|公版Step)/);
 assert.equal(fs.readdirSync(path.join(site,'sop/assets')).filter(n=>n.endsWith('.png')).length,all.length);
});
