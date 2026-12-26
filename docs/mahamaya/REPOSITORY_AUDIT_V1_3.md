# MAHAMAYA v1.3 — Repository Audit

**Date:** 2026-12-24
**Branch:** `arena/ee5158ce-mahamaya`
**Baseline:** `6be9b290e3b1ebb4af9416fff9bf03f0e564b36c`
**Scope:** static audit of the tracked website, Android, SQL, configuration, and test source. No remote application records were read, imported, changed, or deleted.

> This is a historical baseline audit. Later isolated Turso identity and catalog
> taxonomy implementation is recorded in `MIGRATION_INVENTORY.md`,
> `TURSO_ARCHITECTURE_V1_3.md`, and `VERIFICATION.md`; the baseline counts below
> are not presented as the current converted-object counts.

## 1. Executive result

The repository is a large, working B2B application, not a blank starter. It contains both the website and a native Android client. Supabase currently provides Auth, Postgres/RLS, RPCs, and Storage. Turso is present only as an optional search-suggestion cache. The v1.3 target therefore requires a substantial, phased data-access migration; it cannot be completed safely as a single rewrite.

The current source and tests were left operational during this audit. No existing Supabase migrations were applied and no production deployment was performed.

## 2. Verified baseline

These are the historical pre-migration checks, not a claim that the full suite
has been rerun after every subsequent isolated API addition. Current focused
results and remaining verification are recorded in `README.md` and the final
verification report.

| Check | Result |
|---|---|
| `corepack pnpm install --frozen-lockfile` | Passed; 498 packages installed |
| `corepack pnpm typecheck` | Passed |
| `corepack pnpm lint` | Passed |
| `corepack pnpm test` | **314 Vitest files, 4,510 tests passed** (includes the 13 new core tests; the pre-change baseline was 312 files / 4,497 tests) |
| `corepack pnpm build` | Passed with Next.js 16.4.5 / Turbopack |
| Build warning | Next.js reports that the `middleware` file convention is deprecated in favor of `proxy` |
| `npm ci` | **Fails before installation** because `package-lock.json` is out of sync with `package.json` |

The pnpm lockfile is the usable local installation path. The npm lockfile mismatch is a pre-existing tooling issue and was not silently repaired during this audit.

## 3. Platform and module inventory

### Website

- Next.js App Router, React, TypeScript, Tailwind CSS, Zod, and Vercel configuration.
- **161 `page.tsx` files** and **85 API/route handler `route.ts` files** in the current working tree (81 at the original baseline), including **60 mobile v1 route files**.
- Route groups: Admin **81 pages**, Retailer **34**, Salesman **18**, Staff **8**, CA **1**, plus public/auth/legal routes.
- Business libraries include accounts, admin, AI, app distribution, areas, auth, coins, compliance, coupons, database management, delivery, inventory, media, membership, mobile, notifications, orders, permissions, pricing, products, retailer, returns, salesman, site content, staff, storage, storefront, and warehouse.

### Android

- Native Kotlin/Jetpack Compose project under `android/`.
- **289 Kotlin/KTS source files** in the static source scan.
- The app uses the Next.js `/api/mobile/v1` backend contract and BuildConfig-provided API base URL; it does not contain Turso credentials.
- Existing mobile auth, catalog, cart, checkout, orders, addresses, support, wallet, and app-distribution code must be preserved or migrated through the same server APIs.

### Existing SQL and tests

- **129** files in `supabase/migrations/`.
- The current reproducible lexical audit finds **141 `CREATE TABLE`**, **402 `CREATE FUNCTION`**, and **516 `CREATE POLICY`** matches in the 129 migration files; these include comments and are not a claim about the live database schema. See `MIGRATION_INVENTORY.md` for the separated Supabase/Turso counts.
- Historical migrations include schema, RLS, RPC, Storage, bootstrap, seed/content, and fixture-related work. They must not be replayed into the new Turso database.
- `tests/` contains 323 tracked files (290 TS, 27 TSX, 6 MJS), plus the three new untracked Turso test files in this working tree. The historical Vitest run executed 312 test files; additional PostgreSQL-oriented MJS scripts are not included in that count.

## 4. Supabase dependency inventory

A static scan of the **838 tracked or non-ignored untracked TypeScript/JavaScript files under `app/`, `lib/`, and `components/` at the current audit** found:

| Dependency / heuristic | Count / evidence |
|---|---|
| Files importing `@/lib/supabase` or `lib/supabase/` | 298 |
| Files containing literal `.from()` calls | 315 |
| Files containing literal `.rpc()` calls | 63 |
| Files in the broader table/RPC lexical scan | 333 |
| Files with the broad Auth API pattern | 36 (a broader Auth review also covers session helpers) |
| Files matching the broad Storage API heuristic | 21; detailed facade and call-site review lists additional Storage workflows |
| Distinct literal table names extracted by the lexical scan | 109 |
| Distinct literal RPC names extracted by the lexical scan | 70 |

These are static, sometimes overlapping heuristics—not a live schema inventory. In particular, lexical matches can include non-database calls such as `Buffer.from()`. The table/RPC inventory is a migration input, not permission to convert SQL automatically. Dynamic queries, views, RPC-only writes, triggers, and PostgreSQL-specific functions require individual review. The extracted names are listed below for traceability.

### Referenced table names

`account_invites`, `ai_audit_logs`, `ai_business_memory`, `ai_predictions`, `ai_product_demand_daily`, `app_release_events`, `app_release_uploads`, `app_releases`, `areas`, `attendance`, `audit_logs`, `banner_admin_notes`, `banner_events`, `banners`, `brands`, `cart_items`, `catalog_product_sales`, `categories`, `cleanup_runs`, `coupon_redemptions`, `coupons`, `data_retention_rules`, `delivery_service_areas`, `follow_ups`, `grn_items`, `grns`, `inventory_area_totals`, `inventory_batches`, `inventory_expiry_report`, `inventory_product_totals`, `inventory_settings`, `inventory_stock`, `legal_document_acceptances`, `legal_document_current_versions`, `loyalty_ledger`, `membership_plans`, `membership_program_settings`, `membership_upgrade_requests`, `mv_top_products`, `notification_logs`, `notifications`, `order_deliveries`, `order_delivery_items`, `order_items`, `order_payment_confirmations`, `order_status_history`, `orders`, `payment_collections`, `platform_features`, `platform_settings`, `price_lists`, `product_compliance_evidence`, `product_compliance_reviews`, `product_drafts`, `product_images`, `product_moderation_history`, `product_pack_images`, `product_packs`, `product_pricing_tiers`, `product_tier_prices`, `product_wholesale_limits`, `products`, `profiles`, `retailer_account_requests`, `retailer_active_coupons`, `retailer_addresses`, `retailer_applications`, `retailer_approval_events`, `retailer_approval_settings`, `retailer_credit_accounts`, `retailer_documents`, `retailer_favorites`, `retailer_memberships`, `retailer_notification_prefs`, `retailer_product_issues`, `retailer_saved_cart_items`, `retailer_saved_carts`, `retailer_stock_alerts`, `retailer_wallet_ledger`, `retailers`, `return_requests`, `route_customers`, `routes`, `schemes`, `site_page_admin_notes`, `site_page_revisions`, `site_page_sections`, `site_pages`, `staff_account_invites`, `staff_assignments`, `staff_commissions`, `staff_targets`, `stock_movements`, `stock_transfer_items`, `stock_transfers`, `storefront_appearance_settings`, `storefront_brand_versions`, `storefront_home_sections`, `storefront_ui_translations`, `sub_orders`, `super_admin_audit_logs`, `support_ticket_messages`, `support_tickets`, `system_usage_snapshots`, `user_access_periods`, `user_feature_overrides`, `visits`, `warehouses`, `wholesale_pricing_rules`.

### Referenced RPC names

`adjust_product_stock`, `admin_activate_retailer`, `admin_pack_cost`, `admin_pack_costs`, `admin_product_cost`, `admin_product_costs`, `admin_product_pack_stock`, `admin_retailer_activation_status`, `admin_review_retailer_application`, `admin_set_product_pack_stock`, `admin_set_retailer_access`, `admin_set_retailer_category`, `admin_top_products`, `admin_update_approval_settings`, `app_release_history`, `approve_product_draft`, `approve_return_request_atomic`, `can_read_compliance_evidence_object`, `can_write_compliance_evidence_object`, `cancel_grn`, `cancel_stock_transfer`, `check_and_debit_retailer_wallet`, `check_delivery_serviceability`, `close_sub_order_atomic`, `confirm_grn`, `consume_ai_confirmation`, `consume_ai_rate_limit`, `create_account_invite`, `create_order_atomic`, `current_app_release`, `dispatch_order_atomic`, `execute_stock_transfer`, `fail_delivery_atomic`, `get_active_retailer_membership`, `get_effective_price`, `get_retailer_cart_lines`, `get_retailer_credit_limit_paise`, `get_retailer_loyalty_balance`, `get_retailer_membership_overview`, `get_retailer_outstanding_paise`, `get_retailer_pack_availability`, `is_phone_registered`, `mutate_retailer_cart_line`, `product_is_sale_eligible`, `publish_site_page`, `published_page`, `published_pages`, `published_storefront_brand`, `record_batch_loss`, `record_legal_acceptance`, `record_ordering_launch_readiness`, `record_storefront_brand`, `refund_order_coins`, `reject_product_draft`, `reject_return_request_atomic`, `release_coupon`, `release_order_stock`, `reserve_order_stock`, `retailer_order_sub_orders`, `return_delivery_to_warehouse_atomic`, `reverse_manual_wallet_adjustment`, `revoke_account_invite`, `run_ai_data_cleanup`, `run_data_cleanup`, `set_sub_order_status`, `submit_product_draft`, `super_admin_account_overview`, `super_admin_database_usage`, `unpublish_site_page`, `update_my_shop_profile`.

