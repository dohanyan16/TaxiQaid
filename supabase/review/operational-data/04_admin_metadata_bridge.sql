-- REVIEW ONLY. Apply after SQL 03. No Auth mutation, credentials, permissions or Driver activation.
BEGIN;
SET LOCAL lock_timeout='3s'; SET LOCAL statement_timeout='30s';
DO $$ BEGIN
 IF current_user<>'postgres' OR session_user<>'postgres' OR (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) OR current_setting('server_version_num')::integer<160000 THEN RAISE EXCEPTION 'ORDINARY_POSTGRES_16_REQUIRED';END IF;
 IF to_regprocedure('taxiqaid_auth_api.operational_dispatch_v3(uuid,text,jsonb)') IS NULL OR to_regprocedure('taxiqaid_auth_api.operational_admin_metadata(uuid,text,jsonb)') IS NOT NULL THEN RAISE EXCEPTION 'BRIDGE_BASELINE_REVIEW_REQUIRED';END IF;
 IF has_schema_privilege('taxiqaid_user_admin_owner','taxiqaid_auth_api','CREATE') THEN RAISE EXCEPTION 'UNEXPECTED_EXISTING_CREATE';END IF;
 IF NOT EXISTS(SELECT FROM pg_class WHERE oid='taxiqaid_private.driver_profile_requests'::regclass AND relowner='taxiqaid_user_admin_owner'::regrole AND relrowsecurity AND relforcerowsecurity) THEN RAISE EXCEPTION 'PRIVATE_REQUEST_SECURITY_REQUIRED';END IF;
 IF (SELECT count(*) FROM pg_constraint WHERE conrelid='taxiqaid_private.driver_profile_requests'::regclass AND contype='c' AND pg_get_expr(conbin,conrelid) LIKE '%approved_pending_application%')<>1 THEN RAISE EXCEPTION 'REQUEST_STATUS_REVIEW_REQUIRED';END IF;
 IF EXISTS(SELECT FROM pg_roles WHERE rolname='taxiqaid_user_admin_owner' AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication OR rolinherit)) THEN RAISE EXCEPTION 'UNSAFE_OWNER';END IF;
