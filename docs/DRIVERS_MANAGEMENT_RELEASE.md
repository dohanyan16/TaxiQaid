# Drivers Management isolated release

Base: main `9c997f44eca15c8f9a479aed33c66da97dbc84e5`. Branch: `feat/drivers-management-release`. Reuses the v3 coordinator, Google adapter and manual initialization from PR #14 / `c6d2cf204852561e129c6045766bbe14ae194162`. PR #14 and its other module work are retained; do not merge that entire PR to publish this page.

## Implemented scope

Drivers has exactly three unchanged permission keys: `drivers.view`, `drivers.edit`, `drivers.export`; their User Management labels are View, Edit, Export Excel. Master retains 101 Management grants and six Driver-only denials. No Create/Delete Driver action exists.

Only Drivers search changes: Iqama, Full Name, Car Plate; partial/case-insensitive matching, normalized plate matching, leading zeros, multiple drivers per plate, searchable dropdown and explicit clear. Phone/passport/nationality/TID/status do not match. Other search configurations and operational page interfaces remain at the base version.

The editor preserves blank and legacy dropdown/date/phone values until explicitly replaced. Only eight editable fields are accepted server-side. Untouched values are not normalized or validated as new input. Save without changes sends no mutation, version or audit. Phone retains its country prefix; the license field accepts ISO dates and Not Yet. Out of Project initializes the Riyadh date, permits authorized date corrections while Out of Project, and clears when returning to Available/Unavailable. Cancel discards the draft. Invalid/definitively rejected saves preserve the draft; uncertain results retain the same operation and freeze editing. Confirmed saves refresh and reselect the record. Master can reconcile a pending Driver save after reload.

The existing source/identity hashes, global durable gate, per-step receipts and exact audit/data proofs are preserved. Google DATA batches update only changed cells and technical metadata; unrelated/read-only cells are not rewritten. Driver assignment changes recalculate only the affected existing Fleet assignments/availability, supporting multiple drivers. Each workbook's data and CHANGE_LOG are atomic; cross-workbook atomicity is not claimed. Ambiguous batches are never blindly resent.

## Riyadh timezone alias correction — prepared, not deployed

The owner obtained `properties.timeZone = "Antarctica/Syowa"` through a read-only Google Sheets API metadata request. Drivers returned HTTP 200, identity/header PASS and timezone REVIEW_REQUIRED while the visible setting was Riyadh and locale Spain. The deployed v14 implementation compared the identifier literally with `Asia/Riyadh`; it did not recognize the IANA link. This is a confirmed validator false positive, not evidence that the workbook's clock is wrong.

