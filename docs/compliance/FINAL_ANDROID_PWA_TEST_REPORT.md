# FINAL ANDROID / PWA TEST REPORT

**Sprint:** MAHA BAZAR — FINAL LAUNCH READINESS SPRINT (phase 3)
**Date:** 2026-12-13
**Scope:** Section 9.
**Method:** repository inspection; CI run history; **no device or emulator execution was possible in this environment.**

---

## 1. Headline correction: Android is HISTORICAL, not the shipped product

An early phase-3 note recorded "Android Gradle multi-module project with JVM unit tests present" and implied Android was part of delivery. **That was incomplete.** Reading `.github/workflows/android-apk.yml` in full:

> *"AUTO-TRIGGERS DISABLED (2026-10-25) … This product ships as a WEB PWA. The Kotlin/Compose tree under `android/` is historical and is not built, signed or released by the delivery pipeline … the jobs below are kept byte-for-byte so a native investigation is still reproducible — they are simply manual now."*

| Fact | Value |
|---|---|
| Android auto-CI on this branch | **never ran** — trigger is `workflow_dispatch` only |
| Android runs in `gh run list --branch arena/57cd7a11-maharani-mart` | **zero** (only `Web CI` appears) |
| Is Android part of the launch product? | **No — it is a web PWA** |
| Does `android/` still build? | **not verified this sprint** (cannot run Gradle without network to fetch deps) |

**Therefore: Android tests are reported as NOT RUN. They are not reported as passed.** Per §10's standing rule, an unrun check is never a green check.

### 1.1 What does exist in `android/` (inventory only, not executed)

Multi-module Gradle project: `app`, `core`, `feature`, `version.properties`, `gradlew`. JVM unit tests present:

- `ApiBaseUrlContractTest.kt`
- `LegalRoutesTest.kt`
- `SessionBootstrapperTest.kt`
- `MaharaniRouterTest.kt`
- `AppBarChromeRenderTest.kt`
- `navigation/HeaderCollapseStateTest.kt`

**Severity:** P3. These are historical artifacts. **They should not be cited as launch evidence.** If the owner later wants to ship a native Android app, this tree needs a full re-verification pass — a 2026-10-25 tree is not evidence of a 2026-12-14 build.

---

## 2. PWA — the actual delivery mechanism (verified)

### 2.1 Web app manifest — `app/manifest.ts`

| Property | Value | Assessment |
|---|---|---|
| `id` | `/` | ✅ stable, matches `start_url` (no reinstall churn) |
| `name` / `short_name` | from `BRAND` | ✅ single source of truth |
| `start_url` / `scope` | `/` / `/` | ✅ |
| `display` | `standalone` | ✅ |
| `orientation` | `any` | ✅ (tablet-friendly) |
| `theme_color` | `#7900B8` | ✅ **purple** — matches required pink/purple gradient branding |
| `background_color` | `#FFF0F8` | ✅ **pink** — matches branding |
| Icons | `icon-192`, `icon-512` (`any`), `icon-maskable-512` (`maskable`), plus `icon-192` re-declared maskable | ✅ 3 files present in `public/icons/` |
| Shortcuts | `/retailer/catalog`, `/retailer/orders` | ✅ |

**Branding requirement satisfied:** pink `#FFF0F8` + purple `#7900B8`. ✅

### 2.2 Service worker — exists, registered, and security-hardened ✅

**An earlier phase-3 note said "no service worker". That was WRONG.** `public/sw.js` exists (6,649 bytes) and is registered by `components/pwa/ServiceWorkerRegister.tsx` with `scope:'/'` (and correctly skipped when `'Capacitor' in window`).

Reading the fetch handler, the security design is **deliberately conservative and correct**:

| Path | Strategy | Verified |
|---|---|---|
| **`/api/*`** | **network-only** — returns without caching | ✅ |
| **`*.supabase.co` / `*.supabase.in`** (auth, sessions, tokens, data) | **network-only** | ✅ |
| **Navigations** (HTML, "including authenticated ones") | **network-first, response NEVER cached**; on failure shows a generic offline page | ✅ |
| Non-GET | not intercepted at all | ✅ |
| `/_next/static/*` | cacheable | ✅ |
| `/favicon.ico`, `/apple-touch-icon.png` | cacheable | ✅ |
| `/icons|logos|banners/**/*.{png,jpg,svg,webp,avif}` | cacheable, **query-free only** | ✅ |
| `/_next/data/*.json`, `/orders/*.json` | **explicitly refused** despite looking like assets | ✅ |

The source even documents the reasoning:

> *"A file extension is NOT proof an endpoint is public: `/_next/data/*.json` or `/orders/*.json` may contain account data. Never cache those paths."*

