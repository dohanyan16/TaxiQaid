/** Drivers-only release boundary. Other operational pages retain their existing read behavior. */
import {createRequire} from 'node:module';
import {operationalFingerprint} from './write-engine.mjs';
const require=createRequire(import.meta.url),model=require('../../../shared/sheets-model.js');
export function createDriversPlanner({google}){
 async function plan(input,ctx,{instant}){
  if(input.module!=='drivers'||input.action!=='edit')throw new Error('ACTION_DENIED');
  const [drivers,fleet]=await Promise.all([google.load('drivers'),google.load('fleet')]);
  const current=drivers.rows.find(r=>r.id===input.recordId);
  if(!current||current.version!==input.expectedVersion)throw new Error('VERSION_CONFLICT');
  const patch=model.patch(input.changes,{current:current.values,plates:fleet.rows.map(r=>r.values.Plate),now:Date.parse(instant)});
  const changes=Object.fromEntries(Object.entries(patch).filter(([k,v])=>v!==current.values[k]));if(!Object.keys(changes).length)throw new Error('NO_CHANGES');
  const actor={uid:ctx.uid,username:ctx.username},steps=[await google.buildStep('drivers',[{tab:'DATA',before:current,values:{...current.values,...changes},kind:'update',recordId:current.id}],{operation:input.operation,actor,instant})];
  if(Object.hasOwn(changes,'Car Plate')){
   const targets=new Set([current.values['Car Plate'],changes['Car Plate']].map(model.plate).filter(Boolean)),updated=drivers.rows.map(r=>r===current?{...r.values,...changes}:r.values),mutations=[];
   for(const vehicle of fleet.rows){if(!targets.has(model.plate(vehicle.values.Plate)))continue;const assigned=updated.filter(d=>model.plate(d['Car Plate'])===model.plate(vehicle.values.Plate)).sort((a,b)=>a.Iqama.localeCompare(b.Iqama));
    const derived={'Assigned Driver':assigned.map(d=>d['Full Name']+' ('+d.Iqama+')').join(', '),Availability:assigned.length?'Assigned':'Unassigned'};
    if(Object.entries(derived).some(([k,v])=>v!==vehicle.values[k]))mutations.push({tab:'DATA',before:vehicle,values:{...vehicle.values,...derived},kind:'update',recordId:vehicle.id});
   }
   if(mutations.length)steps.push(await google.buildStep('fleet',mutations,{operation:input.operation,actor,instant}));
  }
  return {version:3,steps,result:{confirmed:true,recordId:current.id,version:current.version+1,deleted:false}};
 }
 return Object.freeze({plan});
}
export function createDriversHandler({google,writer,importer,receipts,permissions,now=Date.now}){
 return {async handle(input,ctx){
  if(input.action.startsWith('manual-')){if(ctx.role!=='super_admin'||!permissions.can(ctx,'user-management.edit-user'))throw new Error('PERMISSION_DENIED');if(!['drivers','fleet'].includes(input.module)||input.changes?.scope?.some(m=>!['drivers','fleet'].includes(m)))throw new Error('ACTION_DENIED');if(!importer)throw new Error('WRITE_COORDINATOR_NOT_READY');return {source:'authorized-backend',import:await importer.execute(input,ctx)};}
  if(['recover','recovery-list'].includes(input.action)){
   if(input.module!=='drivers'||ctx.role!=='super_admin'||!permissions.can(ctx,'user-management.edit-user'))throw new Error('PERMISSION_DENIED');if(!writer||!receipts)throw new Error('WRITE_COORDINATOR_NOT_READY');
   return {source:'authorized-backend',...(input.action==='recover'?await writer.recover(input.operation,ctx):{operations:await receipts.dispatch('recovery-list',{actor:ctx.uid})})};
  }
  if(input.action==='mutate'){
   if(input.module!=='drivers'||input.command!=='edit'||input.tab!==undefined)throw new Error('ACTION_DENIED');if(!permissions.can(ctx,'drivers.edit'))throw new Error('PERMISSION_DENIED');if(!writer||!await writer.available(ctx,'drivers','edit'))throw new Error('WRITE_COORDINATOR_NOT_READY');
   return {source:'authorized-backend',saved:true,...await writer.execute({...input,action:'edit'},ctx)};
  }
  if(input.action==='inspect'){
   if(!['drivers','fleet'].includes(input.module)||ctx.role!=='super_admin'||!permissions.can(ctx,'user-management.edit-user'))throw new Error('PERMISSION_DENIED');
   return {source:'authorized-backend',sources:[{module:input.module,configured:google.configured(input.module),...await google.inspect(input.module)}]};
  }
  if(['history','references'].includes(input.action))throw new Error('ACTION_DENIED');
  if(input.module!=='drivers'||!['read','export'].includes(input.action))return null;
  const capability=input.action==='export'?'drivers.export':'drivers.view';if(input.tab!==undefined&&input.tab!=='DATA'||!permissions.can(ctx,capability))throw new Error('PERMISSION_DENIED');
  let revision=null;if(receipts){const status=await receipts.dispatch('read-status',{actor:ctx.uid,module:'drivers',tab:'DATA'});if(status.stable!==true)throw new Error('OPERATIONAL_RECOVERY_IN_PROGRESS');revision=status.revision;}
  const source=await google.loadRead('drivers','DATA',revision||'readonly',Boolean(input.cursor));let rows=source.rows.map(r=>({...r,values:{...r.values}}));
  for(const row of rows){if(!row.id)row.id='ro-'+await operationalFingerprint('drivers:'+row.values.Iqama);delete row.rowIndex;}
  const query=String(input.query||'').normalize('NFKC').toLowerCase().trim();if(query)rows=rows.filter(r=>['Iqama','Full Name'].some(k=>r.values[k].normalize('NFKC').toLowerCase().includes(query))||model.plate(query)&&model.plate(r.values['Car Plate']).includes(model.plate(query)));
  const hash=await operationalFingerprint({uid:ctx.uid,action:input.action,query,rows});let offset=0;
  if(input.cursor){let cursor;try{cursor=JSON.parse(atob(input.cursor));if(!Number.isSafeInteger(cursor.offset)||cursor.offset<0||cursor.offset>10000||cursor.hash!==hash)throw 0;}catch{throw new Error('SOURCE_CHANGED_RESTART');}offset=cursor.offset;}
  if(receipts){const status=await receipts.dispatch('read-status',{actor:ctx.uid,module:'drivers',tab:'DATA'});if(status.stable!==true||status.revision!==revision)throw new Error('OPERATIONAL_RECOVERY_IN_PROGRESS');}
  const writable=input.action==='read'&&writer?await writer.available(ctx,'drivers','edit'):false;if(ctx.expiresAt<=now())throw new Error('AUTH_EXPIRED');
  const limit=input.limit||100;return {source:'authorized-backend',protocol:3,readOnly:!writable,writesEnabled:writable,headers:model.drivers,records:rows.slice(offset,offset+limit),total:rows.length,nextCursor:offset+limit<rows.length?btoa(JSON.stringify({hash,offset:offset+limit})):null};
 }};
}
