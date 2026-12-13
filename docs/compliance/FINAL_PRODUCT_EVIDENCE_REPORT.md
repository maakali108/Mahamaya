# FINAL PRODUCT EVIDENCE REPORT — Six Flagged Products

**Sprint:** MAHA BAZAR — FINAL LAUNCH READINESS SPRINT (phase 3)
**Date:** 2026-12-13
**Scope:** Section 4. **Evidence only. No product, stock, price, cart or order was modified.**
**Production project:** Supabase `maharanimaa` / ref `gbxhmffsbsfhdrfuwurx` (ap-south-1, PostgreSQL 17.6.1)
**Evidence method:** read-only `SELECT` via Supabase MCP `execute_query`, plus repository source inspection.

> **Standing constraint honoured:** the six products were **not** classified by name alone, and no ingredient, manufacturer, licence or tax rate was invented. Every field below is marked **VERIFIED** (read from production or source), **ASSUMED** (inferred, unverified) or **MISSING**.

---

## 1. Summary

All six products are `is_active = true` in production. **Every one has `hsn_code = NULL` and `gst_percent = 5.00`.** Three of the six are topical medicinal preparations (Medicated Skincare) whose legal sale in India is governed by the Drugs and Cosmetics Act 1940 / Rules 1945, and whose advertising and retail conditions are **not** established by the data in this system.

| # | Product | DB id | Category | Active | Stock / orderable | Cart | Orders |
|---|---|---|---|---|---|---|---|
| 1 | CELEBRATION CHOCOLATE 110 MRP | `042efe73-ae02-4411-95a2-9999cbb98d41` | CHOCOLATE & BISCUIT | true | **0 / 0** | none | none |
| 2 | DAIRY MILK 20MRP | `db543f0a-f944-4d9d-bf33-f560befd52f4` | CHOCOLATE & BISCUIT | true | 50 / 1 | none | none |
| 3 | HORLICKS MALT CLASSIC 500G | `a3c7020e-387d-46b7-a9f4-48e90b00317e` | Health & Nutritional Drinks | true | 50 / 1 | none | none |
| 4 | BETNOBATE C NEW MRP | `f4493f17-3a1d-4f8c-bf2e-15dcd77d50a7` | Medicated Skincare | true | 50 / 1 | none | **×5** |
| 5 | BETNOBATE N NEW MRP | `d472c3c8-43b3-4874-a178-02e13b9128ac` | Medicated Skincare | true | 30 / 1 | **×20** | **×20** |
| 6 | ELOSONE HT BIG | `b49937ff-56d5-41af-b216-914b5ae626ed` | Medicated Skincare | true | 50 / 1 | none | none |

**Cart/order references (VERIFIED, read-only aggregation):**
- Cart: **1 line / 20 units** — BETNOBATE N (`d472c3c8`).
- Orders: **2 lines / 25 units / 2 orders**
  - `MK-20260907-00002` — BETNOBATE C ×5
  - `MK-20261017-00005` — BETNOBATE N ×20

> These historical order records are **preserved**. Nothing in this report authorises deleting or editing them.

---

## 2. Per-product evidence

### 1. CELEBRATION CHOCOLATE 110 MRP
| Field | Value | Status |
|---|---|---|
| DB id | `042efe73-ae02-4411-95a2-9999cbb98d41` | VERIFIED |
| SKU | `MK-C4107D2CB380` | VERIFIED |
| Brand | Cadbury | VERIFIED (filled) |
| Category / basis | CHOCOLATE & BISCUIT — FMCG food category | VERIFIED category, **MISSING** classification basis |
| Active | true | VERIFIED |
| Stock / orderable packs | **0 / 0** | VERIFIED |
| Price | ₹110.00 (MRP 110.00) | VERIFIED |
| Cost price | 0.00 | VERIFIED (not a real cost — see §4) |
| HSN | **NULL** | VERIFIED MISSING |
| GST % | 5.00 | VERIFIED (rate set; **no HSN justification**) |
| Images | **0** | VERIFIED |
| Manufacturer + licence | **MISSING** | not stored anywhere |
| Label / composition | **MISSING** | no column, no image |
| Restrictions | Food item. Business model excludes food (see §3). | — |
| Recommended action | **Owner decision D-1/D-2.** Currently unbuyable (0 stock, 0 orderable packs) — it cannot be ordered even though `is_active=true`. | — |

