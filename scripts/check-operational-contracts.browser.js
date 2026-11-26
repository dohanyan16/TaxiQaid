/** OWNER-APPROVED HOSTED READS ONLY. Paste into TaxiQaid's signed-in Master console after review.
 * 16 protected HTTP requests. No Google write, SQL migration, export, secret value or record output.
 */
(async()=>{
 if(TaxiQaidAccess.getContext()?.role!=='super_admin'||!TaxiQaidAccess.can('user-management.edit-user'))throw new Error('Verified Master session required.');
 const uid=TaxiQaidAccess.getUid(),result=[];
 for(const module of ['drivers','fleet',...Object.keys(TaxiQaidOperationalSchemas)]){
  if(TaxiQaidAccess.getUid()!==uid)throw new Error('Session changed; stop.');
  const {data,error}=await supabaseClient.auth.getSession();if(error||!data?.session?.access_token)throw new Error('Session unavailable; stop.');
  const reply=await fetch('https://mqkflwsvnzcaylxtvsje.supabase.co/functions/v1/operational-data',{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,apikey:window.TAXIQAID_DEDICATED_AUTH.publicKey,'Content-Type':'application/json'},body:JSON.stringify({module,action:'inspect'}),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(60000)});
  if(!reply.ok){await reply.body?.cancel();result.push({module,HTTP:reply.status,result:'FAIL'});break;}
  const value=await reply.json();if(TaxiQaidAccess.getUid()!==uid)throw new Error('Session changed; discard results.');const row=value.sources?.find(s=>s.module===module);if(!row)throw new Error('Invalid inspection response.');
  result.push({module,configured:row.configured===true,identity:row.identity,headers:row.headers,timezone:row.timezone,writePermission:'NOT_VERIFIED'});
 }
 console.table(result);
})();
