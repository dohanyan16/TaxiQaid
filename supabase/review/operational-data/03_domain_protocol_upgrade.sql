-- REVIEW ONLY. Upgrade the existing restricted coordinator; no new auth system or browser grants.
-- Disable operational write activation and settle every pending v2 operation before applying.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
DO $$ BEGIN
 IF current_user<>'postgres' OR session_user<>'postgres' OR (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) OR current_setting('server_version_num')::integer<160000 THEN RAISE EXCEPTION 'ORDINARY_POSTGRES_16_REQUIRED';END IF;
 IF to_regclass('taxiqaid_private.operational_write_receipts') IS NULL OR to_regprocedure('taxiqaid_auth_api.operational_dispatch_v3(uuid,text,jsonb)') IS NOT NULL THEN RAISE EXCEPTION 'COORDINATOR_BASELINE_REVIEW_REQUIRED';END IF;
 IF NOT EXISTS(SELECT FROM pg_proc WHERE oid='taxiqaid_auth_api.operational_dispatch(uuid,text,jsonb)'::regprocedure AND proowner='taxiqaid_operational_owner'::regrole AND prosecdef AND 'row_security=on'=ANY(proconfig) AND array_length(proconfig,1)=2 AND EXISTS(SELECT FROM unnest(proconfig)c WHERE c IN ('search_path=pg_catalog, pg_temp','search_path=pg_catalog,pg_temp')) AND encode(sha256(convert_to(prosrc,'UTF8')),'hex')=ANY(ARRAY['0d80f179eeca151ba1c43ba43732c2229d40530a3852ba699f2ffacceb17d02e','90d6b6c09f7e6a70b722ef738d7fa5146a468c91a2d859262b9156b14635d24f']::text[])) THEN RAISE EXCEPTION 'COORDINATOR_SECURITY_REVIEW_REQUIRED';END IF;
 IF has_schema_privilege('taxiqaid_operational_owner','taxiqaid_auth_api','CREATE') OR has_schema_privilege('taxiqaid_operational_owner','taxiqaid_private','CREATE') THEN RAISE EXCEPTION 'UNEXPECTED_EXISTING_CREATE';END IF;
 IF EXISTS(SELECT FROM pg_roles WHERE rolname IN ('taxiqaid_operational_owner','taxiqaid_operational_backend','taxiqaid_operational_login') AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication OR rolinherit)) THEN RAISE EXCEPTION 'UNSAFE_COORDINATOR_ROLE';END IF;
 IF NOT EXISTS(SELECT FROM pg_class WHERE oid='taxiqaid_private.operational_write_receipts'::regclass AND relowner='taxiqaid_operational_owner'::regrole AND relrowsecurity AND relforcerowsecurity) THEN RAISE EXCEPTION 'COORDINATOR_RLS_REQUIRED';END IF;
END $$;
CREATE TEMP TABLE operational_v3_memberships ON COMMIT DROP AS SELECT * FROM pg_auth_members WHERE roleid='taxiqaid_operational_owner'::regrole;
DO $$ BEGIN IF EXISTS(SELECT FROM operational_v3_memberships WHERE member<>'postgres'::regrole OR grantor<>'supabase_admin'::regrole OR NOT admin_option OR inherit_option OR set_option) THEN RAISE EXCEPTION 'UNEXPECTED_MANAGED_MEMBERSHIP';END IF;END $$;
GRANT taxiqaid_operational_owner TO postgres WITH ADMIN FALSE,INHERIT FALSE,SET TRUE GRANTED BY postgres;
GRANT CREATE ON SCHEMA taxiqaid_private,taxiqaid_auth_api TO taxiqaid_operational_owner;
SET LOCAL ROLE taxiqaid_operational_owner;
LOCK TABLE taxiqaid_private.operational_write_receipts IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN IF EXISTS(SELECT FROM taxiqaid_private.operational_write_receipts WHERE state NOT IN ('applied','conflict')) THEN RAISE EXCEPTION 'UNRESOLVED_V2_OPERATION';END IF;END $$;
ALTER TABLE taxiqaid_private.operational_write_receipts
 ADD COLUMN module_key text NOT NULL DEFAULT 'drivers',ADD COLUMN action_key text NOT NULL DEFAULT 'legacy',
 ADD COLUMN reserved_id text,ADD COLUMN reserved_visible_id text,ADD COLUMN confirmed_steps integer NOT NULL DEFAULT 0 CHECK(confirmed_steps>=0),
 ADD COLUMN recovery_actor_uid uuid,ADD COLUMN pending_step integer NOT NULL DEFAULT -1 CHECK(pending_step>=-1),ADD COLUMN result jsonb;
