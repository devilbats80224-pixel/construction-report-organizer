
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
 ['step4-statistics.png','4-3','#ercSummaryContainer .erc-summary-table th:nth-child(3)',/共計/],
 ['step4-statistics-level.png','4-4','#ercSummaryContainer .erc-summary-table th:nth-child(4)',/共計/],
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
 const desktopUsed=new Set(["step1-upload.png", "step1-result.png", "step1-result-row.png", "step2-pending.png", "step3-site-batch.png", "step3-site-rules.png", "step4-site-summary.png", "step4-permit-menu.png", "step4-statistics.png", "step5-export-controls.png", "step5-filtered-export.png", "step5-copy-control.png"]);
 const mobileUsed=new Set(["step1-upload.png", "step1-result.png", "step1-result-row.png", "step2-pending.png", "step2-edit.png", "step3-site-batch.png", "step3-site-rules.png", "step4-site-summary.png", "step4-permit-menu.png", "step4-statistics.png", "step4-statistics-level.png", "step5-export-controls.png", "step5-filtered-export.png", "step5-copy-control.png"]);
 for(const [device,prefix,receiptFile,used] of [['desktop','','capture.json',desktopUsed],['mobile','mobile-','mobile-capture.json',mobileUsed]]){
  const r=JSON.parse(read('sop/assets/'+receiptFile));
  assert.equal(r.schema,'construction-exact-action-capture-v2');assert.ok(r.appSha256===sha(read('index.html'))||r.appSha256===exactPriorApp,'unchanged daily workflow exact capture custody');
  assert.equal(r.syntheticOnly,true);assert.equal(r.externalRequestsAllowed,false);assert.equal(r.siteRuleConfirmed,true);assert.equal(r.siteRuleExported,true);assert.equal(r.filteredExportOnlyL1,true);assert.equal(r.exportedBothTitles,true);assert.equal(r.isolatedCopyBothTitles,true);assert.equal(r.pageErrors,0);assert.equal(r.rawRows,2);assert.equal(r.parsedRows,2);assert.equal(r.visibleRows,2);
  assert.match(r.sourceCommit,/^[0-9a-f]{40}$/);assert.ok(Number.isSafeInteger(r.captureRun));assert.match(r.artifactDigest,/^sha256:[0-9a-f]{64}$/);assert.equal(r.images.length,used.size);
  for(const [name,step,selector,label] of exactActions.filter(x=>used.has(x[0]))){
   const im=r.images.find(x=>x.name===prefix+name);assert.ok(im,device+step);assert.equal(im.selector,selector);assert.equal(im.step,step);assert.match(im.label,label);assert.equal(im.geometryVerified,true);
   const {rect,clip}=im;assert.ok(rect.width>=12&&rect.height>=12&&rect.x>=clip.x&&rect.y>=clip.y&&rect.x+rect.width<=clip.x+clip.width+1&&rect.y+rect.height<=clip.y+clip.height+1);
   assert.deepEqual([im.width,im.height],device==='desktop'?[1440,900]:[390,664]);
   const png=read('sop/assets/'+im.name);assert.equal(sha(png),im.sha256);assert.deepEqual(exactRedFrame(png,rect,clip),[true,true,true,true],im.name);
   screenshots.push(im.name);
  }
 }
 const provenance=JSON.parse(read('sop/assets/original-desktop-provenance.json'));
 assert.equal(provenance.originalSourceCommit,'705866f6d8a887d301d3ecd13ff5c8558a97aa25');
 assert.deepEqual(provenance.retainedSafeDesktop,{});
 assert.equal(provenance.replacedHistoricalDesktop['original-figure-07.png'].sha256,'b32704bd2fab58d6a13f927f93873682d60c76176cb9c35b467211740ebb4e8c');
 assert.deepEqual(provenance.replacedFigures,Array.from({length:16},(_,i)=>i+1));
 const imageRefs=[...sop.matchAll(/<img[^>]+src="assets\/([^"]+)"/g)].map(m=>m[1]);assert.deepEqual(imageRefs.sort(),screenshots.sort());
 assert.deepEqual(fs.readdirSync(path.join(site,'sop/assets')).filter(n=>n.endsWith('.png')).sort(),screenshots.sort());
});

