"""Actual Calc application screenshots, using the verified web application's public export.
Run only in GitHub-hosted isolated graphical environment; no source workbook in artifact."""
import sys,os,json,hashlib,time,shutil,subprocess
from pathlib import Path
import uno
from com.sun.star.beans import PropertyValue
src=Path(sys.argv[1]);out=Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True)
p=json.loads((src/'workbook-proof.json').read_text()); original=src/'public-actual-export.xlsx'
assert hashlib.sha256(original.read_bytes()).hexdigest()==p['exportSHA'] and p['privateFieldsBlank'] and len(p['actualRows'])==4
target=src/'public-template-working-copy.xlsx';shutil.copyfile(original,target)
def prop(n,v):
 q=PropertyValue();q.Name=n;q.Value=v;return q
local=uno.getComponentContext();resolver=local.ServiceManager.createInstanceWithContext('com.sun.star.bridge.UnoUrlResolver',local)
ctx=None
for _ in range(100):
 try:ctx=resolver.resolve('uno:socket,host=127.0.0.1,port=20883;urp;StarOffice.ComponentContext');break
 except Exception:time.sleep(.25)
assert ctx
desktop=ctx.ServiceManager.createInstanceWithContext('com.sun.star.frame.Desktop',ctx)
def open_doc(path):
 d=desktop.loadComponentFromURL(uno.systemPathToFileUrl(str(path.resolve())),'_blank',0,(prop('ReadOnly',False),prop('Hidden',False),prop('UpdateDocMode',0),prop('MacroExecutionMode',4)))
 assert d
 return d
def activate(d):
 c=d.getCurrentController();s=d.getSheets().getByName('處理結果');c.setActiveSheet(s)
 c.getFrame().getContainerWindow().setVisible(True);c.getFrame().activate()
 try:c.setPropertyValue('ZoomValue',85)
 except Exception:pass
 return c,s
def scan_public(s,rows):
 for row in rows:
  assert s.getCellByPosition(2,row-1).getString()=='P1'
  assert s.getCellByPosition(3,row-1).getString()=='L1'
  for col in [4,5,6,7,8,10]:assert s.getCellByPosition(col,row-1).getString() in ('','NA'),'nonpublic row data'
srcdoc=open_doc(original);srcc,srcsheet=activate(srcdoc)
# A new profile may show an unrelated first-run tip. Dismiss this exact dialog
# before taking the source screenshot; never acknowledge other windows.
tip=subprocess.run(['xdotool','search','--onlyvisible','--name','Did you know'],capture_output=True,text=True)
if tip.returncode==0:
 for wid in tip.stdout.split():
  subprocess.run(['xdotool','windowactivate','--sync',wid],check=False)
  subprocess.run(['xdotool','key','--window',wid,'Return'],check=False)
 time.sleep(.6)
# Gtk/gen embeds its first-run tip in the document window without a distinct
# X11 title. The actual 1440x1000 prior captures show the OK control at
# x889..973/y567..596. This isolated public document has no other user windows;
# if the tip is absent the click merely selects a cell, followed by selection.
subprocess.run(['xdotool','mousemove','932','581','click','1'],check=True)
time.sleep(.5)

rows=p['actualRows'];scan_public(srcsheet,rows)
assert rows==list(range(rows[0],rows[0]+4))
row1=rows[0]-1;row2=rows[-1]-1;endcol=34
images=[]
def capture(d,s,selection,name,action):
 c=d.getCurrentController();c.setActiveSheet(s);c.select(selection);c.getFrame().activate();time.sleep(.7)
 file=out/name
 subprocess.run(['import','-window','root',str(file)],check=True); raw=file.read_bytes()
 assert raw[:8]==b'\x89PNG\r\n\x1a\n'
 images.append({'name':name,'sha256':hashlib.sha256(raw).hexdigest(),'width':int.from_bytes(raw[16:20],'big'),'height':int.from_bytes(raw[20:24],'big'),'action':action})
r=srcsheet.getCellRangeByPosition(0,row1,endcol,row2)
capture(srcdoc,srcsheet,r,'sheet-export-real.png','open actual exported result, select real public data range')
if os.environ.get('SOP_SPREADSHEET_CAPTURE_SCOPE')!='fix-two':
 targetdoc=open_doc(target);tc,ts=activate(targetdoc)
 scan_public(ts,rows)
 t=ts.getCellRangeByPosition(0,row1,endcol,row2)
 capture(targetdoc,ts,t,'sheet-public-before-real.png','open working copy of actual public template, select old data range')
 # Actual application operations via UNO: clear data and cell formatting on the isolated public target only.
 t.clearContents(1+2+4+16+32+64)
 assert all(ts.getCellByPosition(2,n).getString()=='' for n in range(row1,row2+1))
 capture(targetdoc,ts,t,'sheet-clear-real.png','clear selected old values and cell formatting, preserve headers')
 # Create the required blank rows directly in the actual Calc application.
 ts.getRows().insertByIndex(row1,4)
 t2=ts.getCellRangeByPosition(0,row1,endcol,row1+3)
 assert all(ts.getCellByPosition(2,n).getString()=='' for n in range(row1,row1+4))
 capture(targetdoc,ts,t2,'sheet-insert-real.png','insert four blank rows below header')
 # Copy all cells, formatting and values from actual source via native UNO transferable.
 srcc,srcsheet=activate(srcdoc);srcc.select(r)
 transfer=srcc.getTransferable()
 tc,ts=activate(targetdoc);tc.select(ts.getCellByPosition(0,row1));tc.insertTransferable(transfer)
 scan_public(ts,rows)
 capture(targetdoc,ts,ts.getCellRangeByPosition(0,row1,endcol,row2),'sheet-paste-real.png','paste actual four-row range including formatting')
 targetdoc.close(True)
# Verify source summary from actual workbook; select a visible cell containing the real public count.
q=[]
for row in range(row2+1,min(srcsheet.getRows().getCount(), 400)):
 for col in range(0,35):
  if srcsheet.getCellByPosition(col,row).getString() in ('施工件數統計','共計(項)'): q.append((col,row))
 if q:break
assert q,'real summary label missing'
col,row=q[0];rr=srcsheet.getCellRangeByPosition(max(0,col-1),row,min(8,col+5),min(399,row+8))
srcc,srcsheet=activate(srcdoc);srcc.select(rr)
try:
 srcc.setFirstVisibleRow(max(0,row-2));srcc.setFirstVisibleColumn(0)
except Exception:
 try:
  pane=srcc.getByIndex(0);pane.setFirstVisibleRow(max(0,row-2));pane.setFirstVisibleColumn(0)
 except Exception:pass
capture(srcdoc,srcsheet,rr,'sheet-stats-real.png','select actual source summary counts and verify from four-row public result')
srcdoc.close(True)
(out/'spreadsheet-capture-receipt.json').write_text(json.dumps({'schema':'construction-real-spreadsheet-guide-v1','realApp':'LibreOffice Calc','publicSubsetOnly':True,'privateFieldsBlank':True,'sourceExportSHA':p['exportSHA'],'templateSHA':p['templateSHA'],'publicRows':4,'actualSpreadsheetOperations':True,'images':images},ensure_ascii=False,indent=2)+'\n')
print('REAL_CALC_OPERATIONS',len(images))
