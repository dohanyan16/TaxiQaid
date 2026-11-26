# Operational integration release — review branch

This is an implemented, locally testable release candidate, not a production activation record. Reuses PR #14 (`feat/unified-selectors-and-fuel-references`) and main `9c997f44eca15c8f9a479aed33c66da97dbc84e5`. Authentication, Worker, get-my-access, manage-users, accounts, secrets, hosted SQL and Pages were not changed by this work. Helpdesk and Roster retain their approved state. Driver authentication remains disabled.

## Deployment evidence and configuration inventory

Read-only Supabase deployment metadata inspected on November 25, 2026: project `mqkflwsvnzcaylxtvsje`; operational-data **version 11**, verify_jwt **true**, deployed bundle `79d3fd0b1e75504295f735c288077cc37a3a7f3b6993dba9a0651c01ca7c6324`, source graph `3482ca1ad304c21f2b4b35593dcafea7814e07cee7a3fb01b0c90af00ffa090c`. Its source references all 16 workbook Secret names and the existing Google service account. That proves source preparation, not Secret presence, sharing, successful reads or writing.

The owner reports working Drivers/Fleet reads. No current owner JWT or real operational write was used in the execution environment. The other 14 contracts already exist in deployed v11 code, but their genuine reads remain unverified. New v3 behavior below has **not** been deployed. get-my-access v67, login-with-identifier v68 and manage-users v14 were observed; their bundles were not changed.

The connector cannot list Secret names. The available CLI has no usable authenticated session and cannot initialize its protected home-directory state. **No Secret is classified as missing** from that tool failure. Inspect the existing Dashboard list privately; do not recreate credentials or send their values to chat. No new Google Cloud project or replacement workbook is needed. Existing working reads are evidence against requesting an unnecessary Sheets API reconfiguration.

Automatic approval review rejected the attempted hosted read-only SQL metadata inspection under the current hosted-SQL restriction. `00_inspect_operational_state.sql` is prepared, not executed. Its separate approval is included below; it returns roles, RLS, owners and function fingerprints, never account rows or credentials.

## Required existing Secret names

No missing Secret has been established. Reuse and inspect these exact existing names privately; never paste values into chat:

| Workbook | Secret |
|---|---|
| Drivers | TAXIQAID_DRIVERS_SHEET_ID |
| Fleet | TAXIQAID_FLEET_SHEET_ID |
| Accidents | TAXIQAID_ACCIDENTS_SHEET_ID |
| Breakdowns | TAXIQAID_BREAKDOWNS_SHEET_ID |
| Maintenance | TAXIQAID_MAINTENANCE_SHEET_ID |
| Fuel | TAXIQAID_FUEL_SHEET_ID |
| Trip Check | TAXIQAID_TRIPCHECK_SHEET_ID |
| NCR | TAXIQAID_NCR_SHEET_ID |
| Traffic Violations | TAXIQAID_TRAFFIC_VIOLATIONS_SHEET_ID |
| Training | TAXIQAID_TRAINING_SHEET_ID |
| Driver Deductions | TAXIQAID_DEDUCTIONS_SHEET_ID |
| Driver Appeals | TAXIQAID_APPEALS_SHEET_ID |
| Customer Care | TAXIQAID_CUSTOMER_CARE_SHEET_ID |
| Driver Profile Requests | TAXIQAID_DRIVER_PROFILE_REQUESTS_SHEET_ID |
| User Directory | TAXIQAID_USER_DIRECTORY_SHEET_ID |
| Driver Password Reset Requests | TAXIQAID_DRIVER_RESET_REQUESTS_SHEET_ID |

Shared existing configuration: `TAXIQAID_GOOGLE_SERVICE_ACCOUNT_JSON`, restricted `TAXIQAID_OPERATIONAL_DB_URL`, optional `TAXIQAID_OPERATIONAL_DB_CA`, `TAXIQAID_OPERATIONAL_WRITES_ENABLED`, `TAXIQAID_GOOGLE_WRITERS_CONTROLLED`, and optional existing `TAXIQAID_OPERATIONAL_READ_DOMAINS`. No Auth/Worker/admin Secret replacement is required. Both writer gates must be true only after their explicit activation approval and initialization prerequisites.

