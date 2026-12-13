# FINAL GST, INVOICE AND LEGAL GAP REPORT

**Sprint:** MAHA BAZAR — FINAL LAUNCH READINESS SPRINT (phase 3)
**Date:** 2026-12-13
**Scope:** Section 8.
**Standing constraint honoured:** no policy was published, no live GST configuration was altered, no CA approval or statutory compliance was invented or assumed.

---

## 1. Headline: the platform cannot issue a tax invoice, by design

`lib/retailer/tax-invoice-readiness.ts` **hard-codes `ready: false`** in both branches:

- `marketplace_issuer_model_pending`
- `tax_configuration_pending`

Every invoice surface gates on `getTaxInvoiceReadiness(...)`:

| Surface | Behaviour | Verified |
|---|---|---|
| `app/retailer/orders/[id]/invoice/page.tsx` | checks `issuance.ready`, renders **"Tax invoice unavailable"** | ✅ source read |
| `app/api/mobile/v1/orders/[id]/invoice/route.ts` | same gate | ✅ source read |

**This is fail-closed, and it is the correct posture.** A system that cannot compute a lawful invoice should refuse to render one. The gap is a *capability* gap, not a security gap.

---

## 2. No statutory invoicing infrastructure exists at all

An exhaustive table search for `gstn | einvoice | irn | eway | credit_note | return` returned only:

- `return_requests`
- `return_request_events`
- `order_item_legacy_stock_returns`

…all three are **customer returns**, not tax returns.

| Required for e-invoicing / GST compliance | Present? |
|---|---|
| `invoices` table | ❌ **absent** |
| `bills` table | ❌ **absent** |
| `credit_notes` / `debit_notes` | ❌ **absent** |
| IRN (Invoice Reference Number) storage | ❌ **absent** |
| E-way bill storage | ❌ **absent** |
| GSTN API integration | ❌ **absent** (verified by grep — only `gstn_integrated:false` UI labels exist) |
| Invoice number series | ❌ **absent** |

The CA preparation pack states this honestly, quoting the live function body:

> `'b2b_invoices_reason', 'No statutory invoice numbering exists, so a B2B invoice table cannot be produced. This system has no invoice series and issues no tax invoice.'`

✅ **The system does not lie about this.** That honesty is a genuine asset and should be preserved.

---

## 3. Tax computation is fail-safe

`lib/retailer/invoice-tax.ts`:

- Prices are **GST-inclusive**; tax is **extracted**, not added.
- `classifyTaxSplit(companyGstin, retailerGstin)` splits CGST/SGST vs IGST **only** when **both** GSTINs are syntactically valid (`isValidGstin`).
- If either is invalid → returns **`unsplit`**, never a guess.
- `computeInvoiceTaxLines` follows that classification.

✅ Fail-safe. A malformed GSTIN cannot produce a wrong-looking split; it produces *no* split.

---

## 4. The legal issuer block is defined but **never enforced** (P2 — dead code)

`lib/legal/issuer.ts` provides:

| Function | Purpose | Enforced by any route? |
|---|---|---|
| `getLegalIssuer()` | resolves issuer identity from env | ❌ **no** |
| `statutoryBlockIsComplete()` | asserts no placeholder values | ❌ **no** |
| `statutoryBlock()` | builds the printable block | ❌ **no** |

A full-repo grep for call sites outside `lib/legal/issuer.ts` returns exactly **one** hit — and it is a **comment**:

```
lib/platform-identity.ts:40:  * them. Invoice publication remains gated on statutoryBlockIsComplete().
```

**So `statutoryBlockIsComplete()` is described as a gate but is not wired to anything.** It is moot today only because `ready:false` blocks invoice rendering upstream. If someone flips `ready:true` without wiring this, an invoice could render with a placeholder issuer.

**Mitigating design strength:** `getLegalIssuer()` **refuses placeholders** — treats blank / `tbd|todo|n/a|placeholder` as *absent*, with the stated principle *"a placeholder is never a value."* So the *resolver* is safe; only the *enforcement wiring* is missing. ✅ good instinct, ⚠️ incomplete wiring.

**Recommended (no approval needed to propose, approval needed to ship):** add a unit test asserting no route can render invoice output unless `statutoryBlockIsComplete()` is true. This is a **code-only** change and would be safe — but it is out of scope for this sprint's "no behaviour change" posture unless the owner wants it.

---

## 5. `COMPANY_GSTIN` is read but never displayed (corrected finding)

`app/retailer/home/page.tsx:26` passes `process.env.COMPANY_GSTIN` into `homeServices({ gstin, … })`.

**Initially flagged as potential public exposure of a GSTIN.** On reading `lib/retailer/home-services.ts`, the `gstin` input is **accepted but never emitted** into the returned `HomeService[]` array — no branch reads it.

