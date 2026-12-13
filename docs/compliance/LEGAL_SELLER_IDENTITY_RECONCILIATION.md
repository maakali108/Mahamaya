# P0-B — Legal Seller Identity Reconciliation

**Status:** `RECONCILIATION PROPOSED — record preserved untouched`
**Date:** 2026-12-13 · **Base HEAD:** `9ba9c03`
**Production project:** `gbxhmffsbsfhdrfuwurx`
**Production changes: NONE.** Nothing was deleted, deactivated, renamed,
transferred or merged.

---

## 1. The record, exactly as stored

| field | value |
|---|---|
| `id` | `599cab7e-f6b1-4d03-9b34-1bffc0186529` |
| `business_name` | `Maa kali enterprises` |
| **`gstin`** | **NULL (empty)** |
| `pan` | **present** (value withheld from this document) |
| `contact_name` | **`8987023959`** — a phone number in a name field |
| `phone` | `8987023959` |
| `email` | **`adinathsahu849@… (redacted: legal-seller contact)`** |
| `address_line` | `Near Shiv mandir belaganj` |
| `status` | **`active`** |
| `reviewed_at` | 2026-10-18 |
| `suspended_at` | NULL |
| **`created_by`** | **NULL** |
| `created_at` | 2026-10-18 |

**Four independent signals that this is not a vetted legal entity:**

1. **No GSTIN.** A seller that issues invoices in India must have one. Its absence
   means this record cannot legally be the invoice issuer.
2. **`created_by` is NULL** — it was not created through the normal admin path,
   which stamps the actor.
3. **`contact_name` holds a phone number**, and the email domain is a personal
   gmail, not the business identity the owner described.
4. **`pan` is present but `gstin` is not** — a partially-filled, unverified KYC.

---

## 2. Who created it, and when

The audit trail is unambiguous:

| event | date | actor |
|---|---|---|
| `insert` | 2026-10-18 | profile `41050e9a-50aa-4345-91f4-6661f103f4da` — **`super_admin`** |
| `update` | 2026-10-18 | the same `super_admin` |

That profile is the **sole Super Admin** (`maakalienterprisesb2b@… (owner-confirmed control)`).
So the record was inserted by the owner-account itself, on one day, and then
updated once. It was **not** created by a public seller application flow.

⚠️ **Note a name coincidence that must not be over-read:** the Super Admin's email
is `maakalienterprisesb2b@…` and the seller is `Maa kali enterprises`. The seller
record was created *by* the owner-account, and its email is a **different**
person's gmail (`adinathsahu849@…`). Whether that person is a family member, a
legacy B2B contact, or test data **cannot be determined from the database** and is
marked `OWNER_DECISION_REQUIRED`.

---

## 3. Does it control any production workflow?

| reference | count | meaning |
|---|---|---|
| `seller_members` rows | **0** | nobody is linked to this seller |
| `seller_offers` rows | **0** | it sells nothing |
| `sub_orders` rows | **0** | no split-order history |
| order items with a seller line | **0** | no order ever referenced it |
| cart items with a seller line | **0** | no live basket |
| functions `is_active_seller_member` | **absent** | the predicate does not exist in production |

**The record is referenced by nothing.** No product, inventory, order, invoice,
payment or audit row points to it as a seller.

### But it is NOT inert — it holds a hard lock

```
uq_sellers_single_active  ON public.sellers ((true)) WHERE status = 'active'
trg_enforce_single_active_seller  (BEFORE write trigger)
```

These enforce **at most one active seller** in the whole business. The row's
`status='active'` therefore **occupies the single-seller slot**. Any attempt to
create the *real* AJAY GENERAL seller while this row is active will be **rejected
by the unique index**, not by application code.

⇒ This is the actual blocker. It is not a data-cleanliness nuisance; it is the
reason the legal seller cannot simply be created.

---

## 4. Legacy, test data, or a real entity?

The evidence cannot decide this, and the audit will not guess:

| hypothesis | supporting | contradicting |
|---|---|---|
| **legacy B2B entity** (a real counterparty from before the pivot) | has a PAN, a real address, a real phone | no GSTIN, no members, no offers, no trade |
| **test/seed data** | created by the owner-account in one sitting, nothing references it | has a plausible PAN and address |
| **the owner's own earlier entity** | name echoes the Super Admin's email prefix | email is another person's |