## 5. Authentication and authorization findings

1. **Auth and application data are currently coupled.** `lib/supabase/server.ts`, `lib/supabase/middleware.ts`, `lib/auth/session.ts`, `lib/auth/sign-in-gate.ts`, `middleware.ts`, and `lib/mobile/auth.ts` query `profiles`, `retailers`, and access-period tables. These reads must move to Turso while retaining Supabase Auth verification.
2. **Roles and permissions are not yet Turso-backed.** `lib/auth/roles.ts` and `lib/permissions/permissions.ts` contain the current role/permission maps. The target requires roles, permissions, and overrides to be loaded from Turso on the server.
3. **Legacy roles differ from the target.** The web code currently supports `super_admin`, `admin`, `staff`, `salesman`, `business_admin`, `chartered_accountant`, and `retailer`. The mobile role allowlist is narrower and does not include CA. The target requires exactly `SUPER_ADMIN`, `ADMIN`, `STAFF`, `SALESMAN`, `CA`, and `RETAILER`.
4. **Phone login currently uses a Supabase profile lookup.** `loginWithPhoneAction` and the mobile login path resolve phone → profile → auth email, then call email/password login. This is a Supabase application-data query and must be replaced by direct Supabase phone/password authentication after the project configuration is verified.
5. **Registration currently relies on a Postgres trigger.** `registerRetailerAction` signs up through Supabase and relies on `handle_new_user()` to create profile/retailer rows. The new flow must create the Turso profile/retailer records through a server-side transaction and must not use a Supabase database trigger.
6. **Registration does not match v1.3.** Web and mobile schemas currently require `areaId` and do not include the complete state, district, city/village, PIN code, full address, and optional GST field set.
7. **Service-role access is broad in current code.** The service-role client is used not only for Auth Admin operations but also for application-table reads/writes and cleanup. In the target architecture it must be restricted to explicitly authorized Auth Admin operations; no service-role application-data fallback is permitted.
8. **Existing email OTP and delivery OTP are separate workflows.** They must not be confused with SMS OTP. The v1.3 prohibition applies to mandatory SMS OTP; any retained email verification or delivery OTP behavior needs an explicit review rather than an accidental change.
9. **Phone-number security risk must be documented.** Supabase documents phone/password authentication but also warns that recycled phone numbers can create account risk and recommends MFA. The owner has prohibited mandatory SMS OTP; this risk must be recorded and reviewed, not hidden.

## 6. Storage findings

Supabase Storage is used by product/banner/category media, retailer documents, compliance evidence, delivery/payment proofs, app releases, retention cleanup, and database/system administration. Important facades include `lib/media/supabase.ts`, `lib/storage/signed-url.ts`, `lib/admin/banner-artwork.ts`, `lib/compliance/evidence-storage.ts`, `lib/app-distribution/*`, `lib/retention/storage-cleanup.ts`, and `lib/system-usage/storage-delete.ts`.

Referenced bucket/purpose groups include:

- Public catalog/branding media: `product-images`, `banners`, `brand-logos`, `category-images`, `avatars`, and referenced brand-cover media.
- Private documents/evidence: `retailer-documents`, `banner-drafts`, `compliance-evidence`.
- Operational proofs/releases: `delivery-proofs`, `payment-proofs`, `app-releases`.

**No replacement Storage provider has been approved.** The exact public/private, upload, signed-download, retention, and deletion requirements are now identified, but selecting or implementing a provider requires owner approval.

## 7. Turso findings

At this baseline, `lib/turso/client.ts`, `cache.ts`, `catalog.ts`, and `types.ts`
implement an optional, non-authoritative key/value cache for search suggestions.
Missing credentials or Turso failures currently fall back to Supabase. This legacy
cache path is incompatible with the v1.3 target and must be removed from the
authoritative data path during migration. The later `catalog.ts` taxonomy
repository functions are a separate authoritative Turso implementation; see the
current inventory and architecture documents.