[IANA tzdb backward](https://data.iana.org/time-zones/tzdb/backward) explicitly contains `Link Asia/Riyadh Antarctica/Syowa`. The prepared validator accepts **exactly** `Asia/Riyadh` and `Antarctica/Syowa`. It does not accept arbitrary UTC+03 zones, fixed offsets, `Etc/GMT-3`, seasonal zones or other regional identifiers. It does not depend on Intl returning the same canonical name on different runtimes. `Asia/Riyadh` remains the internal operational reference for dates/calculations; the workbook setting and Spanish locale are not rewritten.

The existing protected Master-only inspect response gains `reportedTimeZone`, `referenceTimeZone` and `timezoneBasis`, without records, workbook IDs, tokens or account responses. The expected Syowa result after an approved deployment is `timezone=PASS`, `reportedTimeZone=Antarctica/Syowa`, `referenceTimeZone=Asia/Riyadh`, `timezoneBasis=IANA_RIYADH_LINK`. Missing/invalid/unapproved metadata remains REVIEW_REQUIRED. This new hosted result has **not** been executed or claimed PASS.

Technical initialization uses the same check before creating a maintenance window, before snapshots/preparation, before commit and during verification/finish. Every DATA batch also checks before sending. An invalid zone raises `SOURCE_TIMEZONE_REVIEW_REQUIRED`; it cannot initialize the source or send a DATA batch. Failed post-write verification retains reconciliation and is never mislabeled as an unsent write. External Google edits/settings remain subject to the existing quiet-editor requirement; these checks are not a Google compare-and-swap lock.

Owner-reported boot evidence is `GATE_DISABLED`, both flags false and `hasConnection=true`. The last field means the connection Secret is present, not that a restricted database connection was exercised while gates were disabled. No SQL, Secrets, flags, workbook changes, deployment or Pages publication is authorized by this correction. Deploy only the newly reviewed operational-data artifact after separate approval, preserving verify_jwt=true and closed gates, then rerun both metadata checks. Do not initialize either source until both pass.

## Deployment evidence — November 30, 2026

Read-only management API inspection: TaxiQaid `mqkflwsvnzcaylxtvsje`, operational-data v11, verify_jwt=true, bundle `79d3fd0b1e75504295f735c288077cc37a3a7f3b6993dba9a0651c01ca7c6324`. get-my-access v67, login-with-identifier v68 and manage-users v14 remain unchanged. Owner-reported Drivers/Fleet reads are retained evidence, not a new authenticated test. No current authenticated owner session is available to this execution.

Secret listing is unavailable through the connected tools. No missing Secret is established. No hosted SQL, deployments, Google writes, flag/Secret changes, account changes, merges or Pages publication were performed. Genuine production saving remains **PENDING** until the following approved procedure succeeds.

## One owner activation checklist

1. **Approve metadata inspection only first.** In Supabase Dashboard > TaxiQaid > SQL Editor, review/run `supabase/review/operational-data/00_inspect_operational_state.sql`. Keep its role/RLS/owner/ACL/fingerprint results private. Establish whether the restricted v2 coordinator exists and whether its metadata/fingerprints match the reviewed baseline. This metadata-only script does not expose private receipt rows or prove that no operation is pending; SQL 03 performs that mandatory check under the restricted owner and rolls back before DDL if one exists. Do not substitute observed hashes for expected hashes. SQL execution is not authorized by this repository change.
2. **Inspect existing configuration privately.** Reuse `TAXIQAID_DRIVERS_SHEET_ID`, `TAXIQAID_FLEET_SHEET_ID`, `TAXIQAID_GOOGLE_SERVICE_ACCOUNT_JSON`, restricted `TAXIQAID_OPERATIONAL_DB_URL`, optional `TAXIQAID_OPERATIONAL_DB_CA`, `TAXIQAID_OPERATIONAL_WRITES_ENABLED`, `TAXIQAID_GOOGLE_WRITERS_CONTROLLED`. Do not replace existing credentials. Confirm the same service account has Editor access to both existing workbooks, exact DATA/CHANGE_LOG headers and protected technical/audit ranges. Keep both write flags false during SQL/deployment. Never use broker/Admin/service-role SQL credentials as the operational connection.
3. **Approve the exact SQL installation separately.** Resolve existing pending operations first. Apply `02_write_receipts_rpc_review.sql` only if the coordinator/roles are truly absent; otherwise preserve them. Apply `03_domain_protocol_upgrade.sql`, then `05_drivers_release_scope.sql`. SQL 03 reuses the existing receipt roles/store and adds generic durable state/manual windows; SQL 05 removes backend EXECUTE on general v3 and exposes only a protected Drivers edit RPC with Fleet side effects and a two-book maintenance scope. Unrelated page writes are denied even if global flags are true. SQL 04 administrative metadata bridge is **not required** for this release. All proposals are transactional, retain counters/records and remove temporary privileges. Do not rerun SQL 01 or recreate existing roles. If a restricted credential is genuinely absent, approve its private provisioning separately.
4. **Approve deployment of operational-data only.** Paste the reviewed branch's generated `supabase/dashboard/operational-data.mjs` into the existing function; retain verify_jwt=true and closed gates. Verify deployed source/version. Do not deploy or modify login, access, manage-users, Cloudflare, Cron or any other function. From the existing signed-in Master console, after explicit hosted-read approval, use the helper below for two aggregate-only contract checks. It uses the current in-browser SDK session, never prints tokens or record responses.
5. **Approve a quiet technical initialization window.** Back up both existing workbooks and stop independent Google editors. Confirm existing IDs/versions and no unauthorized edits. Enable both approved writer flags only for initialization; the Drivers-only SQL/handler boundary remains enforced and uninitialized sources reject normal writes. Use the helper below to capture/open/prepare/commit/finish exactly `drivers` and `fleet`, with no business edits. The release rejects business edits/additions through maintenance; it permits technical initialization only. This allocates missing technical IDs/versions and audits initialization; it does not reset operational data. Preserve the operation reference privately. Master must keep the app frozen until every source is confirmed. Application locks cannot fence independent Google writers.
6. **Approve the isolated frontend release and bounded genuine test.** Review this branch's dedicated PR and green CI; merge only this Drivers release after approval, verify the exact main commit and Pages deployment. Use an explicitly approved existing operational Driver record/change; no synthetic production rows are authorized. In Master: search/select, Edit, change one approved field, Save, verify current DATA, version, CHANGE_LOG and selected profile. Separately approve an assignment change/unassigned transition and its Fleet audit. Verify Refresh, authorized Excel, no-op and Cancel without extra writes. Stop on any uncertainty/incorrect identity/field/permission/audit or unexpected workbook effect. Do not call this production PASS until those genuine checks succeed.

## Browser-only helpers — approval required before running

Run only in the existing production TaxiQaid tab while signed in as Master, following the checklist. No credential, account response or workbook value should be copied to chat.

```js
const driverControl = async body => {
  if (TaxiQaidAccess.getContext()?.role !== 'super_admin' || !TaxiQaidAccess.can('user-management.edit-user')) throw new Error('Master required');
  const uid = TaxiQaidAccess.getUid();
  const {data,error} = await supabaseClient.auth.getSession();
  if (error || !data?.session?.access_token) throw new Error('Session unavailable');
  if (TaxiQaidAccess.getUid() !== uid) throw new Error('Session changed');
  const reply = await fetch('https://mqkflwsvnzcaylxtvsje.supabase.co/functions/v1/operational-data', {
    method:'POST', headers:{Authorization:'Bearer '+data.session.access_token,apikey:TAXIQAID_DEDICATED_AUTH.publicKey,'Content-Type':'application/json'},
    body:JSON.stringify(body), cache:'no-store', credentials:'omit', redirect:'error', signal:AbortSignal.timeout(60000)
  });
  if (TaxiQaidAccess.getUid() !== uid) { await reply.body?.cancel(); throw new Error('Session changed'); }
  if (!reply.ok) { await reply.body?.cancel(); throw new Error('Stopped: HTTP '+reply.status); }
  return reply.json();
};
// Read-only: exactly two protected HTTP requests; online identity/access and Google reads occur internally.
for (const module of ['drivers','fleet']) {
  const result = await driverControl({module,action:'inspect'});
  const check = result.sources[0];
  console.log(module,{identity:check.identity,headers:check.headers,timezone:check.timezone,reportedTimeZone:check.reportedTimeZone,referenceTimeZone:check.referenceTimeZone,timezoneBasis:check.timezoneBasis,writePermission:'NOT_VERIFIED'});
}
```

After the independent initialization approval (9 protected HTTP requests; internal authenticated access, restricted SQL receipts and Google reads/technical writes are additional):

```js
const operation = crypto.randomUUID(); // Retain privately until the window is complete.
await driverControl({module:'drivers',action:'manual-begin',operation,changes:{scope:['drivers','fleet']}});
for (const module of ['drivers','fleet']) await driverControl({module,action:'manual-capture',operation});
await driverControl({module:'drivers',action:'manual-open',operation});
// Initial bootstrap: no human/business edits. Ensure every independent editor remains stopped.
for (const module of ['drivers','fleet']) await driverControl({module,action:'manual-prepare',operation});
for (const module of ['drivers','fleet']) await driverControl({module,action:'manual-commit',operation,changes:{editorsStopped:true}});
await driverControl({module:'drivers',action:'manual-finish',operation});
```

Stop after any failure. Read `manual-status` using the same operation; never open a replacement window to bypass it. Repeating the same manual-commit only reconciles proven applied evidence, never blindly repeats an uncertain write. Cancel only when the source is proved unchanged. Normal module edits use the actual Drivers UI; do not handcraft mutations as an activation shortcut.

## Rollback

Immediately close both operational writer flags and stop direct Google editors. Retain receipts, snapshots, IDs, versions and CHANGE_LOG; do not clear a hold by deleting records. Revert the isolated frontend commit and/or restore operational-data v11 with verify_jwt=true and flags false. The v2 dispatcher remains intentionally write-disabled after SQL 03. Do not re-grant broad v3 access or activate other modules. Transaction failures roll back the SQL and temporary grants; committed operational changes require separately reviewed compensating edits, never automatic destructive rollback.

## Local validation

Run the complete Node suite; strict Deno check and Deno tests (without network permission); PostgreSQL 16 with `TAXIQAID_TEST_PUBLIC_GATEWAY=true TAXIQAID_TEST_USER_ADMIN=true TAXIQAID_TEST_OPERATIONAL_WRITES=true TAXIQAID_TEST_DRIVERS_RELEASE=true`; and the Drivers release plus existing navigation/UI/auth/admin browser regressions with `tests/deny-live-auth.cjs`. Tests cover no-op/legacy/empty values, all eight fields, exact cell deltas/audit, multi-driver Fleet effects, read-only rejection, uncertain reconciliation, scoped RPC rollback/fingerprints/grants and denied unrelated writes. These are isolated local/mocked tests; production persistence is not verified.
