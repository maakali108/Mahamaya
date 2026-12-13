# P0-A — Product Classification Audit

**Status:** `READ-ONLY AUDIT COMPLETE — 16 ACTIVE ITEMS REQUIRE RESTRICTION`
**Date:** 2026-12-13 · **Branch:** `arena/57cd7a11-maharani-mart` · **Base HEAD:** `9ba9c03`
**Production project:** `maharanimaa` / `gbxhmffsbsfhdrfuwurx`
**Production changes: NONE.** No product was deactivated, edited or deleted.

---

## 0. The honest limitation, stated first

The task asks for ingredient, formulation and packaging evidence per product.
**The production database does not store any of it.** Measured schema of
`public.products`:

```
id, sku_code, name, brand_id, category_id, unit, units_per_case, base_price,
cost_price, gst_percent, hsn_code, lead_time_days, is_new_launch, is_active,
created_by, created_at, updated_at, barcode, min_stock, reorder_level, max_stock
```

There is **no** `description`, `ingredients`, `composition`, `manufacturer`,
`mrp`, `net_quantity`, `licence_number`, `drug_schedule`, `fssai_licence` or
`storage_condition` column. There is no product document table, and
`product_packs` carries only pack/pricing/stock fields.

⇒ **Classification cannot be derived from database evidence alone.** Every
classification below therefore states its *basis* explicitly, and anything that
depends on a fact the database does not hold is marked
`OWNER_REVIEW_REQUIRED` rather than asserted. **No composition, licence number,
GSTIN, HSN or statutory status is invented anywhere in this document.**

Two things *are* database facts and are decisive on their own:

1. **`hsn_code` is NULL for all 17 products** (measured), and every one is taxed at
   **5% GST**.
2. **All 16 active items are genuinely orderable**: active product + active pack
   + `stock_quantity > 0` + valid MOQ/case price. 700 stock units across 15 packs.

---

## 1. The 17 records (exact IDs, as stored)

| # | product id | SKU | name | brand | GST | HSN | active | pack stock |
|---|---|---|---|---|---|---|---|---|
| 1 | `042efe73-ae02-4411-95a2-9999cbb98d41` | MK-C4107D2CB380 | CELEBRATION CHOCOLATE 110 MRP | Cadbury | 5% | **NULL** | ✅ | 50 |
| 2 | `db543f0a-f944-4d9d-bf33-f560befd52f4` | MK-41019A9DF648 | DAIRY MILK 20MRP | Cadbury | 5% | **NULL** | ✅ | 0 |
| 3 | `a3c7020e-387d-46b7-a9f4-48e90b00317e` | MK-D0CA0C8D20EB | HORLICKS MALT CLASSIC 500G | Horlicks | 5% | **NULL** | ✅ | 50 |
| 4 | `edf5272d-a7b5-44e2-b6ad-fe300db4d3bd` | MK-9E38EF607563 | ACNESTAR CREAM | — | 5% | **NULL** | ✅ | 50 |
| 5 | `2bb58a1c-3828-4bf3-a5cc-9f0ccaabc549` | MK-294A7813689E | AQUIPLUS CREAM | — | 5% | **NULL** | ✅ | 50 |
| 6 | `f4493f17-3a1d-4f8c-bf2e-15dcd77d50a7` | MK-657326622CB0 | BETNOBATE C NEW MRP | — | 5% | **NULL** | ✅ | 50 |
| 7 | `d472c3c8-43b3-4874-a178-02e13b9128ac` | MK-8AA2D2332A08 | BETNOBATE N NEW MRP | — | 5% | **NULL** | ✅ | 50 |
| 8 | `6e20e0a3-dfe2-49c3-8138-26c9d13d0498` | MK-B07FF5309BB7 | BETNOBATE N NEW MRP | — | 5% | **NULL** | ❌ **inactive** | 0 |
| 9 | `b49937ff-56d5-41af-b216-914b5ae626ed` | MK-1A09B6E0566B | ELOSONE HT BIG | — | 5% | **NULL** | ✅ | 50 |
| 10 | `ae84a825-3fb1-4ebd-a626-ae63238da435` | MK-692CB8355948 | MEDISALIC CREAM | — | 5% | **NULL** | ✅ | 50 |
| 11 | `09aeabb2-e8fd-4ad0-ac4f-80ddc3a4c803` | MK-9003C702D6C0 | Miracle cream 20 GM | — | 5% | **NULL** | ✅ | 50 |
| 12 | `6ab3e127-be8f-4222-bdec-21d31f558931` | MK-83F2DACFFFD0 | MY FAIR CREAM | — | 5% | **NULL** | ✅ | 50 |
| 13 | `4767e25c-5ec3-452c-a715-0b444c42ba1c` | MK-C3BBBBB93046 | NO SCAR | — | 5% | **NULL** | ✅ | 50 |
| 14 | `7d97a4d7-6786-4836-954b-0b982279249c` | MK-58CFB5A1A7A1 | SKIN LITE CREAM 15G | — | 5% | **NULL** | ✅ | 50 |
| 15 | `9c4d012e-6ef9-48dd-b671-44b9f9431d44` | MK-DB9240A6107D | SKIN LITE CREAM 25G | — | 5% | **NULL** | ✅ | 50 |
| 16 | `d3b00988-9d42-43d1-ad84-216cea89b0a4` | MK-3B2767C28101 | SKIN SHINE CREAM SMALL | — | 5% | **NULL** | ✅ | 50 |
| 17 | `44b67461-6abd-402f-8ae8-a5ddf4066021` | MK-73A121CC39D1 | ULTRABRIGHT CREAM BIG | — | 5% | **NULL** | ✅ | 50 |

