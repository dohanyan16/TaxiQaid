-- REVIEW ONLY. Drivers-only RPC boundary after SQL 03; no live execution or activation.
BEGIN;
SET LOCAL lock_timeout='3s';SET LOCAL statement_timeout='30s';
DO $$ BEGIN
 IF current_user<>'postgres' OR session_user<>'postgres' OR (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) THEN RAISE EXCEPTION 'ORDINARY_POSTGRES_REQUIRED';END IF;
 IF to_regprocedure('taxiqaid_auth_api.operational_dispatch_drivers(uuid,text,jsonb)') IS NOT NULL THEN RAISE EXCEPTION 'DRIVERS_SCOPE_ALREADY_EXISTS';END IF;
 IF NOT EXISTS(SELECT FROM pg_proc WHERE oid='taxiqaid_auth_api.operational_dispatch_v3(uuid,text,jsonb)'::regprocedure AND proowner='taxiqaid_operational_owner'::regrole AND prosecdef AND array_length(proconfig,1)=2 AND 'row_security=on'=ANY(proconfig) AND EXISTS(SELECT FROM unnest(proconfig)c WHERE c IN ('search_path=pg_catalog, pg_temp','search_path=pg_catalog,pg_temp')) AND encode(sha256(convert_to(replace(prosrc,E'\r\n',E'\n'),'UTF8')),'hex')='5b1490bcbbb1aa0004c53d8d1537174a6626547699632a45dce10de0c3c05a0d') THEN RAISE EXCEPTION 'V3_SOURCE_REVIEW_REQUIRED';END IF;
 IF has_schema_privilege('taxiqaid_operational_owner','taxiqaid_auth_api','CREATE') THEN RAISE EXCEPTION 'UNEXPECTED_EXISTING_CREATE';END IF;
END $$;
CREATE TEMP TABLE drivers_scope_memberships ON COMMIT DROP AS SELECT * FROM pg_auth_members WHERE roleid='taxiqaid_operational_owner'::regrole;
DO $$ BEGIN IF EXISTS(SELECT FROM drivers_scope_memberships WHERE member<>'postgres'::regrole OR grantor<>'supabase_admin'::regrole OR NOT admin_option OR inherit_option OR set_option) THEN RAISE EXCEPTION 'UNEXPECTED_MANAGED_MEMBERSHIP';END IF;END $$;
GRANT taxiqaid_operational_owner TO postgres WITH ADMIN FALSE,INHERIT FALSE,SET TRUE GRANTED BY postgres;
GRANT CREATE ON SCHEMA taxiqaid_auth_api TO taxiqaid_operational_owner;
SET LOCAL ROLE taxiqaid_operational_owner;
LOCK TABLE taxiqaid_private.operational_write_receipts,taxiqaid_private.operational_manual_windows IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS(SELECT FROM taxiqaid_private.operational_write_receipts WHERE state NOT IN ('applied','conflict')) OR EXISTS(SELECT FROM taxiqaid_private.operational_manual_windows WHERE status NOT IN ('complete','cancelled')) THEN RAISE EXCEPTION 'UNRESOLVED_OPERATION';END IF;
END $$;
CREATE FUNCTION taxiqaid_auth_api.operational_dispatch_drivers(p_actor uuid,p_action text,p_data jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET row_security=on AS $$
DECLARE r taxiqaid_private.operational_write_receipts%ROWTYPE;result jsonb;
BEGIN
 IF p_data IS NULL OR p_action IS NULL OR p_data->>'actor' IS DISTINCT FROM p_actor::text THEN RAISE EXCEPTION 'ACTION_DENIED';END IF;
 IF p_action IN ('read-status','source-status') OR p_action LIKE 'manual-%' THEN
  IF p_data->>'module' IS NULL OR p_data->>'module' NOT IN ('drivers','fleet') THEN RAISE EXCEPTION 'ACTION_DENIED';END IF;
  IF p_action='manual-begin' AND (p_data->'scope' IS NULL OR jsonb_typeof(p_data->'scope')<>'array' OR jsonb_array_length(p_data->'scope')<>2 OR NOT(p_data->'scope' @> '["drivers","fleet"]'::jsonb)) THEN RAISE EXCEPTION 'ACTION_DENIED';END IF;
 ELSIF p_action IN ('recovery-list','recovery-inspect') THEN
  IF p_action='recovery-inspect' THEN SELECT * INTO STRICT r FROM taxiqaid_private.operational_write_receipts WHERE operation_id=(p_data->>'operation')::uuid;IF r.module_key<>'drivers' OR r.action_key<>'edit' THEN RAISE EXCEPTION 'ACTION_DENIED';END IF;END IF;
 ELSIF p_action IN ('ready','claim','seal','before-step','confirm-step','reject-step','recover-step','recovery-resume','finish') THEN
  IF p_data->>'module' IS DISTINCT FROM 'drivers' OR p_data->>'action' IS DISTINCT FROM 'edit' THEN RAISE EXCEPTION 'ACTION_DENIED';END IF;
  IF p_action='seal' AND (p_data->'plan'->'profileProof' IS NOT NULL AND p_data->'plan'->'profileProof'<>'null'::jsonb OR EXISTS(SELECT FROM jsonb_array_elements(p_data->'plan'->'steps') s WHERE s->>'module' NOT IN ('drivers','fleet') OR s->>'module' IS NULL OR EXISTS(SELECT FROM jsonb_array_elements(s->'tabs') t WHERE t->>'tab' IS DISTINCT FROM 'DATA'))) THEN RAISE EXCEPTION 'ACTION_DENIED';END IF;
 ELSE RAISE EXCEPTION 'ACTION_DENIED';END IF;
 result:=taxiqaid_auth_api.operational_dispatch_v3(p_actor,p_action,p_data);
 IF p_action='recovery-list' THEN SELECT coalesce(jsonb_agg(v),'[]'::jsonb) INTO result FROM jsonb_array_elements(result) v WHERE v->>'module'='drivers' AND v->>'action'='edit';END IF;
 RETURN result;
END
$$;
REVOKE ALL ON FUNCTION taxiqaid_auth_api.operational_dispatch_drivers(uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role,taxiqaid_operational_login;
GRANT EXECUTE ON FUNCTION taxiqaid_auth_api.operational_dispatch_drivers(uuid,text,jsonb) TO taxiqaid_operational_backend;
REVOKE EXECUTE ON FUNCTION taxiqaid_auth_api.operational_dispatch_v3(uuid,text,jsonb) FROM taxiqaid_operational_backend;
SET LOCAL ROLE postgres;
REVOKE CREATE ON SCHEMA taxiqaid_auth_api FROM taxiqaid_operational_owner;
REVOKE taxiqaid_operational_owner FROM postgres GRANTED BY postgres RESTRICT;
DO $$ BEGIN
 IF EXISTS((SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members WHERE roleid='taxiqaid_operational_owner'::regrole EXCEPT SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM drivers_scope_memberships) UNION ALL (SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM drivers_scope_memberships EXCEPT SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members WHERE roleid='taxiqaid_operational_owner'::regrole)) OR has_schema_privilege('taxiqaid_operational_owner','taxiqaid_auth_api','CREATE') OR has_function_privilege('taxiqaid_operational_backend','taxiqaid_auth_api.operational_dispatch_v3(uuid,text,jsonb)','EXECUTE') OR NOT has_function_privilege('taxiqaid_operational_backend','taxiqaid_auth_api.operational_dispatch_drivers(uuid,text,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'DRIVERS_SCOPE_CLEANUP_FAILED';END IF;
END $$;
COMMIT;
