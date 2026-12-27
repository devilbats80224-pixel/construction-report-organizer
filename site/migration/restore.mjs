export const CONSTRUCTION_KEYS=Object.freeze(['erc_column_mapping_v1','erc_site_overrides_v1','erc_site_overrides','erc_filter_logic_rules_v1','erc_filter_button_order_v1','erc_dept_filter_groups_v1','erc_site_rules_v4','erc_header_height_px','erc_header_height_user','erc_zoom_pct','erc_gap_debug',...Array.from({length:8},(_,i)=>'erc_permit_rules_v'+(i+1))]);
const scalars=new Set(['erc_header_height_px','erc_header_height_user','erc_zoom_pct','erc_gap_debug']);
export function readConstructionBackup(input){
 if(!input||input.schema!=='construction-legacy-settings-v1'||!Array.isArray(input.entries)||input.entries.length<1||input.entries.length>CONSTRUCTION_KEYS.length)throw Error('不是舊版施工設定備份');
 const seen=new Set();let length=0;
 return Object.freeze(input.entries.map(e=>{
  if(!e||Object.keys(e).length!==2||!CONSTRUCTION_KEYS.includes(e.key)||seen.has(e.key)||typeof e.value!=='string')throw Error('備份含未知或重複的設定');
  seen.add(e.key);length+=e.value.length;if(length>8*1024*1024)throw Error('備份太大');
  if(scalars.has(e.key)){if(!/^(?:true|false|[0-9]+(?:[.][0-9]+)?)$/u.test(e.value))throw Error('舊版數值設定格式不符');}
  else{let v;try{v=JSON.parse(e.value);}catch{throw Error('舊版 JSON 設定格式不符');}if(!v||typeof v!=='object')throw Error('舊版設定格式不符');}
  return Object.freeze({key:e.key,value:e.value});
 }));
}
export function previewConstructionRestore(input,storage){
 const entries=readConstructionBackup(input),missing=[],same=[],conflicts=[];
 for(const e of entries){const v=storage.getItem(e.key);if(v===null)missing.push(e);else if(v===e.value)same.push(e);else conflicts.push(e.key);}
 return Object.freeze({entries,missing:Object.freeze(missing),same:Object.freeze(same),conflicts:Object.freeze(conflicts)});
}
export function restoreConstructionBackup(input,storage){
 const plan=previewConstructionRestore(input,storage);
 if(plan.conflicts.length)return {applied:false,conflicts:plan.conflicts.length,added:0,same:plan.same.length};
 const inserted=[];
 try{
  for(const e of plan.entries){const current=storage.getItem(e.key);if(current===e.value)continue;if(current!==null)throw Error('設定已變更');
   storage.setItem(e.key,e.value);inserted.push(e);if(storage.getItem(e.key)!==e.value)throw Error('讀回不符');}
  if(plan.entries.some(e=>storage.getItem(e.key)!==e.value))throw Error('讀回不符');
  return {applied:true,conflicts:0,added:inserted.length,same:plan.entries.length-inserted.length};
 }catch{
  let rollbackHeld=0;
  for(const e of inserted.reverse()){try{if(storage.getItem(e.key)===e.value)storage.removeItem(e.key);else rollbackHeld++;}catch{rollbackHeld++;}}
  return {applied:false,conflicts:0,added:0,same:plan.same.length,rollbackHeld};
 }
}