> **Note on `is_active=true` with 0 stock:** this is safe. The live `deduct_simple_pack_stock_for_order_item()` trigger and the quote path both refuse to sell a pack that is inactive or has insufficient stock (see §5). Active-but-empty is **not** a defect.

### 2. DAIRY MILK 20MRP
| Field | Value | Status |
|---|---|---|
| DB id | `db543f0a-f944-4d9d-bf33-f560befd52f4` | VERIFIED |
| SKU | `MK-41019A9DF648` | VERIFIED |
| Brand | Cadbury | VERIFIED |
| Category | CHOCOLATE & BISCUIT | VERIFIED |
| Active / stock / orderable | true / 50 / 1 | VERIFIED |
| Price / MRP | ₹800.00 / 800.00 | VERIFIED |
| HSN / GST | **NULL** / 5.00 | VERIFIED |
| Images | 2 | VERIFIED (not inspectable — see §6) |
| Manufacturer + licence, label, composition | **MISSING** | — |
| Restrictions | Food item — excluded by the frozen business model. | — |
| Recommended action | **Owner decision.** Do not publish as a food SKU without resolving the frozen "cosmetics + non-food FMCG only, no food" rule. | — |

> **Data-quality flag (P2):** the MRP of ₹800.00 against the name "20MRP" is internally inconsistent — a ₹20 product is priced at ₹800. This is almost certainly a pack/case-multiple entry rather than a unit MRP, but the record does not prove it. **Do not "correct" it** — it is flagged for owner review.

### 3. HORLICKS MALT CLASSIC 500G
| Field | Value | Status |
|---|---|---|
| DB id | `a3c7020e-387d-46b7-a9f4-48e90b00317e` | VERIFIED |
| SKU | `MK-D0CA0C8D20EB` | VERIFIED |
| Brand | *(empty)* | VERIFIED MISSING |
| Category | Health & Nutritional Drinks | VERIFIED |
| Active / stock / orderable | true / 50 / 1 | VERIFIED |
| Price / MRP | ₹284.00 / 284.00 | VERIFIED |
| HSN / GST | **NULL** / 5.00 | VERIFIED |
| Images | 2 | VERIFIED |
| Manufacturer + licence, label, composition | **MISSING** | — |
| Restrictions | Food/beverage — excluded by the frozen business model. | — |
| Recommended action | **Owner decision.** Same food-exclusion question as #1 and #2. | — |

### 4. BETNOBATE C NEW MRP
| Field | Value | Status |
|---|---|---|
| DB id | `f4493f17-3a1d-4f8c-bf2e-15dcd77d50a7` | VERIFIED |
| SKU | `MK-657326622CB0` | VERIFIED |
| Brand | *(empty)* | VERIFIED MISSING |
| Barcode | literally `"BETNOBATE C"` | VERIFIED — **not a valid barcode** (P2 data quality) |
| Category | Medicated Skincare | VERIFIED |
| Active / stock / orderable | true / 50 / 1 | VERIFIED |
| Price / MRP | ₹80.00 / 80.00 | VERIFIED |
| HSN / GST | **NULL** / 5.00 | VERIFIED |
| Images | 1 | VERIFIED (not inspectable — §6) |
| Manufacturer + licence | **MISSING** | — |
| Composition / ingredients | **MISSING** | — |
| Orders | `MK-20260907-00002` ×5 | VERIFIED |
| Restrictions | Topical medicinal preparation. Schedule classification (H / H1 / X / none) is **UNDETERMINED** — see §4. | — |
| Recommended action | **Withhold from launch until the composition and Schedule classification are established from the physical pack.** Sale of a Schedule H/H1 drug without a valid prescription is prohibited; the platform has no prescription-verification path. | — |

