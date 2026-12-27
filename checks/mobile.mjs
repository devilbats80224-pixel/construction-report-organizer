import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, unlinkSync, existsSync } from 'node:fs';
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
const appendixOnly=process.env.SOP_CAPTURE_APPENDIX==='1';
const appendixControls=JSON.parse(readFileSync(new URL('./appendix-controls.json',import.meta.url),'utf8'));
const appendixGroups=JSON.parse(readFileSync(new URL('./appendix-groups.json',import.meta.url),'utf8'));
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
 if(!captureDir||appendixOnly!==name.startsWith('appendix-')||(process.env.SOP_CAPTURE_ONLY&&process.env.SOP_CAPTURE_ONLY!==name))return;
 const mark=page.locator(selector).first();
 await mark.scrollIntoViewIfNeeded({timeout:3500});
 const proof=await mark.evaluate((e,{n,textOnly,desktop,fullContext})=>{
  const element=e.getBoundingClientRect(),w=innerWidth,h=innerHeight;
  let r=element;if(textOnly){const range=document.createRange(),node=[...e.childNodes].find(x=>x.nodeType===Node.TEXT_NODE&&x.textContent.trim());range.selectNodeContents(node??e);r=range.getBoundingClientRect();}
  if(r.width<12||r.height<12||r.left<0||r.right>w+1||r.top<0||r.bottom>h+1)throw Error('exact action not fully visible: '+n+' '+JSON.stringify({x:r.x,y:r.y,w:r.width,h:r.height,vw:w,vh:h}));
  const hit=document.elementFromPoint(Math.max(1,Math.min(w-1,r.x+r.width/2)),Math.max(1,Math.min(h-1,r.y+r.height/2)));
  if(hit!==e&&!e.contains(hit))throw Error('exact target obscured: '+n);
  const overlay=document.createElement('div');overlay.id='sop-exact-action-overlay';overlay.setAttribute('aria-hidden','true');Object.assign(overlay.style,{position:'fixed',left:(r.x-3)+'px',top:(r.y-3)+'px',width:(r.width+6)+'px',height:(r.height+6)+'px',boxSizing:'border-box',border:'3px solid #d40000',borderRadius:'3px',pointerEvents:'none',zIndex:2147483647});
  const badge=document.createElement('div');badge.id='sop-exact-action-badge';badge.textContent=n;badge.setAttribute('aria-hidden','true');const badgeY=Math.max(4,r.top>=34?r.top-32:Math.min(h-35,r.bottom+7));Object.assign(badge.style,{position:'fixed',left:Math.max(4,Math.min(w-45,r.left))+'px',top:badgeY+'px',padding:'3px 7px',background:'#d40000',color:'#fff',borderRadius:'4px',font:'bold 16px sans-serif',pointerEvents:'none',zIndex:2147483647});document.body.append(overlay,badge);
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
 if(appendixOnly)writeFileSync(resolve(captureDir,desktop?'partial-desktop.json':'partial-mobile.json'),JSON.stringify({appSha256:hash(app),syntheticOnly:true,images:captures},null,2));
}
async function appendixGroup(page,groupName){
 if(!appendixOnly||!captureDir)return;
 const name='appendix-group-'+groupName+'.png';
 if(process.env.SOP_CAPTURE_ONLY&&process.env.SOP_CAPTURE_ONLY!==name)return;
 const group=appendixGroups.find(g=>g[0]===groupName);assert.ok(group);
 const controls=group[2].map(slug=>appendixControls.find(x=>x[2]===slug));assert.ok(controls.every(Boolean));
 const entries=[];for(const [step,title,slug,selector] of controls){
   const locator=page.locator(selector).first();await locator.waitFor({state:'visible'});entries.push({step,title,slug,selector,handle:await locator.elementHandle()});
 }
 // Related controls are kept on one real viewport, not individual tiny crops.
 await page.locator(entries[0].selector).first().scrollIntoViewIfNeeded();
 await page.locator(entries.at(-1).selector).first().scrollIntoViewIfNeeded();
 const proof=await page.evaluate(({elements,meta,groupName})=>{
   const w=innerWidth,h=innerHeight,rects=elements.map((e,i)=>{
    const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
    if(r.width<12||r.height<12||r.x<0||r.y<0||r.right>w+1||r.bottom>h+1||!(hit===e||e.contains(hit)))throw Error('group context target not fully visible '+groupName+' '+meta[i].step+' '+JSON.stringify({x:r.x,y:r.y,w:r.width,h:r.height,vw:w,vh:h,hit:hit===e||e.contains(hit)}));
    const label=(e instanceof HTMLSelectElement?[...e.selectedOptions].map(o=>o.textContent.trim()).join(' / '):(e instanceof HTMLInputElement||e instanceof HTMLTextAreaElement)?e.value:(e.innerText??e.textContent??'')).trim();
    return {step:meta[i].step,selector:meta[i].selector,slug:meta[i].slug,label,rect:{x:r.x,y:r.y,width:r.width,height:r.height,viewportWidth:w,viewportHeight:h}};
   });
   const intersects=(a,b)=>a.x<b.x+b.width+2&&a.x+a.width+2>b.x&&a.y<b.y+b.height+2&&a.y+a.height+2>b.y;
   const blocked=rects.map(x=>({x:x.rect.x-4,y:x.rect.y-4,width:x.rect.width+8,height:x.rect.height+8})),badges=[];
   for(const t of rects){
    const r=t.rect,bw=46,bh=22;
    const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
    const candidate=(x,y)=>({x:clamp(Math.round(x),2,w-bw-2),y:clamp(Math.round(y),2,h-bh-2),width:bw,height:bh});
    const cx=r.x+r.width/2,cy=r.y+r.height/2;
    const positions=[candidate(r.x,r.y-bh-7),candidate(cx-bw/2,r.y-bh-7),candidate(r.x+r.width-bw,r.y-bh-7),candidate(r.x,r.y+r.height+7),candidate(cx-bw/2,r.y+r.height+7),candidate(r.x+r.width-bw,r.y+r.height+7),candidate(r.x-bw-7,cy-bh/2),candidate(r.x+r.width+7,cy-bh/2)];
    // Search nearby unobstructed slots when adjacent controls share a toolbar.
    for(let y=Math.max(2,Math.floor(r.y-70));y<=Math.min(h-bh-2,r.y+r.height+70);y+=24)for(let x=Math.max(2,Math.floor(r.x-80));x<=Math.min(w-bw-2,r.x+r.width+80);x+=48)positions.push(candidate(x,y));
    positions.sort((a,b)=>Math.hypot(a.x+bw/2-cx,a.y+bh/2-cy)-Math.hypot(b.x+bw/2-cx,b.y+bh/2-cy));
    const chosen=positions.find(b=>!blocked.some(a=>intersects(a,b))&&!badges.some(a=>intersects(a,b)));
    if(!chosen)throw Error('no non-obscuring numbered annotation slot '+groupName+' '+t.step);
    badges.push(chosen);t.badge=chosen;
   }
   for(const t of rects){
    const r=t.rect,b=t.badge;
    const frame=document.createElement('div');frame.dataset.groupAnnotation='frame';Object.assign(frame.style,{position:'fixed',left:(r.x-3)+'px',top:(r.y-3)+'px',width:(r.width+6)+'px',height:(r.height+6)+'px',border:'3px solid #d40000',boxSizing:'border-box',borderRadius:'3px',background:'transparent',zIndex:2147483647,pointerEvents:'none'});document.body.append(frame);
    const badge=document.createElement('div');badge.dataset.groupAnnotation='badge';badge.textContent=t.step;Object.assign(badge.style,{position:'fixed',left:b.x+'px',top:b.y+'px',width:b.width+'px',height:b.height+'px',lineHeight:b.height+'px',textAlign:'center',background:'#d40000',color:'#fff',font:'bold 14px/22px Arial,sans-serif',borderRadius:'4px',zIndex:2147483647,pointerEvents:'none'});document.body.append(badge);
    // Connect a displaced label to the actual box without covering the control.
    const fromX=b.x+b.width/2,fromY=b.y+b.height/2,toX=Math.max(r.x-4,Math.min(r.x+r.width+4,fromX)),toY=Math.max(r.y-4,Math.min(r.y+r.height+4,fromY));
    if(Math.hypot(toX-fromX,toY-fromY)>18){
     const line=document.createElement('div');line.dataset.groupAnnotation='line';Object.assign(line.style,{position:'fixed',left:fromX+'px',top:fromY+'px',width:Math.hypot(toX-fromX,toY-fromY)+'px',height:'2px',background:'#d40000',transformOrigin:'left center',transform:'rotate('+Math.atan2(toY-fromY,toX-fromX)+'rad)',zIndex:2147483646,pointerEvents:'none'});document.body.append(line);
    }
   }
   return {width:w,height:h,clip:{x:0,y:0,width:w,height:h},targets:rects};
 },{elements:entries.map(e=>e.handle),meta:entries.map(({handle,...m})=>m),groupName});
 const expected={discard:'撤銷未確認','clear-search':'清除','search':'教學範例','row-select':'on','row-drag':'','zoom':'100%','permit-cell':null};
 for(const t of proof.targets){
  const actual=expected[t.slug];
  if(Object.hasOwn(expected,t.slug)){if(actual===null)assert.ok(t.label);else assert.equal(t.label,actual,t.slug);}
  else assert.ok(t.label.includes(entries.find(e=>e.slug===t.slug).title),t.slug+' exact visible group label: '+t.label);
 }
 let png;try{png=await page.screenshot({animations:'disabled',timeout:5000,scale:'css'});}finally{await page.evaluate(()=>document.querySelectorAll('[data-group-annotation]').forEach(x=>x.remove()));for(const e of entries)await e.handle?.dispose();}
 assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[proof.width,proof.height]);
 for(const t of proof.targets){t.redFrame=exactRedFrame(png,t.rect,proof.clip);assert.deepEqual(t.redFrame,[true,true,true,true],groupName+' '+t.step+' exact visible red frame');}
 mkdirSync(captureDir,{recursive:true});const filename=(desktop?'':'mobile-')+name;writeFileSync(resolve(captureDir,filename),png);
 captures.push({name:filename,group:groupName,sha256:hash(png),width:proof.width,height:proof.height,clip:proof.clip,geometryVerified:true,targets:proof.targets});
 writeFileSync(resolve(captureDir,desktop?'partial-desktop.json':'partial-mobile.json'),JSON.stringify({appSha256:hash(app),syntheticOnly:true,images:captures},null,2));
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
  await appendixGroup(page,'overrides');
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
  await appendixGroup(page,'permit-cell');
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
  await image(page,'step4-statistics.png','#ercSummaryContainer .erc-summary-table th','4-3',/單位/);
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
  if(appendixOnly){
    await appendixGroup(page,'merge');
    const colDetails=page.locator('details:has(#colSelect)').first();
    if(!await colDetails.evaluate(e=>e.open))await activate(colDetails.locator('summary').first());
    await appendixGroup(page,'column-order');
    if(await colDetails.evaluate(e=>e.open))await activate(colDetails.locator('summary').first());
    const mapDetails=page.locator('#ercColMapPanel');
    if(!await mapDetails.evaluate(e=>e.open))await activate(mapDetails.locator('summary'));
    await appendixGroup(page,'column-map');
    if(await mapDetails.evaluate(e=>e.open))await activate(mapDetails.locator('summary'));
    await appendixGroup(page,'row-actions');await appendixGroup(page,'processing');await appendixGroup(page,'rule-entry');
    await page.locator('.tb-toolbar .tb-input').fill('教學範例');await appendixGroup(page,'table-tools');
    await page.locator('.tb-toolbar .tb-input').press('Enter');await activate(page.locator('.tb-toolbar button:has-text("清除")'));
    await appendixGroup(page,'row-select');
    const night=page.locator('#ercNightSummary');if(!await night.evaluate(e=>e.open))await activate(night.locator('summary'));
    await appendixGroup(page,'overview');if(await night.evaluate(e=>e.open))await activate(night.locator('summary'));
    await activate(page.locator('#btnErcTraceStart'));await appendixGroup(page,'filter-diagnostics');
    const trace=page.waitForEvent('download');await activate(page.locator('#btnErcTraceStop'));const traceDownload=await trace;await traceDownload.delete();
    await activate(page.locator('#btnDeptFilterConfig'));await page.locator('#ercDeptFilterModal').waitFor({state:'visible'});
    await appendixGroup(page,'filter-dialog');
    await activate(page.locator('#ercDeptFilterCancel'));await page.locator('#ercDeptFilterModal').waitFor({state:'hidden'});
    await activate(page.locator('#btnConfigRules'));await page.locator('#ruleModal').waitFor({state:'visible'});
    await appendixGroup(page,'site-mapping');await appendixGroup(page,'site-settings');
    await activate(page.locator('#ruleModal button[onclick="closeRuleEditor()"]'));await page.locator('#ruleModal').waitFor({state:'hidden'});
    await activate(page.locator('#btnConfigPermitRules_Final'));await page.locator('#permitRuleModal_Final').waitFor({state:'visible'});
    await appendixGroup(page,'permit-settings');
    await activate(page.locator('#permitRuleModal_Final button[onclick="closePermitRuleEditor_Final()"]'));await page.locator('#permitRuleModal_Final').waitFor({state:'hidden'});
    assert.equal(captures.length,process.env.SOP_CAPTURE_ONLY?1:appendixGroups.length,'every supplemental context group actually annotated');
    if(!process.env.SOP_CAPTURE_ONLY)assert.equal(captures.flatMap(x=>x.targets).length,appendixControls.length,'all supplemental controls visible within group images');
  }
  assert.deepEqual(blocked,[],'unexpected external request');assert.deepEqual(errors,[],'uncaught browser error');
  await context.close();
  const offline=await browser.newContext({...device,serviceWorkers:'block'});
  const offlinePage=await offline.newPage();offlinePage.on('pageerror',()=>errors.push('offline pageerror'));
  await offlinePage.goto(base+'/app/');
  await importSynthetic(offlinePage); await offline.setOffline(true);
  await activate(offlinePage.locator('#btnPendingCheck')); await offlinePage.waitForFunction(()=>window.table.getRows('active').length>0);
  assert.deepEqual(errors,[]);await offline.close();
  if(captureDir)writeFileSync(resolve(captureDir,appendixOnly?(desktop?'appendix-capture.json':'mobile-appendix-capture.json'):(desktop?'capture.json':'mobile-capture.json')),JSON.stringify({schema:'construction-exact-action-capture-v2',device:desktop?'Desktop Chromium':'iPhone 13 WebKit device emulation (not physical iPhone screenshot)',viewport:device.viewport,appSha256:hash(app),syntheticOnly:true,externalRequestsAllowed:false,images:captures,rawRows:2,parsedRows:2,visibleRows:2,exportedBothTitles:true,isolatedCopyBothTitles:true,offlineMode:'loaded and imported exact single HTML then context offline filter',offlineFileOpenProof:false,siteRuleConfirmed:true,siteRuleExported:true,filteredExportOnlyL1:true,pageErrors:0},null,2)+'\n');
  if(appendixOnly&&captureDir){const partial=resolve(captureDir,desktop?'partial-desktop.json':'partial-mobile.json');if(existsSync(partial))unlinkSync(partial);}
  console.log('Actual '+(desktop?'desktop Chromium':'iPhone WebKit')+' synthetic import, exact actions, edit, Site confirmation/export and copy regression PASS');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
