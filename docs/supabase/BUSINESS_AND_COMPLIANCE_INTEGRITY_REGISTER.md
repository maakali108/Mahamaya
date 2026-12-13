# Business & Compliance Integrity Register (Task H)

**Status:** `⚠️ 3 MATERIAL NON-COMPLIANCES FOUND — owner decision required`
**Date:** 2026-12-13 · **Branch:** `arena/57cd7a11-maharani-mart` @ `6e79a39`
**Production changes: NONE. Nothing deactivated, edited or deleted.**

This register separates:

- what the **owner stated** the business is;
- what the **database actually contains** (measured);
- what is **unknown and must not be guessed**.

---

## 1. The stated business model

| element | stated |
|---|---|
| Platform identity | **Maha Bazar** |
| Legal seller / invoice issuer | **AJAY GENERAL (AJAY KUMAR)** |
| Suppliers | purchase vendors only — not sellers |
| Inventory model | single-seller, own inventory |
| Marketplace | **none** — no seller onboarding, no offers, no third-party sellers |
| Product scope | **cosmetics + non-food FMCG only — no food** |
| Coins | never a precondition for ordering |

---

## 2. What the database actually contains (measured)

### 2.1 Identity — ⚠️ inconsistent

| field | live value | stated value | verdict |
|---|---|---|---|
| Vercel project | `maharanitraders` | Maha Bazar | brand-name mismatch, low risk |
| sole active seller row | **`Maa kali enterprises`** | AJAY GENERAL (AJAY KUMAR) | ⚠️ **different entity** |
| Super Admin account | `maakalienterprisesb2b@gmail.com` (empty `full_name`) | Ayush Kumar | ⚠️ **owner must confirm** |
| plain admin | `kumarajit455060@gmail.com` ("Kinshu kumar") | — | — |

**These are not code defects.** They are identity facts that only the owner can
resolve (`OWNER_APPROVAL_CHECKLIST.md` C-1, D-1). The audit does **not** invent a
GSTIN, a legal entity, or an invoice issuer name.

### 2.2 Marketplace retirement — ✅ correct

| measurement | value | verdict |
|---|---|---|
| `seller_offers` rows | **0** | ✅ retired |
| `seller_members` rows | **0** | ✅ retired |
| `sub_orders` rows | **0** | ✅ retired |
| order/cart items with a seller line | **0** | ✅ none |
| active sellers | **1** (`Maa kali enterprises`) | occupies the single-seller slot |

The marketplace is genuinely dead; nothing trades through it.

### 2.3 Product scope — 🔴 **THREE MATERIAL VIOLATIONS**

The stated rule is **"cosmetics + non-food FMCG only — no food"**. Production
has **103 products across 16 categories**. Twelve categories are legitimate
cosmetics/personal-care. **Three live, orderable products are food:**

| category | product | `is_active` | issue |
|---|---|---|---|
| CHOCOLATE & BISCUIT | `CELEBRATION CHOCOLATE 110 MRP` | **active** | **food** |
| CHOCOLATE & BISCUIT | `DAIRY MILK 20MRP` | **active** | **food** |
| Health & Nutritional Drinks | `HORLICKS MALT CLASSIC 500G` | **active** | **food** |

Selling food brings FSSAI licensing, shelf-life, storage and labelling duties
that the stated model explicitly excludes. **These three products should be
deactivated** — but deactivation is a production catalog write and was **not**
performed.

### 2.4 Product scope — 🔴 **FOURTEEN SCHEDULE H DRUGS IN A COSMETICS CATEGORY**

The category **`Medicated Skincare`** (14 products) contains what are, by name,
**prescription-only dermatological drugs**, not cosmetics:

| product | why it matters |
|---|---|
| `BETNOBATE N NEW MRP` | **Betnovate-N** = betamethasone valerate + neomycin — a **Schedule H** corticosteroid |
| `ELOSONE HT BIG` | **Elosone-HT** = mometasone + hydroquinone + tretinoin — **Schedule H** |
| `BETNOBATE C NEW MRP` | Betnovate-C (clobetasol + clotrimazole) — **Schedule H** |
| `ACNESTAR CREAM`, `AQUIPLUS`, `MEDISALIC`, `SKIN LITE`, `MY FAIR CREAM`, `NO SCAR`, `ULTRABRIGHT`, `MIRACLE CREAM`, `SKIN SHINE` | medicated / lightening creams that may contain hydroquinone, tretinoin, corticosteroids — **Schedule H / restricted** |

**Why this is the most serious finding in the register:**

