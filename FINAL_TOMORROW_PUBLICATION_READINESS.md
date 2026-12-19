# Maha Bazar — publication readiness, 13 December 2026

**Decision, not a deployment authorization:**

| Decision | Status | Reason |
|---|---|---|
| A. Public website publication | **NOT READY** | Admin page failures are not diagnosed; end-to-end accessibility/mobile/production verification and owner-approved customer disclosures are incomplete. Existing production is already deployed; this is a decision about a further publication. |
| B. Live customer ordering | **NOT READY** | Product-scope, invoice/HSN/legal, seller-identity and recovery evidence remain unresolved. Automated checkout tests are not a production ordering certification. |
| C. Production account creation | **NOT READY** | Production role uniqueness is not established, direct Auth creation has not been verified against an isolated production-compatible copy, and Super Admin ownership/global singleton require confirmation. |

## 1. Scope and work completed

The merged PR #157 head was `af554096660318743be9fae1af62f4104763a4b0`; this working branch is based on merge commit `c32f26205ca67eada01066cde99bd9f9aeee6f51`. Remote main was the same merge commit when inspected. Local changes remain uncommitted. No new PR, deployment, production SQL or production mutation was made in this execution turn.

Local implementation adds an Accounts & Access entry to the existing Add Account form; requires a real owner-entered mobile and confirmed password for Business Admin and Chartered Accountant; uses a server-only Supabase Auth client; checks profile role, name, mobile and active status; improves error redaction and rollback reporting. Existing invitations are no longer indiscriminately deleted. Tests exercise authorization, invalid mobile, password redaction, mismatched profile, and rollback failure.

Sanitized admin-load diagnostics log a fixed operation and allowlisted protocol code, not raw messages or query parameters. A separately reproduced Database Management defect was fixed locally: nested objects and arrays previously bypassed key-name redaction. Recursive redaction is tested. This does **not** prove arbitrary secret-bearing free text is safe, and does **not** explain the page failure.

## 2. Admin page root causes and remaining evidence

* `/admin/catalog`: the hub performs exact counts of categories and brands using the authenticated RLS-scoped client; the lists separately query taxonomy rows and linked product counts. In earlier authorized read-only inspection the necessary columns existed and database-role counts succeeded, but this is not the caller's RLS session. Reference `67944604` has not been matched to the runtime exception. Tests exercise successful counts, failure and a fresh request, plus repository-migrated isolated PostgreSQL RLS tests. That isolated schema is **not proven identical to production**. The exact failure is **unknown and not fixed/verified**.
* `/admin/database-management`: a Super Admin page gate precedes allowlisted overview/browse actions; server actions check Super Admin again. Local tests show guard denial, successful mocked page load, safe failure/retry and nested secret-key redaction. The exact operation responsible for the production error is **unknown and not fixed/verified**. The connected Vercel tools expose deployment/build events, not runtime request logs. Obtain sanitized server exception, timestamp and route for each failure or reproduce using an isolated production-compatible schema and the same authenticated RLS context. Do not include credentials, query values or customer information. Local diagnostic code only produces evidence after a separately authorized deployment.

Database Management does not expose unrestricted SQL in its UI. Its exports are bounded CSVs, not a genuine database backup; the existing deletion machinery and redaction have not received a complete adversarial security review and should not be treated as a recovery system.

## 3. Owner account workflow and security

After separately approved deployment and production prerequisites, the owner would open Super Admin → Accounts & Access → Add account, choose AJAY GENERAL Business Admin or Chartered Accountant, enter the name, pinned email, actual mobile, password and confirmation, and submit. The owner must not send passwords through chat. The two selected roles are `business_admin` and `chartered_accountant`; `super_admin` is not accepted by this flow. The server maps the role rather than trusting a submitted role field. No email invitation is sent by this direct workflow, although it reserves an internal one-time authorization row.

The trigger/profile workflow and compensating deletion have mock and isolated tests; the live Auth/trigger behavior and safe concurrent operation have not been verified on an isolated production-compatible clone. A network failure can leave an uncertain outcome; investigate rather than blindly retry. No real accounts were created.

