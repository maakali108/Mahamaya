# Compliance Register & Owner Decisions

**Status:** `6 OWNER DECISIONS BLOCKING — none actioned`
**Date:** 2026-12-13 · **Base HEAD:** `9ba9c03`
**Production changes: NONE.**

---

## 1. Executive position — in one paragraph, in Hindi and English

**हिन्दी:** प्रोडक्शन में 17 उत्पादों में से **3 खाद्य** और **3 प्रिस्क्रिप्शन-ओनली
(Schedule H) दवाइयाँ** बिक्री के लिए पूरी तरह तैयार हैं — इनमें Betnovate-N और
Elosone-HT शामिल हैं। एक ग्राहक के कार्ट में **20 यूनिट बेट्नोवेट-N** रखी हुई है और
चेकआउट हो सकता है। 4 पुराने ऑर्डर में से 3 में यही दवा है। **इन्हें बेचना बंद करना
सबसे ज़रूरी है, और यह सिर्फ़ डेटा बदलाव है — इसके लिए बैकअप (D-08) का इंतज़ार
करने की ज़रूरत नहीं।** साथ ही, प्रोडक्शन का Super Admin किसी और के हाथ में हो सकता
है — यह जाँचना सबसे ज़रूरी सुरक्षा कार्य है।

**English:** Of 17 products, **3 are food** and **3 are Schedule H prescription
drugs** — fully orderable. A live cart holds **20 units of Betnovate-N** and can
check out. 3 of 4 historical orders contain the same drug. **Stopping these sales
is the most urgent action, and it is a data change, not a schema change — it does
not need to wait for the D-08 backup.** Separately, the Super Admin account may be
controlled by someone other than the owner; verifying that is the top security
task.

---

## 2. Decision register

| # | decision | urgency | what it blocks | owner input needed |
|---|---|---|---|---|
| **D-1** | Withhold the 6 HIGH-confidence products (3 food + 3 Schedule H) | **🔴 NOW** | customers being sold drugs | yes/no |
| **D-2** | Withhold the 10 `OWNER_REVIEW_REQUIRED` products until cartons are seen | 🔴 NOW | 10 unverifiable skin-lightening/medicated items | yes/no |
| **D-3** | **Confirm who controls `maakalienterprisesb2b@… (owner-confirmed control)`** | **🔴 NOW** | everything security-related | yes/no + who |
| **D-4** | Legal seller identity: is `Maa kali enterprises` real, legacy or test? | 🟠 HIGH | invoicing, GST, D-08 scope | yes/no + GSTIN |
| **D-5** | CA to review the flat **5% GST / NULL HSN** on all 17 | 🟠 HIGH | tax exposure | CA determination |
| **D-6** | Approve 0132 → 0133 after D-08 | 🟡 MEDIUM | retailer signup fix | yes/no |
| **D-7** | Approve the blocked-category policy | 🟡 MEDIUM | recurrence prevention | yes/no |
| **D-8** | **Execute the backup + restore rehearsal** | **🔴 NOW** | all schema changes | artifact |

---

## 3. The product position (detail in `P0_PRODUCT_CLASSIFICATION_AUDIT.md`)

| bucket | count | live? | in a cart? | in orders? |
|---|---|---|---|---|
| **FOOD** | 3 | ✅ 2 orderable | no | no |
| **SCHEDULE H DRUG** | 3 | ✅ 3 orderable | **yes — 20 units** | **yes — 3 of 4 orders** |
| **OWNER_REVIEW_REQUIRED** | 10 | ✅ 10 orderable | no | yes — 1 order |
| duplicate inactive | 1 | no | no | no |

**Total stock at risk: 700 units across 15 orderable packs.**

### What withholding achieves — verified, not assumed

The live `create_order_atomic` body was checked for the inactive-product refusal:

```
position('PACK_UNAVAILABLE'     in prosrc) = true
position('not v_pack_active'    in prosrc) = true
position('not v_product_active' in prosrc) = true
```

⇒ setting `products.is_active = false` **immediately stops new sales**, including
the 20-unit cart, because checkout re-reads the product and raises
`PACK_UNAVAILABLE`. This was also proved by test (`PACK_UNAVAILABLE` with 0
orders and unchanged stock).

**This is the fastest safe action available, and it needs no migration.**

---

## 4. Lawfulness statement — what is and is not claimed

| claim | status |
|---|---|
| These 3 items are food | ✅ asserted (brand + category) |
| These 3 items are Schedule H drugs | ✅ asserted (established brand names) |
| `BETNOBATE` is the same as `BETNOVATE` | ❌ **NOT claimed** — spelling differs; unresolved |
| Composition of the 10 review items | ❌ **NOT claimed** — not stored in the DB |
| FSSAI / drug licence is absent | ❌ **NOT claimed** — no such evidence exists in the system, which is different |
| Correct GST rate | ❌ **NOT claimed** — escalated to CA |
| Any GSTIN / HSN / approval value | ❌ **NOT invented** |

**Everything uncertain is `OWNER_REVIEW_REQUIRED`, not assumed.**

---

## 5. Why this cannot be fixed by the agent

| reason | detail |
|---|---|
| withholding products changes what the business sells | a commercial/legal decision |
| classifying a product needs the physical carton | not in the database |
| GSTIN/HSN/rates need a CA | statutory determination |
| the Super Admin question needs mailbox ownership proof | only the owner has it |
| schema changes need D-08 | no dump artifact exists |

---

## 6. Recommended sequence (owner)

```
 TODAY   D-1 withhold 6 products      (data only, reversible, no D-08 needed)
 TODAY   D-2 withhold 10 products     (same)
 TODAY   D-3 confirm Super Admin control
 TODAY   D-8 take the backup
 NEXT    D-5 CA reviews GST/HSN
 NEXT    D-4 legal seller decision
 THEN    D-6 apply 0132 → 0133 (after D-8 green)
 THEN    D-7 blocked-category policy
```

---

## 7. Sign-off

```
[ ] D-1  withhold 6 HIGH-confidence products        by __________ date ________
[ ] D-2  withhold 10 OWNER_REVIEW products          by __________ date ________
[ ] D-3  Super Admin control confirmed  (who: ______________)  date ________
[ ] D-4  legal seller decision (Option A / B / C)   by __________ date ________
[ ] D-5  CA GST/HSN review received                 date ________
[ ] D-6  approve 0132 → 0133    date ________  (only after D-8)
[ ] D-7  approve blocked-category policy            date ________
[ ] D-8  backup artifact + restore rehearsal green   date ________
```

**Until D-1, D-2 and D-3 are answered, this store is selling prescription
medicines to customers and may be administered by an unverified party.**

**PRODUCTION GO-LIVE: NOT APPROVED**
