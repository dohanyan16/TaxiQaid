/** Master-controlled, resumable import windows. Application locks do NOT lock independent Google editors. */
import {operationalFingerprint} from './write-engine.mjs';
const technical=['Record ID','Row Version','Updated At UTC'];
const permanent={accidents:['Accident ID','ACD-',5],breakdowns:['Breakdown ID','BDW-',5],maintenance:['Maintenance ID','MTN-',6],ncr:['NCR ID','NCT-',5]};
const immutable={drivers:['Iqama'],fleet:['Plate'],accidents:['Accident ID'],breakdowns:['Breakdown ID'],maintenance:['Maintenance ID','Source ID'],fuel:['ID'],tripcheck:['Check ID'],ncr:['NCR ID','Iqama','NCR Date'],penalties:['Penalty ID'],'driver-appeals':['Appeal ID'],training:['Session Reference'],'driver-deductions':['ID']};
export function createManualImporter({receipts,google,now=Date.now,initializationOnly=false}){
 async function snapshot(module){await google.assertTimeZone(module);const spec=google.spec(module);if(!spec)throw new Error('INVALID_SCOPE');const result={};for(const tab of Object.keys(spec.tabs)){if(tab==='CHANGE_LOG')continue;const value=await google.load(module,tab);result[tab]=value;}return result;}
 function publicStatus(state){return {status:state.status,scope:state.scope,pendingSource:state.pendingSource||null,confirmedSources:state.confirmedSources||0};}
 async function execute(input,ctx){
  if(ctx.verified!==true||ctx.accountType!=='Management'||ctx.role!=='super_admin')throw new Error('PERMISSION_DENIED');
  const payload={actor:ctx.uid,operation:input.operation,module:input.module,scope:input.changes?.scope};
  if(!/^[0-9a-f-]{36}$/.test(input.operation||''))throw new Error('INVALID_REQUEST');
  if(input.action==='manual-begin'){
   if(!Array.isArray(payload.scope)||!payload.scope.length||payload.scope.some(module=>!google.spec(module)))throw new Error('INVALID_SCOPE');
   for(const module of payload.scope)await google.assertTimeZone(module);
  }
  let state=await receipts.dispatch(input.action==='manual-begin'?'manual-begin':'manual-status',payload);
  if(input.action==='manual-begin'||input.action==='manual-status')return publicStatus(state);
  if(!['manual-capture','manual-open','manual-prepare','manual-commit','manual-finish','manual-cancel'].includes(input.action))throw new Error('ACTION_DENIED');
  if(input.action==='manual-capture'){
   const source=await snapshot(input.module);state=await receipts.dispatch('manual-capture',{...payload,snapshot:source});
  }else if(input.action==='manual-open')state=await receipts.dispatch('manual-open',payload);
  else if(input.action==='manual-prepare'){
   if(!state.scope.includes(input.module)||!state.snapshots[input.module])throw new Error('INVALID_SCOPE');
   const old=state.snapshots[input.module],current=await snapshot(input.module),mutations=[],instant=new Date(now()).toISOString(),highWater={};
   for(const [tab,source]of Object.entries(current)){
    if(!source.headers.includes('Record ID')){if(source.hash!==old[tab].hash)throw new Error('POLICY_TAB_CHANGED');continue;}
    const before=old[tab],seen=new Set();
    for(const row of source.rows){
     const previous=row.id?before.rows.find(r=>r.id===row.id):before.rows.find(r=>!r.id&&r.rowIndex===row.rowIndex);
     if(row.id&&!previous)throw new Error('MANUAL_TECHNICAL_ID_FORBIDDEN');
     if(previous&&(row.id!==previous.id||row.version!==previous.version||row.updatedAt!==previous.updatedAt))throw new Error('MANUAL_TECHNICAL_CHANGE');
     if(previous)seen.add(previous.rowIndex);
     const changed=!previous||await operationalFingerprint(row.values)!==await operationalFingerprint(previous.values);
     if(initializationOnly&&changed)throw new Error('USE_AUTHORIZED_MODULE_WORKFLOW');
     if(changed&&['user-directory','driver-profile-requests','driver-reset-requests'].includes(input.module))throw new Error('ADMIN_MIRROR_IMPORT_FORBIDDEN');
     if(changed&&previous&&(immutable[input.module]||[]).some(k=>row.values[k]!==previous.values[k]))throw new Error('IMMUTABLE_SOURCE_ID');
     // Cross-module changes must use the application workflow. Manual import of those fields
     // cannot silently bypass expenses, source requests, signatures or financial approvals.
     if(changed&&Object.hasOwn({fuel:1,tripcheck:1,ncr:1,maintenance:1,accidents:1,breakdowns:1,training:1,'driver-deductions':1},input.module))throw new Error('USE_AUTHORIZED_MODULE_WORKFLOW');
     if(changed&&previous&&input.module==='drivers'&&['Car Plate','Full Name','Iqama','Status','Arrangement'].some(k=>row.values[k]!==previous.values[k]))throw new Error('USE_AUTHORIZED_MODULE_WORKFLOW');
     if(changed&&previous&&input.module==='fleet'&&['Plate','Assigned Driver','Availability','Total Km','Accidents','Last Maintenance','Last Oil Change'].some(k=>row.values[k]!==previous.values[k]))throw new Error('USE_AUTHORITATIVE_MODULE');
     if(!row.id||changed)mutations.push({tab,before:row,auditBefore:previous?.values||null,values:row.values,recordId:row.id||crypto.randomUUID(),kind:'manual-import',bootstrap:!row.id});
    }
    if(before.rows.some(r=>!seen.has(r.rowIndex)))throw new Error('MANUAL_DELETE_FORBIDDEN');
    if(tab==='DATA'&&input.module==='customer-care'){for(const r of [...before.rows,...source.rows]){const match=r.values.ID.match(/^CS-([0-9]{8})-([0-9]{4})$/);if(!match)throw new Error('INVALID_PERMANENT_ID');const key='customer-care:'+match[1];highWater[key]=Math.max(highWater[key]||0,Number(match[2]));}}
    if(tab==='DATA'&&permanent[input.module]){const [field,prefix,width]=permanent[input.module],numbers=[...before.rows,...source.rows].map(r=>{const id=r.values[field];if(!new RegExp('^'+prefix+'[0-9]{'+width+',}$').test(id))throw new Error('INVALID_PERMANENT_ID');return Number(id.slice(prefix.length));});highWater[input.module]=Math.max(0,...numbers);}
   }
   const step=mutations.length?await google.buildStep(input.module,mutations,{operation:input.operation,actor:{uid:ctx.uid,username:ctx.username},instant}):{module:input.module,operation:input.operation,workbookHash:current.DATA.workbookHash,tabs:[],events:[],records:[]};
   for(const [tab,value]of Object.entries(current))if(!step.tabs.some(t=>t.tab===tab))step.tabs.push({tab,beforeHash:value.hash,afterHash:value.hash,edits:[]});
   state=await receipts.dispatch('manual-prepare',{...payload,plan:{...step,highWater}});
  }else if(input.action==='manual-commit'){
   await google.assertTimeZone(input.module);
   if(input.changes?.editorsStopped!==true)throw new Error('EDITORS_MUST_STOP');const step=state.plans[input.module];if(!step)throw new Error('IMPORT_NOT_PREPARED');
   if(step.confirmed)return publicStatus(state);
   if(state.pendingSource){if(state.pendingSource!==input.module||!await google.verifyStep(step))throw new Error('RECOVERY_REQUIRED');}
   else{await receipts.dispatch('manual-before',{...payload,editorsStopped:true});await google.applyStep(step);if(!await google.verifyStep(step))throw new Error('RECOVERY_REQUIRED');}
   state=await receipts.dispatch('manual-confirm',payload);
  }else if(input.action==='manual-finish'){
   for(const module of state.scope)if(!state.plans[module]?.confirmed||!await google.verifyStep(state.plans[module]))throw new Error('SOURCE_CHANGED');
   state=await receipts.dispatch('manual-finish',payload);
  }else if(input.action==='manual-cancel'){
   for(const [module,tabs]of Object.entries(state.snapshots)){const fresh=await snapshot(module);for(const [tab,prior]of Object.entries(tabs))if(fresh[tab].hash!==prior.hash)throw new Error('MANUAL_CANCELLATION_UNSAFE');}
   state=await receipts.dispatch('manual-cancel',{...payload,unchanged:true});
  }
  return publicStatus(state);
 }
 return Object.freeze({execute});
}
