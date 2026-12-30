import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve,sep} from 'node:path';
import {chromium,webkit,devices} from 'playwright';
const site=fileURLToPath(new URL('../site/',import.meta.url));
const server=createServer((req,res)=>{
 const p=new URL(req.url,'http://127.0.0.1').pathname;
 if(p!=='/sop/'&&p!=='/sop/guide-mode.js'&&!/^\/sop\/assets\/[a-z0-9.-]+\.png$/.test(p)){res.writeHead(404);res.end();return;}
 const path=resolve(site,p==='/sop/'?'sop/index.html':p.slice(1));assert.ok(path.startsWith(site+sep)||path.startsWith(site));
 try{res.setHeader('content-type',p.endsWith('.png')?'image/png':p.endsWith('.js')?'text/javascript':'text/html; charset=utf-8');res.end(readFileSync(path));}catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/sop/';
try{
 const widths=[{width:320,height:568},{width:375,height:667},{width:390,height:664},{width:430,height:760},{width:740,height:360},{width:844,height:390}];
 const desktop={viewport:{width:1440,height:900},deviceScaleFactor:1};
 const cases=[[chromium,desktop,'desktop'],...widths.map(viewport=>[chromium,{...(devices['Pixel 7']??devices['Pixel 5']),viewport,screen:viewport},'android-'+viewport.width]),...widths.map(viewport=>[webkit,{...devices['iPhone 13'],viewport,screen:viewport},'mobile-'+viewport.width])];
 for(const [native,device,name] of cases.filter(([engine])=>!process.env.SOP_GUIDE_LOCAL_CHROME_PATH||engine===chromium)){
  const browser=await native.launch({headless:true,...(process.env.SOP_GUIDE_LOCAL_CHROME_PATH?{executablePath:process.env.SOP_GUIDE_LOCAL_CHROME_PATH}:{})});try{
   const context=await browser.newContext({...device,serviceWorkers:'block'});const unexpected=[];await context.route('**/*',r=>{if(!r.request().url().startsWith(url)){unexpected.push('unexpected external request');return r.abort();}return r.continue();});
   const page=await context.newPage();const errors=[];page.on('pageerror',()=>errors.push('page error'));await page.goto(url);
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('figure img')).every(e=>e.complete&&e.naturalWidth>0));
   const mode=name==='desktop'?'desktop':'phone'; await page.waitForFunction(m=>document.documentElement.dataset.guideMode===m,mode); const proof=await page.evaluate(()=>{const root=document.querySelector('[data-guide-panel]:not([hidden])');return ({width:innerWidth,scroll:document.documentElement.scrollWidth,title:document.title,
    captions:[...root.querySelectorAll('figure figcaption')].map(x=>x.textContent.trim()),
    images:[...root.querySelectorAll('figure img')].map(im=>{const r=im.getBoundingClientRect();return {w:r.width,h:r.height,nw:im.naturalWidth,nh:im.naturalHeight,fit:getComputedStyle(im).objectFit,visible:!!(r.width&&r.height),link:!!im.closest('a')};}),
    phones:[...root.querySelectorAll('.phone-example img')].map(im=>{const r=im.getBoundingClientRect();return {w:r.width,h:r.height,nw:im.naturalWidth,nh:im.naturalHeight,top:r.top};}),
    sheets:[...root.querySelectorAll('.actual-sheet')].map(e=>({w:e.clientWidth,scroll:e.scrollWidth})),
    headings:[...root.querySelectorAll('h1,h2,h3')].map(e=>e.textContent.trim())
   });});
   assert.equal(proof.title,'施工管制表整理工具－使用教學 SOP');
   assert.equal(proof.captions.length,mode==='desktop'?24:16);assert.deepEqual(proof.captions.filter(t=>/^圖 /.test(t)).map(t=>Number(t.match(/^圖 (\d+)/)[1])),Array.from({length:mode==='desktop'?16:10},(_,i)=>i+1));assert.equal(proof.captions.filter(t=>/^步驟 1-2/.test(t)).length,mode==='desktop'?2:0);assert.equal(proof.captions.filter(t=>/^實際批次步驟 /.test(t)).length,6);
   assert.equal(proof.images.length,mode==='desktop'?31:24);assert.equal(proof.phones.length,mode==='desktop'?0:24);assert.equal(proof.sheets.length,mode==='desktop'?6:0);
   assert.ok(proof.images.every(i=>i.visible&&i.fit==='contain'&&!i.link),'original desktop and phone operation illustrations must all appear directly, no tiny-image link');
   assert.ok(proof.scroll<=proof.width+2,'no document horizontal overflow');
   for(const im of proof.phones){assert.ok(Math.abs(im.w/im.h-im.nw/im.nh)<0.015,'phone original aspect');assert.ok(im.w>=Math.min(389,proof.width*.76),'phone image readable inline');}
   if(mode==='desktop')assert.ok(await page.locator('[data-guide-panel]:visible .desktop-example').evaluateAll(xs=>xs.every(x=>{const text=x.querySelector('.image-instruction'),image=x.querySelector('img');return text&&image&&text.getBoundingClientRect().bottom<=image.getBoundingClientRect().top;})),'black numbered desktop steps above matching actual screenshot');
   assert.equal(proof.headings.filter(x=>x.includes('功能與按鈕詳解')).length,1,'single additive optional appendix');
   const target=page.locator('[data-guide-panel]:not([hidden]) figure img').first();await target.scrollIntoViewIfNeeded();
   const output=process.env.SOP_VIEWER_CAPTURE_DIR;if(output&&['desktop','mobile-390','android-390'].includes(name)){mkdirSync(output,{recursive:true});await page.screenshot({path:resolve(output,name+'-original-sop.png'),animations:'disabled',scale:'css'});}
   if(name==='desktop'){
    await page.emulateMedia({media:'print'});
    const printed=await page.evaluate(()=>{const root=document.querySelector('[data-guide-panel]:not([hidden])');return ({images:[...root.querySelectorAll('figure img')].map(e=>{const r=e.getBoundingClientRect();return {w:r.width,h:r.height,shown:getComputedStyle(e).display!=='none'};}),sheets:root.querySelectorAll('.actual-sheet').length});});
    assert.equal(printed.images.length,31);assert.ok(printed.images.every(i=>i.shown&&i.w>0&&i.h>0));assert.equal(printed.sheets,6);
    const pdf=await page.pdf({format:'A4',printBackground:true,preferCSSPageSize:true});const raw=pdf.toString('latin1');
    const pages=(raw.match(/\/Type\s*\/Page\b/g)||[]).length,images=(raw.match(/\/Subtype\s*\/Image\b/g)||[]).length;
    assert.ok(raw.startsWith('%PDF-')&&pages>=6&&images>=31,'actual print must include each operation image and complete pages: '+JSON.stringify({pages,images}));
    console.log('Actual single-source PDF: '+JSON.stringify({pages,images,operationViews:printed.images.length,teachingSheets:printed.sheets,bytes:pdf.length}));
    await page.emulateMedia({media:'screen'});
   }
   if(name==='desktop'||name==='android-390'||name==='mobile-390'){const opposite=mode==='desktop'?'phone':'desktop';await page.locator('button[data-guide-mode="'+opposite+'"]').click();await page.waitForFunction(m=>document.documentElement.dataset.guideMode===m,opposite);await page.reload();await page.waitForFunction(m=>document.documentElement.dataset.guideMode===m,opposite);assert.equal(await page.locator('[data-guide-panel]:visible').count(),1);assert.equal(await page.locator('[data-guide-panel]:visible figure img').count(),opposite==='desktop'?31:24);assert.equal(await page.locator('[data-guide-panel]:visible .toc a').evaluateAll(a=>a.every(x=>document.querySelector(x.getAttribute('href'))?.closest('[data-guide-panel]')===x.closest('[data-guide-panel]'))),true);}
   assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);await context.close();console.log(name+' independent '+mode+' guide, actual source images and responsive geometry PASS');
  }finally{await browser.close();}
 }
}finally{await new Promise(r=>server.close(r));}
