import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { chromium, webkit, devices } from 'playwright';
import {exactRedFrame} from './png-red-proof.mjs';
const iphone=devices['iPhone 13'];
const desktop=process.env.SOP_DEVICE==='desktop';
const device=desktop?{viewport:{width:1440,height:900},deviceScaleFactor:1}:iphone;
const activate=(locator)=>desktop?locator.click():locator.tap();

const site=fileURLToPath(new URL('../site/',import.meta.url));
const app=readFileSync(resolve(site,'index.html'));
const captureDir=process.env.SOP_CAPTURE_DIR; const captures=[];
const hash=b=>createHash('sha256').update(b).digest('hex');
const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://127.0.0.1').pathname;
  if(path!=='/app/'&&path!=='/app/index.html'){res.writeHead(404);res.end();return;}
  res.setHeader('content-type','text/html; charset=utf-8');
  res.end(app);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
let browser;
const blocked=[],errors=[];
async function image(page,name,selector,number,expected,{textOnly=false}={}){
 if(!captureDir||(process.env.SOP_CAPTURE_ONLY&&process.env.SOP_CAPTURE_ONLY!==name))return;
 const mark=page.locator(selector).first();
 await mark.scrollIntoViewIfNeeded({timeout:3500});
 if(process.env.SOP_PUBLIC_TEMPLATE==='1'){await mark.evaluate(e=>e.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));}
 const proof=await mark.evaluate((e,{n,textOnly,desktop,fullContext})=>{
  const element=e.getBoundingClientRect(),w=innerWidth,h=innerHeight;
  let r=element;if(textOnly){const range=document.createRange(),node=[...e.childNodes].find(x=>x.nodeType===Node.TEXT_NODE&&x.textContent.trim());range.selectNodeContents(node??e);r=range.getBoundingClientRect();}
  if(r.width<12||r.height<12||r.left<0||r.right>w+1||r.top<0||r.bottom>h+1)throw Error('exact action not fully visible: '+n+' '+JSON.stringify({x:r.x,y:r.y,w:r.width,h:r.height,vw:w,vh:h}));
  const hit=document.elementFromPoint(Math.max(1,Math.min(w-1,r.x+r.width/2)),Math.max(1,Math.min(h-1,r.y+r.height/2)));
  if(hit!==e&&!e.contains(hit))throw Error('exact target obscured: '+n);
  const overlay=document.createElement('div');overlay.id='sop-exact-action-overlay';overlay.setAttribute('aria-hidden','true');Object.assign(overlay.style,{position:'fixed',left:(r.x-3)+'px',top:(r.y-3)+'px',width:(r.width+6)+'px',height:(r.height+6)+'px',boxSizing:'border-box',border:'3px solid #d40000',borderRadius:'3px',pointerEvents:'none',zIndex:2147483647});
  // Single control per image: step number belongs to the guide caption, not over a live adjacent control.
  // The existing four-edge pixel proof below remains mandatory.
  document.body.append(overlay);
  const width=desktop&&!fullContext?Math.min(w,Math.max(480,Math.ceil(r.width+160))):w;
  const height=desktop&&!fullContext?Math.min(h,Math.max(240,Math.ceil(r.height+170))):h;
  const x=desktop?Math.floor(Math.max(0,Math.min(w-width,r.x+r.width/2-width/2))):0;
  const y=desktop?Math.floor(Math.max(0,Math.min(h-height,r.y+r.height/2-height/2))):0;
  const label=(e instanceof HTMLSelectElement?[...e.selectedOptions].map(o=>o.textContent.trim()).join(' / '):(e instanceof HTMLInputElement||e instanceof HTMLTextAreaElement)?e.value:(e.innerText??e.textContent??'')).trim();
  return {rect:{x:r.x,y:r.y,width:r.width,height:r.height,viewportWidth:w,viewportHeight:h},clip:{x,y,width,height},label};
 },{n:number,textOnly,desktop,fullContext:!name.startsWith("appendix-")});
 assert.match(proof.label,expected,'exact visible action label for '+selector);
 assert.equal(proof.rect.viewportWidth,device.viewport.width);
 assert.ok(proof.rect.x>=proof.clip.x&&proof.rect.y>=proof.clip.y&&proof.rect.x+proof.rect.width<=proof.clip.x+proof.clip.width+1&&proof.rect.y+proof.rect.height<=proof.clip.y+proof.clip.height+1,'exact red rectangle fully inside contextual crop');
 let b;try{b=await page.screenshot({animations:'disabled',timeout:5000,scale:'css',...(desktop&&name.startsWith('appendix-')?{clip:proof.clip}:{})});}finally{await page.evaluate(()=>{document.getElementById('sop-exact-action-overlay')?.remove();document.getElementById('sop-exact-action-badge')?.remove()});}
 assert.equal(b.readUInt32BE(16),proof.clip.width);assert.equal(b.readUInt32BE(20),proof.clip.height);
 const redFrame=exactRedFrame(b,proof.rect,proof.clip);assert.deepEqual(redFrame,[true,true,true,true],'actual red frame must be visible on ALL four edges: '+name);
 mkdirSync(captureDir,{recursive:true});const filename=(desktop?'':'mobile-')+name;writeFileSync(resolve(captureDir,filename),b);
 captures.push({name:filename,step:number,sha256:hash(b),width:b.readUInt32BE(16),height:b.readUInt32BE(20),selector,label:proof.label,rect:proof.rect,clip:proof.clip,geometryVerified:true,redFrame});
}
const fixture=async page=>Buffer.from(await page.evaluate(async()=>{
  const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet('施工報表管理');
  ws.addRow(['編碼','ISEP負責工程師','Site','高風險作業','工程名稱及內容','課別','工程申請人','施工廠商','出工人數','施工位置','危險性作業施工許可','簽到時間','簽退時間']);
  ws.addRow([1,'教學工程師','','廠務L1','教學範例工項 A','教學單位','教學人員','教學廠商',2,'教學區域 A','待確認類別','08:00','17:00']);
  ws.addRow([2,'教學工程師','P2','一般作業','教學範例工項 B','教學單位','教學人員','教學廠商',1,'教學區域 B','','08:30','17:00']);
  return Array.from(new Uint8Array(await wb.xlsx.writeBuffer()));
}));
async function importSynthetic(page){
  await page.locator('label.uploader:has(#file) span').waitFor({state:'visible'});
  assert.equal((await page.locator('label.uploader:has(#file) span').textContent()).trim(),'拖曳或選擇 .xlsx 檔（上限 200MB）');
  assert.equal((await page.locator('label.uploader:has(#mergeFile) span').textContent()).trim(),'合併新報表 .xlsx');
  const bytes=await fixture(page);
  await page.locator('#file').setInputFiles({name:'合成教學範例.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:bytes});
  await page.waitForFunction(()=>window.parsedRows?.length===2&&document.querySelectorAll('#table .tabulator-row').length===2&&document.querySelector('#table').innerText.includes('教學範例工項 A')&&document.querySelector('#table').innerText.includes('教學範例工項 B'));
  assert.equal(await page.evaluate(()=>window.rawRows.length),2);
  assert.match(await page.locator('#stats').innerText(),/筆數:\s*2/);
}
try{
  browser=await (desktop?chromium:webkit).launch({headless:true});
  const context=await browser.newContext({...device,acceptDownloads:true,locale:"zh-TW",serviceWorkers:"block"});
  context.setDefaultTimeout(7000);
  await context.route('**/*',route=>{
    const u=route.request().url();
    if(!u.startsWith(base+'/')&&!u.startsWith('blob:')&&!u.startsWith('data:')){blocked.push('external');return route.abort();}
    return route.continue();
  });
  const page=await context.newPage();
  await page.addInitScript(()=>{window.__sopClipboard=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{write:async items=>{for(const item of items){for(const type of item.types){const b=await item.getType(type);window.__sopClipboard.push({type,text:await b.text()});}}},writeText:async value=>window.__sopClipboard.push({type:'text/plain',text:String(value)})}});const old=document.execCommand?.bind(document);document.execCommand=(cmd,...args)=>String(cmd).toLowerCase()==='copy'?false:old?.(cmd,...args);});
  page.on('pageerror',()=>errors.push('pageerror'));
  const dialogs=[];page.on('dialog',async d=>{dialogs.push(d.message());await d.dismiss()});
  await page.goto(base+'/app/');
  await image(page,'step1-upload.png','label.uploader:has(#file) span','1-1',/拖曳或選擇 .xlsx 檔/);
  if(process.env.SOP_PUBLIC_TEMPLATE==='1'){
    const encoded=app.toString().match(/const ERC_EXPORT_TEMPLATE_B64 = "([A-Za-z0-9+/=]+)"/)?.[1];assert.ok(encoded);
    const template=Buffer.from(encoded,'base64');assert.equal(hash(template),'008335ac208929106945724c5dcfb9efa09262f69146dcb34add655a670797f6');
    const source=await page.evaluate(async bytes=>{
      const raw=new ExcelJS.Workbook();await raw.xlsx.load(new Uint8Array(bytes));const ws=raw.getWorksheet('處理結果');
      if(!ws)throw Error('exact public template sheet missing');
      const text=v=>typeof v==='string'?v:typeof v==='number'?String(v):v&&Array.isArray(v.richText)?v.richText.map(x=>x.text).join(''):typeof v?.text==='string'?v.text:'';
      const norm=v=>v.normalize('NFKC').replace(/\s+/gu,'');
      if(text(ws.getCell('C2').value)!=='Phase'||text(ws.getCell('D2').value)!=='高風險作業'||!text(ws.getCell('L2').value).startsWith('申請類別'))throw Error('public template headers changed');
      const out=new ExcelJS.Workbook(),dst=out.addWorksheet('施工報表管理');
      const headers=['編碼','ISEP負責工程師','Site','高風險作業','工程名稱及內容','課別','工程申請人','施工廠商','出工人數','施工位置','危險性作業施工許可','簽到時間','簽退時間'];
      dst.addRow(headers);const sourceRows=[];
      for(let i=3;i<60;i++){
        const site=text(ws.getCell('C'+i).value),risk=text(ws.getCell('D'+i).value),category=text(ws.getCell('L'+i).value);
        if(!['P1','P2','P3','P4'].includes(site.trim())||!['L1','L2','NA'].includes(risk.trim())||!['1.一般作業','一般作業','1','NA','N/A'].includes(norm(category)))continue;
        const row=Array(headers.length).fill('');row[2]=site;row[3]=risk;row[10]=category;dst.addRow(row);sourceRows.push({sourceRow:i,site,risk,category});
      }
      return {bytes:Array.from(new Uint8Array(await out.xlsx.writeBuffer())),sourceRows};
    },Array.from(template));
    assert.equal(source.sourceRows.length,4);assert.ok(source.sourceRows.every(r=>r.site==='P1'&&r.risk==='L1'));
    await page.locator('#file').setInputFiles({name:'公開欄位範本.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(source.bytes)});
    await page.waitForFunction(()=>window.parsedRows?.length===4&&document.querySelectorAll('#table .tabulator-row').length===4);
    const raw=await page.evaluate(()=>window.rawRows.map(r=>Object.entries(r).filter(([,v])=>String(v??'').trim()!=='')));
    assert.equal(raw.length,4);assert.ok(raw.every(r=>r.every(([k])=>['Site','Phase','高風險作業','危險性作業施工許可','申請類別'].includes(k))));
    if(process.env.SOP_PUBLIC_WORKBOOK_CAPTURE==='1'){
      assert.ok(desktop);const dir=process.env.SOP_WORKBOOK_DIR;assert.ok(dir);mkdirSync(dir,{recursive:true,mode:0o700});
      const [download]=await Promise.all([page.waitForEvent('download'),activate(page.locator('#btnDownload'))]);
      const actual=readFileSync(await download.path());await download.delete();assert.ok(actual.length>500&&actual.length<2_000_000);
      const proof=await page.evaluate(async b=>{const wb=new ExcelJS.Workbook();await wb.xlsx.load(new Uint8Array(b));const s=wb.getWorksheet('處理結果'),rows=[];if(!s)throw Error('download missing real sheet');for(let i=3;i<=s.rowCount;i++){const p=String(s.getCell('C'+i).value??'').trim(),l=String(s.getCell('D'+i).value??'').trim();if(p==='P1'&&l==='L1')rows.push(i);}return{rows,mainSheet:s.name,firstFourPrivacy:rows.every(i=>['E','F','G','H','I','K'].every(c=>{const v=String(s.getCell(c+i).value??'').trim();return !v||v==='NA';}))};},Array.from(actual));
      assert.equal(proof.rows.length,4);assert.equal(proof.firstFourPrivacy,true);
      writeFileSync(resolve(dir,'public-actual-export.xlsx'),actual,{mode:0o600});
      writeFileSync(resolve(dir,'workbook-proof.json'),JSON.stringify({schema:'construction-real-public-workbook-export-v1',appSHA:hash(app),templateSHA:hash(template),sourceRows:source.sourceRows,publicSubsetOnly:true,privateFieldsBlank:true,exportSHA:hash(actual),actualRows:proof.rows},null,2));
      assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);await context.close();console.log('ACTUAL_PUBLIC_WORKBOOK_EXPORT',proof.rows.length,hash(actual));
    }else if(process.env.SOP_PUBLIC_BATCH_CONFIRM==='1'){
      // Real isolated workflow against the original public de-identified
      // four-row source. Never populate identity or private project fields.
      const first=page.locator('#table .tabulator-row').first().locator('.tabulator-cell[tabulator-field="Site"]');
      if(desktop)await first.dblclick();else{await first.tap();await first.tap();}
      const e=page.locator('#erc-overlay-editor');await e.waitFor({state:'visible'});assert.equal(await e.inputValue(),'P1');
      await e.fill('P2');await image(page,'actual-site-edit.png','#erc-overlay-editor','2-2',/^P2$/);await e.press('Enter');
      await page.waitForFunction(()=>window.ercPendingSiteEdits?.size===1&&!document.querySelector('#btnReviewPendingOverrides').disabled);
      await image(page,'actual-site-pending.png','#btnReviewPendingOverrides','3-1',/^批次確認Site$/);await activate(page.locator('#btnReviewPendingOverrides'));
      const tr=page.locator('#ercSiteBatchTbody tr').first();await tr.waitFor({state:'visible'});assert.match(await tr.innerText(),/P1\s*→\s*P2/);
      await image(page,'actual-site-row.png','#ercSiteBatchTbody tr td:nth-child(2)','3-2',/P1\s*→\s*P2/);
      const reason=page.locator('#ercBatchOverrideReasonType');await reason.selectOption('location');await image(page,'actual-site-reason.png','#ercBatchOverrideReasonType','3-3',/依施工位置/);
      const confirm=page.locator('#ercSiteBatchModal button[onclick="ercConfirmSelectedPending()"]');
      await image(page,'actual-site-confirm.png','#ercSiteBatchModal button[onclick="ercConfirmSelectedPending()"]','3-4',/^確認並記憶$/);
      await activate(confirm);await page.locator('#ercSiteBatchModal').waitFor({state:'hidden'});await page.waitForFunction(()=>window.ercPendingSiteEdits?.size===0);
      await image(page,'actual-site-result.png','#table .tabulator-row:first-child [tabulator-field="Site"]','3-5',/P2/);
      assert.equal(await page.evaluate(()=>window.parsedRows.length),4);
      assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);
      if(captureDir)writeFileSync(resolve(captureDir,(desktop?'':'mobile-')+'public-batch-confirm-capture.json'),JSON.stringify({schema:'construction-public-batch-confirm-v1',appSha256:hash(app),sourceTemplateSha256:hash(template),sourceRows:source.sourceRows,publicSubsetOnly:true,privateFieldsBlank:true,realEdit:'P1→P2',confirmed:true,pendingAfter:0,parsedRows:4,images:captures},null,2)+'\n');
      await context.close();console.log('REAL_PUBLIC_BATCH_CONFIRM',desktop?'desktop':'mobile','P1→P2, isolated, private fields blank');
    }else{
    await image(page,'step1-result.png','#stats','1-2',/筆數:\s*4/,{textOnly:true});
    await image(page,'step1-result-row.png','#table .tabulator-row:first-child [tabulator-field="Site"]','1-3',/P1/);
    await image(page,'step2-pending.png','#btnPendingCheck','2-1',/待檢查/);
    const cell=page.locator('#table .tabulator-row').first().locator('.tabulator-cell[tabulator-field="Site"]');
    if(desktop)await cell.dblclick();else{await cell.tap();await cell.tap();}
    const editor=page.locator('#erc-overlay-editor');await editor.waitFor({state:'visible'});assert.equal(await editor.inputValue(),'P1');await image(page,'step2-edit.png','#erc-overlay-editor','2-2',/^P1$/);await editor.press('Escape');
    assert.equal(await page.evaluate(()=>window.ercPendingSiteEdits?.size??0),0,'no applicant-specific edit or memory granted');
    await image(page,'step3-site-rules.png','#btnReviewPendingOverrides','3-1',/^批次確認Site$/);
    await image(page,'step3-site-export.png','#btnExportOverrides','3-4',/匯出 Site 覆寫規則/);
    const details=page.locator('#ercCatSummary');if(!await details.evaluate(e=>e.open))await activate(details.locator('summary'));
    await image(page,'step4-site-summary.png','#ercCatSummary summary','4-1',/Site 統計/);
    if(await details.evaluate(e=>e.open))await activate(details.locator('summary'));
    const category=page.locator('#ercCategorySelect');await page.waitForFunction(()=>[...document.querySelector('#ercCategorySelect').options].some(o=>o.value));
    const option=await category.locator('option').evaluateAll(a=>a.map(e=>({value:e.value,label:e.textContent.trim()})).find(x=>x.value&&x.label.includes('一般作業')));
    assert.ok(option,'actual generic category from original rows available');await category.selectOption(option.value);
    await page.waitForFunction(()=>window.table.getRows('active').length===4);await image(page,'step4-permit-menu.png','#ercCategorySelect','4-2',/一般作業/);
    await category.selectOption('');await page.waitForFunction(()=>window.table.getRows('active').length===4);
    await image(page,'step4-statistics.png','#ercSummaryContainer .erc-summary-table th:nth-child(3)','4-3',/共計/);
    await image(page,'step4-statistics-level.png','#ercSummaryContainer .erc-summary-table th:nth-child(4)','4-4',/共計/);
    await image(page,'step5-export-controls.png','#btnDownload','5-1',/^下載處理結果.xlsx$/);
    await category.selectOption(option.value);await page.waitForFunction(()=>window.table.getRows('active').length===4);
    await image(page,'step5-filtered-export.png','#btnDownloadFiltered','5-2',/^下載篩選處理結果.xlsx$/);
    await category.selectOption('');await page.waitForFunction(()=>window.table.getRows('active').length===4);
    await image(page,'step5-copy-control.png','#btnCopyPhaseToFire','5-3',/複製 ISEP~消防中斷欄位/);
    await image(page,'optional-merge.png','.erc-merge-panel','A-1',/合併新報表/);
    const order=page.locator('.order-bar').locator('..');if(!await order.evaluate(e=>e.open))await activate(order.locator('summary'));
    await image(page,'optional-order.png','.order-bar','A-2',/套用欄位順序到畫面/);
    const mapping=page.locator('#ercColMapPanel');if(!await mapping.evaluate(e=>e.open))await activate(mapping.locator('summary'));
    await image(page,'optional-mapping.png','.erc-colmap-actions','A-3',/套用欄位對應/);
    await image(page,'optional-sorts.png','section.actions:has(#btnSortEquipHR)','A-4',/高風險作業排序/);
    assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
    if(captureDir)writeFileSync(resolve(captureDir,(desktop?'':'mobile-')+'public-template-capture.json'),JSON.stringify({schema:'construction-public-source-template-v1',appSha256:hash(app),sourceTemplateSha256:hash(template),sourceSheet:'處理結果',sourceRows:source.sourceRows,rawRows:4,parsedRows:4,syntheticRows:false,publicSubsetOnly:true,privateFieldsBlank:true,externalRequestsAllowed:false,images:captures},null,2)+'\n');
    await context.close();
    }
  }else{
  await importSynthetic(page);
  assert.equal(await page.evaluate(()=>innerWidth),device.viewport.width);
  if(!desktop)assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'mobile view should not overflow horizontally');
  await image(page,'step1-result.png','#stats','1-2',/筆數:\s*2/,{textOnly:true});
  await image(page,'step1-result-row.png','#table .tabulator-row:nth-child(2) [tabulator-field="Site"]','1-3',/P2/);
  await activate(page.locator('#btnPendingCheck'));
  await page.waitForFunction(()=>window.table.getRows('active').length>0);
  assert.ok(await page.evaluate(()=>window.table.getRows('active').length)<=2);
  await image(page,'step2-pending.png','#btnPendingCheck','2-1',/待檢查/);
  await activate(page.locator('#btnPendingCheck'));
  await page.waitForFunction(()=>window.table.getRows('active').length===2);
  const cell=page.locator('#table .tabulator-row').first().locator('.tabulator-cell[tabulator-field="Site"]');
  if(desktop)await cell.dblclick();else{await cell.tap();await cell.tap();}
  const editor=page.locator('#erc-overlay-editor');await editor.waitFor({state:'visible'});
  const old=await editor.inputValue();
  await editor.fill(old==='P3'?'P4':'P3');await image(page,'step2-edit.png','#erc-overlay-editor','2-2',/^P[34]$/);await editor.press('Enter');
  await page.waitForFunction(()=>window.ercPendingSiteEdits?.size>0&&!document.querySelector('#btnReviewPendingOverrides').disabled);
  await image(page,'step3-site-rules.png','#btnReviewPendingOverrides','3-1',/^批次確認Site$/);
  await activate(page.locator('#btnReviewPendingOverrides'));
  await page.locator('#ercSiteBatchTbody tr').first().waitFor({state:'visible'});
  assert.match(await page.locator('#ercSiteBatchTbody').innerText(),/教學範例工項/);
  await image(page,'step3-site-row.png','#ercSiteBatchTbody tr td:nth-child(2)','3-2',/P[34]/);
  const confirm=page.locator('#ercSiteBatchModal button[onclick="ercConfirmSelectedPending()"]');
  await page.locator('#ercBatchOverrideReasonType').selectOption('location');
  await image(page,'step3-site-batch.png','#ercSiteBatchModal button[onclick="ercConfirmSelectedPending()"]','3-3',/^確認並記憶$/);
  await activate(confirm);await page.locator('#ercSiteBatchModal').waitFor({state:'hidden'});
  await page.waitForFunction(()=>window.ercPendingSiteEdits?.size===0);
  await image(page,'step3-site-export.png','#btnExportOverrides','3-4',/匯出 Site 覆寫規則/);
  const [ruleDownload]=await Promise.all([page.waitForEvent('download'),activate(page.locator('#btnExportOverrides'))]);
  const ruleText=readFileSync(await ruleDownload.path(),'utf8');assert.ok(JSON.parse(ruleText));assert.match(ruleText,/P[34]/);await ruleDownload.delete();
  const siteDetails=page.locator('#ercCatSummary');if(!await siteDetails.evaluate(e=>e.open))await activate(siteDetails.locator('summary'));
  await image(page,'step4-site-summary.png','#ercCatSummary summary','4-1',/Site 統計/);
  if(await siteDetails.evaluate(e=>e.open))await activate(siteDetails.locator('summary'));
  await activate(page.locator('#table .tabulator-row .permit-btn').first());
  await page.locator('.permit-menu:not(.hide)').waitFor({state:'visible'});
  // iPhone outside touch must dismiss the fixed permit menu before any later action.
  const menu=page.locator('.permit-menu:not(.hide)');const mb=await menu.boundingBox();
  assert.ok(mb&&mb.x>2&&mb.y>2,'outside tap point must not intersect the menu');
  if(desktop)await page.mouse.click(2,2);else await page.touchscreen.tap(2,2);await menu.waitFor({state:'hidden'});
  // The authored Step 4 means the TOP category filter, not an editable permit cell.
  const category=page.locator('#ercCategorySelect');
  await category.scrollIntoViewIfNeeded();
  // App schedules category options asynchronously after table/permit events.
  await page.waitForFunction(()=>[...document.querySelector('#ercCategorySelect').options].some(o=>o.value),{},{timeout:4000});
  const available=await category.locator('option').evaluateAll(nodes=>nodes.map(e=>({value:e.value,label:e.textContent.trim()})).filter(x=>x.value));
  assert.ok(available.length,'actual parsed report must populate category filter');
  await category.selectOption(available[0].value);
  await page.waitForFunction(()=>window.table.getRows('active').length>0&&window.table.getRows('active').length<=2);
  assert.equal(await category.evaluate(e=>e.selectedOptions[0].textContent.trim()),available[0].label);
  await image(page,'step4-permit-menu.png','#ercCategorySelect','4-2',/\S/);
  await category.selectOption('');await page.waitForFunction(()=>window.table.getRows('active').length===2);
  await image(page,'step4-statistics.png','#ercSummaryContainer .erc-summary-table th:nth-child(3)','4-3',/共計/);
  await image(page,'step4-statistics-level.png','#ercSummaryContainer .erc-summary-table th:nth-child(4)','4-4',/共計/);
  await image(page,'step5-export-controls.png','#btnDownload','5-1',/^下載處理結果.xlsx$/);
  const subset=page.locator('button.erc-risk-filter-btn[data-risk="fac_l1"]');await activate(subset);await page.waitForFunction(()=>window.table.getRows('active').length===1);
  await image(page,'step5-filtered-export.png','#btnDownloadFiltered','5-2',/^下載篩選處理結果.xlsx$/);
  const [filteredDownload]=await Promise.all([page.waitForEvent('download'),activate(page.locator('#btnDownloadFiltered'))]);
  const filtered=readFileSync(await filteredDownload.path());
  const filterProof=await page.evaluate(async data=>{const wb=new ExcelJS.Workbook();await wb.xlsx.load(new Uint8Array(data));let a=false,b=false;for(const ws of wb.worksheets)ws.eachRow(row=>row.eachCell(c=>{const v=c.value;const t=typeof v==='string'?v:(v&&Array.isArray(v.richText)?v.richText.map(x=>x.text??'').join(''):(v&&typeof v.text==='string'?v.text:''));a||=t.includes('教學範例工項 A');b||=t.includes('教學範例工項 B');}));return {a,b};},Array.from(filtered));
  assert.deepEqual(filterProof,{a:true,b:false},'filtered export must contain only actual selected L1 work title');await filteredDownload.delete();
  await activate(subset);await page.waitForFunction(()=>window.table.getRows('active').length===2);
  await image(page,'step5-copy-control.png','#btnCopyPhaseToFire','5-3',/複製 ISEP~消防中斷欄位/);
  const [download]=await Promise.all([page.waitForEvent('download'),activate(page.locator('#btnDownload'))]);
  const b=readFileSync(await download.path());assert.ok(b.length>500&&b.length<2_000_000);
  const found=await page.evaluate(async data=>{
    const wb=new ExcelJS.Workbook();await wb.xlsx.load(new Uint8Array(data));
    return wb.worksheets.some(ws=>{let a=false,b=false;ws.eachRow(r=>r.eachCell(c=>{const v=c.value;const t=typeof v==='string'?v:(v&&Array.isArray(v.richText)?v.richText.map(r=>r.text??'').join(''):(v&&typeof v.text==='string'?v.text:''));a||=t.includes('教學範例工項 A');b||=t.includes('教學範例工項 B')}));return a&&b;});
  },Array.from(b));
  assert.equal(found,true,'actual exported synthetic workbook must contain both input work titles');await download.delete();
  const copyDialog=page.waitForEvent('dialog');
  await activate(page.locator('#btnCopyPhaseToFire'));
  await page.waitForFunction(()=>window.__sopClipboard.some(x=>{if(x.type!=='text/html')return false;const text=new DOMParser().parseFromString(x.text,'text/html').body.textContent;return text.includes('教學範例工項 A')&&text.includes('教學範例工項 B')}));
  assert.match((await copyDialog).message(),/已複製 2 筆/,'isolated copy confirmation must show actual two rows');
  assert.deepEqual(blocked,[],'unexpected external request');assert.deepEqual(errors,[],'uncaught browser error');
  await context.close();
  const offline=await browser.newContext({...device,serviceWorkers:'block'});
  const offlinePage=await offline.newPage();offlinePage.on('pageerror',()=>errors.push('offline pageerror'));
  await offlinePage.goto(base+'/app/');
  await importSynthetic(offlinePage); await offline.setOffline(true);
  await activate(offlinePage.locator('#btnPendingCheck')); await offlinePage.waitForFunction(()=>window.table.getRows('active').length>0);
  assert.deepEqual(errors,[]);await offline.close();
  if(captureDir)writeFileSync(resolve(captureDir,desktop?'capture.json':'mobile-capture.json'),JSON.stringify({schema:'construction-exact-action-capture-v2',device:desktop?'Desktop Chromium':'iPhone 13 WebKit device emulation (not physical iPhone screenshot)',viewport:device.viewport,appSha256:hash(app),syntheticOnly:true,externalRequestsAllowed:false,images:captures,rawRows:2,parsedRows:2,visibleRows:2,exportedBothTitles:true,isolatedCopyBothTitles:true,offlineMode:'loaded and imported exact single HTML then context offline filter',offlineFileOpenProof:false,siteRuleConfirmed:true,siteRuleExported:true,filteredExportOnlyL1:true,pageErrors:0},null,2)+'\n');
  console.log('Actual '+(desktop?'desktop Chromium':'iPhone WebKit')+' synthetic import, exact actions, edit, Site confirmation/export and copy regression PASS');
}
}finally{await browser?.close();await new Promise(r=>server.close(r));}
