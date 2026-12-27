import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { webkit, devices } from 'playwright';
const iphone=devices['iPhone 13'];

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
async function image(page,name,target,number){
 if(!captureDir)return;
 const mark=typeof target==='string'?page.locator(target).first():target;
 await mark.scrollIntoViewIfNeeded({timeout:3500});
 const rect=await mark.evaluate((e,n)=>{
  const r=e.getBoundingClientRect(),w=innerWidth,h=innerHeight;
  if(r.bottom<=0||r.top>=h||r.right<=0||r.left>=w)throw Error('mobile target not in viewport');
  e.style.outline='3px solid #d40000';e.style.outlineOffset='2px';
  const badge=document.createElement('div');badge.id='sop-mobile-badge';badge.textContent=n;
  Object.assign(badge.style,{position:'fixed',left:Math.max(3,Math.min(w-45,r.left))+'px',top:Math.max(3,Math.min(h-32,r.top-30>=0?r.top-30:r.bottom+4))+'px',padding:'3px 7px',background:'#d40000',color:'#fff',borderRadius:'4px',font:'bold 16px sans-serif',pointerEvents:'none',zIndex:2147483647});
  document.body.append(badge);return {x:r.x,y:r.y,width:r.width,height:r.height,viewportWidth:w,viewportHeight:h};
 },number);
 assert.equal(rect.viewportWidth,iphone.viewport.width);
 const b=await page.screenshot({animations:'disabled',timeout:3500,scale:'css'});
 await mark.evaluate(e=>{e.style.outline='';e.style.outlineOffset='';document.getElementById('sop-mobile-badge')?.remove()});
 mkdirSync(captureDir,{recursive:true});const filename='mobile-'+name;writeFileSync(resolve(captureDir,filename),b);
 captures.push({name:filename,step:number,sha256:hash(b),width:b.readUInt32BE(16),height:b.readUInt32BE(20),selector:typeof target==='string'?target:'exact mobile control',rect});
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
  browser=await webkit.launch({headless:true});
  const context=await browser.newContext({...iphone,acceptDownloads:true,locale:"zh-TW",serviceWorkers:"block"});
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
  await image(page,'step1-upload.png','label.uploader:has(#file) span','1-1');
  await importSynthetic(page);
  assert.equal(await page.evaluate(()=>innerWidth),iphone.viewport.width);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'mobile page should not overflow horizontally');
  await image(page,'step1-result.png',page.locator('#table .tabulator-row').first().locator('[tabulator-field="工程名稱及內容"]'),'1-2');
  await page.locator('#btnPendingCheck').tap();
  await page.waitForFunction(()=>window.table.getRows('active').length>0);
  assert.ok(await page.evaluate(()=>window.table.getRows('active').length)<=2);
  await image(page,'step2-pending.png','#btnPendingCheck','2');
  await page.locator('#btnPendingCheck').tap();
  await page.waitForFunction(()=>window.table.getRows('active').length===2);
  const cell=page.locator('#table .tabulator-row').first().locator('.tabulator-cell[tabulator-field="Site"]');
  await cell.tap();await cell.tap();
  const editor=page.locator('#erc-overlay-editor');await editor.waitFor({state:'visible'});
  const old=await editor.inputValue();
  await editor.fill(old==='P3'?'P4':'P3');await editor.press('Enter');
  await page.waitForFunction(()=>window.ercPendingSiteEdits?.size>0&&!document.querySelector('#btnReviewPendingOverrides').disabled);
  await image(page,'step3-site-rules.png','#btnReviewPendingOverrides','3-1');
  await page.locator('#btnReviewPendingOverrides').tap();
  await page.locator('#ercSiteBatchTbody tr').first().waitFor({state:'visible'});
  assert.match(await page.locator('#ercSiteBatchTbody').innerText(),/教學範例工項/);
  await image(page,'step3-site-batch.png','#ercSiteBatchModal > div','3-2');
  await page.locator('#ercSiteBatchModal button').first().tap();
  const siteDetails=page.locator('#ercCatSummary');if(!await siteDetails.evaluate(e=>e.open))await siteDetails.locator('summary').tap();
  await image(page,'step4-site-summary.png','#ercCatSummary','4-1');
  if(await siteDetails.evaluate(e=>e.open))await siteDetails.locator('summary').tap();
  await page.locator('#table .tabulator-row .permit-btn').first().tap();
  await page.locator('.permit-menu:not(.hide)').waitFor({state:'visible'});await image(page,'step4-permit-menu.png','.permit-menu:not(.hide)','4-2');
  // iPhone outside touch must dismiss the fixed permit menu before any later action.
  const menu=page.locator('.permit-menu:not(.hide)');const mb=await menu.boundingBox();
  assert.ok(mb&&mb.x>2&&mb.y>2,'outside tap point must not intersect the menu');
  await page.touchscreen.tap(2,2);await menu.waitFor({state:'hidden'});
  await image(page,'step4-statistics.png',page.locator('#ercSummaryContainer .erc-summary-table th').first(),'4-3');
  await image(page,'step5-export-controls.png','#btnDownload','5-1');
  await image(page,'step5-copy-control.png','#btnCopyPhaseToFire','5-2');
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#btnDownload').tap()]);
  const b=readFileSync(await download.path());assert.ok(b.length>500&&b.length<2_000_000);
  const found=await page.evaluate(async data=>{
    const wb=new ExcelJS.Workbook();await wb.xlsx.load(new Uint8Array(data));
    return wb.worksheets.some(ws=>{let a=false,b=false;ws.eachRow(r=>r.eachCell(c=>{const v=c.value;const t=typeof v==='string'?v:(v&&Array.isArray(v.richText)?v.richText.map(r=>r.text??'').join(''):(v&&typeof v.text==='string'?v.text:''));a||=t.includes('教學範例工項 A');b||=t.includes('教學範例工項 B')}));return a&&b;});
  },Array.from(b));
  assert.equal(found,true,'actual exported synthetic workbook must contain both input work titles');await download.delete();
  const copyDialog=page.waitForEvent('dialog');
  await page.locator('#btnCopyPhaseToFire').tap();
  await page.waitForFunction(()=>window.__sopClipboard.some(x=>{if(x.type!=='text/html')return false;const text=new DOMParser().parseFromString(x.text,'text/html').body.textContent;return text.includes('教學範例工項 A')&&text.includes('教學範例工項 B')}));
  assert.match((await copyDialog).message(),/已複製 2 筆/,'isolated copy confirmation must show actual two rows');
  assert.deepEqual(blocked,[],'unexpected external request');assert.deepEqual(errors,[],'uncaught browser error');
  await context.close();
  const offline=await browser.newContext({...iphone,serviceWorkers:'block'});
  const offlinePage=await offline.newPage();offlinePage.on('pageerror',()=>errors.push('offline pageerror'));
  await offlinePage.goto(base+'/app/');
  await importSynthetic(offlinePage); await offline.setOffline(true);
  await offlinePage.locator('#btnPendingCheck').tap(); await offlinePage.waitForFunction(()=>window.table.getRows('active').length>0);
  assert.deepEqual(errors,[]);await offline.close();
  if(captureDir)writeFileSync(resolve(captureDir,'mobile-capture.json'),JSON.stringify({schema:'construction-iphone-webkit-capture-v1',device:'iPhone 13 WebKit device emulation (not physical iPhone screenshot)',viewport:iphone.viewport,appSha256:hash(app),syntheticOnly:true,externalRequestsAllowed:false,images:captures,rawRows:2,parsedRows:2,visibleRows:2,exportedBothTitles:true,isolatedCopyBothTitles:true,offlineMode:'loaded and imported exact single HTML then context offline filter',offlineFileOpenProof:false,pageErrors:0},null,2)+'\n');
  console.log('Actual iPhone WebKit synthetic import, touch edit, export and copy regression PASS');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
