import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve,sep} from 'node:path';
import {chromium,webkit,devices} from 'playwright';
const site=fileURLToPath(new URL('../site/',import.meta.url));
const server=createServer((req,res)=>{
 const p=new URL(req.url,'http://127.0.0.1').pathname;
 if(p!=='/sop/'&&!/^\/sop\/assets\/[a-z0-9.-]+\.png$/.test(p)){res.writeHead(404);res.end();return;}
 const path=resolve(site,p==='/sop/'?'sop/index.html':p.slice(1));assert.ok(path.startsWith(site+sep)||path.startsWith(site));
 try{res.setHeader('content-type',p.endsWith('.png')?'image/png':'text/html; charset=utf-8');res.end(readFileSync(path));}catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/sop/';
try{
 const widths=[{width:320,height:568},{width:375,height:667},{width:390,height:664},{width:430,height:760},{width:740,height:360},{width:844,height:390}];
 const desktop={viewport:{width:1440,height:900},deviceScaleFactor:1};
 const cases=[[chromium,desktop,'desktop'],...widths.map(viewport=>[chromium,{...(devices['Pixel 7']??devices['Pixel 5']),viewport,screen:viewport},'android-'+viewport.width]),...widths.map(viewport=>[webkit,{...devices['iPhone 13'],viewport,screen:viewport},'mobile-'+viewport.width])];
 for(const [native,device,name] of cases){
  const browser=await native.launch({headless:true});try{
   const context=await browser.newContext({...device,serviceWorkers:'block'});const unexpected=[];await context.route('**/*',r=>{if(!r.request().url().startsWith(url)){unexpected.push('unexpected external request');return r.abort();}return r.continue();});
   const page=await context.newPage();const errors=[];page.on('pageerror',()=>errors.push('page error'));await page.goto(url);
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('figure img')).every(e=>e.complete&&e.naturalWidth>0));
   const proof=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,title:document.title,
    captions:[...document.querySelectorAll('figure figcaption')].map(x=>x.textContent.trim()),
    images:[...document.querySelectorAll('figure img')].map(im=>{const r=im.getBoundingClientRect();return {w:r.width,h:r.height,nw:im.naturalWidth,nh:im.naturalHeight,fit:getComputedStyle(im).objectFit,visible:!!(r.width&&r.height),link:!!im.closest('a')};}),
    phones:[...document.querySelectorAll('.phone-example img')].map(im=>{const r=im.getBoundingClientRect(),desktop=im.closest('figure').querySelector('.desktop-example');return {w:r.width,h:r.height,nw:im.naturalWidth,nh:im.naturalHeight,top:r.top,desktopTop:desktop.getBoundingClientRect().top};}),
    sheets:[...document.querySelectorAll('.synthetic-sheet')].map(e=>({w:e.clientWidth,scroll:e.scrollWidth})),
    headings:[...document.querySelectorAll('h1,h2,h3')].map(e=>e.textContent.trim())
   }));
   assert.equal(proof.title,'施工管制表整理工具－使用教學 SOP');
   assert.equal(proof.captions.length,24);assert.deepEqual(proof.captions.filter(t=>/^圖 /.test(t)).map(t=>Number(t.match(/^圖 (\d+)/)[1])),Array.from({length:16},(_,i)=>i+1));assert.equal(proof.captions.filter(t=>/^步驟 1-2/.test(t)).length,2);assert.equal(proof.captions.filter(t=>/^實際批次步驟 /.test(t)).length,6);
   assert.equal(proof.images.length,49);assert.equal(proof.phones.length,24);assert.equal(proof.sheets.length,6);
   assert.ok(proof.images.every(i=>i.visible&&i.fit==='contain'&&!i.link),'original desktop and phone operation illustrations must all appear directly, no tiny-image link');
   assert.ok(proof.scroll<=proof.width+2,'no document horizontal overflow');
   for(const im of proof.phones){assert.ok(Math.abs(im.w/im.h-im.nw/im.nh)<0.015,'phone original aspect');assert.ok(im.w>=Math.min(389,proof.width*.76),'phone image readable inline');if(name!=='desktop')assert.ok(im.top<im.desktopTop,'phone first on actual phone');}
   assert.equal(proof.headings.filter(x=>x.includes('功能與按鈕詳解')).length,1,'single additive optional appendix');
   const target=page.locator(name==='desktop'?'figure:nth-of-type(1) .desktop-example img':'figure .phone-example img').first();await target.scrollIntoViewIfNeeded();
   const output=process.env.SOP_VIEWER_CAPTURE_DIR;if(output&&['desktop','mobile-390','android-390'].includes(name)){mkdirSync(output,{recursive:true});await page.screenshot({path:resolve(output,name+'-original-sop.png'),animations:'disabled',scale:'css'});}
   if(name==='desktop'){
    await page.emulateMedia({media:'print'});
    const printed=await page.evaluate(()=>({images:[...document.querySelectorAll('figure img')].map(e=>{const r=e.getBoundingClientRect();return {w:r.width,h:r.height,shown:getComputedStyle(e).display!=='none'};}),sheets:document.querySelectorAll('.synthetic-sheet').length}));
    assert.equal(printed.images.length,49);assert.ok(printed.images.every(i=>i.shown&&i.w>0&&i.h>0));assert.equal(printed.sheets,6);
    const pdf=await page.pdf({format:'A4',printBackground:true,preferCSSPageSize:true});const raw=pdf.toString('latin1');
    const pages=(raw.match(/\/Type\s*\/Page\b/g)||[]).length,images=(raw.match(/\/Subtype\s*\/Image\b/g)||[]).length;
    assert.ok(raw.startsWith('%PDF-')&&pages>=6&&images>=49,'actual print must include each operation image and complete pages: '+JSON.stringify({pages,images}));
    console.log('Actual single-source PDF: '+JSON.stringify({pages,images,operationViews:printed.images.length,teachingSheets:printed.sheets,bytes:pdf.length}));
    await page.emulateMedia({media:'screen'});
   }
   assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);await context.close();console.log(name+' historical 16 figures + 14 inline phone views, no gallery, responsive geometry PASS');
  }finally{await browser.close();}
 }
}finally{await new Promise(r=>server.close(r));}