**⇒ `OWNER_DECISION_REQUIRED`.** The audit records all three and recommends a
data-preserving path that works for any of them.

---

## 5. The reconciliation proposal — data-preserving

**Principle:** the single-seller slot must be released *without deleting history*.
Deleting the row would destroy the audit trail, which the standing rules forbid.
Renaming it would falsify a historical record. **Suspending it preserves everything.**

### Option A — suspend, then create the real seller (RECOMMENDED)

```
 1. [owner] confirm which entity AJAY GENERAL actually is, and obtain its GSTIN
 2. [owner] suspend 599cab7e… with a written reason, via the admin UI
       -> status='suspended', suspended_at set, trg_enforce_seller_status_transitions
          records the transition, audit row written
       -> the row, its PAN, its audit trail and its history all survive intact
       -> uq_sellers_single_active no longer matches, so the slot is free
 3. [owner] create "AJAY GENERAL" with its real GSTIN/PAN/address through the
       admin UI (never raw SQL) — the UI stamps created_by and writes audit
 4. [verify] select count(*) from sellers where status='active'  ->  must be 1
 5. [verify] the new record has a non-null gstin and a non-null created_by
```

**Why suspending is better than deleting:** a suspended seller still reads back in
any future dispute ("what was this record?"), and the status-transition trigger
guarantees the change is audited. A delete leaves only a hole.

**Why not rename the existing row:** `uq_sellers_business_name` would then claim
"Maa kali enterprises" was always "AJAY GENERAL", which falsifies the 2026-10-18
record.

### Option B — annotate in place (only if the owner confirms it IS the legal entity)

If `Maa kali enterprises` turns out to be a **trading name of AJAY GENERAL**, then
the correct action is to *complete* the record — add the GSTIN, correct
`contact_name`, set a real email — and **not** create a second one. This preserves
continuity and requires no suspension.

### Option C — do nothing (acceptable only if the storefront is not invoicing yet)

If no invoice is issued to any customer, the record can stay as-is while the
product-compliance work proceeds. This is **not** acceptable once real invoicing
begins, because the invoice issuer would be an entity with no GSTIN.

---

## 6. What must NOT happen

- ❌ `delete from sellers` — destroys audit history
- ❌ `update sellers set business_name = 'AJAY GENERAL'` — falsifies the 2026-10-18 record
- ❌ inserting a second active seller — the unique index will reject it, and attempting it teaches nothing
- ❌ transferring `seller_members` — there are none to transfer
- ❌ any of the above executed by this audit

---

## 7. Preconditions and postconditions (for the owner's run)

| | |
|---|---|
| **Pre** | owner knows AJAY GENERAL's GSTIN and PAN |
| **Pre** | owner has decided Option A vs B |
| **Pre** | D-08 backup is green (so the seller change is reversible) |
| **Post** | exactly **1** seller with `status='active'` |
| **Post** | the active seller has a **non-null** `gstin` |
| **Post** | the active seller has a **non-null** `created_by` |
| **Post** | `599cab7e…` still exists (suspended or annotated), never deleted |
| **Post** | `audit_logs` has a row for the transition |
| **Rollback** | un-suspend the old row: `status='active'` — but only possible while the new one is not active, because of the unique index |

**Rollback limitation:** you cannot have two active sellers at any instant. The
rollback therefore requires suspending the new record first. This is a real
ordering constraint, not a defect — it is the single-seller guarantee working.

---

## 8. Verdict

| question | answer |
|---|---|
| exact seller id | `599cab7e-f6b1-4d03-9b34-1bffc0186529` |
| created by | the sole `super_admin`, 2026-10-18 |
| linked profiles / products / orders | **none — zero references** |
| controls any workflow? | **YES** — it occupies the `uq_sellers_single_active` slot |
| legacy / test / real? | **cannot be determined — `OWNER_DECISION_REQUIRED`** |
| recommended action | **suspend + create the real seller with a GSTIN** |
| production change made | **NONE** |
