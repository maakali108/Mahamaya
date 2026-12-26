# MAHAMAYA v1.3 — Target Architecture and Migration Plan

**Status:** architecture proposal for controlled implementation; not a production cutover approval.
**Date:** 2026-12-24

## 1. Target boundaries

```text
Website / Android
       |
       | HTTPS / same backend API contract
       v
Next.js server-only API and authorization layer
       |
       +---- Supabase Auth
       |      - signup/login/logout/recovery
       |      - access-token verification
       |      - Auth Admin operations only where explicitly required
       |
       +---- Turso (libSQL)
              - profiles and Supabase Auth user ID mapping
              - roles, permissions, account and approval state
              - all application/business records
              - audit and bootstrap evidence
```

Neither browser code nor the APK receives Turso credentials. The website never uses Supabase PostgREST, Supabase tables, Supabase RPCs, or Supabase Storage for application data. Historical Supabase SQL files may remain as audit history, but they are not executed or used as a secondary live database.

## 2. Identity and session rules

1. Supabase verifies the access token on the server with `auth.getUser(token)` (or the equivalent SSR session verification).
2. The verified Supabase user ID is the sole identity key used to load a Turso `profiles` row.
3. Role, active state, retailer approval state, and effective permissions are read from Turso on every protected operation.
4. Client-supplied user IDs, roles, permissions, approval states, prices, and totals are never authoritative.
5. A missing profile, unknown role, inactive account, or non-active retailer fails closed.
6. Pending/rejected retailers may retain an Auth session only for state/recovery screens; protected business APIs remain denied.
7. Phone and email are normalized at the server boundary. Supabase phone values use the provider-required format; Turso uniqueness is enforced with parameterized queries and database constraints.
8. Supabase Auth Admin is used only for explicitly authorized account operations. It is never used as a general application-data API.

### Authentication configuration gate

The installed `@supabase/auth-js` version supports:

- `signUp({ phone, password })`;
- `signInWithPassword({ phone, password })`;
- Auth Admin user creation with email, phone, and password attributes.

This proves SDK capability only. It does **not** prove the remote project configuration or the desired confirmation policy. The connected Supabase connector returned no accessible projects during this audit.

Before implementing phone login/registration, the owner/authorized operator must verify:

- phone provider enablement;
- email and phone confirmation settings;
- whether one Auth user can securely carry both required login identifiers;
- the recovery and session settings;
- how an account is created without automatically marking an unverified phone as confirmed.

No SMS OTP will be introduced. No phone will be silently auto-confirmed to work around configuration. Supabase's warning about recycled phone numbers and the owner's no-mandatory-SMS-OTP decision must be documented in the security review.

## 3. Six-role and permission model

The new Turso role catalog contains exactly these active role codes:

1. `SUPER_ADMIN`
2. `ADMIN`
3. `STAFF`
4. `SALESMAN`
5. `CA`
6. `RETAILER`

The schema uses a closed role check constraint. The permission catalog and role/permission assignments are separate tables so Super Admin can assign permissions without changing client code. Effective permissions are calculated server-side from the user's Turso role and any explicitly authorized overrides. Deny-by-default behavior applies when a permission is absent.

Sensitive administrative changes are written to an append-only audit record with actor, action, target, reason, metadata, and timestamp. Passwords, auth tokens, and Turso credentials are never written to audit metadata.

### Legacy `business_admin` decision

The current `business_admin` role has a distinct operational permission set. It is not silently renamed or deleted. Its capabilities must be reviewed against the six target roles and explicitly mapped by the owner before any legacy account is migrated. Because the new Turso database starts empty and old business records are not imported, this increment does not create or remap any legacy user.

The current `chartered_accountant` role maps conceptually to `CA`, but its final permission matrix must be reviewed rather than assumed.

## 4. Core Turso schema

The first migration, `turso/migrations/0001_core_identity.sql`, defines only the foundation:

- `schema_migrations` for versioned migration history;
- `app_roles` with the six required role codes and no legacy active role;
- `profiles` keyed by `supabase_user_id`, with optional unique email/phone identifiers and role/active state;
- `permissions`, `role_permissions`, and `user_permission_overrides` for server-side RBAC;
- `retailer_profiles` with the required shop/owner/address/GST fields and `PENDING` default status;
- `retailer_approval_events` for approval/rejection history;
- `audit_logs` for sensitive administrative actions;
- `bootstrap_allowlist` for an owner-provisioned, one-time bootstrap record. It stores no password or secret.

Identity contact fields live in `profiles`; shop and delivery details live in `retailer_profiles`. This avoids duplicate email/phone sources of truth. Retailer approval review joins both tables through the Supabase user ID.

The migration seeds only the six role reference rows. It does **not** seed users, Super Admin credentials, customers, products, categories, orders, inventory, financial records, or transactions. Permission catalog entries and role assignments will be added only after the final permission matrix is approved.

`turso/migrations/0002_catalog_taxonomy.sql` is the first business-data schema slice. It defines `areas`, `brands`, `categories`, and `products`, plus nullable `area_id` and `assigned_salesman_id` relationships on `retailer_profiles`. It creates no business rows. Catalog money is stored as integer paise (`base_price_paise` and `cost_price_paise`); IDs are TEXT because the verified Auth identity is carried as TEXT. The new catalog tables use SQLite `STRICT` typing and UUID-shaped ID checks so fractional money and malformed identifiers are rejected. The migration does not claim to convert the pack, pricing, compliance, inventory, order, or other business modules.

### Implemented foundation (not a route cutover)

- `turso/migrations/0001_core_identity.sql` and `scripts/turso-migrate.mjs` provide the versioned core schema and transactional migration runner.
- `lib/turso/core.ts` provides Turso profile/RBAC lookup, bounded pending-retailer listing, and the Super Admin-only retailer review transaction.
- `lib/turso/admin.ts` provides transactional profile role/active changes, immediate server-side enforcement, last-active-Super-Admin protection, and sensitive audit events.
- `lib/turso/identity.ts` and `lib/turso/supabase-auth.ts` define the verified-Auth-user boundary; no JWT is trusted without server-side GoTrue verification. Profile, retailer approval, and effective permissions are loaded in one SQL snapshot with revoke precedence.
- `lib/turso/registration.ts` validates the complete v1.3 field set, including an active `areaId`, rejects client-supplied privilege fields, and writes only a `PENDING` retailer profile. Passwords are never inserted into Turso.
- `lib/turso/catalog.ts` provides active-retailer brand/category reads and exact active-product counts from Turso. Every query repeats the active profile/retailer predicate; no retailer ID, role, or permission is accepted from the request.
- Isolated `/api/turso/v1/session`, `/api/turso/v1/retailers/pending`, `/api/turso/v1/retailers/[id]/review`, `/api/turso/v1/admin/profiles/[id]/access`, `/api/turso/v1/catalog/brands`, and `/api/turso/v1/catalog/categories` handlers use the same server-only identity and repository boundaries. They do not replace existing website or `/api/mobile/v1` routes.
- `tests/turso-core.test.ts`, `tests/turso-api.test.ts`, `tests/turso-identity-registration.test.ts`, `tests/turso-catalog.test.ts`, and `tests/turso-catalog-rollback.test.ts` use isolated temporary file databases and mocked Auth verification. They do not use or modify a remote database.

Run the focused checks with `corepack pnpm vitest run tests/turso-core.test.ts tests/turso-api.test.ts tests/turso-identity-registration.test.ts`. The migration runner was also smoke-tested twice against a temporary local file (apply, then idempotent skip); remote Turso behavior remains unverified.

## 5. Backend API design

Each protected operation follows the same server-side sequence:

1. Parse and validate the request with a bounded schema.
2. Verify the Supabase token and obtain the verified user ID.
3. Load the Turso profile and active/approval state.
4. Load the effective role/permissions from Turso.
5. Check the required permission and ownership/assignment scope.
6. Execute a parameterized Turso query or transaction.
7. Write required audit events in the same transaction where appropriate.
8. Return a sanitized response without database errors, credentials, or cross-account data.

