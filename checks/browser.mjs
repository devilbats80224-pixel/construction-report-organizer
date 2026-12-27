
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const site=fileURLToPath(new URL('../site/',import.meta.url));
const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://127.0.0.1').pathname;
  if(path!=='/app/'&&path!=='/app/index.html'){res.writeHead(404);res.end();return;}
  res.setHeader('content-type','text/html; charset=utf-8');
  res.end(readFileSync(resolve(site,'index.html')));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
let browser;
const blocked=[],errors=[];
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
  browser=await chromium.launch({headless:true});
  const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true,serviceWorkers:'block'});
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
  await importSynthetic(page);
  await page.locator('#btnPendingCheck').click();
  await page.waitForFunction(()=>window.table.getRows('active').length>0);
  assert.ok(await page.evaluate(()=>window.table.getRows('active').length)<=2);
  await page.locator('#btnPendingCheck').click();
  await page.waitForFunction(()=>window.table.getRows('active').length===2);
  const cell=page.locator('#table .tabulator-row').first().locator('.tabulator-cell[tabulator-field="Site"]');
  await cell.dblclick();
  const editor=page.locator('#erc-overlay-editor');await editor.waitFor({state:'visible'});
  const old=await editor.inputValue();
  await editor.fill(old==='P3'?'P4':'P3');await editor.press('Enter');
  await page.waitForFunction(()=>window.ercPendingSiteEdits?.size>0&&!document.querySelector('#btnReviewPendingOverrides').disabled);
  await page.locator('#btnReviewPendingOverrides').click();
  await page.locator('#ercSiteBatchTbody tr').first().waitFor({state:'visible'});
  assert.match(await page.locator('#ercSiteBatchTbody').innerText(),/教學範例工項/);
  await page.locator('#ercSiteBatchModal button').first().click();
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#btnDownload').click()]);
  const b=readFileSync(await download.path());assert.ok(b.length>500&&b.length<2_000_000);
  const found=await page.evaluate(async data=>{
    const wb=new ExcelJS.Workbook();await wb.xlsx.load(new Uint8Array(data));
    return wb.worksheets.some(ws=>{let a=false,b=false;ws.eachRow(r=>r.eachCell(c=>{const v=c.value;const t=typeof v==='string'?v:(v&&Array.isArray(v.richText)?v.richText.map(r=>r.text??'').join(''):(v&&typeof v.text==='string'?v.text:''));a||=t.includes('教學範例工項 A');b||=t.includes('教學範例工項 B')}));return a&&b;});
  },Array.from(b));
  assert.equal(found,true,'actual exported synthetic workbook must contain both input work titles');await download.delete();
  const copyDialog=page.waitForEvent('dialog');
  await page.locator('#btnCopyPhaseToFire').click();
  await page.waitForFunction(()=>window.__sopClipboard.some(x=>{if(x.type!=='text/html')return false;const text=new DOMParser().parseFromString(x.text,'text/html').body.textContent;return text.includes('教學範例工項 A')&&text.includes('教學範例工項 B')}));
  assert.match((await copyDialog).message(),/已複製 2 筆/,'isolated copy confirmation must show actual two rows');
  assert.deepEqual(blocked,[],'unexpected external request');assert.deepEqual(errors,[],'uncaught browser error');
  await context.close();
  const offline=await browser.newContext({offline:true,viewport:{width:1440,height:1000},serviceWorkers:'block'});
  const offlinePage=await offline.newPage();offlinePage.on('pageerror',()=>errors.push('offline pageerror'));
  await offlinePage.goto(pathToFileURL(resolve(site,'index.html')).href);
  await importSynthetic(offlinePage);
  assert.deepEqual(errors,[]);await offline.close();
  console.log('Actual hosted and local single-file synthetic import, pending edit, export regression PASS');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
