# MAHAMAYA verification report

**Date:** 2026-12-24

**Branch:** `arena/ee5158ce-mahamaya`

**Base:** `6be9b290e3b1ebb4af9416fff9bf03f0e564b36c`

## Passed in this workspace

| Check | Result |
|---|---|
| `corepack pnpm install --frozen-lockfile` | Passed; pnpm lockfile used |
| Focused Turso tests | **5 files / 40 tests passed** (`turso-core`, `turso-api`, `turso-identity-registration`, `turso-catalog`, `turso-catalog-rollback`) |
| Focused Turso + Android static checks | **4 files / 55 tests passed** at the earlier `5de680d` checkpoint |
| Full website test suite, `corepack pnpm test` | **317 files / 4,537 tests passed** on the final catalog/strict-constraint change set |
| `corepack pnpm typecheck` | Passed |
| `corepack pnpm lint` | Passed |
| `corepack pnpm build` | Passed; Next.js 16.4.5 production build compiled and generated all pages |
| Local migration runner smoke test | First run applied `0001_core_identity.sql` and `0002_catalog_taxonomy.sql`; second run skipped both; exactly six roles, two ledger rows, and zero business rows remained |
| Catalog rollback tests | Empty-schema removal and guarded non-empty rollback passed against real file-backed libSQL |
| Android static integrity tests | Included in the passing full website suite (`android-project-integrity`, 25 tests) |

The full test command emitted expected negative-path error logs from tests that
intentionally simulate database/provider failures. The final Vitest summary had
no failed files or tests. The build emitted only the existing Next.js middleware
deprecation warning.

The focused Turso tests use temporary file-backed libSQL databases and mocked
Supabase Auth verification. They do not access a remote Turso database or
remote Supabase project.

## Passed in GitHub Actions

| Run | Result |
|---|---|
| Web CI `51870998133` on `5de680d` | **Passed:** typecheck, lint, full tests, and Next.js build |
| Native Android Debug APK `51871014221` on `5de680d` | **Passed:** Android unit tests, lint, debug APK assembly, APK identity/version verification, and debug-signing verification |
| Android workflow web job in `51871014221` | **Passed:** typecheck, lint, full tests, and Next.js build |

The Android run used `debug_only=true`. Release APK/AAB, signed-release, and
production-probe steps were skipped; a debug APK was uploaded. Run URLs:

- https://github.com/maakali108/Mahamaya/actions/runs/51870998133
- https://github.com/maakali108/Mahamaya/actions/runs/51871014221

An earlier Android run (`51868696807`) failed because Robolectric could not
fetch `android-all-instrumented:14-robolectric-10818077-i7`. The follow-up sets
Robolectric's runtime artifact repository to Maven Central's canonical endpoint
without disabling or skipping tests; the retry above passed. The earlier failure
is retained here for auditability rather than hidden.

## Blocked or not performed

| Check / action | Honest status |
|---|---|
| Local Android Gradle unit tests, lint, and APK assembly | **Blocked locally:** `JAVA_HOME is not set and no 'java' command could be found in your PATH.` The remote debug run above passed instead. |
| Remote Turso migration/data import | **Not performed:** no production Turso credentials or owner authorization. |
| Remote Supabase Auth configuration verification | **Blocked:** connected connector listed one organization but no accessible projects. No remote Auth settings were changed. |
| Website/Android live cutover | **Not performed:** existing routes remain unchanged; only isolated `/api/turso/v1` handlers were added. |
| Supabase Storage replacement | **Blocked:** owner has not approved a replacement provider. Existing file features were not removed. |
| Production deployment, merge, or release | **Not performed.** |

## Migration boundary

This checkpoint contains the core identity/RBAC schema, initial catalog taxonomy
schema, transactional migration runner, verified-Auth/Turso identity adapter,
registration repository with active-area validation, isolated
session/retailer-review/pending-list/profile-access/catalog APIs, guarded
rollbacks, static audit tooling, and tests. It is **not** a claim that the
complete 129-migration Supabase business-data conversion or the website/Android
cutover is complete. Packs, pricing, compliance writes, inventory, orders,
payments, generated types, and the remaining modules are still open.

Owner decisions remain required for the permission matrix and legacy-role
mapping, first-Super-Admin bootstrap, email/phone Auth confirmation policy,
Storage replacement, production Turso credentials, and Android release
requirements. No secret values are included in this report.