The existing `lib/turso/client.ts` is a **legacy optional search cache** and still has a Supabase fallback. It must not be used by the new authoritative core. The controlled foundation adds `lib/turso/core-client.ts`, which fails closed when `TURSO_DATABASE_URL` or `TURSO_AUTH_TOKEN` is absent and never falls back to Supabase. The old cache remains only until existing routes are migrated; it is not an authoritative or hidden secondary database.

## 8. Security and operational observations

- No obvious `NEXT_PUBLIC_` Supabase service-role key or Turso token usage was found in the scanned application source. Public Supabase URL/anon key usage is expected for Auth; the service-role key remains server-only in the current code.
- Existing security tests are extensive and passing, but they primarily prove the current Postgres/RLS architecture. They do not prove the new Turso authorization model.
- Existing migrations contain seed/content and fixture-related material, including `0046_smoke_fixture.sql` and `0105_seed_site_content.sql`. None of those records may be copied into the new zero-data Turso database.
- The existing first-Super-Admin SQL design (`0106`) is owner/SQL-console based and should be reviewed as a reference only. It is not a reusable Turso implementation and must not be applied.
- No secrets were printed or written during this audit. No remote Supabase project was accessible through the connected connector (`list_projects` returned an empty list), so remote Auth configuration remains unverified.

## 9. Legacy role and seed/data audit

### Legacy roles

- `lib/auth/roles.ts` currently recognizes `super_admin`, `admin`, `staff`, `salesman`, `business_admin`, `chartered_accountant`, and `retailer`; `seller` is separately treated as retired.
- `business_admin` has a separate `/admin` path allowlist in the website, while migration `0128` gives it operational RLS capabilities. Its permissions and route footprint therefore need a deliberate owner-approved mapping to the v1.3 `ADMIN` scope; it must not be silently treated as equivalent to either `ADMIN` or `STAFF`.
- `chartered_accountant` has read/export reporting permissions and a CA route. The target `CA` role is a natural conceptual successor, but the final permission matrix still needs review.
- Admin account forms and invitation UI still expose the legacy role names. They are not changed in this increment because doing so without a Turso account/permission migration could lock out or privilege the wrong accounts.
- Migration `0128` explicitly says it creates no account or profile and does not change existing roles. No legacy role has been remapped by this work.

### Seed and fixture material

- `0105_seed_site_content.sql` inserts draft site/legal content and admin review notes. It is content seed material, not permission to copy application data into the new database; owner review is separately required by that file.
- `0046_smoke_fixture.sql` describes a temporary smoke-test fixture and says it creates no persistent business row. It is not a source for production fixtures.
- Other migrations contain trigger definitions, RPC bodies, and historical seed/rollback material. They must be reviewed as a migration inventory, not replayed wholesale.
- The new Turso migration seeds only the six role reference rows. Its tests use synthetic rows in temporary local databases and are not application seed data.

## 10. Android integration audit

- Android uses Retrofit through `MaharaniApi`, with bearer tokens held by the session/network layer and `BuildConfig.API_BASE_URL` as the backend endpoint. The Gradle file explicitly says no Supabase keys or provider credentials are shipped. No direct Turso SDK or credential was found in the Kotlin/KTS scan.
- The versioned contract currently has **60 mobile v1 route files**. The Android API interface covers auth, catalog, cart, checkout, orders/invoices/delivery, addresses, wallet, favorites, support, saved carts, reports, and related modules. These are the integration surfaces to preserve behind the common backend.
- Android registration currently sends `fullName`, `shopName`, `phone`, `email`, `areaId`, `address`, and `password`. It lacks the v1.3 owner/shop/state/district/city-village/PIN/full-address/optional-GST fields and still depends on the existing Supabase trigger/area model.
- Android comments and recovery flows refer to Supabase confirmation and email OTP. Those references do not prove remote configuration. No SMS OTP flow has been added.
- Release signing is read from environment variables and an unsigned release is explicitly warned about. No Android release build, signing, or deployment was run for this increment; Android release requirements remain owner-deferred.

## 11. Audit limitations and required follow-up

- Remote Supabase Auth provider settings and live migration state were not accessible. They must be verified by an authorized project connection before phone/password implementation.
- This is a static source audit, not a live database security assessment. No live records were queried.
- Every module still needs a module-by-module Turso mapping and authorization review before its routes/APIs are cut over.
- Android build/release requirements remain separately deferred as specified.
