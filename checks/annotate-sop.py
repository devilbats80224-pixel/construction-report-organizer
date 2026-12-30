"""Emit editable text annotations over original, unchanged real screenshots."""
import html,json,re
from pathlib import Path
base=Path(__file__).resolve().parents[1]
path=base/'site/sop/index.html'
r=base/'site/sop/assets'
imgs={}
for p in (r/'capture.json',r/'mobile-capture.json'):
    imgs.update({x['name']:x for x in json.loads(p.read_text())['images']})
for d in json.loads((base/'checks/sop-intent-receipt.json').read_text())['devices'].values():
    imgs.update({x['name']:x for x in d['images']})
instructions={
'step1-upload':('1-1','點選要上傳的 .xlsx 施工報表','點擊紅框開啟檔案選擇視窗，選擇本次 ESP 匯出的施工報表。'),
'step1-result':('1-3','確認解析筆數與欄位','本例解析 4 筆、35 欄；與來源報表核對數量。'),
'step1-result-row':('1-4','確認工項已出現在表格','檢查工項資料列與欄位是否完整，再開始盤點。'),
'step2-pending':('2-1','點「待檢查」集中盤點','選擇需要人工核對的工項，再依 Site、風險等群組檢查。'),
'step2-edit':('2-2','點選 Site 欄位直接修正','逐筆核對紅框欄位；依真實施工位置調整正確 Site。'),
'step3-site-rules':('3-1','點「批次確認Site」','完成 Site 編修後才會啟用，按下進入待核定清單。'),
'step3-site-export':('3-4','匯出 Site 覆寫規則','確認批次修正後，按紅框下載 JSON，下一班可匯入沿用。'),
'step4-site-summary':('4-1','核對上方 Site 統計','核對各 Site 與風險件數，確認與實際工項相符。'),
'step4-permit-menu':('4-2','選擇要核對的申請類別','點紅框下拉選單，選擇申請類別，例如一般作業。'),
'step4-statistics':('4-3','核對下方「共計(項)」','向下找到統計大表，確認最新件數已同步更新。'),
'step4-statistics-level':('4-4','橫向滑動核對 Level 統計','向右滑動至紅框欄位，核對 P1～P4 Level 件數。'),
'step5-export-controls':('5-1','下載完整處理結果','點紅框下載完整 Excel 備份。'),
'step5-filtered-export':('5-2','下載目前篩選結果','僅需目前群組時，點選紅框下載，不影響完整原表。'),
'step5-copy-control':('5-3','複製 ISEP 至消防中斷欄位','按紅框複製工項資料，再貼回公版。'),
'optional-merge':('A-1','有新版報表才點合併','點合併新報表，先核對新增和取消工項。'),
'optional-order':('A-2','選欄位 → 上下移 → 套用','選要調整的欄位，使用上移/下移，最後套用到畫面。'),
'optional-mapping':('A-3','指定來源欄位後套用','原始表頭不符時才調整對應；完成後按套用。'),
'optional-sorts':('A-4','依需要選擇整理工具','只有需要額外排序、分類或復原時才使用。')
}
def annotate(m):
    name=m.group(1); meta=imgs[name]; key=name.removeprefix('mobile-').removesuffix('.png')
    step,short,detail=instructions[key]; w,h=meta['width'],meta['height']; r=meta['rect']; c=meta['clip']
    x,y,ww,hh=map(float,(r['x']-c['x'],r['y']-c['y'],r['width'],r['height']))
    font=17 if name.startswith('mobile-') else 28
    full=f'{step}  {short}'
    bw=min(w-12,max(font*(len(full)-1),font*7)+20); bh=font*1.64
    lx=max(6,min(x,w-bw-6))
    above=y-bh-8
    ly=above if above>=5 else min(h-bh-6,y+hh+8)
    targetx=max(x+2,min(x+ww-2,lx+bw/2))
    targety=y if ly<y else y+hh
    labely=ly+bh if ly<y else ly
    svg=f'<svg class="step-callout" viewBox="0 0 {w} {h}" aria-hidden="true"><path d="M {targetx:.1f} {labely:.1f} L {targetx:.1f} {targety:.1f}" stroke="#c00000" stroke-width="3" fill="none"/><rect x="{lx:.1f}" y="{ly:.1f}" width="{bw:.1f}" height="{bh:.1f}" rx="4" fill="white" stroke="#c00000" stroke-width="2"/><text x="{lx+8:.1f}" y="{ly+font*1.15:.1f}" font-size="{font}" textLength="{bw-16:.1f}" lengthAdjust="spacingAndGlyphs">{html.escape(full)}</text></svg>'
    return f'<div class="annotated-frame" data-step="{step}" data-source="{name}">{m.group(0)}{svg}</div><p class="image-instruction"><strong>{step}｜{html.escape(short)}</strong>：{html.escape(detail)}</p>'
s=path.read_text()
assert 'class="annotated-frame"' not in s
s,n=re.subn(r'<img[^>]+src="assets/([^"\n]+\.png)"[^>]*>',annotate,s)
assert n==35,n
css='''
    /* 逐圖步驟：原始畫面不變，紅色指令和來源紅框同一座標系。 */
    .annotated-frame{position:relative;display:block;width:100%;overflow:hidden}
    .annotated-frame img{max-height:none!important;height:auto!important;width:100%;object-fit:contain;min-width:0!important}
    .step-callout{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
    .step-callout text{fill:#c00000;font-weight:700;font-family:"Noto Sans TC","Microsoft JhengHei","PingFang TC",sans-serif}
    .image-instruction{padding:8px 10px;margin:0 0 8px;color:#424242;border-bottom:1px solid #ddd;font-size:15px}
    .image-instruction strong{color:#a30000}
    .desktop-example,.phone-example{break-inside:avoid}
    @media screen and (max-width:760px){.desktop-example .annotated-frame{min-width:760px}.phone-example{width:100%}}
    @media print{.annotated-frame img{max-height:none!important}.step-callout{print-color-adjust:exact;-webkit-print-color-adjust:exact}.image-instruction{font-size:10pt}}
'''
s=s.replace('  </style>',css+'  </style>',1)
path.write_text(s)