### 5. BETNOBATE N NEW MRP
| Field | Value | Status |
|---|---|---|
| DB id | `d472c3c8-43b3-4874-a178-02e13b9128ac` | VERIFIED |
| SKU | `MK-8AA2D2332A08` | VERIFIED |
| Barcode | literally `"BETNOBATE N"` | VERIFIED — not a valid barcode (P2) |
| Category | Medicated Skincare | VERIFIED |
| Active / stock / orderable | true / 30 / 1 | VERIFIED |
| Price / MRP | ₹68.00 / 68.00 | VERIFIED |
| HSN / GST | **NULL** / 5.00 | VERIFIED |
| Images | 1 | VERIFIED |
| **Cart** | **20 units currently in a live cart** | VERIFIED |
| **Orders** | `MK-20261017-00005` ×20 | VERIFIED |
| Manufacturer + licence, composition | **MISSING** | — |
| Restrictions | As #4. **Highest exposure of the six** — it has both a standing cart (20 units) and the largest order (20 units). | — |
| Recommended action | **Withhold.** Same prescription/Schedule gate as #4. Its 20-unit cart means a customer is *actively* waiting to buy it — this is the one that will cause immediate friction if withheld, so the owner should decide messaging deliberately. | — |

### 6. ELOSONE HT BIG
| Field | Value | Status |
|---|---|---|
| DB id | `b49937ff-56d5-41af-b216-914b5ae626ed` | VERIFIED |
| SKU | `MK-1A09B6E0566B` | VERIFIED |
| Brand | *(empty)* | VERIFIED MISSING |
| Barcode | literally `"ELOSONE HT"` | VERIFIED — not a valid barcode (P2) |
| Category | Medicated Skincare | VERIFIED |
| Active / stock / orderable | true / 50 / 1 | VERIFIED |
| Price / MRP | ₹164.00 / 164.00 | VERIFIED |
| HSN / GST | **NULL** / 5.00 | VERIFIED |
| Images | 1 | VERIFIED |
| Manufacturer + licence, composition | **MISSING** | — |
| Restrictions | As #4. **"HT" strongly suggests a high-potency corticosteroid** (ASSUMED, not verified). If so it is very likely Schedule H or H1. | — |
| Recommended action | **Withhold.** Do not treat "HT" as evidence; require the physical pack. | — |

---

## 3. The food-exclusion conflict (P0, business-model root cause)

The owner's frozen business model states: **"cosmetics + non-food FMCG only, no food."**

Three of the six flagged products are food or beverage (`CHOCOLATE & BISCUIT` ×2, `Health & Nutritional Drinks` ×1). They are currently **active and orderable** (DAIRY MILK and HORLICKS both have 1 orderable pack and 50 units of stock).

**This is not fixable in code.** Either:
- (a) the frozen business model is narrower than reality and needs owner revision, or
- (b) the three food SKUs must be deactivated.

Both require **explicit owner approval**. This report changes nothing.

---

## 4. What the database *cannot* tell us (and why that matters)

An exhaustive column search was run:

```
information_schema.columns WHERE table_name IN ('products','product_packs')
  AND column_name ~* 'ingredient|compos|manufact|licen|mrp|net_q|schedule|fssai'
```

It returned exactly **one** column: `product_packs.mrp`. There is **no** ingredients column, **no** composition column, **no** manufacturer column, **no** drug-licence column, **no** Schedule column — on `products`, `product_packs`, or anywhere else.

The only supplementary evidence is two image tables: `product_images` (7 rows across the six) and `product_pack_images` (**0 rows for the six**).

| Evidence needed for Schedule classification | Present? |
|---|---|
| Composition / active ingredient | ❌ no column |
| Manufacturer name | ❌ no column |
| Drug licence number (20B/21B) | ❌ no column |
| Schedule H / H1 / X marking | ❌ no column |
| Pack image showing the statutory label | ⚠️ image URL exists, **cannot be read from this environment** (§6) |
| Prescription-gating capability | ❌ none in the product |

**Therefore the Schedule status of all three medicated products is UNDETERMINED — not "probably fine."** The only path to a defensible answer is reading the physical pack or the manufacturer's label, which the owner or the CA must do.

---

## 5. Safety properties that *are* verified (so the risk is bounded)

These matter because they mean the six products cannot be *silently* oversold or sold while inactive:

1. **Stock is deducted by a trigger, not by the RPC.** `trg_deduct_simple_pack_stock` (BEFORE INSERT on `order_items`) → `deduct_simple_pack_stock_for_order_item()`.
2. **The deduction is a conditional test-and-set:**
   ```sql
   update public.product_packs pp
      set stock_quantity = pp.stock_quantity - v_requested
        from public.products p
     where pp.id = new.pack_id
       and pp.product_id = new.product_id
       and pp.is_active
       and p.id = pp.product_id
       and p.is_active
       and pp.stock_quantity >= v_requested
   ```
   If the `WHERE` matches no row it raises `INSUFFICIENT_STOCK: Only % available for % (%).` (errcode `check_violation`).
