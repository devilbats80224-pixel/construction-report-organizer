import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {chromium,webkit,devices} from 'playwright';
const app=readFileSync(fileURLToPath(new URL('../site/index.html',import.meta.url)));
const server=createServer((req,res)=>{if(new URL(req.url,'http://127.0.0.1').pathname!=='/app/'){res.writeHead(404);res.end();return;}res.setHeader('content-type','text/html; charset=utf-8');res.end(app);});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port+'/app/';
const widths=[{width:320,height:568},{width:375,height:667},{width:390,height:664},{width:430,height:760},{width:740,height:360},{width:844,height:390}];
const selected=process.env.RESPONSIVE_CASE;const failures=[];
async function control(page,selector,where){const target=page.locator(selector).first();await target.scrollIntoViewIfNeeded();let r=await target.evaluate(e=>{const b=e.getBoundingClientRect(),h=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return {x:b.x,y:b.y,w:b.width,h:b.height,vw:innerWidth,vh:innerHeight,font:parseFloat(getComputedStyle(e).fontSize),hit:h===e||e.contains(h),obstruction:h?.id||h?.className||h?.nodeName};});if(!r.hit){await target.evaluate(e=>e.scrollIntoView({block:'center',inline:'nearest'}));await page.waitForTimeout(50);r=await target.evaluate(e=>{const b=e.getBoundingClientRect(),h=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return {x:b.x,y:b.y,w:b.width,h:b.height,vw:innerWidth,vh:innerHeight,font:parseFloat(getComputedStyle(e).fontSize),hit:h===e||e.contains(h),obstruction:h?.id||h?.className||h?.nodeName};});}assert.ok(r.x>=-1&&r.x+r.w<=r.vw+1&&r.y>=-1&&r.y+r.h<=r.vh+1&&r.w>=30&&r.h>=20&&r.font>=12&&r.hit,`${where} ${selector}: ${JSON.stringify(r)}`);return target;}
async function documentFit(page,where){const data=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(data.scroll<=data.width+2,`${where}: unexpected document horizontal overflow ${JSON.stringify(data)}`);}
try{
 for(const [engine,config,name] of [[chromium,devices['Pixel 7']??devices['Pixel 5'],'Android Chromium'],[webkit,devices['iPhone 13'],'iOS WebKit']]){
  const browser=await engine.launch({headless:true});try{
   for(const viewport of widths){const where=name+' '+viewport.width+'x'+viewport.height;if(selected&&!where.includes(selected))continue;const context=await browser.newContext({...config,viewport,screen:viewport,hasTouch:true,isMobile:true,serviceWorkers:'block'});try{
      const page=await context.newPage();page.setDefaultTimeout(5000);const errors=[];page.on('pageerror',()=>errors.push('page error'));await context.route('**/*',r=>{const u=r.request().url();return u===base||u.startsWith('blob:')||u.startsWith('data:')?r.continue():r.abort();});
      await page.goto(base);assert.equal(await page.evaluate(()=>innerWidth),viewport.width,where);await documentFit(page,where+' fresh');await control(page,'label.uploader:has(#file) span',where);
      const data=await page.evaluate(async()=>{const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet('施工報表管理');ws.addRow(['編碼','ISEP負責工程師','Site','高風險作業','工程名稱及內容','課別','工程申請人','施工廠商','出工人數','施工位置','危險性作業施工許可','簽到時間','簽退時間']);ws.addRow([1,'教學工程師','','廠務L1','教學範例工項 A','教學單位','教學人員','教學廠商',2,'教學區域 A','待確認類別','08:00','17:00']);ws.addRow([2,'教學工程師','P2','一般作業','教學範例工項 B','教學單位','教學人員','教學廠商',1,'教學區域 B','','08:30','17:00']);return Array.from(new Uint8Array(await wb.xlsx.writeBuffer()));});
      await page.locator('#file').setInputFiles({name:'synthetic.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(data)});await page.waitForFunction(()=>window.parsedRows?.length===2&&document.querySelectorAll('#table .tabulator-row').length===2);await documentFit(page,where+' imported');
      const pending=await control(page,'#btnPendingCheck',where);await pending.tap();await page.waitForFunction(()=>window.table.getRows('active').length>0);await pending.tap();await page.waitForFunction(()=>window.table.getRows('active').length===2);
      const cell=page.locator('#table .tabulator-row .tabulator-cell[tabulator-field="Site"]').first();await cell.tap();await cell.tap();const editor=await control(page,'#erc-overlay-editor',where);await editor.fill('P3');await editor.press('Enter');await page.waitForFunction(()=>window.ercPendingSiteEdits?.size>0);const batch=await control(page,'#btnReviewPendingOverrides',where);await batch.tap();await page.locator('#ercSiteBatchTbody tr').first().waitFor();
      await control(page,'#ercBatchOverrideReasonType',where+' dialog');await control(page,'#ercBatchOverrideReasonNote',where+' dialog');await control(page,'#ercSiteBatchModal button[onclick="ercConfirmSelectedPending()"]',where+' dialog');await documentFit(page,where+' dialog');await page.locator('#ercSiteBatchModal button').first().tap();
      const permit=page.locator('#table .tabulator-row .permit-btn').first();await permit.tap();const menu=page.locator('.permit-menu:not(.hide)');await menu.waitFor();const m=await menu.evaluate(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,w:innerWidth,h:innerHeight};});assert.ok(m.left>=0&&m.right<=m.w+1&&m.top>=0&&m.bottom<=m.h+1,where+' permit dropdown clipped: '+JSON.stringify(m));await page.touchscreen.tap(2,2);await menu.waitFor({state:'hidden'});
      await control(page,'#btnDownload',where);await documentFit(page,where+' final');assert.deepEqual(errors,[],where);console.log(where+' real upload, filter, touch edit, dialog, permit, download layout PASS');
   }catch(err){failures.push(where+': '+err.message);console.error('RESPONSIVE FAIL',where,err.message);}finally{await context.close();}}
  }finally{await browser.close();}
 }
 assert.deepEqual(failures,[],'Every actual device case must pass');
}finally{await new Promise(r=>server.close(r));}
