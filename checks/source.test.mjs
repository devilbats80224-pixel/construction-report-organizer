import {fabhubPriorHtml} from "./fabhub-provenance.mjs";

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
const fullSop=read('sop/index.html').toString();
const edition=mode=>{const body=fullSop.match(new RegExp('<main[^>]*data-guide-panel="'+mode+'"[^>]*>([\\s\\S]*?)<\\/main>'))?.[1];assert.ok(body);return fullSop.slice(0,fullSop.indexOf('<body>'))+'<body>\n  <div class="wrap">'+body.replace(new RegExp('id="'+mode+'-','g'),'id="').replaceAll('href="#'+mode+'-','href="#')+'</div>\n</body>';};
const desktop=edition('desktop'),phone=edition('phone');
const separate=html=>{const a=html.match(/<section id="sop-intent-appendix"[\s\S]*?<\/section>/)?.[0];assert.ok(a);return [html.replace(a,''),a];};
const [sop,desktopAppendix]=separate(desktop),[phoneSop,phoneAppendix]=separate(phone),appendix=desktopAppendix+phoneAppendix;
const sha=b=>createHash('sha256').update(b).digest('hex');
const receipt=()=>JSON.parse(read('sop/assets/capture.json'));
// Existing daily workflow screenshots never open either of the two settings
// dialogs. Reuse their exact prior capture only for this immutable CSS-only
// change confined to those closed dialog IDs on narrow/touch screens.
const mobileRuleStyle=app.match(/<style id="rule-settings-mobile-fit">[\s\S]*?<\/style>\n/)?.[0];
const exactPriorApp=mobileRuleStyle&&sha(mobileRuleStyle)==='a664ac7239b3180a431b7aef2fb3499f265afbc851caf982b1585c126212c6a3'?sha(fabhubPriorHtml(app,'index.html').replace(mobileRuleStyle,'')):null;
assert.equal(exactPriorApp,'260f2535f0bf3b26d9f5c712be6d44445c6b1f1960202815d599372597f64d08');