1. **Schedule H drugs cannot be sold without a registered pharmacist, a drug
   licence, and prescription-only dispensing.** They cannot be sold by a
   cosmetics retailer.
2. India's CDSCO has **banned** over-the-counter sale of several skin-lightening
   formulations (hydroquinone + tretinoin + steroid combinations). Some of the
   names above match those combinations.
3. The owner's model is **cosmetics only**. These are not cosmetics.
4. `COMPLIANCE_SCOPE` does not exist in production, so **nothing currently
   prevents this category from being ordered and invoiced.**

**No determination is made here about any specific formulation** — the audit
cannot inspect the actual composition of a product from its name alone. What it
*can* say, and does, is that **fourteen products in a live, orderable category
carry prescription-drug names and must be reviewed by the owner before any order
is fulfilled.**

### 2.5 Categories with zero products (harmless)

`FEM HYGIENE`, `HAIR CARE`, `Powder`, `Winter products` — empty; no action.

---

## 3. Compliance register (what is required, what is unknown)

| # | domain | requirement | current state | status |
|---|---|---|---|---|
| R-1 | **FSSAI** | food licence + labelling if any food is sold | **3 food products live** | 🔴 **must remove or licence** |
| R-2 | **Drugs & Cosmetics Act** | Schedule H licence, pharmacist, Rx-only dispensing | **14 medicated products live** | 🔴 **must remove or licence** |
| R-3 | **CDSCO lightening-cream restrictions** | banned OTC combinations | products matching those names are live | 🔴 **owner must verify composition** |
| R-4 | **GST** | correct HSN + rate per product | rates exist in DB; **not verified against law** | ⚠️ unknown — not invented |
| R-5 | **Legal Metrology** | MRP, net quantity, packer details on invoice | schema supports MRP; **not verified** | ⚠️ unknown |
| R-6 | **Invoice issuer** | correct legal entity on every invoice | seller row says "Maa kali enterprises"; owner says AJAY GENERAL | 🔴 **must resolve** |
| R-7 | **GSTN / e-invoicing integration** | required above turnover threshold | **none exists** — no integration, no claim | ✅ honestly absent |
| R-8 | **CA reporting** | preparation-only, not filed | `preparation_only=true, filed=false, gstn_integrated=false` | ✅ correct |
| R-9 | **BIS / ISI** | for certain baby products (feeding bottles) | 2 feeding-bottle SKUs live | ⚠️ owner must verify |
| R-10 | **Insurance / product liability** | for cosmetics | not evidenced | ⚠️ unknown |

**No statutorily-required text was published, invented, or guessed.** R-4, R-5,
R-9, R-10 are recorded as **unknowns pending the owner**, per the standing rule.

---

## 4. Recommended actions (none executed)

| priority | action | who |
|---|---|---|
| **P0** | deactivate the 14 `Medicated Skincare` products until licensed | owner |
| **P0** | deactivate the 3 food products (or obtain FSSAI) | owner |
| **P0** | resolve the legal seller entity on invoices (R-6) | owner |
| **P1** | verify composition of `MY FAIR`, `SKIN LITE`, `ULTRABRIGHT`, `NO SCAR` against CDSCO restrictions | owner / CA |
| **P1** | verify HSN + GST rate for every active product | CA |
| **P2** | decide 0086/0130 so `compliance_scope` can *enforce* "no food" mechanically | owner |

**Why P0 is not a code change:** deactivating products changes what the business
sells, which is the owner's commercial and legal decision. The audit's job is to
produce the list, not to empty the catalogue.

---

## 5. What this register does NOT claim

- It does **not** claim any named product is or is not a banned formulation —
  only that its category and name demand review.
- It does **not** claim a GST rate is wrong.
- It does **not** claim an FSSAI/CDSCO licence is absent — only that no evidence
  of one exists in the system.
- It does **not** invent a GSTIN, HSN, or approval.

---

## 6. Verdict

| element | verdict |
|---|---|
| Marketplace retired | ✅ |
| Single-seller model | ✅ |
| Coins never required | ✅ |
| **No food** | 🔴 **violated — 3 live products** |
| **Cosmetics only** | 🔴 **violated — 14 medicated products** |
| Legal seller identity | 🔴 **inconsistent** |
| GSTN/e-invoicing claim | ✅ none made |
| CA preparation-only | ✅ |
| Statutory text invented | ✅ none |

> **Business model is architecturally correct but its product policy is
> violated in production. Three food items and fourteen prescription-drug
> items are live and orderable. No production change was made; the list is
> handed to the owner as P0.**