## Operations matrix

**C/L** means implemented and exercised with isolated local providers/database/browser; it does not mean deployed or genuinely verified against Google. **v11/U** means existing deployed read route, live result unverified. **v11/O** means deployed read route and owner-reported reads. **Auto** means derived updates only, never unrestricted Fleet editing. **N/A** means intentionally unsupported. Every new write requires the reviewed coordinator, controlled editors, source initialization and approval.

| Workbook | Connected | Read | Create | Edit | Delete | Refresh | Export | CHANGE_LOG | Pending action |
|---|---|---|---|---|---|---|---|---|---|
| Drivers Management | v11/O | C/L | N/A | C/L: approved eight fields | N/A | C/L | C/L | C/L | Gates/coordinator; initial IDs/versions |
| Fleet Management | v11/O | C/L | N/A | Auto C/L | N/A | C/L | C/L | Auto C/L | Same; no direct Fleet Save permission expansion |
| Accident Tracker | v11/U | C/L | C/L | C/L | C/L: unlinked sources | C/L | C/L | C/L | Real contract/read and activation |
| Breakdown Tracker | v11/U | C/L | C/L | C/L | C/L: unlinked sources | C/L | C/L | C/L | Real contract/read and activation |
| Maintenance Tracker | v11/U | C/L: DATA/REQUESTS | C/L | C/L: accept/work order/complete | N/A | C/L | C/L | C/L | Same; preserve original ACD/BDW IDs |
| Fuel Tracker | v11/U | C/L | C/L | C/L | N/A | C/L | C/L | C/L | Same; posted charge corrections need a reversal policy |
| Trip Check | v11/U | C/L: DATA/ANSWERS | C/L | C/L | N/A | C/L | C/L | C/L | Same; Management-captured inspection signature is not Driver authentication |
| NCR Tracker | v11/U | C/L: DATA/SCORE/APPROVAL/CATEGORIES | C/L | C/L | C/L: unposted fines | C/L | C/L | C/L | Same; optional Remarks has no approved template column |
| Traffic Violations | v11/U | C/L | N/A | Auto C/L: authorized Sync Expenses | N/A | C/L | C/L | Auto C/L | Same; preserve original Penalty ID |
| Training Tracker | v11/U | C/L: sessions/signoffs/derived views | C/L: sessions/enrollment | C/L: unconfirmed enrollment | N/A | C/L | C/L | C/L: sessions | Requirement policy and authenticated Driver acknowledgment remain blocked |
| Driver Deductions | v11/U | C/L: DATA/EXPENSES | C/L: Manual expense/apply deduction | N/A | N/A | C/L | C/L | C/L | Same; no invented reversal workflow or deletion of financial history |
| Driver Appeals | v11/U | C/L | N/A | C/L: status/assignment | N/A | C/L | C/L | C/L | Same; personal Driver submission not activated |
| Customer Care | v11/U | C/L | C/L | C/L: case/assignment/close | N/A | C/L | C/L | C/L | Same; CS daily counter and eligible private account directory |
| User Directory | v11/U | C/L: Master only | Auto C/L: mirror | Auto C/L: mirror | Auto C/L: obsolete mirror row | C/L | N/A | C/L: mirror only | Reviewed metadata bridge; never creates/deletes Auth users |
| Driver Profile Requests | v11/U | C/L: Master only | Auto C/L: private queue mirror | C/L: approved private request CAS | N/A | C/L | N/A | C/L | Current stable driver_ref and approved private queue decision required |
| Driver Password Reset Requests | v11/U | C/L: Master only | N/A | N/A | N/A | C/L | N/A | N/A | Private Driver UID/phone/recovery contract absent; Sheet cannot reset passwords |

