/** Only approved Drivers/Fleet reads are connected. No legacy transport, writes or persistent cache. */
const TaxiQaidSources=(()=>{
 const pending=Object.freeze({connected:false,records:Object.freeze([]),message:'Database integration pending — no operational source is connected.'});
 const inflight=new Map();let generation=0,driverProtocol=2;
 const abort=()=>new DOMException('Cancelled','AbortError');
 function allowed(module,action){
  const c=TaxiQaidAccess.getContext(),domain=typeof TaxiQaidOperationalSchemas==='undefined'?null:TaxiQaidOperationalSchemas[module];
  if(window.TAXIQAID_DEDICATED_AUTH?.enabled!==true||c?.accountType!=='Management')return false;
  if(domain){
    if(['driver-profile-requests','user-directory','driver-reset-requests'].includes(module)&&c.role!=='super_admin')return false;
    return action==='read'?TaxiQaidAccess.can(domain.viewCapability):action==='export'?TaxiQaidAccess.can(module+'.export'):false;
  }
  if(!['drivers','fleet'].includes(module))return false;
  return TaxiQaidAccess.can(action==='lookup'||action==='update'?'drivers.edit':module+'.'+(action==='export'?'export':'view'));
 }
 async function read(module,{signal,action='read'}={}){if(!['drivers','fleet'].includes(module)&&!(typeof TaxiQaidOperationalSchemas!=='undefined'&&Object.hasOwn(TaxiQaidOperationalSchemas,module)))return pending;if(window.TAXIQAID_DEDICATED_AUTH?.enabled!==true)return pending;if(!allowed(module,action)||action==='lookup'&&module!=='fleet')throw new Error('Access denied.');if(signal?.aborted)throw abort();const uid=TaxiQaidAccess.getUid(),key=[uid,module,action].join(':'),epoch=generation,existing=inflight.get(key);if(existing&&!existing.controller.signal.aborted)return existing.task;
 const controller=new AbortController();const cancel=()=>controller.abort();signal?.addEventListener('abort',cancel,{once:true});const valid=()=>{if(controller.signal.aborted||epoch!==generation||uid!==TaxiQaidAccess.getUid()||!allowed(module,action))throw abort();};
 const task=(async()=>{let cursor=null,records=[],headers=null;const seen=new Set();for(let page=0;page<100;page++){valid();const {data,error}=await supabaseClient.auth.getSession();if(error||!data?.session?.access_token)throw new Error('Sign in again.');valid();let reply;try{reply=await fetch('https://mqkflwsvnzcaylxtvsje.supabase.co/functions/v1/operational-data',{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,apikey:window.TAXIQAID_DEDICATED_AUTH.publicKey,'Content-Type':'application/json'},body:JSON.stringify({module,action,cursor,limit:100}),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(25000)])});}catch{valid();throw new Error('Operational source unavailable. Retry Refresh.');}valid();if(!reply.ok){await reply.body?.cancel();throw new Error(reply.status===403?'Operational access denied.':reply.status===409?'The source changed during pagination. Refresh to restart.':reply.status===429?'Source quota reached. Wait before refreshing.':'Operational source unavailable or its headers are invalid.');}const result=await reply.json();valid();if(result?.source!=='authorized-backend'||typeof result.readOnly!=='boolean'||typeof result.writesEnabled!=='boolean'||result.readOnly===result.writesEnabled||result.writesEnabled&&(module!=='drivers'||action!=='read')||!Array.isArray(result.records)||result.records.length>100||!Array.isArray(result.headers)||result.nextCursor!==null&&(typeof result.nextCursor!=='string'||result.nextCursor.length>2048)||!Number.isSafeInteger(result.total)||result.total<0)throw new Error('Invalid operational response.');if(module==='drivers'&&action==='read')driverProtocol=result.protocol===3?3:2;headers=result.headers;for(const row of result.records){if(typeof row.id!=='string'||seen.has(row.id)||!row.values||typeof row.values!=='object'||Array.isArray(row.values))throw new Error('Invalid operational record.');seen.add(row.id);records.push(row);}cursor=result.nextCursor;if(cursor===null){if(records.length!==result.total)throw new Error('Incomplete operational response.');return {connected:true,readOnly:result.readOnly,writesEnabled:result.writesEnabled,headers,records,total:records.length,message:records.length+' authorized records loaded.'};}}throw new Error('Source exceeds the reviewed pagination limit. No partial result is confirmed.');})().finally(()=>{signal?.removeEventListener('abort',cancel);if(inflight.get(key)?.task===task)inflight.delete(key);});inflight.set(key,{task,controller});return task;
 }
 async function updateDriver({recordId,expectedVersion,changes,operation}){
   const epoch=generation,uid=TaxiQaidAccess.getUid();const valid=()=>{if(epoch!==generation||uid!==TaxiQaidAccess.getUid()||!allowed('drivers','update'))throw abort();};valid();
   if(!allowed('drivers','update'))throw new Error('Driver edit permission required.');
   if(typeof operation!=='string'||!recordId||!Number.isSafeInteger(expectedVersion)||expectedVersion<0||!changes||typeof changes!=='object')throw new Error('Invalid change request.');
   const {data,error}=await supabaseClient.auth.getSession();
   if(error||!data?.session?.access_token)throw new Error('Sign in again.');valid();
   let reply;try{
     reply=await fetch('https://mqkflwsvnzcaylxtvsje.supabase.co/functions/v1/operational-data',{
       method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,apikey:window.TAXIQAID_DEDICATED_AUTH.publicKey,'Content-Type':'application/json'},
       body:JSON.stringify({module:'drivers',action:driverProtocol===3?'mutate':'update',...(driverProtocol===3?{command:'edit'}:{}),operation,recordId,expectedVersion,changes}),
       credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(30000)
     });
   }catch{valid();throw new Error('Save outcome uncertain. Do not repeat this operation; ask an administrator to check the change log.');}
   const result=await reply.json().catch(()=>null);valid();
   if(!reply.ok){
     const code=result?.error,safe={VERSION_CONFLICT:'This record changed elsewhere. Cancel and Refresh before editing.',NO_CHANGES:'No changes to save.',PERMISSION_DENIED:'Driver edit permission denied.',WRITE_COORDINATOR_NOT_READY:'Saving is unavailable until the secure write coordinator is active.',INVALID_DATE:'Enter a valid date.',INVALID_PHONE:'Enter a valid phone number.',READONLY_FIELD:'Only the eight approved fields can be changed.',UNKNOWN_VEHICLE:'Select an existing Fleet vehicle.'};
     const rejected=result?.rejected===true||code==='WRITE_COORDINATOR_NOT_READY'||reply.status===403&&code==='PERMISSION_DENIED';
     const failure=new Error(rejected?(safe[code]||'The change was rejected without saving. Correct the entered values.'):(code==='RECOVERY_REQUIRED'?'Save outcome uncertain. Check the same save status; do not start another operation.':'Unable to confirm the save. Reconcile the same operation before another write.'));
     failure.notSaved=rejected;throw failure;
   }
   if(result?.source!=='authorized-backend'||result.saved!==true||typeof result.recordId!=='string'||!Number.isSafeInteger(result.version))throw new Error('Save confirmation invalid. Reconcile before retrying.');
   return result;
 }
 async function driverControl(action,operation){
  const epoch=generation,uid=TaxiQaidAccess.getUid(),valid=()=>{if(epoch!==generation||uid!==TaxiQaidAccess.getUid()||TaxiQaidAccess.getContext()?.role!=='super_admin'||!TaxiQaidAccess.can('user-management.edit-user'))throw abort();};valid();
  const {data,error}=await supabaseClient.auth.getSession();if(error||!data?.session?.access_token)throw new Error('Sign in again.');valid();
  const reply=await fetch('https://mqkflwsvnzcaylxtvsje.supabase.co/functions/v1/operational-data',{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,apikey:window.TAXIQAID_DEDICATED_AUTH.publicKey,'Content-Type':'application/json'},body:JSON.stringify({module:'drivers',action,...(operation?{operation}:{})}),credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(30000)});valid();
  const result=await reply.json();valid();if(!reply.ok||result.source!=='authorized-backend')throw new Error('Recovery could not be confirmed. Keep writes stopped and retain the operation reference.');return result;
 }
 async function recoverDriver(){const result=await driverControl('recovery-list');if(!Array.isArray(result.operations)||result.operations.length>1)throw new Error('Unexpected pending operations. Keep writes stopped.');if(!result.operations.length)return {empty:true};const pending=result.operations[0];if(pending.module!=='drivers'||pending.action!=='edit'||typeof pending.operation!=='string')throw new Error('Unexpected pending operation.');const recovered=await driverControl('recover',pending.operation);if(recovered.reconciled!==true&&recovered.released!==true)throw new Error('Recovery remains pending.');return recovered;}
 async function exportExcel(module,button){if(!allowed(module,'export'))throw new Error('Export access denied.');button.disabled=true;try{const result=await read(module,{action:'export'});if(!allowed(module,'export'))throw abort();await TaxiQaidModules.resource('assets/vendor/roster/xlsx.full.min.js');if(!allowed(module,'export'))throw abort();const values=[result.headers,...result.records.map(r=>result.headers.map(h=>TaxiQaidSheetsModel.cell(r.values[h])))],sheet=XLSX.utils.aoa_to_sheet(values),book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,sheet,'DATA');XLSX.writeFile(book,module==='drivers'?'Drivers_Management.xlsx':module==='fleet'?'Fleet_Management.xlsx':module.replace(/[^a-z-]/g,'_')+'_Records.xlsx');}finally{button.disabled=false;}}
 TaxiQaidAccess.subscribe(()=>{generation++;driverProtocol=2;for(const entry of inflight.values())entry.controller.abort();inflight.clear();});return Object.freeze({read,exportExcel,updateDriver,recoverDriver});
})();
