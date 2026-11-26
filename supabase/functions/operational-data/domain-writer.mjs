/** Generic sealed saga. No uncertain Google batch is ever resent. Existing Driver v2 path is separate. */
import {createRequire} from 'node:module';
import {operationalFingerprint} from './write-engine.mjs';
const require=createRequire(import.meta.url),actions=require('../../../shared/operational-actions.js');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export function createDomainWriter({receipts,planner,google,permissions,now=Date.now}){
 function authorize(module,action,context){
  const required=actions.definitions[module]?.[action];
  if(context?.verified!==true||context.accountType!=='Management'||!required||!required.every(k=>permissions.can(context,k)))throw new Error('PERMISSION_DENIED');
  if(['user-directory','driver-profile-requests','driver-reset-requests'].includes(module)&&context.role!=='super_admin')throw new Error('PERMISSION_DENIED');
  if(action==='review-financial'&&context.role!=='super_admin'&&!context.departments?.includes('finance'))throw new Error('PERMISSION_DENIED');
  return required;
 }
 async function available(context,module,action){try{authorize(module,action,context);const ready=await receipts.dispatch('ready',{actor:context.uid,module,action});return ready.version===3&&ready.allowed===true;}catch{return false;}}
 async function execute(input,context){
  authorize(input.module,input.action,context);
  if(!uuid.test(input.operation||'')||input.recordId!==null&&input.recordId!==undefined&&(typeof input.recordId!=='string'||!input.recordId||input.recordId.length>128)||!Number.isSafeInteger(input.expectedVersion)||input.expectedVersion<0||!input.changes||typeof input.changes!=='object'||Array.isArray(input.changes)||JSON.stringify(input.changes).length>32768)throw new Error('INVALID_WRITE');
  const payload={actor:context.uid,module:input.module,action:input.action,operation:input.operation,recordId:input.recordId||'create:'+input.operation,version:input.expectedVersion,sha:await operationalFingerprint({module:input.module,action:input.action,recordId:input.recordId||null,version:input.expectedVersion,changes:input.changes})};
  let claim=await receipts.dispatch('claim',payload);
  if(!claim.is_new){
   if(claim.state==='applied')return {...claim.result,replayed:true};
   if(claim.plan&&Number.isInteger(claim.pendingStep)&&claim.pendingStep>=0&&await google.verifyStep(claim.plan.steps[claim.pendingStep]))
    claim=await receipts.dispatch('recover-step',{...payload,step:claim.pendingStep});
   else if(claim.plan&&await google.verifyAll(claim.plan)){const result=claim.plan.result;await receipts.dispatch('finish',{...payload,state:'applied',reconcile:true,result});return {...result,replayed:true};}
   else throw new Error('RECOVERY_REQUIRED');
  }
  const owned={...payload,key:claim.key};let plan=claim.plan;
  if(!plan)try{
   plan=await planner.plan(input,context,{recordId:claim.id,visibleId:claim.visibleId,instant:new Date(claim.instant||now()).toISOString()});
   const allowed=actions.targets[input.module];if(!plan.steps?.length||plan.steps.length>8||plan.steps.some(s=>!allowed.includes(s.module)))throw new Error('INVALID_PLAN');
   await receipts.dispatch('seal',{...owned,plan});
  }catch(error){try{await receipts.dispatch('finish',{...owned,state:'conflict'});error.notSaved=true;}catch{}throw error;}
  try{
   for(let i=claim.confirmedSteps||0;i<plan.steps.length;i++){
    await receipts.dispatch('before-step',{...owned,step:i});
    try{await google.applyStep(plan.steps[i]);}catch(error){if(error.notApplied===true){await receipts.dispatch('reject-step',{...owned,step:i,definiteRejection:true});throw error;}throw error;}
    if(!await google.verifyStep(plan.steps[i]))throw new Error('EVIDENCE_MISSING');
    await receipts.dispatch('confirm-step',{...owned,step:i});
   }
   if(!await google.verifyAll(plan))throw new Error('EVIDENCE_MISSING');
   await receipts.dispatch('finish',{...owned,state:'applied',result:plan.result});
   return {...plan.result,replayed:false};
  }catch(error){if(error.notApplied===true)throw error;await receipts.dispatch('finish',{...owned,state:'uncertain'}).catch(()=>{});throw new Error('RECOVERY_REQUIRED');}
 }
 async function recover(operation,context){
  if(context.role!=='super_admin'||!permissions.can(context,'user-management.edit-user'))throw new Error('PERMISSION_DENIED');
  const data=await receipts.dispatch('recovery-inspect',{actor:context.uid,operation});authorize(data.module,data.action,context);
  const payload={actor:context.uid,module:data.module,action:data.action,operation:data.operation,recordId:data.recordId,version:data.version,sha:data.sha,key:data.key,recovery:true};
  if(!data.plan){if(data.state!=='claimed')throw new Error('RECOVERY_REQUIRED');await receipts.dispatch('finish',{...payload,state:'conflict'});return {released:true};}
  let start=data.confirmedSteps;
  if(data.pendingStep<0){const next=await receipts.dispatch('recovery-resume',payload);payload.key=next.key;}
  if(data.pendingStep>=0){if(!await google.verifyStep(data.plan.steps[data.pendingStep]))throw new Error('RECOVERY_REQUIRED');const next=await receipts.dispatch('recover-step',{...payload,step:data.pendingStep});payload.key=next.key;start=next.confirmedSteps;}
  for(let i=0;i<start;i++)if(!await google.verifyStep(data.plan.steps[i]))throw new Error('RECOVERY_REQUIRED');
  try{for(let i=start;i<data.plan.steps.length;i++){await receipts.dispatch('before-step',{...payload,step:i});try{await google.applyStep(data.plan.steps[i]);}catch(error){if(error.notApplied===true)await receipts.dispatch('reject-step',{...payload,step:i,definiteRejection:true});throw error;}if(!await google.verifyStep(data.plan.steps[i]))throw new Error('EVIDENCE_MISSING');await receipts.dispatch('confirm-step',{...payload,step:i});}if(!await google.verifyAll(data.plan))throw new Error('EVIDENCE_MISSING');await receipts.dispatch('finish',{...payload,state:'applied',result:data.plan.result});return {reconciled:true};}
  catch{await receipts.dispatch('finish',{...payload,state:'uncertain'}).catch(()=>{});throw new Error('RECOVERY_REQUIRED');}
 }
 return Object.freeze({available,execute,authorize,recover});
}
