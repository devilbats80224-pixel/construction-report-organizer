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
   const page=await context.newPage();const errors=[];page.on('pageerror',()=>errors.push('page error'));
   await page.goto(url);await page.locator('.device-screens img').first().waitFor();
   assert.equal(await page.locator('figure[data-original-figure]').count(),16);
   for(const detail of await page.locator('details.figure-extra, details.appendix-device').all()){if(!await detail.evaluate(e=>e.open))await detail.locator('summary').click();assert.equal(await detail.evaluate(e=>e.open),true);}
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('.device-screens img')).every(e=>e.complete&&e.naturalWidth>0));
   const proof=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,labels:[...document.querySelectorAll('.view-label')].map(e=>e.innerText),pairs:[...document.querySelectorAll('.device-screens')].map(box=>{const d=box.querySelector('.desktop'),m=box.querySelector('.mobile');const imgs=[d,m].map(p=>{const im=p.querySelector('img'),a=im.closest('a'),r=im.getBoundingClientRect();return {w:r.width,h:r.height,nw:im.naturalWidth,nh:im.naturalHeight,href:a?.getAttribute('href')??null,src:im.getAttribute('src'),target:a?.target??null};});return {appendix:!!box.closest('.appendix-group'),desktop:d.getBoundingClientRect().top,mobile:m.getBoundingClientRect().top,imgs};})}));
   assert.equal(proof.pairs.length,31);assert.equal(proof.labels.filter(t=>t.includes('手機操作')).length,31);assert.equal(proof.labels.filter(t=>t.includes('電腦操作')).length,31);assert.ok(!proof.labels.some(t=>t.includes('iPhone')));
   assert.ok(proof.scroll<=proof.width+2,'guide must not overflow device viewport');
   for(const pair of proof.pairs){
    for(const im of pair.imgs){assert.ok(im.w>0&&im.h>0);assert.ok(Math.abs(im.w/im.h-im.nw/im.nh)<0.015,'viewer must retain original image aspect ratio');if(pair.appendix){assert.equal(im.href,null,'direct group context image, no full-size link');}else{assert.equal(im.href,im.src);assert.equal(im.target,'_blank');}}
    if(name!=='desktop'){assert.ok(pair.mobile<pair.desktop,'actual phone must display the phone screenshot first');assert.ok(pair.imgs[1].w>=Math.min(389,proof.width*0.76),'phone screenshot must be readable directly, not only after enlarge');}
   }
   const target=page.locator('.device-screen.'+(name!=='desktop'?'mobile':'desktop')+' img[src$="step3-site-rules.png"]');await target.scrollIntoViewIfNeeded();
   const rect=await target.boundingBox();assert.ok(rect&&rect.width>=270,'actual rendered Step 3 screenshot sufficiently wide');
   const output=process.env.SOP_VIEWER_CAPTURE_DIR;if(output&&['desktop','mobile-390','android-390'].includes(name)){mkdirSync(output,{recursive:true});await page.screenshot({path:resolve(output,name+'-step3-guide.png'),animations:'disabled',scale:'css'});}
   if(name==='desktop'){
    await page.emulateMedia({media:'print'});
    await page.evaluate(()=>dispatchEvent(new Event('beforeprint')));
    const printed=await page.evaluate(()=>({details:[...document.querySelectorAll('details.figure-extra,details.appendix-device')].every(e=>e.open),images:[...document.querySelectorAll('.device-screens img')].map(e=>{const r=e.getBoundingClientRect();return {w:r.width,h:r.height,nw:e.naturalWidth,nh:e.naturalHeight,visible:getComputedStyle(e).visibility!=='hidden'&&r.width>0&&r.height>0};})}));
    assert.equal(printed.details,true,'print must open the original supplementary views and every context device');
    assert.equal(printed.images.length,62);assert.ok(printed.images.every(i=>i.visible&&i.nw&&i.nh&&i.w>0&&i.h>0),'no operation image omitted from print layout');
    const pdf=await page.pdf({format:'A4',printBackground:true,preferCSSPageSize:true});
    const raw=pdf.toString('latin1');assert.ok(raw.startsWith('%PDF-'));
    const pages=(raw.match(/\/Type\s*\/Page\b/g)||[]).length,images=(raw.match(/\/Subtype\s*\/Image\b/g)||[]).length;
    assert.ok(pages>=6&&images>=printed.images.length,'actual generated PDF must retain all diagram objects and multiple pages: '+JSON.stringify({pages,images,expected:printed.images.length}));
    console.log('Single authoritative HTML actual print/PDF: '+JSON.stringify({pages,images,visibleOperationViews:printed.images.length,bytes:pdf.length}));
    await page.emulateMedia({media:'screen'});
   }
   assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);await context.close();console.log(name+' rendered guide: 15 original workflow + 16 supplemental context groups (54 controls), exact labels, no overflow, readable geometry PASS');
  }finally{await browser.close();}
 }
}finally{await new Promise(r=>server.close(r));}