The original source/UI specifications explicitly leave Training applicability, validity, completion and personal acknowledgment evidence unapproved. Overview therefore shows **Unavailable**, never invented compliance or zero outstanding requirements. Imported SIGNOFFS are not treated as independently verified driver authentication. Driver document publication/recovery is not enabled by this release. Missing NCR Remarks and Maintenance Breakdown Type columns remain disabled pending an approved mapping; other workbook structures were not altered.

## Implemented behavior and integrity boundaries

- Fixed server allowlists cover all 16 workbooks and approved extra tabs. Existing `TAXIQAID_OPERATIONAL_READ_DOMAINS`, when configured, is honored. Headers, unique natural/technical identities, versions and complete pagination are checked. Empty header-only DATA is valid. Google API-disabled, permission, missing-sharing, OAuth and quota classifications remain sanitized.
- Existing native forms/tables, dropdowns, search, dates/status filters, detail views and numeric Excel exports use the protected transport. The generic read-only duplicate panels are replaced by native bindings for active operational pages; sensitive administrative mirrors retain their separate Master panels. No browser operational persistence/polling exists. Session/permission changes cancel stale reads and clear forms/history.
- Every write uses online identity/current access, fixed action/field permissions and restricted SQL checks. Explicit Deny/dependencies and 107/101/6 remain unchanged. No browser Google access, arbitrary workbook/range, service-role SQL connection or Auth metadata authority is introduced.
- v3 uses the existing restricted login/backend/owner roles and receipts. A single durable global pending-operation gate serializes application writes. Private workbook fingerprints bind the approved source registry, so repointing a Secret cannot silently target a compatible clone. A sealed private plan precedes every Google batch; each workbook's data, extra tabs and redacted audit are one batch. Cross-workbook updates are **not** a distributed transaction. Pending steps, exact source/audit proofs, retained plans and Master reconciliation prevent a second send after an ambiguous outcome. Definitive Google 4xx rejection may release that step for the same-operation retry; network/5xx uncertainty cannot.
- Receipt plans contain private before/after evidence only for coordination/recovery, not a second operational read database. They and manual snapshots use FORCE RLS and owner-only policies; browser/runtime table access remains revoked. Retain uncertain receipts and audit. No automatic deletion/expiry releases a pending write.
- Normal reads under an active coordinator check stability and source revision before/after provider work. They reject in-progress reconciliation instead of releasing a mixed cross-workbook result. Pagination memory snapshots are short-lived, bounded, permission-checked and bound to the coordinator revision; explicit Refresh reloads the source.
- ACD/BDW/MTN/NCT counters never reuse numbers after the reviewed baseline; acceptance preserves Original Source ID. Customer Care allocates `CS-YYYYMMDD-NNNN` atomically using the receipt's authoritative Riyadh date, stops at daily exhaustion, and preserves immutable Received Date. IDs/times are not browser counters.
- Fuel preserves the actual outside unit price (including 1.005), approved Depot 2.18 tariff and two-decimal total. The specified visible ID remains unique; duplicate daily identifiers are rejected. Driver-chargeable 270 SAR/day Fuel, approved NCR monetary fines and Driver-liable Traffic use immutable original source IDs, once per obligation. Paid/posted corrections are blocked rather than silently rewriting liabilities.
- NCR uses the exact 23 approved categories, preserved score snapshots, 180 Riyadh calendar days, retained expired records and recalculated scores. Read projections are current; authorized Refresh persists changed expiry/score fields and audits them. Financial approval also checks current Finance/Master authority in SQL; zero monetary fines do not create an invented charge.
- Manual expenses use Source Type Manual and stable UUID obligation references. Optional entered references/remarks are retained in Description, not substituted for the obligation identity. Business Expense/Deduction dates stay distinct from server audit timestamps. Deductions use `SAR-Iqama-Date-Hour`, positive SAR amounts, full current source balances and no over-deduction. Same-second ID collisions reject safely.
- Trip Check keeps the original wizard, 24-question model, signature handling and PDF. Answers are persisted separately; score is server-calculated. Post-Trip mileage updates only the latest qualified inspection, using the existing Fleet timestamp rules. Correcting an older inspection cannot supersede a newer one; missing mileage is not zero.
- Private Supabase account metadata drives directory synchronization and eligible active assignees. Customer Service/Planning have no guessed mapping to the existing seven account departments. Refund details and amount share the approved Refund cell as validated JSON. Profile application requires the private approved request, stable driver reference/Iqama, unchanged old value/version and final durable acknowledgment. A manually edited Sheet approval is not authority.