test('standalone single HTML is self-contained; no private seed or destructive foreign storage cleanup',()=>{
 assert.ok(app.length>1_000_000);
 assert.doesNotMatch(app,/<script[^>]+src\s*=/i);
 assert.doesNotMatch(fabhubPriorHtml(app,"index.html"),/<link[^>]+href\s*=/i);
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
 ['step1-result.png','1-2','#stats',/筆數:\s*4/],
 ['step1-result-row.png','1-3','#table .tabulator-row:first-child [tabulator-field="Site"]',/P1/],
 ['step2-pending.png','2-1','#btnPendingCheck',/待檢查/],
 ['step2-edit.png','2-2','#erc-overlay-editor',/^P1$/],
 ['step3-site-rules.png','3-1','#btnReviewPendingOverrides',/^批次確認Site$/],
 ['step3-site-row.png','3-2','#ercSiteBatchTbody tr td:nth-child(2)',/P[34]/],
 ['step3-site-batch.png','3-3','#ercSiteBatchModal button[onclick="ercConfirmSelectedPending()"]',/^確認並記憶$/],
 ['step3-site-export.png','3-4','#btnExportOverrides',/匯出 Site 覆寫規則/],
 ['step4-site-summary.png','4-1','#ercCatSummary summary',/Site 統計/],
 ['step4-permit-menu.png','4-2','#ercCategorySelect',/一般作業/],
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
 const desktopUsed=new Set(["step1-upload.png", "step1-result.png", "step1-result-row.png", "step2-pending.png", "step2-edit.png", "step3-site-rules.png", "step3-site-export.png", "step4-site-summary.png", "step4-permit-menu.png", "step4-statistics.png", "step5-export-controls.png", "step5-filtered-export.png", "step5-copy-control.png"]);
 const mobileUsed=new Set(["step1-upload.png", "step1-result.png", "step1-result-row.png", "step2-pending.png", "step2-edit.png", "step3-site-rules.png", "step3-site-export.png", "step4-site-summary.png", "step4-permit-menu.png", "step4-statistics.png", "step4-statistics-level.png", "step5-export-controls.png", "step5-filtered-export.png", "step5-copy-control.png"]);
 for(const [device,prefix,receiptFile,used] of [['desktop','','capture.json',desktopUsed],['mobile','mobile-','mobile-capture.json',mobileUsed]]){
  const r=JSON.parse(read('sop/assets/'+receiptFile));
  assert.equal(r.schema,'construction-public-source-template-v1');assert.ok(r.appSha256===sha(fabhubPriorHtml(read('index.html'),'index.html'))||r.appSha256===exactPriorApp);
  assert.equal(r.sourceTemplateSha256,'008335ac208929106945724c5dcfb9efa09262f69146dcb34add655a670797f6');assert.equal(r.sourceSheet,'處理結果');
  assert.deepEqual(r.sourceRows,[4,17,18,57].map(sourceRow=>({sourceRow,site:'P1',risk:'L1',category:'1.一般作業'})));
  assert.equal(r.rawRows,4);assert.equal(r.parsedRows,4);assert.equal(r.syntheticRows,false);assert.equal(r.privateFieldsBlank,true);assert.equal(r.publicSubsetOnly,true);assert.equal(r.externalRequestsAllowed,false);
  assert.equal(r.sourceCommit,'7459ecb6fec57e786c30893d0006def90b668f04');assert.equal(r.captureRun,52132961594);assert.match(r.artifactDigest,/^sha256:[0-9a-f]{64}$/);assert.equal(r.images.length,used.size);
  assert.equal(r.images.filter(i=>i.blankStartupRetained===true).length,1);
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
 const native=JSON.parse(read('sop/assets/native-picker-capture.json'));assert.equal(native.appSHA,sha(read('index.html')));assert.equal(native.templateSHA,'008335ac208929106945724c5dcfb9efa09262f69146dcb34add655a670797f6');assert.equal(native.realNativeChooser,true);assert.equal(native.publicRows,4);assert.equal(native.constructionSelected,true);assert.equal(native.privateFieldsBlank,true);const newNative=native.images.map(x=>x.name);const realSite=JSON.parse(read('sop/assets/actual-site-confirm-capture.json'));assert.equal(realSite.appSHA,sha(read('index.html')));assert.equal(realSite.confirmed,true);assert.equal(realSite.privateFieldsBlank,true);assert.equal(realSite.pendingAfter,0);assert.equal(realSite.parsedRows,4);assert.equal(realSite.images.length,12);for(const x of realSite.images){const b=read('sop/assets/'+x.name);assert.equal(sha(b),x.sha256);assert.deepEqual(exactRedFrame(b,x.rect,x.clip),[true,true,true,true]);}const siteNew=realSite.images.map(x=>x.name);const workbook=JSON.parse(read('sop/assets/actual-spreadsheet-capture.json'));assert.equal(workbook.realApp,'LibreOffice Calc');assert.equal(workbook.publicRows,4);assert.equal(workbook.privateFieldsBlank,true);assert.equal(workbook.actualSpreadsheetOperations,true);assert.equal(workbook.images.length,6);for(const x of workbook.images){const b=read('sop/assets/'+x.name);assert.equal(sha(b),x.sha256);assert.deepEqual([b.readUInt32BE(16),b.readUInt32BE(20)],[x.width,x.height]);}const sheetNew=workbook.images.map(x=>x.name);for(const x of native.images){const b=read('sop/assets/'+x.name);assert.equal(sha(b),x.sha256);assert.deepEqual([b.readUInt32BE(16),b.readUInt32BE(20)],[x.width,x.height]);}const imageRefs=[...(sop+phoneSop).matchAll(/<img[^>]+src="assets\/([^"]+)"/g)].map(m=>m[1]);assert.deepEqual(imageRefs.sort(),[...screenshots,...newNative,...siteNew,...sheetNew].sort());
 const extras=[...appendix.matchAll(/<img[^>]+src="assets\/([^"]+)"/g)].map(m=>m[1]);assert.deepEqual(fs.readdirSync(path.join(site,'sop/assets')).filter(n=>n.endsWith('.png')).sort(),[...screenshots,...extras,...newNative,...siteNew,...sheetNew].sort());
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
 const expectedCaptions=["圖 1：工具主畫面（上傳區與下方工項表格區位置）", "圖 2：上傳原版公開範本去識別欄位後，實際解析 4 筆，再檢查資料列", "圖 3：「待檢查」篩選入口與 Site 資料列編修（公開範本，未更改原值）", "圖 4：「批次確認Site」入口；有待確認編修時才啟用", "圖 5：Site 覆寫規則區（匯入／匯出／批次確認／撤銷未確認）", "圖 6：上方 Site 小表（公開範本實際 P1 共 4 筆、L1 4 筆）", "圖 7：選取申請類別後，上下統計與工項結果聯動更新（公開範本：一般作業）", "圖 8：下方統計大表的「共計(項)」欄；手機橫向滑動核對 P1～P4 Level 統計", "圖 9：下載與一鍵複製按鈕區（下載處理結果.xlsx／下載篩選處理結果.xlsx／複製 ISEP~消防中斷欄位）", "圖 10：「複製 ISEP~消防中斷欄位」入口，複製完成後核對提示筆數與底色統計", "圖 11：下載處理結果.xlsx（實際試算表畫面）", "圖 12：公版流程 Step 1（選取舊資料列，實際試算表）", "圖 13：公版流程 Step 2（實際清空資料列，保留表頭）", "圖 14：公版流程 Step 3（實際新增空白資料列）", "圖 15：公版流程 Step 4（實際貼上工項及底色）", "圖 16：公版流程 Step 5（實際核對統計區）"];
 assert.deepEqual([...sop.matchAll(/<figcaption>(.*?)<\/figcaption>/g)].map(m=>m[1]).filter(t=>/^圖 /.test(t)),expectedCaptions.map(x=>x.replace('；手機橫向滑動核對 P1～P4 Level 統計','')),'all sixteen original workflow and honest public-template captions preserved');
 assert.equal((sop.match(/class="phone-example"/g)||[]).length,0);assert.equal((phoneSop.match(/class="phone-example"/g)||[]).length,20);assert.deepEqual([...phoneSop.matchAll(/<figcaption>(.*?)<\/figcaption>/g)].map(m=>m[1]).filter(t=>/^圖 /.test(t)),expectedCaptions.slice(0,10));
 assert.equal((sop.match(/class="synthetic-sheet"/g)||[]).length,0);assert.equal((sop.match(/class="fig-large actual-sheet"/g)||[]).length,6);assert.doesNotMatch(sop,/教學工程師|教學人員|教學範例工項|合成教學資料/);
 assert.doesNotMatch(sop,/id="appendix-controls"|A-\d\d|sop-original|figure-extra/,'original workflow only, no extra control gallery or external image links');
});

test('optional workflows use exact public four-row capture and preserve original body/order',()=>{
 const r=JSON.parse(fs.readFileSync(new URL('./sop-intent-receipt.json',import.meta.url),'utf8'));assert.equal(r.sourceCommit,'4d3a0081b9fba2ef29fe0e04e777a5ddd6d103fd');assert.equal(r.captureRun,52143450576);
 const refs=[...appendix.matchAll(/src="assets\/([^"]+)"/g)].map(x=>x[1]),expected=[];
 for(const d of ['desktop','mobile']){const v=r.devices[d];assert.equal(v.appSha256,sha(fabhubPriorHtml(read('index.html'),'index.html')));assert.equal(v.rawRows,4);assert.equal(v.parsedRows,4);assert.equal(v.publicSubsetOnly,true);assert.equal(v.privateFieldsBlank,true);assert.equal(v.externalRequestsAllowed,false);assert.equal(v.images.length,4);for(const i of v.images){expected.push(i.name);const b=read('sop/assets/'+i.name);assert.equal(sha(b),i.sha256);assert.equal(i.geometryVerified,true);assert.deepEqual(exactRedFrame(b,i.rect,i.clip),[true,true,true,true]);}}
 assert.deepEqual(refs.sort(),expected.sort());assert.equal(new Set(refs).size,8);for(const x of ['尚未合併','套用欄位順序到畫面','清除自訂對應','未套用或變更規則'])assert.ok(appendix.includes(x));
 for(const html of [desktop,phone])assert.ok(html.indexOf('id="daily"')<html.indexOf('id="sop-intent-appendix"'));
});


// FabHub: app identity and exact icon assets; preserve existing source-only guide provenance.
test("FabHub home screen icons match portal, and app payload stays byte-identical",async()=>{const F=await import("node:fs/promises"),A=await import("node:assert/strict"),C=await import("node:crypto");const sha=x=>C.createHash("sha256").update(x).digest("hex"),root="site/";const entries={"index.html":"16080f642da3db4c81c9aab0dd3c1d951b9efd47f63d98d15e1a522996e1342b"},spec={"180":{"path":"fabhub-icon-180.png","sha":"177386b751e9c96ec6ef887d801ec9540a87a11d0c65a34c12bbf11122d5200c","purpose":"any"},"192":{"path":"fabhub-icon-192.png","sha":"24a6e51a8ab73af563f3be5c88f3f6410c681f150036d0242c7794eb45632823","purpose":"any"},"512":{"path":"fabhub-icon-512.png","sha":"c877ce013d1e2481b89d98eca1264bbfbec416169fd96920cf3c42edf736d2a3","purpose":"any maskable"}},expectedIdentity={"name":"施工報表整理","short_name":"施工報表","start_url":"./","scope":"./","display":"browser"};const manifest=JSON.parse(await F.readFile(root+"manifest.webmanifest","utf8"));const {icons,...identity}=manifest;A.deepEqual(identity,expectedIdentity);A.deepEqual(icons,[...["192","512"].map(s=>({src:"./"+spec[s].path,sizes:s+"x"+s,type:"image/png",purpose:spec[s].purpose}))]);for(const [size,item] of Object.entries(spec)){const b=await F.readFile(root+item.path);A.equal(sha(b),item.sha);A.equal(b.readUInt32BE(16),Number(size));A.equal(b.readUInt32BE(20),Number(size));}for(const [entry,digest] of Object.entries(entries)){const html=await F.readFile(root+entry,"utf8");A.equal(sha(fabhubPriorHtml(html,entry)),digest);A.equal((html.match(/rel="apple-touch-icon" sizes="180x180" href="\.\/fabhub-icon-180\.png"/g)||[]).length,1);A.equal((html.match(/rel="icon" type="image\/png" sizes="192x192" href="\.\/fabhub-icon-192\.png"/g)||[]).length,1);A.match(html,/rel=["']manifest["']/i);}});