The repository permissions and negative tests restrict Business Admin from account/role/security administration, protected tax/pricing configuration and publication; CA is limited to preparation reports and has no business writes. CA UI includes “Preparation data only — not filed returns.” The intended flags are `preparation_only=true`, `filed=false`, `gstn_integrated=false`. Actual production policy/RPC enforcement and Business Admin draft dependencies still need isolated verification; application role checks alone do not establish all database permissions.

## 4. Uniqueness proposal — not approved or executed

Prior authorized catalog inspection found no profile role index, including the proposed `uq_profiles_single_privileged_role`. Auth email uniqueness and application role pre-checks do not guarantee a global one-per-role invariant across concurrent paths. `docs/supabase/ACCOUNT_CREATION_READ_ONLY_FINDINGS.md` gives exact index SQL, impact, dependencies, preconditions and rollback. An index only for `business_admin` and `chartered_accountant` cannot create or promote a Super Admin and leaves all existing role values untouched; it will fail if duplicate target roles exist. It does **not** protect the Super Admin singleton. Current production conflict counts and all role-writing paths were not queried this turn; prior audit results are not a substitute for current preflight. Restore-test the proposal, separately verify singleton enforcement and obtain explicit approval before any production repair.

## 5. Six-product evidence — historical snapshot, not a current inventory query

The following values are from the 13 December historical read-only report `docs/compliance/FINAL_PRODUCT_EVIDENCE_REPORT.md`; stock and status may have changed. This turn did not access or modify production product data. “Orderable” below is the previously reported count of orderable packs, not a current checkout guarantee.

| Product as recorded | Product ID | Active | Stock / orderable packs | Evidence still needed |
|---|---|---:|---:|---|
| CELEBRATION CHOCOLATE 110 MRP | `042efe73-ae02-4411-95a2-9999cbb98d41` | true | 0 / 0 | Label, manufacturer, HSN and GST basis; owner decision under no-food policy. |
| DAIRY MILK 20MRP | `db543f0a-f944-4d9d-bf33-f560befd52f4` | true | 50 / 1 | Label/manufacturer, HSN and GST basis; reconcile name/MRP and no-food policy. |
| HORLICKS MALT CLASSIC 500G | `a3c7020e-387d-46b7-a9f4-48e90b00317e` | true | 50 / 1 | Label/manufacturer, HSN and GST basis; owner decision under no-food policy. |
| BETNOBATE C NEW MRP | `f4493f17-3a1d-4f8c-bf2e-15dcd77d50a7` | true | 50 / 1 | Actual pack, composition, manufacturer, licence and legal classification; HSN/GST basis. |
| BETNOBATE N NEW MRP | `d472c3c8-43b3-4874-a178-02e13b9128ac` | true | 30 / 1 | Actual pack, composition, manufacturer, licence and legal classification; HSN/GST basis. |
| ELOSONE HT BIG | `b49937ff-56d5-41af-b216-914b5ae626ed` | true | 50 / 1 | Actual pack, composition, manufacturer, licence and legal classification; HSN/GST basis. |

The stored spelling `BETNOBATE` is not proof of identity with another similarly named medicine. Do not infer composition or Schedule H/H1 status from a name. Six HSN values were reported null, and recorded GST values lacked a documented legal basis; no rate is endorsed here. The older report records one active and one inactive BETNOBATE N record; the table above identifies the active record in that snapshot. Owner, CA and qualified legal review must decide treatment; no product changes are authorized by this document.

## 6. Legal, invoice, backups and security

* Historical evidence says invoice issuance is not ready and customer disclosure is absent; confirm current UI and obtain owner/CA/legal approval before publication. Seller identity previously differed between the stored seller and the owner-stated legal issuer, AJAY GENERAL; resolve with evidence, not assumptions. GST/HSN, invoice issuer, buyer disclosures and applicable e-invoicing requirements require CA/legal verification.
* No genuine, current backup artifact and isolated restore proof were provided. `docs/supabase/D08_OWNER_BACKUP_GUIDE.md` describes the proposed owner-controlled process. A PGlite test or CSV export is not a production backup.
* Historical audit reported no enrolled MFA factors for privileged accounts and an additional active admin with elevated capabilities including stock, cost and wallet functions. These are time-stamped findings, not a fresh account inspection; the owner must confirm identity/authorization and MFA in the appropriate consoles. Do not change roles or security settings without separate approval.

## 7. Application, mobile, PWA and accessibility verification