## One consolidated production intervention checklist — nothing below was performed

1. **Approve read-only inspection** of `supabase/review/operational-data/00_inspect_operational_state.sql` in TaxiQaid only. Privately compare the exact v2 function fingerprint/roles/RLS/ACLs and confirm whether SQL 02 already exists. Never rerun SQL 02 over existing objects or bless an unknown body by replacing expected hashes. Preserve private results.
2. **Inspect existing configuration**, without sending values: the 16 names in `schemas/operational-template-contract.json` plus `TAXIQAID_DRIVERS_SHEET_ID`, `TAXIQAID_FLEET_SHEET_ID`, existing `TAXIQAID_GOOGLE_SERVICE_ACCOUNT_JSON`, `TAXIQAID_OPERATIONAL_DB_URL`, optional CA, and the two existing writer gates. Presence/value validity, flags and Google sharing remain unverified, not classified as missing. If a read-domain allowlist exists, review coverage of the requested 14 domains and automation targets; do not replace it silently.
3. **Verify sharing privately**: same existing service account, existing 16 books, reader access for inspection and Editor access for approved writes. Protect DATA technical columns and CHANGE_LOG. No API reconfiguration is currently identified; act only on an actual sanitized API-disabled result. Do not create new workbooks/service accounts or expose key JSON.
4. **Approve scoped SQL and rollback independently**: SQL 02 only if the inspected coordinator is absent and its exact baseline passes; then `03_domain_protocol_upgrade.sql`, then `04_admin_metadata_bridge.sql`. Disable operational writes and settle v2 pending receipts before the upgrade. These scripts are transactional, preserve records/managed grants and clean temporary grants before COMMIT. SQL 03 retires old v2 writes and adds coordinator state/sequence/manual-window objects; SQL 04 adds only the private metadata/acknowledgment bridge and the Applied request state. No Auth tables/policies or permission grants are replaced. Provision a restricted connection only if genuinely absent, privately, without replacing existing Secrets.
5. **Approve deployment of operational-data only**, using the pinned reviewed commit's `supabase/dashboard/operational-data.mjs`, keep verify_jwt=true and writer gates false. Do not redeploy login, access, manage-users or Worker. Verify deployment version/source parity. Run the aggregate-only `scripts/check-operational-contracts.browser.js` from the existing signed-in Master console **after explicit hosted-read approval**: maximum 16 protected requests, no records/credentials printed, no write test. Every book must pass identity/headers; actual Google Editor rights remain NOT_VERIFIED until an authorized write. Fix only the demonstrated configuration problem.
6. **Approve a quiet initialization window and technical writes**. Stop independent Google editors; review original IDs, archived high-water marks, references, financial obligations, headers and backups privately. Both existing gates (`TAXIQAID_OPERATIONAL_WRITES_ENABLED`, `TAXIQAID_GOOGLE_WRITERS_CONTROLLED`) are required to instantiate v3. Before source initialization, source-hash preconditions reject normal writes. Open a Master manual window immediately; it freezes all app writes until every selected source is proved and finished. Do not treat controlled-writer flags as a Google locking mechanism.
7. **Approve a bounded genuine canary**: choose explicitly authorized disposable records or owner-approved real changes. Synthetic production records are NOT authorized by local tests. Verify data, technical version, CHANGE_LOG, cross-workbook effects, same-operation recovery and refresh/export. Stop on any uncertain outcome, mismatch, unexpected role, permission denial or unapproved side effect; use Master reconciliation, never a new operation to evade the hold. Auth/Driver/SQL limits and existing accounts stay unchanged.
8. **Approve frontend integration/publication only after review/green CI and hosted canary**. Use existing PR #14, merge normally into main respecting protection, then verify exact remote main commit and Pages deployment. No preview/new production site or branch cleanup while work remains unmerged.

