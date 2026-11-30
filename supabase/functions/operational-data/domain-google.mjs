/** Fixed-workbook official Sheets adapter. Atomic DATA/extra-tab/audit batches within each workbook. */
import {createRequire} from 'node:module';
import {classifiedSheetsFailure,safeGoogleFailure} from './google.mjs';
import {operationalFingerprint} from './write-engine.mjs';
const require=createRequire(import.meta.url),schemas=require('../../../shared/operational-schemas.js'),sheets=require('../../../shared/sheets-model.js');
const technical=['Record ID','Row Version','Updated At UTC'];
/** Metadata compatibility only; operational dates always retain Asia/Riyadh.
 * IANA tzdb backward explicitly links Antarctica/Syowa to Asia/Riyadh.
 * Never infer acceptance from a current offset, locale or Intl canonicalization.
 */
export function inspectSpreadsheetTimeZone(value){
 const exact=value==='Asia/Riyadh',alias=value==='Antarctica/Syowa';
 let reportedTimeZone=exact||alias?value:null;
 if(!reportedTimeZone&&typeof value==='string'&&value.length<=64&&/^[A-Za-z0-9_+:/.-]+$/.test(value)&&!/\s/.test(value)){
  try{new Intl.DateTimeFormat('en',{timeZone:value});reportedTimeZone=value;}
  catch{if(/^GMT[+-](?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(value))reportedTimeZone=value;}
 }
 return {timezone:exact||alias?'PASS':'REVIEW_REQUIRED',reportedTimeZone,referenceTimeZone:'Asia/Riyadh',timezoneBasis:exact?'CANONICAL_RIYADH':alias?'IANA_RIYADH_LINK':reportedTimeZone?'UNAPPROVED_TIME_ZONE':'MISSING_OR_INVALID_TIME_ZONE'};
}
export function createDomainGoogle({env,auth,fetcher=fetch}){
 const cache=new Map(),waiters=[];let active=0;
 async function bounded(task){if(active>=2){if(waiters.length>=8)throw new Error('READ_BUSY');await new Promise(resolve=>waiters.push(resolve));}else active++;try{return await task();}finally{const next=waiters.shift();if(next)next();else active--;}}
 const spec=module=>module==='drivers'?{secret:'TAXIQAID_DRIVERS_SHEET_ID',tabs:{DATA:sheets.columns('drivers'),CHANGE_LOG:sheets.log},idField:'Iqama'}:module==='fleet'?{secret:'TAXIQAID_FLEET_SHEET_ID',tabs:{DATA:sheets.columns('fleet'),CHANGE_LOG:sheets.log},idField:'Plate'}:Object.hasOwn(schemas,module)?schemas[module]:null;
 function configured(module){const s=spec(module);return Boolean(s&&/^[A-Za-z0-9_-]{20,200}$/.test(env(s.secret)||''));}
 async function call(module,suffix,options){return bounded(()=>request(module,suffix,options));}
 async function request(module,suffix,{method='GET',body,max=8*1024*1024}={}){
  const allowlist=(env('TAXIQAID_OPERATIONAL_READ_DOMAINS')||'').trim();if(!['drivers','fleet'].includes(module)&&allowlist&&!allowlist.split(',').map(s=>s.trim()).includes(module))throw new Error('SOURCE_NOT_CONNECTED');
  const s=spec(module),id=s&&env(s.secret);if(!s||!id||!/^[A-Za-z0-9_-]{20,200}$/.test(id))throw new Error('SOURCE_NOT_CONFIGURED');
  let response;try{response=await fetcher('https://sheets.googleapis.com/v4/spreadsheets/'+id+suffix,{method,headers:{Authorization:'Bearer '+await auth.accessToken(),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(15000)});}catch(error){if(safeGoogleFailure(error)){if(method==='POST')error.notApplied=true;throw error;}throw classifiedSheetsFailure(0);}
  if(!response.ok){let data;const stream=response.body?.getReader();if(stream){let size=0;const chunks=[];try{for(;;){const part=await stream.read();if(part.done)break;size+=part.value.length;if(size>16384)break;chunks.push(part.value);}if(size<=16384){const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}data=JSON.parse(new TextDecoder().decode(bytes));}}catch{}finally{await stream.cancel().catch(()=>{});stream.releaseLock();}}const error=classifiedSheetsFailure(response.status,data);error.notApplied=method==='POST'&&[400,401,403,404,429].includes(response.status);throw error;}
  const reader=response.body?.getReader();if(!reader)throw new Error('GOOGLE_INVALID_RESPONSE');const chunks=[];let size=0;
  try{for(;;){const p=await reader.read();if(p.done)break;size+=p.value.length;if(size>max)throw new Error('SOURCE_TOO_LARGE');chunks.push(p.value);}const data=new Uint8Array(size);let offset=0;for(const c of chunks){data.set(c,offset);offset+=c.length;}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data));}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 }
 const range=(tab,cells)=>'/values/'+encodeURIComponent("'"+tab+"'!"+cells)+'?valueRenderOption=FORMATTED_VALUE&majorDimension=ROWS';
 function normalize(values,headers){if(!Array.isArray(values)||JSON.stringify(values[0])!==JSON.stringify(headers))throw new Error('SHEET_HEADERS_MISMATCH');const out=values.map(row=>{if(!Array.isArray(row)||row.length>headers.length||row.some(v=>v!=null&&typeof v!=='string'))throw new Error('SHEET_CELL_FORMAT');return headers.map((_,i)=>row[i]??'');});while(out.length>1&&out.at(-1).every(v=>v===''))out.pop();return out;}
 async function load(module,tab='DATA'){
  const headers=spec(module)?.tabs[tab];if(!headers||tab==='CHANGE_LOG')throw new Error('TAB_DENIED');
  const result=await call(module,range(tab,'A:AZ')),raw=normalize(result.values||[],headers),rows=[],ids=new Set(),naturals=new Set();
  for(let i=1;i<raw.length;i++){if(raw[i].every(v=>v===''))continue;const all=Object.fromEntries(headers.map((h,j)=>[h,raw[i][j]])),id=all['Record ID']||null,version=all['Row Version']||'';
   if(technical.every(h=>headers.includes(h))&&Boolean(id)!==Boolean(version))throw new Error('SHEET_IDENTITY_CONFLICT');
   if(id&&(ids.has(id)||!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(id))||version&&!/^[1-9][0-9]{0,8}$/.test(version))throw new Error('SHEET_IDENTITY_CONFLICT');if(id)ids.add(id);
   const key=tab==='DATA'?all[spec(module).idField]:tab==='REQUESTS'?all.ID:tab==='EXPENSES'?all['Expense Reference']:tab==='ANSWERS'?all['Check ID']+':'+all['Question Code']:tab==='SIGNOFFS'?all['Session Reference']+':'+all['Driver Iqama']:tab==='DRIVER_SCORE'?all['Driver Iqama']:tab==='FINANCIAL_APPROVAL'?all['NCR ID']:all['Labor Breach'];const natural=module==='fleet'&&tab==='DATA'?sheets.plate(key):String(key||'').trim();if(!natural||naturals.has(natural))throw new Error('SHEET_IDENTITY_CONFLICT');naturals.add(natural);
   rows.push({id,version:version?Number(version):0,rowIndex:i,updatedAt:all['Updated At UTC']||null,values:Object.fromEntries(headers.filter(h=>!technical.includes(h)).map(h=>[h,all[h]]))});
  }
  if(rows.length>10000)throw new Error('SOURCE_TOO_LARGE');return {module,tab,headers,raw,rows,workbookHash:await operationalFingerprint(module+':'+env(spec(module).secret)),hash:await operationalFingerprint(raw)};
 }
 async function loadRead(module,tab,revision,continuation){const key=module+':'+tab+':'+revision,cached=cache.get(key);if(continuation&&cached&&Date.now()-cached.at<30000)return structuredClone(cached.value);const value=await load(module,tab);cache.delete(key);cache.set(key,{at:Date.now(),value:structuredClone(value)});while(cache.size>4)cache.delete(cache.keys().next().value);return value;}
 async function logIndex(module){const h=await call(module,range('CHANGE_LOG','1:1'),{max:32768});if(JSON.stringify(h.values?.[0])!==JSON.stringify(sheets.log))throw new Error('SHEET_LOG_HEADERS_MISMATCH');const data=await call(module,range('CHANGE_LOG','A2:A100002'));const rows=data.values||[];if(rows.length>100000)throw new Error('AUDIT_LIMIT_REACHED');return rows.map(r=>String(r[0]??''));}
 const cell=value=>({userEnteredValue:{stringValue:String(value??'')}});
 async function buildStep(module,mutations,{operation,actor,instant}){
  const snapshots=new Map(),tabs=[],events=[],positions=new Map(),records=[];
  for(const mutation of mutations){const tab=mutation.tab||'DATA';let source=snapshots.get(tab);if(!source){source=await load(module,tab);snapshots.set(tab,source);positions.set(tab,source.raw.length);tabs.push({tab,beforeHash:source.hash,after:source.raw.map(r=>[...r])});}
   const target=tabs.find(t=>t.tab===tab),before=mutation.before||null,id=mutation.recordId||before?.id||crypto.randomUUID();
   if(!technical.every(h=>source.headers.includes(h)))throw new Error('TAB_READONLY');
   if(before&&(!before.id||before.version<1)&&mutation.bootstrap!==true)throw new Error('MANUAL_RECONCILIATION_REQUIRED');
   if(before){const found=source.rows.find(r=>r.rowIndex===before.rowIndex&&r.id===before.id&&r.version===before.version);if(!found||await operationalFingerprint(found.values)!==await operationalFingerprint(before.values))throw new Error('VERSION_CONFLICT');}
   const index=before?before.rowIndex:positions.get(tab);if(!before)positions.set(tab,index+1);
   const values=mutation.kind==='delete'?Object.fromEntries(source.headers.map(h=>[h,''])):{...before?.values,...mutation.values,'Record ID':id,'Row Version':String((before?.version||0)+1),'Updated At UTC':instant};
   if(Object.keys(values).some(k=>!source.headers.includes(k)))throw new Error('UNAPPROVED_FIELD');
   target.after[index]=source.headers.map(h=>String(values[h]??''));records.push({tab,id,kind:mutation.kind,before:before?.values||null,after:mutation.kind==='delete'?null:Object.fromEntries(source.headers.filter(h=>!technical.includes(h)).map(h=>[h,String(values[h]??'')]))});
   const auditBefore=Object.hasOwn(mutation,'auditBefore')?mutation.auditBefore:before?.values;const fields=Object.keys(mutation.values||auditBefore||{}).filter(k=>String(auditBefore?.[k]??'')!==String(mutation.values?.[k]??'')).sort();
   const event=await operationalFingerprint(operation+':'+module+':'+tab+':'+id);
   if(events.some(e=>e.id===event))throw new Error('DUPLICATE_RECORD_MUTATION');
   const redact=object=>JSON.stringify(Object.fromEntries(fields.map(k=>[k,['NCR Category','NCR Severity','NCR Score'].includes(k)?object?.[k]??'':'[REDACTED]'])));
   events.push({id:event,row:[event,instant,actor.uid,actor.username,'TaxiQaid:'+tab,mutation.kind.toUpperCase(),id,JSON.stringify(fields),redact(auditBefore),redact(mutation.values),operation,'APPLIED']});
  }
  for(const t of tabs){while(t.after.length>1&&t.after.at(-1).every(v=>v===''))t.after.pop();t.afterHash=await operationalFingerprint(t.after);const source=snapshots.get(t.tab);t.edits=[];for(let i=1;i<Math.max(source.raw.length,t.after.length);i++){const before=source.raw[i]||source.headers.map(()=>''),after=t.after[i]||source.headers.map(()=>'');if(JSON.stringify(before)!==JSON.stringify(after))t.edits.push({rowIndex:i,values:after});}delete t.after;}
  return {module,operation,workbookHash:await operationalFingerprint(module+':'+env(spec(module).secret)),tabs,events,records};
 }
 async function assertTimeZone(module){
  const meta=await call(module,'?fields=spreadsheetId,properties(timeZone)',{max:16384});
  if(meta.spreadsheetId!==env(spec(module).secret))throw new Error('WORKBOOK_IDENTITY_MISMATCH');
  const result=inspectSpreadsheetTimeZone(meta.properties?.timeZone);
  if(result.timezone!=='PASS')throw new Error('SOURCE_TIMEZONE_REVIEW_REQUIRED');
  return result;
 }
 async function applyStep(step){
  // This check precedes every provider mutation; a failed check sent no write.
  try{await assertTimeZone(step.module);}catch(error){error.notApplied=true;throw error;}
  if(step.workbookHash!==await operationalFingerprint(step.module+':'+env(spec(step.module).secret)))throw new Error('WORKBOOK_IDENTITY_MISMATCH');
  for(const key of cache.keys())if(key.startsWith(step.module+':'))cache.delete(key);
  const beforeTabs=new Map();for(const t of step.tabs){const before=await load(step.module,t.tab);if(before.hash!==t.beforeHash)throw new Error('SOURCE_CHANGED');beforeTabs.set(t.tab,before);}
  const ids=await logIndex(step.module);if(step.events.some(e=>ids.includes(e.id)))throw new Error('OPERATION_ALREADY_SENT');
  const meta=await call(step.module,'?fields=sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)))',{max:65536}),properties=meta.sheets?.map(s=>s.properties)||[],requests=[];
  const size=(property,lastRow,width)=>{if(!property||!Number.isSafeInteger(property.sheetId)||!Number.isSafeInteger(property.gridProperties?.rowCount))throw new Error('SHEET_TABS_MISSING');if(lastRow>=property.gridProperties.rowCount)requests.push({appendDimension:{sheetId:property.sheetId,dimension:'ROWS',length:lastRow-property.gridProperties.rowCount+1}});if(width>property.gridProperties.columnCount)throw new Error('SHEET_HEADERS_MISMATCH');};
  for(const t of step.tabs){const p=properties.find(p=>p.title===t.tab);size(p,Math.max(1,...t.edits.map(e=>e.rowIndex)),spec(step.module).tabs[t.tab].length);for(const edit of t.edits)for(let column=0;column<edit.values.length;column++){if(edit.values[column]===(beforeTabs.get(t.tab).raw[edit.rowIndex]?.[column]??''))continue;requests.push({updateCells:{start:{sheetId:p.sheetId,rowIndex:edit.rowIndex,columnIndex:column},rows:[{values:[cell(edit.values[column])]}],fields:'userEnteredValue'}});}}
  const log=properties.find(p=>p.title==='CHANGE_LOG');size(log,ids.length+step.events.length,sheets.log.length);
  if(step.events.length)requests.push({updateCells:{start:{sheetId:log.sheetId,rowIndex:ids.length+1,columnIndex:0},rows:step.events.map(e=>({values:e.row.map(cell)})),fields:'userEnteredValue'}});
  if(requests.length>1000||JSON.stringify(requests).length>1048576)throw new Error('WRITE_BATCH_LIMIT');
  if(!requests.length)return;
  await call(step.module,':batchUpdate',{method:'POST',body:{requests,includeSpreadsheetInResponse:false},max:65536});
 }
 async function verifyStep(step){
  await assertTimeZone(step.module);
  if(step.workbookHash!==await operationalFingerprint(step.module+':'+env(spec(step.module).secret)))return false;
  for(const t of step.tabs)if((await load(step.module,t.tab)).hash!==t.afterHash)return false;
  const ids=await logIndex(step.module);
  if(!step.events.length)return true;
  const first=ids.indexOf(step.events[0].id),block=first<0?null:await call(step.module,range('CHANGE_LOG','A'+(first+2)+':L'+(first+1+step.events.length)));
  for(const [eventIndex,event]of step.events.entries()){const indices=ids.map((id,i)=>id===event.id?i:-1).filter(i=>i>=0);if(indices.length!==1)return false;if(indices[0]!==first+eventIndex||JSON.stringify(block.values?.[eventIndex])!==JSON.stringify(event.row))return false;}
  return true;
 }
 async function history(module,id){if(typeof id!=='string'||id.length>128)throw new Error('INVALID_REQUEST');const value=await call(module,range('CHANGE_LOG','A:L')),raw=normalize(value.values||[],sheets.log),events=[];for(const row of raw.slice(1)){if(row[6]!==id)continue;if(events.length>=1000)throw new Error('AUDIT_LIMIT_REACHED');events.push({at:row[1],actor:/^[A-Za-z0-9_-]{1,64}$/.test(row[3])?row[3]:'Unavailable',action:row[5],fields:row[7]});}return events;}
 async function inspect(module){const meta=await call(module,'?fields=spreadsheetId,properties(timeZone),sheets(properties(title))',{max:65536});if(meta.spreadsheetId!==env(spec(module).secret))throw new Error('WORKBOOK_IDENTITY_MISMATCH');for(const tab of Object.keys(spec(module).tabs)){if(tab==='CHANGE_LOG'){const value=await call(module,range(tab,'1:1'),{max:32768});if(JSON.stringify(value.values?.[0])!==JSON.stringify(sheets.log))throw new Error('SHEET_LOG_HEADERS_MISMATCH');}else await load(module,tab);}return {identity:'PASS',headers:'PASS',...inspectSpreadsheetTimeZone(meta.properties?.timeZone),writePermission:'NOT_VERIFIED'};}
 async function verifyAll(plan){for(const step of plan.steps)if(!await verifyStep(step))return false;return true;}
 return Object.freeze({spec,configured,load,loadRead,inspect,assertTimeZone,history,buildStep,applyStep,verifyStep,verifyAll});
}