And the cache write is additionally gated on the response header:

```js
&& !/private|no-store/i.test(cacheControl)
```

✅ **This is a genuinely well-designed service worker.** No user-specific data can be persisted to the device cache. **This is a strength, not a gap.**

> **Correction logged:** two earlier phase-3 observations were wrong — (a) "no service worker", (b) an implied risk that authenticated HTML could be cached. Both are disproved by reading `public/sw.js`. The lesson is the same as the CA-role false positive: *grep for existence is not the same as reading the implementation.*

### 2.3 Offline behaviour

A dedicated offline page is precached from `OFFLINE_URL` with `Content-Type: text/html`. On navigation failure it serves either that page or, if unavailable, a plain-text 503: *"Maha Bazar is offline. Reconnect to continue."*

✅ Graceful, honest, non-data-leaking.

### 2.4 PWA gap: no offline **ordering** (informational, P3)

By design, `/api/*` is network-only, so **no order can be placed offline**. The cart is not queued. This is correct for a transactional B2B app (queuing orders offline invites oversell), but it should be stated in the launch notes so nobody promises offline ordering.

---

## 3. UI/UX quality sweep (Section 9 requirements)

| Requirement | Evidence | Status |
|---|---|---|
| Branding "Maha Bazar by Maharani" | `BRAND` in `lib/brand.ts`; used in manifest and layout | ✅ |
| Pink/purple gradient | `theme_color #7900B8` purple, `background_color #FFF0F8` pink | ✅ |
| Light/dark/system theme | *(see below)* | ⚠️ to confirm |
| Hindi + English | `lib/i18n` / `locale` passed into `HomeContent` (`app/retailer/home/page.tsx`) | ✅ present |
| Flipkart-style wholesale | product grid, MOQ, pack pricing, category browse | ✅ structurally present |
| **No fake products / discounts** | production has 103 real products, 0 synthetic marketing banners | ✅ |
| **No Compare feature** | no compare route/component found | ✅ |
| **No marketplace seller features** | single-seller conversion (PR #154); `seller_offers` only exists as legacy surface | ✅ (with the 0127/0132 caveat in the schema audit) |

### 3.1 Theme verification limitation

The repo does not contain a `next-themes`-style provider that I could confirm by name search alone in this pass. `HomeContent` receives `locale`; a theme mechanism was not confirmed end-to-end. **Reported as unverified, not as passed.** *(A follow-up read of the root layout and `tailwind.config` would settle it; it is not launch-blocking because the manifest's explicit theme colours already give a coherent branded appearance.)*

---

## 4. Web CI evidence (the gate that actually protects the PWA)

| Check | Result on `c98289a` |
|---|---|
| `Web checks (typecheck, lint, tests, build)` | ✅ **pass**, 5m34s |
| `Vercel` | ✅ pass |
| `Vercel Preview Comments` | ✅ pass |
| `Supabase Preview` | skipping (inert — see schema audit §2) |
| `Native Android Debug APK` | **not triggered** (manual only) |

Local re-run on the same SHA (independent of CI):

| Gate | Command | Result |
|---|---|---|
| Typecheck | `npx tsc --noEmit` | **0 errors** |
| Lint | `npx eslint . --max-warnings=0` | **0** |
| Tests | `npx vitest run` | **305 files / 4458 tests passed**, 660.13s |
| Build | `npx next build` | **exit 0** |

> **Method note:** a first lint attempt used `npx next lint`, which failed with *"Invalid project directory … /lint"* — a Next 15 CLI change, not a lint failure. It was re-run correctly with `eslint . --max-warnings=0`. Had that been reported as-is it would have been a **false red**; had it been silently skipped it would have been a **false green**. It is reported here as actually run.

---

## 5. Findings summary

| # | Severity | Finding | Fixed? | Verified? |
|---|---|---|---|---|
| A1 | P3 | Android is historical; **tests not run**; must not be cited as launch evidence | n/a | ✅ verified via workflow source + run history |
| A2 | P3 | No offline ordering (by design) | n/a | ✅ verified |
| A3 | P3 | Dark/light/system theme mechanism not confirmed end-to-end | n/a | ⚠️ **unverified** |
| P1 | ✅ | Manifest complete, branded pink/purple, 3 icons, maskable, shortcuts | already correct | ✅ |
| P2 | ✅ | Service worker network-only for `/api` + Supabase; never caches navigations; refuses `_next/data` | already correct | ✅ |
| P3 | ✅ | Web CI + local gates green on exact SHA | already correct | ✅ |

**Two corrections to earlier phase-3 notes are recorded in this document** (service worker exists; Android is not the delivery path). Both were caught by reading implementation rather than trusting an existence check.
