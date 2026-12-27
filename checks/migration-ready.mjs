import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
const root=new URL('../site/migration/',import.meta.url);
const current=readFileSync(new URL('index.html',root),'utf8');
const prior=current.replace('accept=".json,application/json" disabled','accept=".json,application/json"').replace('正在準備本機還原工具…','尚未選取檔案。').replace('./ready.mjs','./page.mjs');
const hash=s=>createHash('sha256').update(s).digest('hex');
assert.equal(hash(prior),'b253d19a4d35da82e80e047501315190f2049353e060dfeb0e1d001e19d8c830','exact historical public migration page');
const server=createServer((req,res)=>{
 const m=new URL(req.url,'http://127.0.0.1').pathname.match(/^\/(old|new)\/(index\.html|page\.mjs|ready\.mjs|restore\.mjs|style\.css)?$/);
 if(!m){res.writeHead(404);res.end();return;}
 const file=m[2]??'index.html';res.setHeader('content-type',file.endsWith('.mjs')?'text/javascript; charset=utf-8':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');
 res.end(file==='index.html'?(m[1]==='old'?prior:current):readFileSync(new URL(file,root)));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const payload={name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({schema:'construction-legacy-settings-v1',entries:[{key:'erc_filter_button_order_v1',value:'["site:P2","site:P1"]'}]}))};
try{
 const browser=await chromium.launch({headless:true});try{
  for(const version of ['old','new']){
   const context=await browser.newContext({serviceWorkers:'block'});try{
    const page=await context.newPage();let unblock;const gate=new Promise(r=>unblock=r);
    await context.route('**/page.mjs',async route=>{await gate;return route.continue();});
    try{
     await page.goto(base+'/'+version+'/',{waitUntil:'commit'});
     const backup=page.locator('#backup');await backup.waitFor({state:'visible'});
     if(version==='old'){
      assert.equal(await backup.isDisabled(),false,'old route exposed selection before module listener');
      await backup.setInputFiles(payload);
      unblock();await page.waitForLoadState('load');
      assert.equal(await page.locator('#restore').isDisabled(),true,'old selection event was missed before listener');
      assert.equal(await page.locator('#status').innerText(),'尚未選取檔案。');
      assert.equal(await page.evaluate(()=>localStorage.getItem('erc_filter_button_order_v1')),null);
      console.log('RED exact old route: enabled before listener; selected file ignored; no restore state changed');
     }else{
      assert.equal(await backup.isDisabled(),true,'new route must wait for listener');
      unblock();await page.waitForFunction(()=>!document.getElementById('backup').disabled);
      await backup.setInputFiles(payload);
      await page.waitForFunction(()=>!document.getElementById('restore').disabled);
      await page.locator('#restore').click();await page.waitForFunction(()=>document.getElementById('status').textContent.includes('已讀回確認'));
      assert.equal(await page.evaluate(()=>localStorage.getItem('erc_filter_button_order_v1')),'["site:P2","site:P1"]');
      console.log('GREEN current route: disabled while module delayed, then actual synthetic restore/readback exact');
     }
    }finally{unblock();}
   }finally{await context.close();}
  }
 }finally{await browser.close();}
}finally{await new Promise(r=>server.close(r));}