## Browser-only controlled imports/corrections

This process cannot lock an independent Google editor. Google supplies no general conditional version CAS across these services. Only a quiet, controlled editor window, protected technical/audit ranges and the persistent application freeze make this procedure safe. The owner can override Google protections and must not edit concurrently with app writes.

In a reviewed, signed-in Master session with the coordinator approved/active:

```js
const operation = crypto.randomUUID();
const scope = ['drivers', 'fleet']; // Explicitly review the selected existing books.
await TaxiQaidSources.manual('manual-begin', {operation, changes:{scope}});
for (const module of scope) await TaxiQaidSources.manual('manual-capture', {operation,module});
await TaxiQaidSources.manual('manual-open', {operation});
// Only now: owner edits permitted business cells in the selected existing Google books.
// Never edit headers, IDs, versions, timestamps, policy tabs or CHANGE_LOG; never delete rows.
// Stop every human editor before preparation/commit.
for (const module of scope) await TaxiQaidSources.manual('manual-prepare', {operation,module});
for (const module of scope) await TaxiQaidSources.manual('manual-commit', {operation,module,changes:{editorsStopped:true}});
await TaxiQaidSources.manual('manual-finish', {operation});
```

For initial bootstrap, capture the already reviewed import baseline, then make no business edits before prepare. The importer allocates missing technical IDs/versions, preserves existing identities, seeds never-decreasing permanent sequence high-water marks and audits initialization. Initial archived/deleted IDs cannot be recovered from a Sheet's current rows: stop if the owner's prior high-water mark is unknown; review/seed it through an explicitly approved repair, never assume a reset.

After initialization, relational/financial corrections use the real module workflow. The importer rejects direct changes that would bypass maintenance requests, liabilities, signatures, approvals or derived Fleet fields. Non-relational source corrections preserve IDs, advance versions and audit the captured delta. Arbitrary manual deletions, technical changes and Sheet-to-Auth changes are rejected. An out-of-window source hash mismatch cannot be accepted as a new baseline; restore/review privately before continuing.

Record the operation UUID privately. `manual-status` resumes a window. After an ambiguous commit, repeat **the same** manual-commit: it only confirms exact already-applied evidence, never blindly resends. Failed proof retains the freeze. `manual-cancel` is permitted only before applying and only when every captured source is unchanged; restore owner edits first. Never clear a hold by resetting counters, deleting receipts or expiring leases. Master's User Directory panel also exposes Check Pending Operational Save for durable application receipts after a browser reload.

## Rollback

Close both operational writer gates and stop manual editors first. Keep all receipts/snapshots, private request acknowledgments, original IDs, counters and CHANGE_LOG. Revert only this frontend release and/or operational-data to the verified previous source, retaining verify_jwt=true and reads. The retired v2 dispatcher intentionally stays write-disabled; do not restore v2 writes over v3 history. Do not drop new objects or downgrade a status CHECK after Applied records exist. SQL errors inside either transaction roll back that proposal and temporary grants. Committed business corrections need a separately reviewed compensating operation backed by evidence; no automatic destructive SQL rollback is supplied.


## Local validation record — November 26, 2026

The complete Node regression run passed 256 tests; Deno strict checks and all 60 Deno tests passed. The disposable PostgreSQL 16 fixture validates migrations, rollback, restricted grants/RLS, current authorization, private profile application, counters, recovery and manual windows; it does not execute hosted SQL. Fifteen browser suites cover the complete existing application, operational forms/provider path, 18 views, 107/101/6, permission denial, session cleanup, User Management and KSA time/PDF behavior. The native-select containment/description fixes preserve mobile permission-table scrolling without duplicate description IDs.

Reproduction uses the updated existing GitHub Actions validation workflow. Its actual result belongs to the exact commit's PR checks; this file does not self-certify a hosted CI result. Hosted Google reads/writes, configuration and Editor rights remain separately pending as stated above. See [exact changed-file manifest](OPERATIONAL_CHANGE_MANIFEST.md).
