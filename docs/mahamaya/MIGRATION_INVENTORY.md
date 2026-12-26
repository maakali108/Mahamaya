# MAHAMAYA migration inventory

**Generated from the actual working tree on 2026-12-24.**

Branch: `arena/ee5158ce-mahamaya`

Audit base HEAD: `cbb804fdaaa16e9357fcf6d646c877cb93add0f1`; the subsequent
catalog taxonomy change set on this branch is included in the counts below.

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
| Working-tree files visible to the audit | 2,127 |
| Website `page.tsx` files | 161 |
| App route handlers, including the isolated Turso API slice | 87 |
| Existing mobile v1 route handlers | 60 |
| Supabase migration SQL files | 129 |
| Supabase rollback SQL files | 57 |
| Supabase SQL files overall | 195 |
| All SQL files overall | 200 |
| New Turso SQL files (migrations and review-only rollbacks) | 4 |
| Android Kotlin/KTS files | 289 |
| Test files matching the audit pattern | 317 |

Migration numbers run from `0001` through `0133`; the gaps are `0061`, `0075`,
`0076`, and `0113`. Gaps are inventory facts, not permission to invent or replay
missing migrations.

## Supabase application-source heuristics

The scan covers TypeScript/JavaScript files under `app/`, `lib/`, and
`components/` (including the current catalog files):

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

The audit separates **195 Supabase SQL files** from the **4 new Turso SQL files**.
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

Across the two Turso migrations and their two review-only rollbacks, the lexical
audit finds 14 `CREATE TABLE`, 4 `ALTER TABLE`, 14 `DROP TABLE`, 4 triggers, and
17 index statements. These include rollback statements and comments; they are
new SQLite/libSQL objects, not a conversion of the historical PostgreSQL schema.
The actual fresh migrations create 14 tables (10 core + 4 catalog), 4 reference/
audit triggers, and 17 indexes, with no business seed rows.

These counts demonstrate why blind PostgreSQL-to-SQLite copying is unsafe.
RLS, `SECURITY DEFINER`, triggers, grants, enum/type operations, JSONB, PL/pgSQL,
`RETURNING`, and database-side authorization need explicit conversion or
server-side replacements. No such conversion has been applied remotely.

## Disposable final-schema introspection

On 2026-12-24, the existing PGlite harness applied the complete historical
migration chain to a disposable local PostgreSQL database with minimal Auth and
Storage platform stubs. Querying `information_schema` and `pg_catalog` found:

| Source object | Count |
|---|---:|
| Relations | 146 (140 base tables + 6 views) |
| Columns | 1,593 |
| Constraints | 950 |
| Index definitions | 394 |
| Routine rows, including overloads/platform routines | 333 |

This is a source-mapping aid only. It is not a live remote schema dump, not a
count of converted Turso objects, and not evidence that any remote migration or
data import occurred. The detailed introspection output was temporary and is not
committed; future conversion work should regenerate it from the reviewed source
chain and record per-object mappings explicitly.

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

The Turso core schema, the initial catalog taxonomy schema, guarded rollbacks,
and isolated `/api/turso/v1` session, pending-retailer, retailer-review,
profile-access, brand, and category APIs are local implementation work only.
The brand/category reads use verified Auth identity plus Turso active-retailer
checks and exact active-product counts. Existing Supabase-backed website/mobile
routes remain unchanged pending owner-approved cutover.

The complete 129-migration conversion, pack/pricing/compliance/inventory/order/
payment modules, generated-type conversion, live identity import/bootstrap,
website/Android cutover, Storage solution, remote migration/data import, and
production verification remain **BLOCKED** pending the owner decisions and
remote access listed in `TURSO_ARCHITECTURE_V1_3.md`.
