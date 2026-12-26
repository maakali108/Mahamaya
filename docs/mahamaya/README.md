# MAHAMAYA v1.3 implementation workspace

This directory contains the controlled, reviewable starting point for the
Supabase-Auth + authoritative-Turso migration. It is not a claim that the
existing application has already been cut over.

## Documents

- `REPOSITORY_AUDIT_V1_3.md` — tracked source, module, role, Storage, Android,
  seed, and dependency findings. Remote state is explicitly marked unverified.
- `MIGRATION_INVENTORY.md` — reproducible static inventory, including separate
  Supabase/Turso SQL counts and Android/configuration audit results.
- `TURSO_ARCHITECTURE_V1_3.md` — target boundaries, identity/RBAC rules,
  migration/rollback plan, and owner decisions.
- `VERIFICATION.md` — exact local and GitHub Actions passed/blocked results,
  including the Android debug retry and remaining owner gates.

## Controlled foundation added

- `turso/migrations/0001_core_identity.sql` — fresh core schema; six role
  reference rows only, no users or business records.
- `turso/migrations/0002_catalog_taxonomy.sql` — areas, brands, categories,
  products, and retailer area/salesman relationships; schema only, with integer
  paise money columns and no business seed data.
- `turso/rollbacks/0001_core_identity.down.sql` — review-only, guarded initial
  schema rollback; never run automatically.
- `turso/rollbacks/0002_catalog_taxonomy.down.sql` — review-only, guarded
  empty-catalog rollback; refuses to discard catalog or retailer relationships.
- `scripts/turso-migrate.mjs` — server-side, transactional migration runner.
- `lib/turso/core-client.ts` — fail-closed server-only client for the new core
  path (separate from the legacy optional search cache).
- `lib/turso/core.ts` — Turso profile/RBAC lookup, pending-retailer listing,
  and Super Admin retailer review transaction.
- `lib/turso/admin.ts` — transactional profile role/active changes with
  last-Super-Admin protection and sensitive audit events.
- `lib/turso/identity.ts` — verified-Auth-user + Turso identity gate.
- `lib/turso/supabase-auth.ts` — server-only GoTrue token verifier adapter.
- `lib/turso/registration.ts` — strict v1.3 registration validation, active-area
  validation, and pending-retailer transaction; passwords are never persisted.
- `lib/turso/catalog.ts` — authoritative Turso active-retailer brand/category
  reads and exact active-product counts, while retaining the existing optional
  search-suggestion cache helpers.
- `app/api/turso/v1/` — isolated session, pending-retailer list/review,
  profile-access, and catalog brand/category route handlers; existing
  website/mobile routes are unchanged.
- `scripts/audit-mahamaya-migration.mjs` — read-only static migration inventory.
- `tests/turso-core.test.ts`, `tests/turso-api.test.ts`,
  `tests/turso-identity-registration.test.ts`, `tests/turso-catalog.test.ts`, and
  `tests/turso-catalog-rollback.test.ts` — isolated temporary-file database,
  route, constraint, and rollback tests.

## Local verification

Use the pnpm lockfile; do not use the currently mismatched npm lockfile:

```bash
corepack pnpm install --frozen-lockfile
corepack pnpm typecheck
corepack pnpm vitest run tests/turso-core.test.ts tests/turso-api.test.ts tests/turso-identity-registration.test.ts tests/turso-catalog.test.ts tests/turso-catalog-rollback.test.ts
corepack pnpm test
corepack pnpm lint
corepack pnpm build
```

A migration can be smoke-tested against a temporary local file (the token is
required by the client API but is not sent to a remote service in this mode):

```bash
TURSO_DATABASE_URL="file:/tmp/mahamaya-core.db" \
TURSO_AUTH_TOKEN="local-smoke-test" \
node scripts/turso-migrate.mjs
```

For a real Turso database, supply the database URL and token through
server-only environment configuration. No remote migration has been run by
this increment. Existing website routes and Android requests remain on their
current backend until each module has a tested Turso implementation.

## Owner gates

Do not proceed past the corresponding implementation step without the owner
 decisions listed in `TURSO_ARCHITECTURE_V1_3.md`: Storage replacement, remote
Supabase Auth configuration, email/phone confirmation policy, final permission
and legacy-role mapping, first-Super-Admin bootstrap, real Turso credentials,
and Android release requirements. Destructive operations and production
deployment require separate confirmation.