The full repository Vitest run includes automated homepage/navigation, catalogue/search, cart, authentication/OTP, checkout, order processing, permissions and PWA-related tests. It is not proof of a complete real-browser end-to-end customer journey, real email delivery, real payment, production RLS, all mobile viewports, offline installation, or WCAG conformance. The new focused accessibility tests verify accessible labels and password input types on the account form; no full automated accessibility scan or assistive-technology review was performed. A production-compatible isolated test environment and real-device/browser acceptance are still required. The business model remains single-seller own-inventory; no marketplace, food, or product data was changed by this work.

## 8. Checks and exact local state

Local source tests on the working tree before this report file was added: `npm test` exit 0, **308 test files / 4,474 tests passed**, zero failures and no skips reported; `npm run typecheck` exit 0; `npm run lint -- --max-warnings=0` exit 0; `NEXT_TELEMETRY_DISABLED=1 npm run build` exit 0. Test logs included expected mocked network-error output and a React `useFormState` deprecation warning; these are not ESLint warnings. Security, role, checkout, authentication, page regression and focused accessibility tests are included in that run. The suite's PGlite databases are repository-migrated and are not a verified copy of production.

A limited heuristic scan of modified/untracked files for private-key headers, AWS access keys, Supabase secret keys, GitHub tokens and JWT-shaped credentials reported no matches; this is not a complete secrets audit or a scan of all history. No secret values are reproduced here.

Changed or added files at report preparation:

* `app/admin/accounts/page.tsx`
* `app/admin/database-management/page.tsx`
* `components/admin/account-create-form.tsx`
* `lib/admin/account-actions.ts`
* `lib/admin/taxonomy-data.ts`
* `lib/database-management/actions.ts`
* `lib/database-management/registry.ts`
* `lib/diagnostics/admin-load.ts`
* `tests/direct-account-creation.test.ts`
* `tests/database-management.test.ts`
* `tests/admin-load-diagnostics.test.ts`
* `tests/admin-page-loads.test.tsx`
* `tests/account-create-accessibility.test.tsx`
* `docs/supabase/ACCOUNT_CREATION_READ_ONLY_FINDINGS.md`
* `FINAL_TOMORROW_PUBLICATION_READINESS.md`

Final commit SHA for this work: **none — changes remain uncommitted**. Current base HEAD: `c32f26205ca67eada01066cde99bd9f9aeee6f51`. There is no new PR, PR HEAD or CI status. PR #157 is already merged and is not the new work.

## 9. Vercel and owner decisions

Read-only Vercel deployment metadata showed the latest promoted production deployment at `c32f26205ca67eada01066cde99bd9f9aeee6f51`; older documents saying PR #157 had not deployed predate that merge. Existing project metadata indicated Git deployments enabled, and the repository `vercel.json` does not disable the current working branch. Vercel documents a branch-specific `git.deploymentEnabled` rule, but there is no safe project-specific proof here that a first push containing it would be suppressed. No push or dashboard setting change was attempted. Work must remain local until an independently verified no-deploy path is available; a new PR and exact-HEAD CI remain pending.

Required separate owner decisions include: safe deployment/PR mechanism; collection of sanitized runtime evidence; verified backup and isolated restore; identity/MFA and unexpected-admin review; product and legal/CA evidence; any schema repair and rollout; and any merge or production deployment. No decision in this report authorizes those actions.

## 10. Subsequent pre-PR security review

**Decision: NOT SAFE TO PREPARE PR as a completed fix.** The separate decisions at the top remain **NOT READY**. No new runtime exception or production schema snapshot was obtained in this review, and no production SQL was run.