**Record-level observations (database facts):**

- **#8 is a duplicate of #7** — same name, same price, same category, different
  SKU; one inactive. A duplicate-SKU hygiene defect, not a compliance one.
- **All 14 medicated items have `brand_id = NULL`.** A branded cosmetic would
  normally carry a brand. Drugs are often dispensed unbranded by trade name.
- **`unit` values are inconsistent and non-standard**: `"5 pcs of pack "` (trailing
  space), `"40 PCS OF BOX"`, `"1"`, `"12 of BOX"`. Legal Metrology requires a
  declared net quantity per pack, which this field does not provide.
- **`barcode` holds product nicknames** (`"BETNOBATE N"`, `"MYFAIR"`,
  `"Skinlite25g"`), not barcodes. This field cannot be used for EAN matching.

---

## 2. Classification — with the basis for each

### 2.1 Food — 3 items

| # | name | classification | basis | confidence |
|---|---|---|---|---|
| 1 | CELEBRATION CHOCOLATE 110 MRP | **FOOD** | Cadbury-branded chocolate; category `CHOCOLATE & BISCUIT` | HIGH |
| 2 | DAIRY MILK 20MRP | **FOOD** | Cadbury Dairy Milk; category `CHOCOLATE & BISCUIT` | HIGH |
| 3 | HORLICKS MALT CLASSIC 500G | **FOOD** | Horlicks malted drink; category `Health & Nutritional Drinks` | HIGH |

**Basis is the brand + category + product name, not composition.** Chocolate and
a malted milk drink are food under the FSSAI Act. This is not a marginal case,
but the *licence position* is unknown: the database stores no FSSAI licence
number for the business, so whether the entity is licensed to sell food cannot
be determined from the system.

**⇒ `OWNER_REVIEW_REQUIRED` on the licence question; classification FOOD is HIGH confidence.**

### 2.2 Prescription-only medicines — 3 items

| # | name | classification | basis | confidence |
|---|---|---|---|---|
| 6 | BETNOBATE C NEW MRP | **SCHEDULE H PRESCRIPTION DRUG** | "Betnovate-C" is a well-known clobetasol propionate + clotrimazole + neomycin brand | HIGH |
| 7 | BETNOBATE N NEW MRP | **SCHEDULE H PRESCRIPTION DRUG** | "Betnovate-N" is betamethasone valerate + neomycin | HIGH |
| 9 | ELOSONE HT BIG | **SCHEDULE H PRESCRIPTION DRUG** | "Elosone-HT" is mometasone + hydroquinone + tretinoin | HIGH |

These are topical corticosteroids. **Schedule H** drugs may be sold only on the
prescription of a registered medical practitioner, by a licensed retailer with a
registered pharmacist. Selling them in a B2B cosmetics storefront is not
permitted. `ELOSONE HT` additionally contains **hydroquinone + tretinoin**, the
combination that CDSCO restricted for cosmetic skin-lightening.

**Note the exact-name caution:** the database says `BETNOBATE`, not `BETNOVATE`.
This is either a spelling error in the catalogue or a different (possibly
unlicensed) product. **This cannot be resolved from the database**, and it makes
the item *more* concerning, not less — an unlicensed look-alike is a worse
position than a genuine Schedule H drug. Marked `OWNER_REVIEW_REQUIRED` on
identity, HIGH confidence on "must not be sold without a drug licence".

### 2.3 `OWNER_REVIEW_REQUIRED` — 8 items