END $$;
CREATE TEMP TABLE operational_admin_memberships ON COMMIT DROP AS SELECT * FROM pg_auth_members WHERE roleid='taxiqaid_user_admin_owner'::regrole;
DO $$ BEGIN IF EXISTS(SELECT FROM operational_admin_memberships WHERE member<>'postgres'::regrole OR grantor<>'supabase_admin'::regrole OR NOT admin_option OR inherit_option OR set_option) THEN RAISE EXCEPTION 'UNEXPECTED_MANAGED_MEMBERSHIP';END IF;END $$;
GRANT taxiqaid_user_admin_owner TO postgres WITH ADMIN FALSE,INHERIT FALSE,SET TRUE GRANTED BY postgres;
GRANT CREATE ON SCHEMA taxiqaid_auth_api TO taxiqaid_user_admin_owner;
SET LOCAL ROLE taxiqaid_user_admin_owner;
-- Preserve the original approved states and records; add the durable application acknowledgement.
DO $$ DECLARE n name;BEGIN SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid='taxiqaid_private.driver_profile_requests'::regclass AND contype='c' AND pg_get_expr(conbin,conrelid) LIKE '%approved_pending_application%';EXECUTE format('ALTER TABLE taxiqaid_private.driver_profile_requests DROP CONSTRAINT %I',n);END $$;
ALTER TABLE taxiqaid_private.driver_profile_requests ADD CONSTRAINT driver_profile_requests_status_check CHECK(status IN ('pending','approved_pending_application','rejected','applied'));
CREATE FUNCTION taxiqaid_auth_api.operational_admin_metadata(p_actor uuid,p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET row_security=on AS $$
DECLARE result jsonb;r taxiqaid_private.driver_profile_requests%ROWTYPE;BEGIN
 IF p_actor IS NULL OR p_action IS NULL OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'INVALID_REQUEST';END IF;
 IF p_action='assignable-users' THEN
  PERFORM taxiqaid_auth_api.admin_require(p_actor,'customer-care.assign',false);
  SELECT coalesce(jsonb_agg(jsonb_build_object('uid',a.user_id,'fullName',a.full_name,'departments',coalesce((SELECT jsonb_agg(u.department_key ORDER BY u.department_key) FROM taxiqaid_private.user_departments u JOIN taxiqaid_private.departments d USING(department_key) WHERE u.user_id=a.user_id AND d.is_active),'[]')) ORDER BY a.user_id),'[]') INTO result FROM taxiqaid_private.user_accounts a JOIN taxiqaid_private.auth_login_identities i USING(user_id) WHERE a.account_type='management' AND a.status='active' AND i.is_enabled;RETURN result;
 END IF;
 IF p_action='finance-authorize' THEN
  PERFORM taxiqaid_auth_api.admin_require(p_actor,'ncr.edit',false);
  IF NOT EXISTS(SELECT FROM taxiqaid_private.user_accounts WHERE user_id=p_actor AND role_key='super_admin') AND NOT EXISTS(SELECT FROM taxiqaid_private.user_departments u JOIN taxiqaid_private.departments d USING(department_key) WHERE u.user_id=p_actor AND d.department_key='finance' AND d.is_active) THEN RAISE EXCEPTION 'FINANCE_REQUIRED';END IF;
  RETURN '{"allowed":true}'::jsonb;
 END IF;
 PERFORM taxiqaid_auth_api.admin_require(p_actor,CASE WHEN p_action='accounts' THEN 'user-management.edit-user' WHEN p_action='requests' THEN 'user-management.profile-requests.view' ELSE 'driver-profile.approve' END,true);
 IF p_action='accounts' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_object('uid',a.user_id,'username',a.username,'fullName',a.full_name,'contactEmail',m.contact_email,'role',a.role_key,'status',a.status,'departments',coalesce((SELECT jsonb_agg(u.department_key ORDER BY u.department_key) FROM taxiqaid_private.user_departments u JOIN taxiqaid_private.departments d USING(department_key) WHERE u.user_id=a.user_id AND d.is_active),'[]')) ORDER BY a.user_id),'[]') INTO result FROM taxiqaid_private.user_accounts a LEFT JOIN taxiqaid_private.user_admin_metadata m USING(user_id) WHERE a.account_type='management';RETURN result;
 ELSIF p_action='requests' THEN SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.id),'[]') INTO result FROM taxiqaid_private.driver_profile_requests q;RETURN result;
 ELSIF p_action='acknowledge' THEN
  SELECT * INTO STRICT r FROM taxiqaid_private.driver_profile_requests WHERE id=(p_data->>'id')::uuid FOR UPDATE;
  IF r.status='applied' AND r.version=(p_data->>'version')::bigint+1 AND r.proposed_value=p_data->>'proposed' AND r.field=p_data->>'field' THEN RETURN '{"applied":true}'::jsonb;END IF;
  IF r.status<>'approved_pending_application' OR r.version IS DISTINCT FROM (p_data->>'version')::bigint OR r.proposed_value IS DISTINCT FROM p_data->>'proposed' OR r.field IS DISTINCT FROM p_data->>'field' THEN RAISE EXCEPTION 'PRIVATE_REQUEST_CHANGED';END IF;
  UPDATE taxiqaid_private.driver_profile_requests SET status='applied',version=version+1 WHERE id=r.id;
  PERFORM taxiqaid_auth_api.admin_event((p_data->>'operation')::uuid,p_actor,'request-applied',r.id,'{}');PERFORM taxiqaid_auth_api.admin_mirror_request(r.id);RETURN '{"applied":true}'::jsonb;
 END IF;
 RAISE EXCEPTION 'ACTION_DENIED';
END $$;
REVOKE ALL ON FUNCTION taxiqaid_auth_api.operational_admin_metadata(uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role,taxiqaid_operational_login,taxiqaid_operational_backend,taxiqaid_auth_backend;
GRANT EXECUTE ON FUNCTION taxiqaid_auth_api.operational_admin_metadata(uuid,text,jsonb) TO taxiqaid_operational_owner;
SET LOCAL ROLE postgres;
REVOKE CREATE ON SCHEMA taxiqaid_auth_api FROM taxiqaid_user_admin_owner;
REVOKE taxiqaid_user_admin_owner FROM postgres GRANTED BY postgres RESTRICT;
DO $$ BEGIN
 IF EXISTS((SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members WHERE roleid='taxiqaid_user_admin_owner'::regrole EXCEPT SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM operational_admin_memberships) UNION ALL (SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM operational_admin_memberships EXCEPT SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members WHERE roleid='taxiqaid_user_admin_owner'::regrole)) OR has_schema_privilege('taxiqaid_user_admin_owner','taxiqaid_auth_api','CREATE') THEN RAISE EXCEPTION 'TEMPORARY_PRIVILEGES_REMAIN';END IF;
END $$;
COMMIT;