* **Loading paths and missing evidence.** `/admin/catalog` calls `createClient` then category/brand head-count queries, with list routes using separate row and link-count queries. `/admin/database-management` calls `requirePagePermission('database.manage')` then allowlisted overview and browse server actions; actions re-check Super Admin. The tests simulate individual failures but cannot identify the production failure's stage. Needed: sanitized server runtime error and timestamp correlated to catalog digest `67944604` and the database-management request, or a restored schema and authenticated caller reproducing them. Neither route is certified fixed. The connected Vercel tool has no runtime-log endpoint.
* **Logging privacy.** The local admin-load logger emits only a fixed stage and a closed list of error codes. The two admin error boundaries no longer log arbitrary exception objects. A thrown Auth request is caught without logging its exception, preserving its reservation and returning an unknown-outcome instruction. The CA CSV route now gives a generic 503 rather than echoing an upstream database error. Other pre-existing database-management actions still embed database error messages in server-action errors; and key-based recursive redaction cannot guarantee secrets in unstructured values are masked. Those paths require a broader security review before certification. Audit records may intentionally include identity/role data; they are not password or OTP logs.
* **Account atomicity and races.** The one-time authorization RPC and Auth insertion are separate operations. The trigger's profile insert and invitation consumption are transactional with the Auth insertion, but hosted GoTrue timing is unverified. Returned Auth failures attempt compensation; a transport exception is ambiguous and must not be blindly retried. A failed profile verification triggers a best-effort Auth deletion; if deletion fails, manual investigation is required. The audit-row rate check is **not atomic**, cannot guarantee all failures are counted, and is not a concurrency or abuse backstop. The owner-pinned email, Auth uniqueness and invite uniqueness limit same-address duplication, but the observed schema lacks the proposed role index and does not establish uniqueness against other role-writing paths.
* **Role boundaries.** In source, the direct form accepts only Business Admin/CA; staff actions accept only staff/salesman; the Control Center role editor excludes Super Admin; the 0128 repository guard rejects API profile updates that grant Super Admin. Isolated tests exercise these checks, CA restrictive policies and owner-authorized report functions. The CA CSV endpoint checks `finance.reports.export` before the RPC, uses allowlisted reports and bounded periods; tests reject Business Admin and other operational roles. These checks do not prove the current live catalog contains every expected trigger/policy/grant or that every supported API path has been exhaustively verified. Earlier read-only evidence found one Super Admin and no relevant role index; it did not prove identity control or universal at-most-one enforcement. Neither the role index nor the separate Super Admin index proposal has been applied. A unique index would enforce **at most one**, not ownership or existence.
* **Deployment.** A read-only Vercel deployment listing again identified the promoted production source as `c32f26205ca67eada01066cde99bd9f9aeee6f51`. The current branch is not disabled in the checked-in Vercel config. Documentation of a branch rule is not a project-specific test of the first push; no safe verification without a push/settings change was demonstrated. No push, PR, settings change or deployment occurred.

Review additions include `app/admin/error.tsx`, `app/admin/catalog/error.tsx`, `app/api/ca/reports/[report]/route.ts`, `tests/admin-error-privacy.test.tsx`, `tests/ca-export-permissions.test.ts`, and `tests/direct-account-isolated-db.test.ts` in addition to the files in §8. The test counts in §8 are historical; see the turn's final test output for this review's results.

### Verification of this local revision

Sequential checks completed: TypeScript passed; ESLint passed with zero warnings; production build passed; Vitest passed **311 files / 4,490 tests**. Tests emitted a React `useFormState` deprecation warning. `git diff --check` passed. An npm production-dependency audit reported zero vulnerabilities on the current npm dependency view; this is not a pnpm-lock or comprehensive security audit. A changed-file heuristic scan for private-key blocks, common token prefixes and JWT-shaped strings found no matches; this does not prove absence of secrets. The prior `npm ci` manifest/lock failure and the project's frozen pnpm CI requirement remain separate clean-install risks; no exact-final-commit CI has run. Tests use mocks or isolated PGlite, not hosted Auth or real concurrent PostgreSQL connections.

**Final pre-PR verdict: NOT SAFE TO PREPARE PR.** Resolve or explicitly accept the unresolved runtime, production authorization/schema, account-concurrency and deployment-prevention evidence gaps first. Separate approval is required for any push, PR, production mutation or deployment.

## 11. Master execution review — current authoritative decisions

This section supersedes older decisions, counts and claims elsewhere in this report where they conflict. All changes remain **local and uncommitted**, based on `c32f26205ca67eada01066cde99bd9f9aeee6f51`; no production SQL (including reads), mutation, account creation, deployment, push or PR occurred during the master execution. Prior production findings below are historical, not fresh verification.

