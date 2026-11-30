// Extends only the existing isolated PostgreSQL 16 fixture. No hosted database connection.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
module.exports=({sql,root,uid,lit})=>{
 const admin=(q,o={})=>sql(q,{user:'supabase_admin',...o}),file=n=>fs.readFileSync(path.join(root,'supabase/review/operational-data',n),'utf8');
 admin('GRANT taxiqaid_operational_owner TO postgres WITH ADMIN TRUE,INHERIT FALSE,SET FALSE GRANTED BY supabase_admin;');
 const managed=()=>admin("SELECT jsonb_agg(jsonb_build_array(member,grantor,admin_option,inherit_option,set_option) ORDER BY member,grantor) FROM pg_auth_members WHERE roleid='taxiqaid_operational_owner'::regrole;");const beforeMemberships=managed();
 sql(file('03_domain_protocol_upgrade.sql'));assert.equal(managed(),beforeMemberships);
 const proposal=file('05_drivers_release_scope.sql');
 sql(proposal.replace(/COMMIT;\s*$/,'ROLLBACK;'));assert.equal(admin("SELECT to_regprocedure('taxiqaid_auth_api.operational_dispatch_drivers(uuid,text,jsonb)') IS NULL;"),'t');
 admin('GRANT taxiqaid_operational_owner TO anon WITH ADMIN FALSE,INHERIT FALSE,SET TRUE GRANTED BY supabase_admin;');sql(proposal,{failure:/UNEXPECTED_MANAGED_MEMBERSHIP/});admin('REVOKE taxiqaid_operational_owner FROM anon GRANTED BY supabase_admin;');assert.equal(managed(),beforeMemberships);
 sql(proposal.replace('SET LOCAL ROLE postgres;','SELECT 1/0;SET LOCAL ROLE postgres;'),{failure:/division by zero/});assert.equal(managed(),beforeMemberships);assert.equal(admin("SELECT to_regprocedure('taxiqaid_auth_api.operational_dispatch_drivers(uuid,text,jsonb)') IS NULL;"),'t');
 const original=admin("SELECT pg_get_functiondef('taxiqaid_auth_api.operational_dispatch_v3(uuid,text,jsonb)'::regprocedure);");admin(original.replace("IF p_actor IS NULL", "IF true OR p_actor IS NULL"));sql(proposal,{failure:/V3_SOURCE_REVIEW_REQUIRED/});admin(original);
 sql(proposal);assert.equal(managed(),beforeMemberships);sql(proposal,{failure:/DRIVERS_SCOPE_ALREADY_EXISTS/});
 const run=(a,d={},o={})=>JSON.parse(sql('BEGIN;SET LOCAL ROLE taxiqaid_operational_backend;SELECT taxiqaid_auth_api.operational_dispatch_drivers('+lit(uid)+'::uuid,'+lit(a)+','+lit(JSON.stringify({actor:uid,module:'drivers',action:'edit',...d}))+'::jsonb);COMMIT;',{user:'taxiqaid_operational_login',...o})||'null');
 assert.equal(run('ready').version,3);for(const module of ['fleet','fuel','ncr','accidents','user-directory'])run('ready',{module},{failure:/ACTION_DENIED/});for(const action of ['create','delete','synchronize'])run('ready',{action},{failure:/ACTION_DENIED/});run('metadata',{}, {failure:/ACTION_DENIED/});
 sql("BEGIN;SET LOCAL ROLE taxiqaid_operational_backend;SELECT taxiqaid_auth_api.operational_dispatch_v3("+lit(uid)+"::uuid,'ready','{}');ROLLBACK;",{user:'taxiqaid_operational_login',failure:/permission denied/});
 for(const role of ['anon','authenticated','service_role','taxiqaid_operational_login'])assert.equal(admin("SELECT has_function_privilege("+lit(role)+",'taxiqaid_auth_api.operational_dispatch_drivers(uuid,text,jsonb)','EXECUTE');"),'f');
 const op=crypto.randomUUID();run('manual-begin',{operation:op,scope:['drivers','fuel']},{failure:/ACTION_DENIED/});run('manual-begin',{operation:op,scope:['drivers','fleet']});assert.equal(run('ready').allowed,false);run('manual-status',{operation:op,module:'fuel'},{failure:/ACTION_DENIED/});
 run('manual-cancel',{operation:op},{failure:/MANUAL_CANCELLATION_UNSAFE/});run('manual-cancel',{operation:op,unchanged:true});assert.equal(run('ready').allowed,true);
 const claim={operation:crypto.randomUUID(),recordId:'synthetic-driver',version:1,sha:'a'.repeat(64)},claimed=run('claim',claim);assert.equal(claimed.is_new,true);run('finish',{...claim,key:claimed.key,state:'conflict'});
 assert.equal(admin("SELECT has_schema_privilege('taxiqaid_operational_owner','taxiqaid_auth_api','CREATE');"),'f');assert.equal(admin("SELECT count(*) FROM pg_auth_members WHERE roleid='taxiqaid_operational_owner'::regrole AND grantor='postgres'::regrole;"),'0');
 console.error('PASS: Drivers-only RPC rollback/fingerprints, role cleanup, view/edit/export preservation, deny unrelated actions and direct v3 access, manual scope/freeze and durable claim.');
};
