# MAHAMAYA migration inventory

**Generated from the actual working tree on 2026-12-24.**

Branch: `arena/ee5158ce-mahamaya`

Base/HEAD at audit: `6be9b290e3b1ebb4af9416fff9bf03f0e564b36c`

This is a static, read-only inventory. It does not query a remote Supabase
project, read business rows, or prove that a remote migration has been applied.
Regenerate the complete JSON, including per-migration reference lists, with:

```bash
node scripts/audit-mahamaya-migration.mjs > /tmp/mahamaya-migration-audit.json
```

The script includes tracked and non-ignored untracked source files and prints
only paths, identifiers, counts, Git metadata, and environment variable **names**.
It never prints environment values or credentials.

## Inventory

| Area | Actual count |
|---|---:|
| Working-tree files visible to the audit | 2,120 |
| Website `page.tsx` files | 161 |
| App route handlers, including the isolated Turso API slice | 85 |
| Existing mobile v1 route handlers | 60 |
| Supabase migration SQL files | 129 |
| Supabase rollback SQL files | 57 |
| Supabase SQL files overall | 195 |
| New Turso SQL files | 2 |
| Android Kotlin/KTS files | 289 |
| Test files matching the audit pattern | 315 |

Migration numbers run from `0001` through `0133`; the gaps are `0061`, `0075`,
`0076`, and `0113`. Gaps are inventory facts, not permission to invent or replay
missing migrations.

## Supabase application-source heuristics

The scan covers TypeScript/JavaScript files under `app/`, `lib/`, and
`components/` (including the new untracked migration files at audit time):

| Heuristic | Files |
|---|---:|
| Files scanned | 838 |
| Supabase client imports | 298 |
| Literal `.from()` calls | 315 |
| Literal `.rpc()` calls | 63 |
| Broad Storage API pattern | 21 |
| Broad Auth API pattern | 36 |

The lexical scan extracts **109 literal table identifiers** and **70 literal RPC
identifiers** from application source. These are migration inputs, not a live
schema inventory. Dynamic queries, SQL views, RPC-only writes, triggers, and
false positives such as non-database `.from()` calls require individual review.

## SQL conversion inventory

The audit separates **195 Supabase SQL files** from the **2 new Turso SQL files**.
Lexical counts below include comments and therefore are conversion-work
indicators, not executable statement counts.

| Construct | Supabase SQL files | 129 migrations | 57 rollbacks |
|---|---:|---:|---:|
| `CREATE TABLE` | 146 | 141 | 5 |
| `ALTER TABLE` | 346 | 312 | 34 |
| `DROP TABLE` | 54 | 0 | 54 |
| `CREATE [OR REPLACE] FUNCTION` | 435 | 402 | 33 |
| `CREATE [OR REPLACE] TRIGGER` | 193 | 191 | 2 |
| `CREATE POLICY` | 569 | 516 | 53 |
| `CREATE [OR REPLACE] VIEW` | 8 | 8 | 0 |
| `CREATE [UNIQUE] INDEX` | 199 | 198 | 1 |
| Row-level-security text | 155 | 151 | 4 |
| `SECURITY DEFINER` text | 459 | 428 | 29 |
| `RETURNING` text | 119 | 102 | 17 |
| `JSONB` text | 312 | 280 | 28 |
| `GRANT`/`REVOKE` text | 831 | 713 | 108 |

The separate Turso schema contains 10 `CREATE TABLE` statements, 4 triggers,
4 indexes, and 10 guarded `DROP TABLE` statements in its review-only rollback.
These are new SQLite/libSQL objects, not a conversion of the historical
PostgreSQL schema.

These counts demonstrate why blind PostgreSQL-to-SQLite copying is unsafe.
RLS, `SECURITY DEFINER`, triggers, grants, enum/type operations, JSONB, PL/pgSQL,
`RETURNING`, and database-side authorization need explicit conversion or
server-side replacements. No such conversion has been applied remotely.

## Dependency map highlights

The JSON report contains a per-migration reference list for all 129 migration
files. The most frequently referenced known tables are:

- `profiles` (38 migration files)
- `orders` (32)
- `retailers` (25)
- `order_items` (23)
- `sellers` (21; historical/marketplace functionality requiring explicit review)
- `product_packs` (18)
- `retailer_wallet_ledger` (18)
- `products` (17)
- `seller_offers` (17)
- `sub_orders` (14)
- `areas` (13)
- `order_deliveries` (11)

Frequent function references include `is_admin_or_above`, `current_user_role`,
`handle_new_user`, `is_member_of_seller`, `is_staff_or_above`,
`is_active_account`, `create_order_atomic`, and wallet/order RPCs. These
references are classified separately from tables; `publicOtherReferences`
retains enums, constraints, and unresolved names for manual review.

Seventeen migration files contain a lexical `storage.` reference and 85 contain
a broad `auth.` reference (including comments and SQL text). Storage and Auth
references must be separated manually: Supabase Auth is retained, while
Supabase Postgres and Storage application workflows are migration blockers
until the owner-approved target is implemented.

## Android, environment, CI, and Git

- Android heuristic scan found **no direct Turso reference** and **no literal
  Supabase table/RPC/Storage call**. This does not replace a native build.
- Required configuration names to track are `NEXT_PUBLIC_SUPABASE_URL`,
  `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `TURSO_DATABASE_URL`, and
  `TURSO_AUTH_TOKEN`; legacy `SUPABASE_SERVICE_ROLE_KEY` must remain server-only.
  Android release signing uses separate environment-backed variables. No values
  are included in this report. Test-only environment names are reported
  separately so a negative security test is not mistaken for public config.
- CI workflows: `.github/workflows/ci.yml` (web PR/main/manual),
  `android-apk.yml` (manual native diagnostics), `android-evidence.yml`, and
  `production-health.yml` (not a PR correctness gate).
- GitHub default branch is `main`; no open PRs were present at audit. The current
  Arena branch must be used rather than creating the suggested alternate branch.
- The checkout contained the earlier foundation changes as uncommitted files at
  audit time. They are preserved and included in this migration work.

## Conversion status

The new Turso core schema and the isolated `/api/turso/v1` session, pending
retailer, retailer review, and profile-access APIs are local implementation work
only. The complete 129-migration conversion, live identity import/bootstrap,
website/Android cutover, Storage solution, and production verification remain
**BLOCKED** pending the owner decisions and remote access listed in
`TURSO_ARCHITECTURE_V1_3.md`.
