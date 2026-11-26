/** Permission-bound operational transport. No Google credentials or operational browser persistence. */
const TaxiQaidSources=(()=>{
 const pending=Object.freeze({connected:false,records:Object.freeze([]),actions:Object.freeze([]),message:'Database integration pending — no operational source is connected.'});
 const endpoint='https://mqkflwsvnzcaylxtvsje.supabase.co/functions/v1/operational-data',inflight=new Map(),protocols=new Map();let generation=0;
 const abort=()=>new DOMException('Cancelled','AbortError');
 function allowed(module,action,tab='DATA',purpose){
  const c=TaxiQaidAccess.getContext(),domain=typeof TaxiQaidOperationalSchemas==='undefined'?null:TaxiQaidOperationalSchemas[module];
  if(window.TAXIQAID_DEDICATED_AUTH?.enabled!==true||c?.accountType!=='Management')return false;
  if(['driver-profile-requests','user-directory','driver-reset-requests'].includes(module)&&c.role!=='super_admin'&&!(module==='user-directory'&&action==='references'&&purpose==='customer-care'&&TaxiQaidAccess.can('customer-care.assign')))return false;
  const model=typeof TaxiQaidOperationalActions!=='undefined'?TaxiQaidOperationalActions:null;
  if(action==='references'&&module==='user-directory'&&purpose==='customer-care')return TaxiQaidAccess.can('customer-care.assign');
  if(action==='references'){const defs=model?.definitions[purpose];return ['drivers','fleet'].includes(module)&&Boolean(defs&&Object.entries(defs).some(([a,keys])=>!['export','delete','synchronize','review-financial','refresh-calculations'].includes(a)&&keys.every(k=>TaxiQaidAccess.can(k))));}
  if(action==='read')return TaxiQaidAccess.can(model?.tabs[module]?.[tab]||domain?.viewCapability||module+'.view');
  if(action==='export')return TaxiQaidAccess.can(module==='maintenance'&&tab==='REQUESTS'?'maintenance.requests.export':module==='ncr'&&tab==='DRIVER_SCORE'?'ncr.scores.export':module+'.export');
  if(action==='lookup')return module==='fleet'&&TaxiQaidAccess.can('drivers.edit');
  if(action==='update')return module==='drivers'&&TaxiQaidAccess.can('drivers.edit');
  const required=model?.definitions[module]?.[action];return Boolean(required?.length&&required.every(k=>TaxiQaidAccess.can(k)));
 }
 async function transport(body,{signal,mutation=false,check=()=>{}}={}){
  check();const {data,error}=await supabaseClient.auth.getSession();check();if(error||!data?.session?.access_token)throw new Error('Sign in again.');
  let reply;try{reply=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,apikey:window.TAXIQAID_DEDICATED_AUTH.publicKey,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'error',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(60000)]):AbortSignal.timeout(60000)});}catch{check();throw new Error(mutation?'Save outcome uncertain. Keep this form open and use Reconcile to check the same operation. Do not create another submission.':'Operational source unavailable. Retry Refresh.');}
  const result=await reply.json().catch(()=>null);check();
  if(!reply.ok){const code=/^[A-Z_]{1,80}$/.test(result?.error||'')?result.error:'OPERATIONAL_UNAVAILABLE',messages={RECOVERY_REQUIRED:'Save outcome uncertain. Keep this form open and use Reconcile. An administrator must inspect an unresolved change before any new submission.',VERSION_CONFLICT:'This record changed elsewhere. Refresh before editing.',SOURCE_CHANGED_RESTART:'The source changed during pagination. Refresh to restart.',NO_CHANGES:'No changes to save.',WRITE_COORDINATOR_NOT_READY:'Saving is unavailable until the secure write coordinator is active.',WRITE_COORDINATOR_UNAVAILABLE:'Saving is unavailable until the secure write coordinator is active.',SOURCE_RECONCILIATION_REQUIRED:'The source requires a controlled manual reconciliation before saving.',MANUAL_IMPORT_IN_PROGRESS:'A controlled manual import is in progress. Application writes are temporarily blocked.'};const error=new Error(messages[code]||(reply.status===403?'Operational access denied.':reply.status===429?'Source quota reached. Wait before refreshing.':(result?.rejected===true?'No changes were saved. ':'Operational request rejected: ')+code.toLowerCase().replaceAll('_',' ')+'.'));error.code=code;error.notSaved=result?.rejected===true;throw error;}
  if(result?.source!=='authorized-backend')throw new Error('Invalid operational response.');return result;
 }
 async function read(module,{signal,action='read',tab='DATA',purpose}={}){
  if(!['drivers','fleet'].includes(module)&&!(typeof TaxiQaidOperationalSchemas!=='undefined'&&Object.hasOwn(TaxiQaidOperationalSchemas,module)))return pending;
  if(window.TAXIQAID_DEDICATED_AUTH?.enabled!==true)return pending;if(!allowed(module,action,tab,purpose))throw new Error('Access denied.');
  const uid=TaxiQaidAccess.getUid(),key=[uid,module,tab,action,purpose||''].join(':'),epoch=generation,existing=inflight.get(key);if(existing&&!existing.controller.signal.aborted)return existing.task;
  const controller=new AbortController(),cancel=()=>controller.abort();if(signal?.aborted)throw abort();signal?.addEventListener('abort',cancel,{once:true});
  const valid=()=>{if(controller.signal.aborted||epoch!==generation||uid!==TaxiQaidAccess.getUid()||!allowed(module,action,tab,purpose))throw abort();};
  const task=(async()=>{let cursor=null,records=[],headers=null,enabledActions=[];const seen=new Set();for(let page=0;page<100;page++){
   const result=await transport({module,action,cursor,limit:100,...(purpose?{purpose}:{}),...(tab==='DATA'?{}:{tab})},{signal:controller.signal,check:valid});
   if(typeof result.readOnly!=='boolean'||typeof result.writesEnabled!=='boolean'||result.readOnly===result.writesEnabled||!Array.isArray(result.records)||result.records.length>100||!Array.isArray(result.headers)||result.nextCursor!==null&&(typeof result.nextCursor!=='string'||result.nextCursor.length>2048)||!Number.isSafeInteger(result.total)||result.total<0)throw new Error('Invalid operational response.');
   if(result.protocol===3)protocols.set(module,3);headers=result.headers;enabledActions=Array.isArray(result.actions)?result.actions.filter(a=>allowed(module,a)):[];
   for(const row of result.records){if(typeof row.id!=='string'||seen.has(row.id)||!row.values||typeof row.values!=='object'||Array.isArray(row.values))throw new Error('Invalid operational record.');seen.add(row.id);records.push(row);}cursor=result.nextCursor;
   if(cursor===null){if(records.length!==result.total)throw new Error('Incomplete operational response.');return {connected:true,readOnly:result.readOnly,writesEnabled:result.writesEnabled,actions:enabledActions,protocol:result.protocol||2,headers,records,total:records.length,message:records.length+' authorized records loaded.'};}
  }throw new Error('Source exceeds the reviewed pagination limit. No partial result is confirmed.');})().finally(()=>{signal?.removeEventListener('abort',cancel);if(inflight.get(key)?.task===task)inflight.delete(key);});inflight.set(key,{task,controller});return task;
 }
 async function history(module,recordId){const epoch=generation,uid=TaxiQaidAccess.getUid(),valid=()=>{if(epoch!==generation||uid!==TaxiQaidAccess.getUid()||!allowed(module,'read'))throw abort();};const result=await transport({module,action:'history',recordId},{check:valid});if(!Array.isArray(result.events)||result.events.length>1000)throw new Error('Invalid audit response.');return result.events;}
 async function mutate(module,command,{recordId=null,expectedVersion=0,changes={},operation}={}){
  const epoch=generation,uid=TaxiQaidAccess.getUid(),valid=()=>{if(epoch!==generation||uid!==TaxiQaidAccess.getUid()||!allowed(module,command))throw abort();};valid();
  if(!operation||!Number.isSafeInteger(expectedVersion)||expectedVersion<0)throw new Error('Invalid change request.');
  const result=await transport({module,action:'mutate',command,operation,recordId,expectedVersion,changes},{mutation:true,check:valid});
  if(result.saved!==true||typeof result.recordId!=='string'||!Number.isSafeInteger(result.version)||result.version<1)throw new Error('Save confirmation invalid. Reconcile before retrying.');return result;
 }
 async function updateDriver(input){
  if(protocols.get('drivers')===3)return mutate('drivers','edit',input);
  const epoch=generation,uid=TaxiQaidAccess.getUid(),valid=()=>{if(epoch!==generation||uid!==TaxiQaidAccess.getUid()||!allowed('drivers','update'))throw abort();};
  const result=await transport({module:'drivers',action:'update',...input},{mutation:true,check:valid});if(result.saved!==true||typeof result.recordId!=='string'||!Number.isSafeInteger(result.version))throw new Error('Save confirmation invalid. Reconcile before retrying.');return result;
 }
 async function manual(action,{module='drivers',operation,changes={}}={}){
  const epoch=generation,uid=TaxiQaidAccess.getUid(),valid=()=>{if(epoch!==generation||uid!==TaxiQaidAccess.getUid()||TaxiQaidAccess.getContext()?.role!=='super_admin'||!TaxiQaidAccess.can('user-management.edit-user'))throw abort();};valid();return transport({module,action,operation,...(action==='recovery-list'?{}:{changes})},{mutation:true,check:valid});
 }
 async function exportExcel(module,button,{tab='DATA',filter=()=>true}={}){
  if(!allowed(module,'export',tab))throw new Error('Export access denied.');button.disabled=true;
  try{const epoch=generation,uid=TaxiQaidAccess.getUid(),result=await read(module,{action:'export',tab});if(!allowed(module,'export',tab)||epoch!==generation||uid!==TaxiQaidAccess.getUid())throw abort();await TaxiQaidModules.resource('assets/vendor/roster/xlsx.full.min.js');if(!allowed(module,'export',tab)||epoch!==generation||uid!==TaxiQaidAccess.getUid())throw abort();const values=[result.headers,...result.records.filter(filter).map(r=>result.headers.map(h=>TaxiQaidSheetsModel.excelCell(h,r.values[h])))],sheet=XLSX.utils.aoa_to_sheet(values),book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,sheet,tab);XLSX.writeFile(book,module==='drivers'?'Drivers_Management.xlsx':module==='fleet'?'Fleet_Management.xlsx':module+'_'+tab+'.xlsx');}finally{button.disabled=false;}
 }
 TaxiQaidAccess.subscribe(()=>{generation++;for(const e of inflight.values())e.controller.abort();inflight.clear();protocols.clear();});return Object.freeze({read,history,references:(module,purpose,signal)=>read(module,{action:'references',purpose,signal}),allowed,exportExcel,updateDriver,mutate,manual});
})();