test('original historical SOP title, every nonfigure instruction, entire original CSS, and sixteen figure order are preserved; only phone views and safe teaching replacements added',()=>{
 const body=sop.split('<body>')[1].split('</body>')[0];
 const normalized=body.replace(/<figure(?:\s+[^>]*)?>[\s\S]*?<\/figure>/g,'').replace(/>\s+</g,'><').trim();
 assert.equal(sha(normalized),'2c52f73534fe4c3b5b217abb868bf7d1ef9ec9b69f7cc28a0b1e564e01750f6c','whole exact original nonfigure body, including dates, lists and footer');
 const originalStyle=sop.split('<style>')[1].split('    /* 僅補手機操作圖')[0].trimEnd();
 assert.equal(sha(originalStyle),'4977de2d3d02e52863639c3ea6c9534f5357c99ae1539406ed55443bf79fa87e','entire original CSS before additive phone styles');
 assert.match(sop,/<title>施工管制表整理工具－使用教學 SOP<\/title>/);
 assert.deepEqual([...sop.matchAll(/<figcaption>圖 (\d+)：/g)].map(m=>Number(m[1])),Array.from({length:16},(_,i)=>i+1));
 const originalCaptions=["圖 1：工具主畫面（上傳區與下方工項表格區位置）", "圖 2：上傳解析成功後的實際畫面（含上傳區、篩選列與可編輯工項表格）", "圖 3：按「待檢查」後的真實工項結果（含完整篩選按鈕列與資料列），可逐筆盤點並直接編修", "圖 4：批次確認Site彈窗（真實有工項），可一次核定多筆待確認項目", "圖 5：Site 覆寫規則區（匯入/匯出/批次確認/撤銷未確認）", "圖 6：上方 Site 小表（P1~P4、L1/L2/設備、已巡檢件數）", "圖 7：展開申請類別下拉選單（切換後會聯動更新上下統計）", "圖 8：下方統計大表主表（放大檢核：施工件數、廠務/設備分佈、P1~P4 Level 統計）", "圖 9：下載與一鍵複製按鈕區（下載處理結果.xlsx / 下載篩選處理結果.xlsx / 複製 ISEP~消防中斷欄位）", "圖 10：按「複製 ISEP~消防中斷欄位」後的提示（含筆數與底色統計）", "圖 11：下載處理結果.xlsx 外觀（以實際下載檔開啟，放大截圖）", "圖 12：公版流程 Step 1（清空前；實際開啟公版施工報表）", "圖 13：公版流程 Step 2（清空資料列內容與底色，保留表頭欄位）", "圖 14：公版流程 Step 3（新增空白資料列，準備貼上整理結果）", "圖 15：公版流程 Step 4（貼上整理後工項內容，含底色）", "圖 16：公版流程 Step 5（貼上統計大表件數到公版統計區）"];
 const expectedCaptions=originalCaptions.map((cap,index)=>{const i=index+1;if(i===1)return cap;const corrected={"2": "圖 2：上傳解析成功後，先核對筆數與欄位，再檢查可編輯工項資料列（合成教學資料）", "3": "圖 3：按「待檢查」篩選工項，再逐筆盤點並直接編修（合成教學資料）", "7": "圖 7：選取申請類別後，上下統計與工項結果聯動更新（合成教學資料）", "8": "圖 8：下方統計大表的「共計(項)」欄；手機可橫向滑動核對 P1～P4 Level 統計（合成教學資料）", "10": "圖 10：「複製 ISEP~消防中斷欄位」按鈕與實際複製後的筆數、底色統計（合成教學資料）"};if(corrected[i])return corrected[i];if(i===11)return '圖 11：下載處理結果.xlsx 外觀（合成教學工作表示意）';if(i===12)return '圖 12：公版流程 Step 1（清空前；合成教學公版示意）';return cap+(i<=10?'（合成教學資料）':'（合成教學公版示意）');});
 assert.deepEqual([...sop.matchAll(/<figcaption>(.*?)<\/figcaption>/g)].map(m=>m[1]),expectedCaptions,'original captions unchanged except explicit truthful synthetic privacy labels');
 assert.equal((sop.match(/class="phone-example"/g)||[]).length,14);
 assert.equal((sop.match(/class="synthetic-sheet"/g)||[]).length,6);
 assert.doesNotMatch(sop,/id="appendix-controls"|A-\d\d|sop-original|figure-extra/,'original workflow only, no extra control gallery or external image links');
});
