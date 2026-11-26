# Google Sheets page bindings

Current implementation and activation evidence: [Operational integration release](OPERATIONAL_INTEGRATION_RELEASE.md). All access uses the existing protected operational-data function. Workbook IDs remain in server Secrets; no browser chooses a workbook or arbitrary range. Sixteen workbooks bind to fourteen existing administrative destinations. Helpdesk has no workbook; Roster stays Coming Soon.

| Workbook / backend key | Existing page | Native data/form binding | Additional approved tabs |
|---|---|---|---|
| Drivers Management / drivers | Drivers Management | Existing driver directory/profile and eight-field Save | CHANGE_LOG |
| Fleet Management / fleet | Fleet Management | Existing vehicle directory/profile, derived assignment/odometer | CHANGE_LOG |
| Accident Tracker / accidents | Accident Tracker | accidents-table-body / add-accident-form | CHANGE_LOG |
| Breakdown Tracker / breakdowns | Breakdown Tracker | breakdowns-table / breakdown-modal form | CHANGE_LOG |
| Maintenance Tracker / maintenance | Maintenance Tracker | maintenance-requests, maintenance-overview, request/acceptance forms | REQUESTS, CHANGE_LOG |
| Fuel Tracker / fuel | Fuel Tracker | fuel-table / fuel-form | CHANGE_LOG |
| Trip Check / tripcheck | Trip Check | Existing wizard/editor/table/PDF; canonical 24 questions | ANSWERS, CHANGE_LOG |
| NCR Tracker / ncr | NCR Tracker | ncr-records-table, ncr-scores-table / ncr-form | DRIVER_SCORE, FINANCIAL_APPROVAL, CATEGORIES, CHANGE_LOG |
| Traffic Violations / penalties | Traffic Violations | penalties-table-body / existing detail view | CHANGE_LOG |
| Training Tracker / training | Training Tracker | Existing three tables/session/enrollment forms | SIGNOFFS, CHANGE_LOG; server projections, not new Sheet tabs |
| Driver Deductions / driver-deductions | Driver Deductions | Existing balances/expenses/applied tables and financial forms | EXPENSES, CHANGE_LOG |
| Driver Appeals / driver-appeals | Driver Appeals | appeals-table / appeals-form | CHANGE_LOG |
| Customer Care / customer-care | Customer Care | care-table / care-form | CHANGE_LOG |
| User Directory / user-directory | User Management | Separate Master-only metadata panel | CHANGE_LOG |
| Driver Profile Requests / driver-profile-requests | User Management | Existing private review queue plus Master-only operational mirror/apply panel | CHANGE_LOG |
| Driver Password Reset Requests / driver-reset-requests | User Management | Master-only status metadata panel; no password action from Sheets | CHANGE_LOG |

The current native adapter replaces active duplicate read-only panels on operational pages. It preserves data columns, existing forms/selectors/PDFs and adds only the actions needed for approved operations. Legacy authentication mode remains separate. Administrative panels never replace the working Supabase User Management interface. Source configuration and genuine deployment/read evidence remain distinct from local implementation tests.

Read and action capabilities come from the unchanged 107-key catalog, including nested view dependencies. Administrative mirrors are Master-only. Fixed-purpose Driver/Fleet references expose only the fields needed for an authorized form; a caller without Drivers/Fleet view does not receive the full directory. Eligible Customer Care assignees come from private Supabase account metadata, not an editable Sheet.