| Decision | Status | Evidence and completed work | Blocker / owner approval | Exact next action |
|---|---|---|---|---|
| A. Public website publication | **NOT READY** | Full local suite and build pass; authenticated production failures remain unexplained. The current production version was already promoted before this execution. | Sanitized runtime evidence, real-device/end-to-end acceptance, security/recovery and approved truthful customer disclosures remain missing. A further publication requires separate approval. | Collect sanitized route/timestamp/error-stage evidence for both pages; perform isolated end-to-end and Android/PWA acceptance, finish recovery/security review and obtain owner/CA/legal disclosure approval. |
| B. Live customer ordering | **NOT READY** | Automated checkout/stock tests pass; historical six-product evidence and past order/cart references are preserved. | Current product/orderability evidence, no-food enforcement decision, actual pack/manufacturer/ingredient/licence evidence, seller identity, invoices, GST/HSN, disclosures, backup and CA/legal validation missing. Product changes require explicit approval. | Owner provides actual pack and business evidence; CA/legal review classification and invoice/disclosures; owner approves any precise catalogue changes; rerun stock/checkout tests in isolated production-compatible environment before a separately approved rollout. |
| C. Production account creation | **NOT READY** | Owner-entry form and negative authorization, duplicate-error and isolated trigger/index tests added; no production accounts created. | Hosted Auth/trigger timing, multi-connection races and production policy/role uniqueness remain unproved; sole identity is not established by an at-most-one index; backup/restore and duplicate preflight required before any separately approved schema changes. | Restore an isolated compatible copy; test hosted Auth and concurrent PostgreSQL writers, inspect actual grants and role paths, verify Ayush's ownership privately, then separately approve any exact index and later account creation; owner enters real passwords and numbers only in authenticated UI. |
| D. Safe PR preparation | **NOT READY** for a release-fix PR | This is a local candidate, not a PR; base commit's Web CI succeeded, but there is no CI on these uncommitted changes. Vercel Git deployments are enabled, and the current branch has no checked-in suppression rule. | Failure causes, privacy assurance, account races, clean CI and project-specific branch deployment prevention remain unverified. Push/PR requires separate approval. | Address the gaps, independently establish preview/production/alias/environment exposure behavior without a test push, then request the separately authorized PR process and verify CI on its exact final commit. |

### Master execution — reproducible fixes and important limitations

* Found a real race: the previous deletion-token reservation read a settings row and then upserted it without an atomic check. Two concurrent requests could both proceed, contrary to its comment. **Record and storage deletion execution now fail closed locally**, even with a correctly signed token; the UI warns and hides record delete controls and disables storage deletion preparation. Tests exercise two simultaneous file-delete calls and a valid record-delete token without any writes. This is a deliberate temporary feature restriction, not a production fix. A future atomic uniqueness/consumption design needs a separate migration proposal, restored-clone testing, security review and approval. Storage reference scanning may miss files; it is not proof of safe deletion. Archive/restore are separate operations, remain available, and require independent review.
* Database-management explicit database error messages were replaced with generic messages; dry-run exceptions/error messages are not returned, and export audit entries no longer record search terms. Recursive key redaction now covers common credential, PII and connection-string key variants, arrays, `Error` objects and cycles. This is a **heuristic, not comprehensive DLP**: secrets embedded under innocent keys or in free text can still leave through rows/CSV or other delegated paths. Unexpected thrown exceptions and delegated banner/archive paths have not been exhaustively proved safe. Do not treat this as a complete privacy certification or CSV as a backup. Audit records intentionally retain selected operation metadata.
* CA CSV RPC error responses and the admin error boundaries no longer emit raw error details in these local paths. The exact production failures of `/admin/catalog` and `/admin/database-management` remain **unknown**; mock success/error/retry and no-write test fixtures do not prove real authenticated operation, timeouts, malformed data or a production fix.
* The historical six-product report records **one cart line / 20 units BETNOBATE N** and **two order lines / 25 units** (BETNOBATE C and N), with no other flagged-product references at that snapshot. Treat stock, orderability, tax and references as historical and potentially stale. Actual packs/manufacturer/ingredients/licences and current records remain necessary. No legal classification, HSN, GST or product changes have been inferred or made. The single seller is AJAY GENERAL; Maha Bazar is the platform, not a separate seller or marketplace. Historical guidance suggesting food-sales authorization conflicts with the current no-food requirement and is superseded.
* Earlier production findings suggest an extra active privileged account and missing MFA, but current status, Ayush's exclusive account control, recovery codes, actual backup artifact and isolated restore are not established here. Owner must check privately in the appropriate consoles; no credentials or OTPs should enter chat. No claim of production-wide authorization, secret-free history, successful disaster recovery or Free-plan automated backup is made.
* Existing migration 0131 depends on role enum labels, may fail on duplicates and does not constrain Super Admin. Its old comment about placeholder phones is stale: the local form requires actual owner-entered numbers. Inspect the actual schema and index definitions, counts, dependencies, locks and existing duplicates; the separate Super Admin proposal only enforces **at most one**, not identity. Neither index was applied. 0132/0133 must not be blindly replayed on a drifted schema. Exact proposals and rollback are in `docs/supabase/ACCOUNT_CREATION_READ_ONLY_FINDINGS.md`.
* Vercel metadata last checked read-only showed `c32f262...` READY/PROMOTED. Git deployments are enabled; the current branch is not disabled in `vercel.json`. Whether a first branch push triggers a preview, which environment variables it receives, and whether aliases can change are **not proven for this project**; a production deployment is not asserted to occur on branch push. No push was used as a test.

