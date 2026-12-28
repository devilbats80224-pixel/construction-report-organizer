import {fabhubPriorHtml} from "./fabhub-provenance.mjs";
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {chromium,webkit,devices} from 'playwright';
const src=readFileSync(new URL('../site/index.html',import.meta.url),'utf8');
const block=src.match(/<style id="rule-settings-mobile-fit">[\s\S]*?<\/style>\n/)?.[0];assert.ok(block);
const old=fabhubPriorHtml(src,'index.html').replace(block,'');
const hash=s=>createHash('sha256').update(s).digest('hex');
assert.equal(hash(old),'260f2535f0bf3b26d9f5c712be6d44445c6b1f1960202815d599372597f64d08','exact previous app, not simulated old UI');
const server=createServer((req,res)=>{const path=new URL(req.url,'http://127.0.0.1').pathname;if(path!=='/old/'&&path!=='/new/'){res.writeHead(404);res.end();return;}res.setHeader('content-type','text/html; charset=utf-8');res.end(path==='/old/'?old:src);});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const modals=[['#btnConfigRules','#ruleModal','button[onclick="closeRuleEditor()"]'],['#btnConfigPermitRules_Final','#permitRuleModal_Final','button[onclick="closePermitRuleEditor_Final()"]']];
const viewports=[{width:320,height:568},{width:390,height:664},{width:430,height:760},{width:740,height:360}];
const oldFailures=[];let currentPass=0;
async function inspect(page,id){
 const footer=page.locator(id+'>div>div:last-child');const buttons=await footer.locator('button').all();assert.equal(buttons.length,5);
 const violations=[];
 for(const button of buttons){
  await button.scrollIntoViewIfNeeded();
  const v=await button.evaluate(e=>{const b=e.getBoundingClientRect(),r=document.createRange();r.selectNodeContents(e);const lines=[...r.getClientRects()].filter(x=>x.width>0&&x.height>0);const hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return {label:e.textContent.trim(),x:b.x,y:b.y,w:b.width,h:b.height,lines:lines.length,textWidth:r.getBoundingClientRect().width,hit:hit===e||e.contains(hit),vw:innerWidth,vh:innerHeight};});
  if(v.lines!==1||v.h>64||v.textWidth>v.w||v.x<0||v.y<0||v.x+v.w>v.vw+1||v.y+v.h>v.vh+1||!v.hit)violations.push({label:v.label,lines:v.lines,h:Math.round(v.h),hit:v.hit});
 }
 const g=await page.evaluate(()=>({w:innerWidth,scroll:document.documentElement.scrollWidth}));if(g.scroll>g.w+2)violations.push({documentOverflow:g.scroll-g.w});
 if(id==='#permitRuleModal_Final'){
  const input=page.locator('#newPermitKws_Final');await input.scrollIntoViewIfNeeded();
  const field=await input.evaluate(e=>{const b=e.getBoundingClientRect(),table=e.closest('table'),sc=table.parentElement;const hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return {w:b.width,x:b.x,right:b.right,vw:innerWidth,hit:hit===e,tableWidth:table.getBoundingClientRect().width,content:sc.scrollWidth,viewport:sc.clientWidth};});
  if(field.w<100||field.x<0||field.right>field.vw+1||!field.hit||field.tableWidth<560||(field.viewport<560&&field.content<=field.viewport))violations.push({keywordFieldWidth:Math.round(field.w),tableWidth:Math.round(field.tableWidth),hit:field.hit});
 }
 return violations;
}
try{
 for(const [engine,device,name] of [[chromium,devices['Pixel 7']??devices['Pixel 5'],'Android Chromium'],[webkit,devices['iPhone 13'],'iOS WebKit']]){
  const browser=await engine.launch({headless:true});try{
   for(const viewport of viewports){
    for(const version of ['old','new']){
     // Old negative only needs actual portrait 390; all current widths checked.
     if(version==='old'&&viewport.width!==390)continue;
     const ctx=await browser.newContext({...device,viewport,screen:viewport,serviceWorkers:'block',hasTouch:true});
     try{
      const page=await ctx.newPage();const errors=[];page.on('pageerror',()=>errors.push('pageerror'));
      await ctx.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
      await page.goto(base+'/'+version+'/');assert.equal(await page.evaluate(()=>innerWidth),viewport.width);
      for(const [button,id,close] of modals){
       await page.locator(button).tap();await page.locator(id).waitFor({state:'visible'});
       const violations=await inspect(page,id);
       if(version==='old'){oldFailures.push({name,id,violations});assert.ok(violations.length>0,'actual old layout must reproduce overflow/wrapping');}
       else {assert.deepEqual(violations,[],name+' '+viewport.width+' '+id);currentPass++;}
       // Close through actual tap; do not alter configuration.
       const closeButton=page.locator(id+' '+close);await closeButton.scrollIntoViewIfNeeded();await closeButton.tap();await page.locator(id).waitFor({state:'hidden'});
      }
      assert.deepEqual(errors,[]);
     }finally{await ctx.close();}
    }
   }
  }finally{await browser.close();}
 }
 assert.equal(oldFailures.length,4);assert.equal(currentPass,16);
 console.log(JSON.stringify({exactOld:hash(old),exactCurrent:hash(src),oldFailures,currentPass}));
}finally{await new Promise(r=>server.close(r));}
