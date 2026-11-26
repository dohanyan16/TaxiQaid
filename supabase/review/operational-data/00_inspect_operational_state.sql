-- READ-ONLY proposal. This file was not executed: hosted SQL inspection needs explicit approval.
BEGIN READ ONLY;
SELECT rolname,rolcanlogin,rolinherit,rolsuper,rolbypassrls,rolcreaterole FROM pg_catalog.pg_roles
WHERE rolname IN ('taxiqaid_operational_login','taxiqaid_operational_backend','taxiqaid_operational_owner');
SELECT n.nspname,c.relname,c.relrowsecurity,c.relforcerowsecurity,pg_catalog.pg_get_userbyid(c.relowner) AS owner
FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='taxiqaid_private' AND c.relname LIKE 'operational_%';
SELECT n.nspname,p.proname,pg_catalog.pg_get_function_identity_arguments(p.oid) AS signature,p.prosecdef,p.proconfig,
pg_catalog.pg_get_userbyid(p.proowner) AS owner,encode(sha256(convert_to(replace(p.prosrc,E'\r\n',E'\n'),'UTF8')),'hex') AS lf_body_sha256,encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') AS raw_body_sha256
FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='taxiqaid_auth_api' AND p.proname LIKE 'operational_%';
COMMIT;