### Master execution — checks and scope

* Complete Vitest: `npm test`, exit **0**, **312 files / 4,497 tests passed**, no skips or todos reported. Includes authorization/CA, account creation, isolated PGlite schema, admin-page mocked regressions and privacy tests. This is not hosted Auth, multi-connection PostgreSQL, a production clone, an Android device, or full browser acceptance. The run reports a React `useFormState` deprecation warning.
* TypeScript `npm run typecheck`: exit **0**. ESLint `npm run lint -- --max-warnings=0`: exit **0**. Production build `NEXT_TELEMETRY_DISABLED=1 npm run build`: exit **0**. `git diff --check`: exit **0**. An initial typecheck failed on missing required test fixture pagination and was corrected before these final successful checks.
* `npm audit` including development dependencies: exit **1**, **7 findings: 2 critical, 1 high, 3 moderate, 1 low**. Affected packages include Vitest/Vite/Tinypool; npm suggests a major Vitest upgrade. Previous `npm audit --omit=dev` reported zero, but that does not remove development/CI risk. Upgrade in a separately tested dependency-maintenance change; no blanket security pass is claimed.
* `corepack pnpm install --frozen-lockfile --lockfile-only --ignore-scripts`: exit **0** for lock/manifest compatibility only, **not** a clean install or a pnpm vulnerability audit. Prior `npm ci` failed due to npm lock mismatch. Base `c32f262...` Web CI and production-health runs were successful, but those do not test this working tree.
* Changed/untracked-file heuristic scan: **23 files, 0 matches** for common private-key, credential-prefix and JWT patterns; does not cover every secret form or git history. Git tracked diff and all untracked paths were reviewed; untracked tests/docs must be included if a PR is later authorized.
* Suite coverage includes the listed customer and admin domains where existing tests exist. No claim is made of complete real-browser, Android, PWA install/offline, production checkout, external payment, exhaustive timeout/malformed-data or full accessibility QA. No fake products, food, marketplace or legal claims were added.

**Approvals still required:** owner-controlled sanitized diagnostics and backup/isolated restore; owner review of account identities/MFA/recovery and any real role changes; owner plus CA/legal validation and approval of specific product, seller, tax, invoice and disclosure decisions; explicit approval for any schema migration/data change; explicit separate permission for any push/PR, Vercel settings change, merge or deployment. Do not submit passwords, OTPs or customer data in chat.

**Final release decision: all four decisions remain NOT READY.**

## 12. Latest role-index preflight — no SQL applied

The owner selected the two role-uniqueness indexes with the explicit condition that execution stops if preflight or verified backup is missing. Read-only production counts now show `super_admin` 1, `business_admin` 0 and `chartered_accountant` 0; enum labels exist and the two role indexes are absent. This does not verify owner identity or protect against later changes. **No production DDL was run:** backup artifact/checksum plus a successful isolated restore and a production-compatible concurrency rehearsal are not evidenced. See the updated `docs/supabase/ACCOUNT_CREATION_READ_ONLY_FINDINGS.md`. The four readiness decisions remain NOT READY.
