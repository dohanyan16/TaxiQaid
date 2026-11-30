// Isolated Google and receipt providers. Hosted integration is not exercised by this fixture.
const fixture=require('./operational-domain-fixtures.cjs'),permissions=require('../shared/permission-model'),catalog=require('../shared/permission-catalog');
module.exports=async()=>{
 const f=await fixture(),uid='00000000-0000-4000-8000-000000000154',pending=new Map();
 const ctx={verified:true,source:'authorized-backend',accountStatus:'Active',uid,username:'syntheticmaster',accountType:'Management',role:'super_admin',roleDefaults:catalog.ALL.filter(p=>p.audience!=='Driver').map(p=>p.key),overrides:{},departments:[],scope:{departments:[],driverRecordRefs:[],documentIds:[]},expiresAt:Date.now()+3600000};
 const receipts={dispatch:async(action,p)=>{if(action==='read-status')return {stable:![...pending.values()].some(r=>!['applied','conflict'].includes(r.state)),revision:'synthetic'};if(action==='ready')return {version:3,allowed:true};if(action==='recovery-list')return [...pending.values()].filter(r=>!['applied','conflict'].includes(r.state)).map(r=>({operation:r.operation,module:r.module,action:r.action}));let r=pending.get(p.operation);
  if(action==='recovery-inspect')return {...r};
  if(action==='claim'){if(r){if(r.sha!==p.sha)throw new Error('OPERATION_REUSED');return {...r,is_new:false};}if([...pending.values()].some(r=>!['applied','conflict'].includes(r.state)))throw new Error('WRITE_BUSY');r={...p,state:'claimed',key:crypto.randomUUID(),id:crypto.randomUUID(),confirmedSteps:0,pendingStep:-1};pending.set(p.operation,r);return {...r,is_new:true};}
  if(!r)throw new Error('OPERATION_NOT_FOUND');if(action==='seal'){r.plan=p.plan;r.state='planned';}if(action==='before-step'){r.pendingStep=p.step;r.state='sent';}if(['confirm-step','recover-step'].includes(action)){r.pendingStep=-1;r.confirmedSteps++;r.state='planned';}if(action==='finish'){r.state=p.state;r.result=p.result;}return {...r,is_new:action==='recover-step'};
 }};
 const {createDriversPlanner,createDriversHandler}=await import('../supabase/functions/operational-data/drivers-release.mjs'),{createDomainWriter}=await import('../supabase/functions/operational-data/domain-writer.mjs'),{createDataHandler}=await import('../supabase/functions/operational-data/handler.mjs');
 const planner=createDriversPlanner({google:f.google}),writer=createDomainWriter({google:f.google,receipts,planner,permissions}),domainHandler=createDriversHandler({google:f.google,receipts,writer,importer:null,permissions});
 const access={version:1,uid,account:{uid,type:'management',status:'active',role:'super_admin',username:'syntheticmaster',fullName:'Synthetic Master'},departments:[],permissions:{roleDefaults:ctx.roleDefaults,overrides:{}},scope:{},validUntil:Date.now()+60000};
 const google={read:async module=>(await f.google.load(module)).raw};
 const handler=createDataHandler({google,domainHandler,verifyUser:async()=>({uid,expiresAt:Date.now()/1000+3600}),loadAccess:async()=>access});
 const call=body=>handler(new Request('https://mqkflwsvnzcaylxtvsje.supabase.co/functions/v1/operational-data',{method:'POST',headers:{Origin:'https://dohanyan16.github.io',Authorization:'Bearer '+ 'synthetic-token-000000000000000000000000','Content-Type':'application/json'},body:JSON.stringify(body)}));
 return {...f,ctx,access,receipts,pending,planner,writer,domainHandler,handler,call};
};