✅ **Not a disclosure risk. Finding withdrawn.** Recorded to prevent a future false positive: *the parameter is dead, not dangerous.*

`COMPANY_PHONE` **is** rendered (`app/retailer/help/page.tsx:44`, `app/api/mobile/v1/help/route.ts:28`) — that is intended support-contact exposure, fine.

---

## 6. CA / legal verification still REQUIRED (owner cannot skip)

| # | Item | Why it cannot be resolved in code | Who |
|---|---|---|---|
| L1 | **Issuer GSTIN** for AJAY GENERAL, syntactically and legally valid | The code can validate *format*; only the CA/owner can confirm the *real* GSTIN and that it belongs to the invoice issuer | CA + owner |
| L2 | **Section 52 TCS applicability** | The live function explicitly says *"PENDING a written CA determination. No TCS has been charged, collected or reported."* | CA |
| L3 | **HSN per SKU** (all six are NULL) | Classification is a legal determination based on goods, not a data entry | CA |
| L4 | **GST rate basis** (all six are 5.00 with no HSN) | Rate is stored; its justification is absent | CA |
| L5 | **Place-of-supply rules** | Required for IGST vs CGST/SGST; not modelled | CA |
| L6 | **Schedule H/H1/X classification** of the three medicated SKUs | Requires the physical pack | Owner (pack) + CA/legal |
| L7 | **Prescription-gating requirement** if Schedule H/H1 | Capability does not exist in the product | Legal + product |
| L8 | **GSTR-1 / GSTR-3B filing** | Not integrated; preparation only | CA |
| L9 | **E-invoice / IRN threshold applicability** | Turnover-dependent; not determined | CA |
| L10 | **Published legal policies** (terms, privacy, returns, shipping) | Deliberately **not** published this sprint | Owner + legal |
| L11 | **Business Admin vs CA separation** on who may see GST prep data | `business_admin` currently excluded — needs design sign-off | Owner + CA |

---

## 7. Statutory identity separation (verified as intact)

The owner's frozen model requires Maha Bazar and AJAY GENERAL to remain **legally and commercially distinct**:

- `lib/brand.ts` — `BRAND.name` = customer-facing *Maha Bazar by Maharani*
- Legal entity unchanged: **Ajay General (proprietorship), trading as Maharani Traders**
- `app/manifest.ts` comment states this explicitly
- `components/legal/platform-role-disclosure.tsx` surfaces the platform-vs-seller roles from `lib/platform-identity.ts`

✅ **Separation is expressed in code and not blurred.** No change recommended.

---

## 8. Findings summary

| # | Severity | Finding | Fixed in code? | Verified in prod? | Owner/CA action |
|---|---|---|---|---|---|
| G1 | **P0** | No invoice can be issued (`ready:false`) — **by design** | intentionally fail-closed | ✅ verified | accept "no invoices at launch" or fund the build |
| G2 | **P0** | No `invoices` / `bills` / credit-note / IRN / e-way tables | ❌ absent | ✅ verified | CA + build |
| G3 | **P0** | HSN NULL on all six products → GSTR-1 HSN summary empty | ❌ | ✅ verified | CA classification |
| G4 | **P0** | Schedule H/H1 status of 3 medicated SKUs undetermined | ❌ | ✅ verified | physical pack + CA |
| G5 | P1 | No invoice number series | ❌ | ✅ verified | build + CA |
| G6 | P1 | Section 52 TCS undetermined | ❌ | ✅ verified | written CA determination |
| G7 | P2 | `statutoryBlockIsComplete()` defined but never enforced | ❌ dead code | ✅ verified | wire a test (code-only, safe) |
| G8 | P2 | No GSTN/e-invoice integration | ❌ | ✅ verified | out of scope for launch |
| G9 | ✅ | GST-inclusive tax extraction is fail-safe; `unsplit` on invalid GSTIN | already correct | ✅ verified | none |
| G10 | ✅ | `getLegalIssuer()` refuses placeholders | already correct | ✅ verified | none |
| G11 | ✅ | CA reports carry `preparation_only` / `filed=false` / `gstn_integrated=false` + exact label | already correct | ✅ verified | none |
| G12 | ✅ | Brand vs legal-entity separation intact | already correct | ✅ verified | none |
| G13 | — | `COMPANY_GSTIN` public-exposure concern | **withdrawn** — parameter is dead | ✅ verified | none |

---

## 9. What the owner must understand before launch

**Maha Bazar can take orders; it cannot issue tax invoices.** That is a defensible launch position **only if** customers are told, in writing, before they pay — e.g. a "B2C/B2B retail invoice will be provided manually" statement. Publishing such a statement is a **legal policy publication**, which is **explicitly not authorised this sprint**. It requires the owner's separate written approval.

**If the owner launches without that disclosure, customers will receive no invoice and no GST credit — a consumer-protection and GST exposure, not merely a technical gap.**