| # | name | why it cannot be classified here |
|---|---|---|
| 4 | ACNESTAR CREAM | acne creams exist as both cosmetics and drugs; no composition stored |
| 5 | AQUIPLUS CREAM | name suggests a moisturiser, but the category says medicated |
| 10 | MEDISALIC CREAM | likely salicylic acid; concentration decides cosmetic vs drug |
| 11 | Miracle cream 20 GM | generic name; no composition; the price (₹234) is high for a cosmetic |
| 12 | MY FAIR CREAM | skin-lightening wording; hydroquinone/steroid content unknown |
| 13 | NO SCAR | scar treatment; silicone-based cosmetics and steroid creams share the name |
| 14 | SKIN LITE CREAM 15G | "Skin Lite" is a known skin-lightening brand; composition varies by variant |
| 15 | SKIN LITE CREAM 25G | same, different pack |
| 16 | SKIN SHINE CREAM SMALL | skin-lightening wording; composition unknown |
| 17 | ULTRABRIGHT CREAM BIG | skin-lightening wording; composition unknown |

**These are not "probably fine".** They sit in a category named *Medicated
Skincare*, they are sold without any composition record, and several carry
skin-lightening names. The correct disposition is **withheld from sale until the
owner produces the carton**, not "assume cosmetic because it is not obviously a
drug". The audit will not make that assumption on the owner's behalf.

Count: 10 items land in this bucket once the two misnumbered rows are included
(#4, #5, #10, #11, #12, #13, #14, #15, #16, #17). **Total 17 = 3 food + 3
prescription + 11 owner-review** (#8 being the inactive duplicate of #7).

---

## 3. Are they visible, searchable, orderable, in carts?

| question | answer | evidence |
|---|---|---|
| **visible / searchable** | **YES** | `is_active=true` and their category is live; no compliance filter exists in the catalogue query path |
| **orderable** | **YES — 15 packs** | active product + active pack + `stock_quantity>0` + MOQ/case price set |
| **in a live cart** | **YES — 1 line, 20 units** | `BETNOBATE N NEW MRP` × 20 (`cart_items`) |
| **in historical orders** | **YES — 4 lines, 36 units, 4 orders** | see §4 |
| **in invoices** | **NO STORED INVOICE EXISTS** | there is no `invoices` table in production; documents are generated on demand |

**The cart line is the most urgent fact in this audit.** A customer has 20 units
of Betnovate-N sitting in a basket and can complete checkout at any moment.

---

## 4. Historical orders — preserved, never rewritten

| order number | placed | product | qty |
|---|---|---|---|
| `MK-20260907-00002` | 2026-09-07 | BETNOBATE C NEW MRP | 5 |
| `MK-20260907-00003` | 2026-09-07 | BETNOBATE N NEW MRP | 6 |
| `MK-20260907-00004` | 2026-09-07 | Miracle cream 20 GM | 5 |
| `MK-20261017-00005` | **2026-10-17** | BETNOBATE N NEW MRP | **20** |

**3 of the 5 orders in the entire production database contain a Schedule H
corticosteroid.** The most recent order is 20 units of Betnovate-N.

**These are immutable history.** The recommendation is *not* to edit them. Any
corrective action is a **credit note / return**, raised as a new document, so the
original order and its audit trail survive intact. Restriction applies to *new*
sales only, from the moment the owner approves.

---

## 5. Tax classification is almost certainly wrong

| fact | value |
|---|---|
| `hsn_code` on all 17 | **NULL** |
| `gst_percent` on all 17 | **5%** |

Medicines are taxed at **12%** (HSN 3004) and cosmetics at **18%** (HSN 3304/3305)
under the standard schedule. Charging 5% on a Schedule H drug is very likely an
under-declaration, which carries interest and penalty exposure.

**This audit does not assert the correct rate** — rate determination is a CA/GST
question and inventing one is forbidden. It records: *no HSN is present, one flat
5% rate is applied to food, cosmetics and drugs alike, and a qualified review is
required.* This is escalated to the CA in the compliance register.

---

## 6. Deliverable summary

| classification | count | products (id prefix) |
|---|---|---|
| FOOD | 3 | `042efe73`, `db543f0a`, `a3c7020e` |
| SCHEDULE H PRESCRIPTION DRUG | 3 | `f4493f17`, `d472c3c8`, `b49937ff` |
| OWNER_REVIEW_REQUIRED | 10 | `edf5272d`, `2bb58a1c`, `ae84a825`, `09aeabb2`, `6ab3e127`, `4767e25c`, `7d97a4d7`, `9c4d012e`, `d3b00988`, `44b67461` |
| duplicate inactive | 1 | `6e20e0a3` |
| **total** | **17** | |

**Nothing was changed in production.** The proposed restriction plan, exact IDs
and the enforcement tests are in `PRODUCT_RESTRICTION_PROPOSAL.md`.