3. **It re-checks `is_active` at trigger level**, so a product deactivated after the quote cannot be sold — double-enforced with the `PACK_UNAVAILABLE` check in `create_order_atomic`.
4. **Concurrency is serialised** by `pg_advisory_xact_lock(hashtextextended('retailer-pricing:' || product_id))`, taken in `order by pp.product_id` order (stable → deadlock-safe), plus `FOR UPDATE` on the order row.
5. **Replay is guarded** by `request_key` + a `replayed` flag in `create_order_atomic`.

> **Correction to an earlier note in this sprint:** a first grep for `insufficient_stock` returned false because the literal is uppercase (`INSUFFICIENT_STOCK`). The protection was present all along. Recording this so the false negative is not repeated.

---

## 6. Environment limitation (stated, not worked around)

The seven `product_images.image_url` values are **public** Supabase Storage URLs. Reading them would give real label evidence — the single most valuable missing input.

**They could not be fetched.** Outbound network access from this sandbox is restricted to an allowlist (`github.com`, `codeload.github.com`, `api.github.com`, `registry.npmjs.org`, `pypi.org`, `files.pythonhosted.org`). Requests to `gbxhmffsbsfhdrfuwurx.supabase.co:443` are dropped at the TLS handshake (`SSL_ERROR_SYSCALL` from curl, `EOF` from Python `urllib`).

**This is reported as an unverified item, not silently dropped.** To close it, the owner can either:
- open each URL in a browser and transcribe the statutory label, or
- photograph the physical packs and attach the licence number and composition to a record.

---

## 7. Consolidated missing-evidence matrix

| Product | HSN | GST basis | Manufacturer | Drug licence | Composition | Schedule | Valid barcode | Image |
|---|---|---|---|---|---|---|---|---|
| CELEBRATION CHOCOLATE | ❌ | ❌ | ❌ | n/a | ❌ | n/a | ✅ SKU | ❌ none |
| DAIRY MILK | ❌ | ❌ | ❌ | n/a | ❌ | n/a | ✅ SKU | ⚠️ unread |
| HORLICKS | ❌ | ❌ | ❌ | n/a | ❌ | n/a | ✅ SKU | ⚠️ unread |
| BETNOBATE C | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ literal | ⚠️ unread |
| BETNOBATE N | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ literal | ⚠️ unread |
| ELOSONE HT | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ literal | ⚠️ unread |

**HSN is NULL on 6/6.** A GSTR-1 HSN summary cannot be produced from this data — the CA preparation pack already returns `hsn_summary` from `ca_hsn_summary()`, which will be empty or unclassified for these lines. This is a §8 dependency, not a §4 change.

---

## 8. Required owner / CA action

Neither this report nor any commit alters a product. To resolve, the owner must approve **in writing**:

1. **D-1/D-2 (food exclusion):** confirm whether the three food/beverage SKUs stay in the catalogue, or are deactivated. If they stay, restate the business model.
2. **Medicated trio:** produce the physical pack for BETNOBATE C, BETNOBATE N and ELOSONE HT; transcribe manufacturer, drug licence (20B/21B), composition and the printed Schedule marking. **CA/legal must classify.** Until then these three should be withheld.
3. **HSN assignment:** a CA-confirmed HSN per SKU is required before any GSTR-1 preparation is meaningful. Do **not** guess 5% as the "correct" rate — the rate is stored, but its basis is absent.
4. **Barcode cleanup:** replace the three literal-string "barcodes" with real EAN/GTIN or NULL. *(Data-quality fix, requires approval — do not run.)*

**Severity:** P0 for the medicated trio (statutory-sale exposure); P0 for the food-exclusion contradiction (business-model integrity); P1 for the missing HSN/GST basis; P2 for barcodes, missing brand fields, and the ₹800/20MRP inconsistency.

---

## 9. What was *not* changed

```
git status --porcelain   →  (empty)
```

No `UPDATE`, `INSERT`, `DELETE`, DDL or RPC write was issued against production. All statements in this report were `SELECT`. Carts and the two historical orders are intact.
