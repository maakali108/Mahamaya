# D-08 Backup & Restore Evidence (Task E)

**Status: ⛔ `D-08 BLOCKED`**
**Date:** 2026-12-13 · **Branch:** `arena/57cd7a11-maharani-mart` @ `6e79a39`
**Production changes: NONE. No dump was attempted against production.**

---

## 1. What D-08 requires

A genuine backup gate, not a schema listing:

| requirement | why it is non-negotiable |
|---|---|
| a **dump artifact** (`pg_dump` custom/plain) of the production database | the only thing that can be restored |
| **timestamp** of the dump | to prove it postdates the last change |
| **size** | to prove it is not an empty/truncated file |
| **sha256** | to prove the artifact restored is the artifact taken |
| **encryption + retention** stated | the dump contains 16 accounts and 5 orders — PII |
| a **PostgreSQL 17** isolated restore rehearsal | a dump that cannot restore is not a backup |
| **post-restore checks** (row counts, function count, policy count) | prove the restore is complete |

A `\dt` listing, a `pg_dump --schema-only`, or a dashboard "backup enabled"
badge are **not** D-08.

---

## 2. What was actually available

| route | available? | why it cannot satisfy D-08 |
|---|---|---|
| Supabase connector `execute_query` | **read-only SELECT only** | cannot `COPY … TO`, cannot `pg_dump`, cannot write a file |
| Vercel connector | deployment/domain/env metadata | has no database surface at all |
| `git` / repository | contains **migrations**, not data | a migration is not a dump |
| a local PGlite database | **runs the migration chain** | reproduces *schema*, not production *data*; not production |
| Supabase dashboard backup/restore | **not exposed to the agent** | owner-only, and taking a restore would be a production action |

The connector's `execute_query` is the only handle on production, and it is
SELECT-only by design. There is **no** tool in this session that can emit a
`pg_dump` artifact, hash it, encrypt it, store it, or restore it.

---

## 3. What was *not* done

- ❌ no `pg_dump` was run against production;
- ❌ no restore was attempted;
- ❌ no backup artifact was fabricated or simulated;
- ❌ no "equivalent" evidence was substituted (a row count is not a backup).

Fabricating a dump, its sha256, or a restore rehearsal would be worse than
reporting the block, because a false D-08 would authorise a production migration
with no way back.

---

## 4. Evidence gathered instead — a production *inventory* for the day D-08 is unblocked

This is **not** a backup. It is a set of counts the owner can use to verify that
a future restore is complete, and to compare against a dump's row counts:

| object | production count (2026-12-13) |
|---|---|
| `public` tables | 114 |
| `public` functions | 225 (**173** `SECURITY DEFINER`) |
| RLS policies | 590 |
| tables with RLS enabled | **114 / 114** (0 without) |
| triggers (non-internal) | 119 |
| `profiles` | 16 |
| `orders` | 5 |
| `order_items` | 13 |
| `products` | 103 |
| `product_packs` | 103 |
| `categories` | 16 |
| `areas` | 16 |
| `retailers` | 9 |
| `sellers` | 1 (`Maa kali enterprises`, active) |
| `seller_offers` | 0 |
| `super_admin_audit_logs` | 68 |
| `account_invites` | 2 |
| `auth.users` | 16 (0 orphans, 0 unconfirmed) |
| PostgreSQL version | 17.6.1.155 |

A restore rehearsal is green when every row above returns to its recorded value
and the function/policy/trigger counts match.

---

## 5. Exact procedure to unblock D-08 (owner-executed)

The agent cannot run this; it needs the database password, which must never be
placed in chat.

```
# 1. Dump (from a machine with the PG17 client, never from the agent)
pg_dump --format=custom --no-owner --no-privileges \
        --file=maharanimaa-$(date -u +%Y%m%dT%H%M%SZ).dump \
        "$PRODUCTION_DATABASE_URL"

# 2. Prove the artifact
ls -l  maharanimaa-*.dump                  # size must be > 0 and plausible
sha256sum maharanimaa-*.dump > maharanimaa-*.dump.sha256
sha256sum -c maharanimaa-*.dump.sha256     # must print: OK

# 3. Encrypt + retain
gpg --symmetric --cipher-algo AES256 maharanimaa-*.dump
#    store the .gpg + .sha256 off the production host; retention >= 30 days;
#    never commit either file to git.

# 4. Restore rehearsal into an ISOLATED PostgreSQL 17 instance
createdb rehearsal_maharanimaa
pg_restore --no-owner --no-privileges -d rehearsal_maharanimaa maharanimaa-*.dump

# 5. Post-restore checks — must equal §4
psql -d rehearsal_maharanimaa -c "select count(*) from public.profiles;"   -- 16
psql -d rehearsal_maharanimaa -c "select count(*) from public.orders;"     -- 5
psql -d rehearsal_maharanimaa -c "select count(*) from pg_policies where schemaname='public';" -- 590
```

Record, in this file, the dump filename, byte size, sha256, timestamp, and the
five post-restore counts. **Only then** does D-08 become GREEN, and only then
may steps 2–8 of `MIGRATION_DEPENDENCY_AND_RECONCILIATION_FINAL.md` §5 be run.

---

## 6. Consequence for the go-live decision

`PRODUCTION GO-LIVE: NOT APPROVED` in part because of this. The D-08 gate is
GO condition #2 (see `PRODUCTION_GO_NO_GO_DECISION.md`). A repair that cannot be
rolled back is not a safe repair, however correct the SQL is.

> **D-08 BLOCKED — no genuine dump artifact could be produced with the tools
> available. No production migration may run until the owner produces the
> artifact above and executes the isolated restore rehearsal.**