ALTER TABLE taxiqaid_private.operational_write_receipts DROP CONSTRAINT operational_write_receipts_state_check;
ALTER TABLE taxiqaid_private.operational_write_receipts ADD CONSTRAINT operational_write_receipts_state_check CHECK(state IN ('claimed','planned','sent','uncertain','applied','conflict'));
ALTER TABLE taxiqaid_private.operational_write_receipts DROP CONSTRAINT operational_write_receipts_plan_check;
ALTER TABLE taxiqaid_private.operational_write_receipts ADD CONSTRAINT operational_write_receipts_plan_check CHECK(plan IS NULL OR jsonb_typeof(plan)='object' AND octet_length(plan::text)<=2097152);
CREATE TABLE taxiqaid_private.operational_sequences(module_key text PRIMARY KEY,last_value bigint NOT NULL CHECK(last_value>=0));
CREATE TABLE taxiqaid_private.operational_source_state(module_key text NOT NULL,tab_key text NOT NULL,source_sha256 text NOT NULL CHECK(source_sha256~'^[a-f0-9]{64}$'),initialized boolean NOT NULL DEFAULT false,updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),workbook_sha256 text NOT NULL CHECK(workbook_sha256~'^[a-f0-9]{64}$'),PRIMARY KEY(module_key,tab_key));
CREATE TABLE taxiqaid_private.operational_manual_windows(operation_id uuid PRIMARY KEY,actor_uid uuid NOT NULL,status text NOT NULL CHECK(status IN ('capturing','open','prepared','applying','complete','cancelled')),scope jsonb NOT NULL,snapshots jsonb NOT NULL DEFAULT '{}',plans jsonb NOT NULL DEFAULT '{}',claim_key uuid NOT NULL DEFAULT gen_random_uuid(),confirmed_sources integer NOT NULL DEFAULT 0,pending_source text,created_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE UNIQUE INDEX operational_one_manual_window ON taxiqaid_private.operational_manual_windows((1)) WHERE status NOT IN ('complete','cancelled');
DO $$ DECLARE t text;BEGIN FOREACH t IN ARRAY ARRAY['operational_sequences','operational_source_state','operational_manual_windows'] LOOP
 EXECUTE format('ALTER TABLE taxiqaid_private.%I ENABLE ROW LEVEL SECURITY',t);EXECUTE format('ALTER TABLE taxiqaid_private.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY operational_owner ON taxiqaid_private.%I TO taxiqaid_operational_owner USING(true) WITH CHECK(true)',t);
 EXECUTE format('REVOKE ALL ON taxiqaid_private.%I FROM PUBLIC,anon,authenticated,service_role,taxiqaid_operational_backend,taxiqaid_operational_login',t);
END LOOP;END $$;
-- Old deployed writers fail closed after the upgrade; historical receipts remain intact.
CREATE OR REPLACE FUNCTION taxiqaid_auth_api.operational_dispatch(p_actor uuid,p_action text,p_data jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET row_security=on AS $$ BEGIN
 PERFORM taxiqaid_auth_api.admin_require(p_actor,'drivers.edit',false);
 IF p_action='ready' THEN RETURN jsonb_build_object('version',3);END IF;
 RAISE EXCEPTION 'OLD_WRITE_PROTOCOL_DISABLED';
END $$;
CREATE FUNCTION taxiqaid_auth_api.operational_dispatch_v3(p_actor uuid,p_action text,p_data jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET row_security=on AS $$
DECLARE r taxiqaid_private.operational_write_receipts%ROWTYPE;w taxiqaid_private.operational_manual_windows%ROWTYPE;
 op uuid;m text;a text;caps jsonb;cap text;prefix text;width integer;seq bigint;fresh boolean:=false;step integer;item jsonb;tab jsonb;scope text[];
BEGIN
 IF p_actor IS NULL OR p_action IS NULL OR p_data IS NULL OR jsonb_typeof(p_data)<>'object' OR p_data->>'actor' IS DISTINCT FROM p_actor::text OR octet_length(p_data::text)>2300000 THEN RAISE EXCEPTION 'INVALID_REQUEST';END IF;
 m:=p_data->>'module';a:=p_data->>'action';
 IF p_action IN ('recovery-list','recovery-inspect') THEN
  PERFORM taxiqaid_auth_api.admin_require(p_actor,'user-management.edit-user',true);
  IF p_action='recovery-list' THEN RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('operation',operation_id,'module',module_key,'action',action_key,'state',state)) FROM taxiqaid_private.operational_write_receipts WHERE state NOT IN ('applied','conflict')),'[]');END IF;
  SELECT * INTO STRICT r FROM taxiqaid_private.operational_write_receipts WHERE operation_id=(p_data->>'operation')::uuid AND state NOT IN ('applied','conflict');RETURN jsonb_build_object('module',r.module_key,'action',r.action_key,'operation',r.operation_id,'recordId',r.record_id,'version',r.expected_version,'sha',r.request_sha256,'key',r.claim_key,'plan',r.plan,'state',r.state,'confirmedSteps',r.confirmed_steps,'pendingStep',r.pending_step);
 END IF;
 IF p_data->'recovery'='true'::jsonb THEN PERFORM taxiqaid_auth_api.admin_require(p_actor,'user-management.edit-user',true);END IF;
 -- This JSON is generated and checked against shared/operational-actions.js. Never take capabilities from a request.
 caps:='{"drivers":{"edit":["drivers.edit"],"export":["drivers.export"]},"accidents":{"create":["accidents.create"],"edit":["accidents.edit"],"delete":["accidents.delete"],"export":["accidents.export"],"send":["accidents.send-maintenance"]},"breakdowns":{"create":["breakdowns.create"],"edit":["breakdowns.edit"],"delete":["breakdowns.delete"],"export":["breakdowns.export"],"send":["breakdowns.send-maintenance"]},"maintenance":{"create":["maintenance.edit"],"edit":["maintenance.edit"],"accept":["maintenance.accept"],"complete":["maintenance.edit"],"export":["maintenance.export"]},"fuel":{"create":["fuel.create"],"edit":["fuel.edit"],"export":["fuel.export"]},"tripcheck":{"create":["tripcheck.create"],"edit":["tripcheck.edit"],"export":["tripcheck.export"]},"ncr":{"create":["ncr.create"],"edit":["ncr.edit"],"delete":["ncr.delete"],"review-financial":["ncr.edit"],"refresh-calculations":["ncr.edit"],"export":["ncr.export"]},"penalties":{"sync-expenses":["penalties.view","driver-deductions.add-expense"],"export":["penalties.export"]},"training":{"create":["training.create-session"],"edit":["training.manage-enrollment"],"export":["training.export"]},"driver-deductions":{"create":["driver-deductions.add-expense"],"apply":["driver-deductions.apply-deduction"],"export":["driver-deductions.export"]},"driver-appeals":{"edit":["driver-appeals.update-status"],"assign":["driver-appeals.assign"],"export":["driver-appeals.export"]},"customer-care":{"create":["customer-care.create"],"edit":["customer-care.edit"],"assign":["customer-care.assign"],"close":["customer-care.close"],"export":["customer-care.export"]},"user-directory":{"synchronize":["user-management.edit-user"]},"driver-profile-requests":{"synchronize":["user-management.profile-requests.view"],"apply":["driver-profile.approve"]},"driver-reset-requests":{}}'::jsonb->m->a;
 IF p_action='read-status' THEN
  cap:='{"drivers":{"DATA":"drivers.view"},"fleet":{"DATA":"fleet.view"},"accidents":{"DATA":"accidents.view"},"breakdowns":{"DATA":"breakdowns.view"},"maintenance":{"DATA":"maintenance.overview.view","REQUESTS":"maintenance.requests.view"},"fuel":{"DATA":"fuel.view"},"tripcheck":{"DATA":"tripcheck.view","ANSWERS":"tripcheck.view"},"ncr":{"DATA":"ncr.records.view","DRIVER_SCORE":"ncr.scores.view","FINANCIAL_APPROVAL":"ncr.records.view","CATEGORIES":"ncr.records.view"},"penalties":{"DATA":"penalties.view"},"training":{"DATA":"training.sessions.view","SIGNOFFS":"training.attendance.view","OVERVIEW":"training.overview.view","ATTENDANCE":"training.attendance.view"},"driver-deductions":{"DATA":"driver-deductions.deductions.view","EXPENSES":"driver-deductions.expenses.view"},"driver-appeals":{"DATA":"driver-appeals.view"},"customer-care":{"DATA":"customer-care.view"},"driver-profile-requests":{"DATA":"user-management.profile-requests.view"},"user-directory":{"DATA":"user-management.view"},"driver-reset-requests":{"DATA":"user-management.view"}}'::jsonb->m->>coalesce(p_data->>'tab','DATA');IF cap IS NULL THEN RAISE EXCEPTION 'ACTION_DENIED';END IF;PERFORM taxiqaid_auth_api.admin_require(p_actor,cap,m IN ('user-directory','driver-profile-requests','driver-reset-requests'));
  RETURN jsonb_build_object('stable',NOT EXISTS(SELECT FROM taxiqaid_private.operational_write_receipts WHERE state NOT IN ('applied','conflict')) AND NOT EXISTS(SELECT FROM taxiqaid_private.operational_manual_windows WHERE status NOT IN ('complete','cancelled')),'revision',encode(sha256(convert_to(coalesce((SELECT string_agg(module_key||':'||tab_key||':'||source_sha256||':'||workbook_sha256,',' ORDER BY module_key,tab_key) FROM taxiqaid_private.operational_source_state),''),'UTF8')),'hex'));
 END IF;
 IF p_action='metadata' THEN IF p_data->>'kind' NOT IN ('accounts','requests','assignable-users') OR p_data->>'kind' IS NULL THEN RAISE EXCEPTION 'ACTION_DENIED';END IF;RETURN taxiqaid_auth_api.operational_admin_metadata(p_actor,p_data->>'kind',coalesce(p_data->'data','{}'));END IF;
 IF p_action LIKE 'manual-%' OR p_action='source-status' THEN
  PERFORM taxiqaid_auth_api.admin_require(p_actor,'user-management.edit-user',true);
 ELSE
  IF caps IS NULL OR jsonb_typeof(caps)<>'array' OR jsonb_array_length(caps)=0 THEN RAISE EXCEPTION 'ACTION_DENIED';END IF;
  FOR cap IN SELECT jsonb_array_elements_text(caps) LOOP PERFORM taxiqaid_auth_api.admin_require(p_actor,cap,m IN ('user-directory','driver-profile-requests','driver-reset-requests'));END LOOP;
 END IF;
 IF a='review-financial' THEN PERFORM taxiqaid_auth_api.operational_admin_metadata(p_actor,'finance-authorize','{}');END IF;
 IF p_action='ready' THEN RETURN jsonb_build_object('version',3,'allowed',NOT EXISTS(SELECT FROM taxiqaid_private.operational_manual_windows WHERE status NOT IN ('complete','cancelled')));END IF;
 -- An advisory transaction lock closes the race between manual-window acquisition and an application claim.
 PERFORM pg_advisory_xact_lock(158345671,3);
 IF p_action='source-status' THEN RETURN jsonb_build_object('version',3,'manual',EXISTS(SELECT FROM taxiqaid_private.operational_manual_windows WHERE status NOT IN ('complete','cancelled')));END IF;
 IF p_action LIKE 'manual-%' THEN
  IF p_action NOT IN ('manual-begin','manual-status','manual-capture','manual-open','manual-prepare','manual-before','manual-confirm','manual-finish','manual-cancel') THEN RAISE EXCEPTION 'ACTION_DENIED';END IF;
  op:=(p_data->>'operation')::uuid;IF op IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST';END IF;
  IF p_action='manual-begin' THEN
   IF EXISTS(SELECT FROM taxiqaid_private.operational_write_receipts WHERE state NOT IN ('applied','conflict')) THEN RAISE EXCEPTION 'UNRESOLVED_OPERATION';END IF;
   IF jsonb_typeof(p_data->'scope') IS DISTINCT FROM 'array' OR jsonb_array_length(p_data->'scope') NOT BETWEEN 1 AND 16 OR EXISTS(SELECT FROM jsonb_array_elements_text(p_data->'scope') v WHERE v NOT IN ('drivers','fleet','accidents','breakdowns','maintenance','fuel','tripcheck','ncr','penalties','training','driver-deductions','driver-appeals','customer-care','driver-profile-requests','user-directory','driver-reset-requests')) THEN RAISE EXCEPTION 'INVALID_SCOPE';END IF;
   INSERT INTO taxiqaid_private.operational_manual_windows(operation_id,actor_uid,status,scope) VALUES(op,p_actor,'capturing',p_data->'scope');
  END IF;
  SELECT * INTO w FROM taxiqaid_private.operational_manual_windows WHERE operation_id=op FOR UPDATE;
  IF NOT FOUND OR w.actor_uid<>p_actor THEN RAISE EXCEPTION 'MANUAL_WINDOW_NOT_FOUND';END IF;
  IF p_action='manual-capture' THEN
   IF w.status<>'capturing' OR NOT(w.scope ? m) OR jsonb_typeof(p_data->'snapshot') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'INVALID_MANUAL_STATE';END IF;
   IF EXISTS(SELECT FROM taxiqaid_private.operational_source_state s WHERE s.module_key=m AND s.initialized AND ((p_data->'snapshot'->s.tab_key->>'hash') IS DISTINCT FROM s.source_sha256 OR (p_data->'snapshot'->s.tab_key->>'workbookHash') IS DISTINCT FROM s.workbook_sha256)) THEN RAISE EXCEPTION 'SOURCE_RECONCILIATION_REQUIRED';END IF;
   UPDATE taxiqaid_private.operational_manual_windows SET snapshots=jsonb_set(snapshots,ARRAY[m],p_data->'snapshot') WHERE operation_id=op;
  ELSIF p_action='manual-open' THEN
   IF w.status<>'capturing' OR EXISTS(SELECT FROM jsonb_array_elements_text(w.scope) s WHERE NOT(w.snapshots ? s)) THEN RAISE EXCEPTION 'SNAPSHOTS_INCOMPLETE';END IF;
   UPDATE taxiqaid_private.operational_manual_windows SET status='open' WHERE operation_id=op;
  ELSIF p_action='manual-prepare' THEN
   IF w.status NOT IN ('open','prepared') OR NOT(w.scope ? m) OR jsonb_typeof(p_data->'plan') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'INVALID_MANUAL_STATE';END IF;
   UPDATE taxiqaid_private.operational_manual_windows SET plans=jsonb_set(plans,ARRAY[m],p_data->'plan'),status='prepared' WHERE operation_id=op;
  ELSIF p_action='manual-before' THEN
   IF w.status NOT IN ('prepared','applying') OR p_data->'editorsStopped' IS DISTINCT FROM 'true'::jsonb OR w.pending_source IS NOT NULL OR NOT(w.plans ? m) THEN RAISE EXCEPTION 'INVALID_MANUAL_STATE';END IF;
   UPDATE taxiqaid_private.operational_manual_windows SET status='applying',pending_source=m WHERE operation_id=op;
  ELSIF p_action='manual-confirm' THEN
   IF w.status<>'applying' OR w.pending_source IS DISTINCT FROM m THEN RAISE EXCEPTION 'INVALID_MANUAL_STATE';END IF;
   FOR tab IN SELECT * FROM jsonb_array_elements(w.plans->m->'tabs') LOOP
    INSERT INTO taxiqaid_private.operational_source_state VALUES(m,tab->>'tab',tab->>'afterHash',true,clock_timestamp(),w.plans->m->>'workbookHash') ON CONFLICT(module_key,tab_key) DO UPDATE SET source_sha256=excluded.source_sha256,initialized=true,updated_at=excluded.updated_at,workbook_sha256=excluded.workbook_sha256;
   END LOOP;
   FOR cap IN SELECT jsonb_object_keys(coalesce(w.plans->m->'highWater','{}')) LOOP IF cap<>m AND NOT(m='customer-care' AND cap~'^customer-care:[0-9]{8}$') THEN RAISE EXCEPTION 'UNAPPROVED_SEQUENCE';END IF;INSERT INTO taxiqaid_private.operational_sequences VALUES(cap,(w.plans->m->'highWater'->>cap)::bigint) ON CONFLICT(module_key) DO UPDATE SET last_value=greatest(operational_sequences.last_value,excluded.last_value);END LOOP;
   UPDATE taxiqaid_private.operational_manual_windows SET pending_source=NULL,confirmed_sources=confirmed_sources+1,plans=plans||jsonb_build_object(m,(plans->m)||'{"confirmed":true}'::jsonb) WHERE operation_id=op;
  ELSIF p_action='manual-finish' THEN
   IF w.status NOT IN ('prepared','applying') OR w.pending_source IS NOT NULL OR EXISTS(SELECT FROM jsonb_array_elements_text(w.scope) s WHERE (w.plans->s->>'confirmed') IS DISTINCT FROM 'true') THEN RAISE EXCEPTION 'MANUAL_RECONCILIATION_INCOMPLETE';END IF;
   UPDATE taxiqaid_private.operational_manual_windows SET status='complete' WHERE operation_id=op;
  ELSIF p_action='manual-cancel' THEN
   IF w.status NOT IN ('capturing','open','prepared') OR p_data->'unchanged' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION 'MANUAL_CANCELLATION_UNSAFE';END IF;
   UPDATE taxiqaid_private.operational_manual_windows SET status='cancelled' WHERE operation_id=op;
  END IF;
  SELECT * INTO w FROM taxiqaid_private.operational_manual_windows WHERE operation_id=op;
  RETURN jsonb_build_object('version',3,'status',w.status,'scope',w.scope,'snapshots',w.snapshots,'plans',w.plans,'pendingSource',w.pending_source,'confirmedSources',w.confirmed_sources);
 END IF;
 IF EXISTS(SELECT FROM taxiqaid_private.operational_manual_windows WHERE status NOT IN ('complete','cancelled')) THEN RAISE EXCEPTION 'MANUAL_IMPORT_IN_PROGRESS';END IF;
 IF p_data->>'operation' IS NULL OR p_data->>'sha' IS NULL OR p_data->>'sha'!~'^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'INVALID_REQUEST';END IF;
 op:=(p_data->>'operation')::uuid;
 IF p_action='claim' THEN
  IF p_data->>'recordId' IS NULL OR length(p_data->>'recordId') NOT BETWEEN 1 AND 128 OR jsonb_typeof(p_data->'version') IS DISTINCT FROM 'number' OR (p_data->>'version')!~'^[0-9]{1,9}$' THEN RAISE EXCEPTION 'INVALID_REQUEST';END IF;
  BEGIN
   INSERT INTO taxiqaid_private.operational_write_receipts(operation_id,actor_uid,record_id,expected_version,request_sha256,claim_key,state,module_key,action_key,reserved_id)
    VALUES(op,p_actor,p_data->>'recordId',(p_data->>'version')::integer,p_data->>'sha',gen_random_uuid(),'claimed',m,a,CASE WHEN (a IN ('create','accept','synchronize','refresh-calculations') OR a='apply' AND m='driver-deductions') OR left(p_data->>'recordId',3)='ro-' THEN gen_random_uuid()::text ELSE p_data->>'recordId' END);fresh:=true;
  EXCEPTION WHEN unique_violation THEN NULL;END;
  SELECT * INTO r FROM taxiqaid_private.operational_write_receipts WHERE operation_id=op FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WRITE_BUSY';END IF;
  IF r.actor_uid<>p_actor OR r.module_key<>m OR r.action_key<>a OR r.request_sha256<>p_data->>'sha' OR r.record_id<>p_data->>'recordId' OR r.expected_version<>(p_data->>'version')::integer THEN RAISE EXCEPTION 'OPERATION_REUSED';END IF;
  IF fresh AND a='create' AND m='customer-care' THEN
   IF NOT EXISTS(SELECT FROM taxiqaid_private.operational_source_state WHERE module_key=m AND tab_key='DATA' AND initialized) THEN RAISE EXCEPTION 'SOURCE_RECONCILIATION_REQUIRED';END IF;
   prefix:=to_char(r.created_at AT TIME ZONE 'Asia/Riyadh','YYYYMMDD');
   INSERT INTO taxiqaid_private.operational_sequences VALUES(m||':'||prefix,1) ON CONFLICT(module_key) DO UPDATE SET last_value=operational_sequences.last_value+1 RETURNING last_value INTO seq;IF seq>9999 THEN RAISE EXCEPTION 'DAILY_CASE_SEQUENCE_EXHAUSTED';END IF;
   UPDATE taxiqaid_private.operational_write_receipts SET reserved_visible_id='CS-'||prefix||'-'||lpad(seq::text,4,'0') WHERE operation_id=op;
 ELSIF fresh AND a IN ('create','accept') AND m IN ('accidents','breakdowns','maintenance','ncr') THEN
   SELECT CASE m WHEN 'accidents' THEN 'ACD-' WHEN 'breakdowns' THEN 'BDW-' WHEN 'maintenance' THEN 'MTN-' ELSE 'NCT-' END,CASE WHEN m='maintenance' THEN 6 ELSE 5 END INTO prefix,width;
   IF NOT EXISTS(SELECT FROM taxiqaid_private.operational_source_state WHERE module_key=m AND tab_key='DATA' AND initialized) OR NOT EXISTS(SELECT FROM taxiqaid_private.operational_sequences WHERE module_key=m) THEN RAISE EXCEPTION 'SOURCE_RECONCILIATION_REQUIRED';END IF;
   INSERT INTO taxiqaid_private.operational_sequences VALUES(m,1) ON CONFLICT(module_key) DO UPDATE SET last_value=operational_sequences.last_value+1 RETURNING last_value INTO seq;
   UPDATE taxiqaid_private.operational_write_receipts SET reserved_visible_id=prefix||lpad(seq::text,greatest(width,length(seq::text)),'0') WHERE operation_id=op;
  ELSIF NOT fresh AND r.state IN ('planned','uncertain') AND r.pending_step=-1 THEN
   UPDATE taxiqaid_private.operational_write_receipts SET claim_key=gen_random_uuid(),state='planned' WHERE operation_id=op;fresh:=true;
  END IF;
 ELSIF p_action IN ('seal','before-step','confirm-step','finish','recover-step','recovery-resume','reject-step') THEN
  SELECT * INTO r FROM taxiqaid_private.operational_write_receipts WHERE operation_id=op FOR UPDATE;
  IF NOT FOUND OR (r.actor_uid<>p_actor AND p_data->'recovery' IS DISTINCT FROM 'true'::jsonb) OR r.module_key<>m OR r.action_key<>a OR r.request_sha256<>p_data->>'sha' THEN RAISE EXCEPTION 'OPERATION_NOT_FOUND';END IF;
  IF p_action='recovery-resume' THEN
   IF p_data->'recovery' IS DISTINCT FROM 'true'::jsonb OR r.state NOT IN ('planned','uncertain') OR r.pending_step<>-1 THEN RAISE EXCEPTION 'INVALID_RECOVERY';END IF;
   UPDATE taxiqaid_private.operational_write_receipts SET state='planned',claim_key=gen_random_uuid(),recovery_actor_uid=p_actor WHERE operation_id=op;fresh:=true;
  ELSIF p_action='recover-step' THEN
   step:=(p_data->>'step')::integer;IF r.state NOT IN ('sent','uncertain') OR r.pending_step IS DISTINCT FROM step OR step IS DISTINCT FROM r.confirmed_steps THEN RAISE EXCEPTION 'INVALID_RECOVERY';END IF;
   UPDATE taxiqaid_private.operational_write_receipts SET confirmed_steps=confirmed_steps+1,pending_step=-1,state='planned',recovery_actor_uid=CASE WHEN p_data->'recovery'='true'::jsonb THEN p_actor ELSE recovery_actor_uid END,claim_key=gen_random_uuid() WHERE operation_id=op;fresh:=true;
  ELSE
   IF r.state='applied' AND p_action='finish' THEN RETURN jsonb_build_object('state','applied');END IF;
   IF p_data->>'key' IS DISTINCT FROM r.claim_key::text AND NOT coalesce(p_action='finish' AND p_data->>'state'='applied' AND p_data->'reconcile'='true'::jsonb,false) THEN RAISE EXCEPTION 'CLAIM_REQUIRED';END IF;
   IF p_action='seal' THEN
    IF r.state<>'claimed' OR r.plan IS NOT NULL OR jsonb_typeof(p_data->'plan') IS DISTINCT FROM 'object' OR jsonb_typeof(p_data->'plan'->'steps') IS DISTINCT FROM 'array' OR jsonb_array_length(p_data->'plan'->'steps') NOT BETWEEN 1 AND 8 THEN RAISE EXCEPTION 'INVALID_PLAN';END IF;
    IF p_data->'plan'->>'version' IS DISTINCT FROM '3' OR p_data->'plan'->'result'->>'recordId' IS DISTINCT FROM r.reserved_id OR (p_data->'plan'->'result'->>'version')::integer IS DISTINCT FROM (CASE WHEN a IN ('create','accept','synchronize','refresh-calculations') OR a='apply' AND m='driver-deductions' THEN 1 ELSE r.expected_version+1 END) OR ((SELECT count(DISTINCT v->>'module') FROM jsonb_array_elements(p_data->'plan'->'steps') v)<>jsonb_array_length(p_data->'plan'->'steps')) OR (p_data->'plan'->'profileProof' IS NOT NULL AND p_data->'plan'->'profileProof'<>'null'::jsonb AND NOT(m='driver-profile-requests' AND a='apply')) THEN RAISE EXCEPTION 'INVALID_PLAN';END IF;
    FOR item IN SELECT * FROM jsonb_array_elements(p_data->'plan'->'steps') LOOP
     IF NOT coalesce(('{"drivers":["drivers","fleet"],"accidents":["accidents","maintenance","drivers","fleet"],"breakdowns":["breakdowns","maintenance"],"maintenance":["maintenance","accidents","breakdowns","fleet"],"fuel":["fuel","driver-deductions"],"tripcheck":["tripcheck","fleet"],"ncr":["ncr","driver-deductions"],"penalties":["penalties","driver-deductions"],"training":["training"],"driver-deductions":["driver-deductions"],"driver-appeals":["driver-appeals"],"customer-care":["customer-care"],"user-directory":["user-directory"],"driver-profile-requests":["driver-profile-requests","drivers","fleet"],"driver-reset-requests":[]}'::jsonb->m ? (item->>'module')),false) OR jsonb_typeof(item->'tabs') IS DISTINCT FROM 'array' OR jsonb_array_length(item->'tabs')=0 THEN RAISE EXCEPTION 'UNAPPROVED_TARGET';END IF;
     FOR tab IN SELECT * FROM jsonb_array_elements(item->'tabs') LOOP
      IF tab->>'tab' IN ('CHANGE_LOG','CATEGORIES','OVERVIEW','ATTENDANCE') OR NOT coalesce('{"drivers":{"DATA":"drivers.view"},"fleet":{"DATA":"fleet.view"},"accidents":{"DATA":"accidents.view"},"breakdowns":{"DATA":"breakdowns.view"},"maintenance":{"DATA":"maintenance.overview.view","REQUESTS":"maintenance.requests.view"},"fuel":{"DATA":"fuel.view"},"tripcheck":{"DATA":"tripcheck.view","ANSWERS":"tripcheck.view"},"ncr":{"DATA":"ncr.records.view","DRIVER_SCORE":"ncr.scores.view","FINANCIAL_APPROVAL":"ncr.records.view","CATEGORIES":"ncr.records.view"},"penalties":{"DATA":"penalties.view"},"training":{"DATA":"training.sessions.view","SIGNOFFS":"training.attendance.view","OVERVIEW":"training.overview.view","ATTENDANCE":"training.attendance.view"},"driver-deductions":{"DATA":"driver-deductions.deductions.view","EXPENSES":"driver-deductions.expenses.view"},"driver-appeals":{"DATA":"driver-appeals.view"},"customer-care":{"DATA":"customer-care.view"},"driver-profile-requests":{"DATA":"user-management.profile-requests.view"},"user-directory":{"DATA":"user-management.view"},"driver-reset-requests":{"DATA":"user-management.view"}}'::jsonb->(item->>'module') ? (tab->>'tab'),false) THEN RAISE EXCEPTION 'TAB_DENIED';END IF;
      IF NOT EXISTS(SELECT FROM taxiqaid_private.operational_source_state WHERE module_key=item->>'module' AND tab_key=tab->>'tab' AND initialized AND source_sha256=tab->>'beforeHash' AND workbook_sha256=item->>'workbookHash') THEN RAISE EXCEPTION 'SOURCE_RECONCILIATION_REQUIRED';END IF;
     END LOOP;
    END LOOP;
    IF m IN ('accidents','breakdowns') AND EXISTS(SELECT FROM jsonb_array_elements(p_data->'plan'->'steps') v WHERE v->>'module'='maintenance') THEN PERFORM taxiqaid_auth_api.admin_require(p_actor,m||'.send-maintenance',false);END IF;
    UPDATE taxiqaid_private.operational_write_receipts SET plan=p_data->'plan',state='planned' WHERE operation_id=op;
   ELSIF p_action='before-step' THEN
    step:=(p_data->>'step')::integer;IF r.state<>'planned' OR r.pending_step<>-1 OR step IS DISTINCT FROM r.confirmed_steps OR step>=jsonb_array_length(r.plan->'steps') THEN RAISE EXCEPTION 'INVALID_TRANSITION';END IF;
    UPDATE taxiqaid_private.operational_write_receipts SET state='sent',pending_step=step WHERE operation_id=op;
   ELSIF p_action='reject-step' THEN
    step:=(p_data->>'step')::integer;IF r.state<>'sent' OR step IS DISTINCT FROM r.pending_step OR step IS DISTINCT FROM r.confirmed_steps OR p_data->'definiteRejection' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION 'INVALID_TRANSITION';END IF;
    UPDATE taxiqaid_private.operational_write_receipts SET state='planned',pending_step=-1 WHERE operation_id=op;
   ELSIF p_action='confirm-step' THEN
    step:=(p_data->>'step')::integer;IF r.state<>'sent' OR step IS DISTINCT FROM r.pending_step OR step IS DISTINCT FROM r.confirmed_steps THEN RAISE EXCEPTION 'INVALID_TRANSITION';END IF;
    UPDATE taxiqaid_private.operational_write_receipts SET state='planned',confirmed_steps=confirmed_steps+1,pending_step=-1 WHERE operation_id=op;
   ELSIF p_action='finish' THEN
    IF p_data->>'state'='conflict' AND r.state IN ('claimed','planned') AND r.confirmed_steps=0 AND r.pending_step=-1 THEN UPDATE taxiqaid_private.operational_write_receipts SET state='conflict' WHERE operation_id=op;
    ELSIF p_data->>'state'='uncertain' AND r.state IN ('sent','planned','uncertain') AND r.plan IS NOT NULL THEN UPDATE taxiqaid_private.operational_write_receipts SET state='uncertain' WHERE operation_id=op;
    ELSIF p_data->>'state'='applied' AND r.plan IS NOT NULL AND (r.confirmed_steps=jsonb_array_length(r.plan->'steps') AND r.pending_step=-1 OR p_data->'reconcile'='true'::jsonb) THEN
     IF p_data->'result' IS DISTINCT FROM r.plan->'result' THEN RAISE EXCEPTION 'RESULT_MISMATCH';END IF;
     IF r.plan->'profileProof' IS NOT NULL AND r.plan->'profileProof'<>'null'::jsonb THEN PERFORM taxiqaid_auth_api.operational_admin_metadata(p_actor,'acknowledge',(r.plan->'profileProof')||jsonb_build_object('operation',op));END IF;
     FOR item IN SELECT * FROM jsonb_array_elements(r.plan->'steps') LOOP FOR tab IN SELECT * FROM jsonb_array_elements(item->'tabs') LOOP
      UPDATE taxiqaid_private.operational_source_state SET source_sha256=tab->>'afterHash',updated_at=clock_timestamp() WHERE module_key=item->>'module' AND tab_key=tab->>'tab';
     END LOOP;END LOOP;
     UPDATE taxiqaid_private.operational_write_receipts SET state='applied',recovery_actor_uid=CASE WHEN p_data->'recovery'='true'::jsonb THEN p_actor ELSE recovery_actor_uid END,result=p_data->'result',result_record_id=p_data->'result'->>'recordId',result_version=(p_data->'result'->>'version')::integer,pending_step=-1 WHERE operation_id=op;
    ELSE RAISE EXCEPTION 'INVALID_TRANSITION';END IF;
   END IF;
  END IF;
 ELSE RAISE EXCEPTION 'ACTION_DENIED';END IF;
 UPDATE taxiqaid_private.operational_write_receipts SET updated_at=clock_timestamp() WHERE operation_id=op;
 SELECT * INTO r FROM taxiqaid_private.operational_write_receipts WHERE operation_id=op;
 RETURN jsonb_build_object('version',3,'is_new',fresh,'state',r.state,'key',CASE WHEN fresh THEN r.claim_key ELSE NULL END,'id',r.reserved_id,'instant',r.created_at,'visibleId',r.reserved_visible_id,'confirmedSteps',r.confirmed_steps,'pendingStep',r.pending_step,'plan',r.plan,'result',r.result);
END $$;
REVOKE ALL ON FUNCTION taxiqaid_auth_api.operational_dispatch_v3(uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role,taxiqaid_operational_login;
GRANT EXECUTE ON FUNCTION taxiqaid_auth_api.operational_dispatch_v3(uuid,text,jsonb) TO taxiqaid_operational_backend;
SET LOCAL ROLE postgres;
REVOKE CREATE ON SCHEMA taxiqaid_private,taxiqaid_auth_api FROM taxiqaid_operational_owner;
REVOKE taxiqaid_operational_owner FROM postgres GRANTED BY postgres RESTRICT;
DO $$ BEGIN
 IF EXISTS((SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members WHERE roleid='taxiqaid_operational_owner'::regrole EXCEPT SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM operational_v3_memberships) UNION ALL (SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM operational_v3_memberships EXCEPT SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members WHERE roleid='taxiqaid_operational_owner'::regrole)) OR has_schema_privilege('taxiqaid_operational_owner','taxiqaid_auth_api','CREATE') OR has_schema_privilege('taxiqaid_operational_owner','taxiqaid_private','CREATE') THEN RAISE EXCEPTION 'TEMPORARY_PRIVILEGES_REMAIN';END IF;
END $$;
COMMIT;