Website Server Actions and route handlers will call the same server-only repository services as `/api/mobile/v1`. Android will continue to call those APIs and will never open a Turso connection.

Important transaction boundaries include retailer registration, account creation/deactivation, retailer approval/rejection, permission changes, and sensitive financial/stock/order operations. Cross-database Auth Admin calls cannot be made atomic with Turso; compensating workflows must report unknown outcomes honestly and never claim success without verification.

## 6. Migration and rollback strategy

### Phase 1 — audit (completed in this document set)

Inventory source, dependencies, modules, Android APIs, Storage workflows, tests, and security risks. Do not query or alter live business records.

### Phase 2 — architecture (this document and core schema)

Version the fresh Turso schema and define identity, RBAC, approval, audit, and bootstrap boundaries. Record owner decisions that remain open.

### Phase 3 — backend foundation

Add the secure Turso client, transactional migration runner, core repositories, token verification adapter, and RBAC/approval services with local tests. Do not switch existing routes until their Turso implementations and tests are ready.

### Phases 4–6 — auth, website, Android

Migrate authentication and each module in small reviewable increments. Preserve route/UI contracts where possible. Android uses the same versioned API contract and receives identical role/approval checks.

### Phase 7 — verification

Run unit, integration, security, website, Android, and production-build checks. Report failed and pending checks explicitly. No test or deployment claim is made without execution/confirmation.

### Phase 8 — deployment

Prepare Vercel environment variables securely. Production deployment and any destructive database operation require separate confirmation. No deployment is performed by this increment.

### Rollback rules

- Roll back application code through small Git commits and the previous verified Vercel deployment; do not roll back by deleting Turso business data.
- A Turso schema migration is applied in a transaction and recorded in `schema_migrations`.
- `turso/rollbacks/0001_core_identity.down.sql` is a review-only initial-schema rollback artifact. It refuses to run when identity, retailer, approval, audit, permission, bootstrap, non-reference role, or later-migration state exists. It is not executed by the migration runner and requires separate owner confirmation plus a backup before any real rollback.
- `turso/rollbacks/0002_catalog_taxonomy.down.sql` is likewise review-only. It refuses to discard areas, brands, categories, products, retailer area assignments, or later migrations; its empty-schema removal path is tested against local libSQL.
- A schema rollback requires a reviewed, additive migration and explicit owner confirmation when it could affect data.
- Existing Supabase objects and migrations are not dropped as part of routine rollback.
- No old Supabase business records are imported, and no dual-write to Supabase is introduced.

## 7. Owner decisions required before the affected implementation

| Decision | Why it is blocked |
|---|---|
| Approved replacement for Supabase Storage | v1.3 requires an approved alternative; public/private upload, signed URL, retention, and deletion requirements must be preserved. |
| Supabase project access and Auth configuration | The connector currently lists no accessible projects; phone/email confirmation and phone-password behavior cannot be verified remotely. |
| Email + phone identifier creation/confirmation policy | Both login methods are required, but auto-confirming an unverified phone would be unsafe. |
| Final permission catalog and `business_admin` mapping | Broad role capabilities are specified, but exact assignable permissions and legacy functionality mapping need owner approval. |
| First-Super-Admin owner identity and bootstrap configuration | A secure owner-controlled process requires owner-provisioned identity/configuration; no public registration or hardcoded credentials are allowed. |
| Turso database and credentials | No production Turso connection was configured or tested in this audit. Server-only environment configuration is required. |
| Android release requirements | Explicitly deferred by the requirements document. |

## 8. Current increment boundary

This increment adds documentation, a non-destructive core Turso schema/migration runner, strict server-only identity/RBAC/registration foundations, an initial catalog taxonomy schema, isolated session/review/pending-list/profile-access/catalog APIs, guarded rollbacks, and local tests. It does not switch existing Supabase-backed routes, remove Storage workflows, create an Auth user, apply a remote migration, import data, or deploy. The legacy cache and existing routes remain explicitly marked for later cutover. Packs, pricing, compliance writes, inventory, orders, payments, and the remaining business modules are still unconverted.
