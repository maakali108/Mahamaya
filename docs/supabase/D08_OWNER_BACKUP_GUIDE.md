# P0-E — D-08 Owner Backup Guide

**Status:** `⛔ D-08 BLOCKED — owner must execute; no artifact exists yet`
**Date:** 2026-12-13 · **Base HEAD:** `9ba9c03`
**Production project:** `maharanimaa` / `gbxhmffsbsfhdrfuwurx` · **PostgreSQL 17.6.1.155**
**Production changes: NONE. No dump, restore or schema action was attempted.**

This is the step-by-step the owner follows. Everything here is **owner-run on the
owner's machine**; none of it can be executed by the agent, because the only
production handle available is a SELECT-only query endpoint and the task
explicitly forbids claiming a backup without the artifact.

---

## 1. Why D-08 is the master gate

Every migration in this repair (`0132`, `0133`, the restriction policy) is
reversible **only if there is something to revert to.** A schema-only dump, a row
count, or a dashboard "backups enabled" badge are **not** a backup. D-08 is green
only when:

1. a dump **artifact** exists;
2. its **sha256** is recorded;
3. it restores into an **isolated PostgreSQL 17** database;
4. the restored database's counts match production.

Until all four are true, **no production migration may run.**

---

## 2. Before you start — what you need

| item | how to get it |
|---|---|
| the production database password | Supabase dashboard → Project Settings → Database. **Never paste it into chat.** |
| the Supabase **session pooler** URI (IPv4-safe) | Dashboard → Connect → Session pooler. Use the *session* pooler for `pg_dump`, not the transaction pooler. |
| `pg_dump` **v17** | must match the server major version (17). v16 client against v17 server can refuse. |
| ~100 MB free disk | the artifact is small today (16 accounts, 5 orders) but leave headroom |
| an isolated PostgreSQL 17 target | local Docker, or a scratch Supabase project |

**⚠️ Use the session pooler, not port 5432 direct, unless your network is IPv6.**
`db.<ref>.supabase.co:5432` resolves to IPv6 only; the session pooler
(`…pooler.supabase.com:5432`) is IPv4.

---

## 3. Step 1 — take the dump

```bash
# Put the URI in an env var so it never appears in shell history or process list.
read -rsp "Paste the SESSION POOLER URI: " PRODUCTION_DATABASE_URL; echo
export PRODUCTION_DATABASE_URL

STAMP=$(date -u +%Y%m%dT%H%M%SZ)
FILE="maharanimaa-${STAMP}.dump"

pg_dump \
  --format=custom \
  --no-owner \
  --no-privileges \
  --verbose \
  --file="$FILE" \
  "$PRODUCTION_DATABASE_URL"

echo "artifact: $FILE"
ls -l "$FILE"
```

**Expected:** a file of **non-zero** size (tens of KB for the current data volume).
If it is 0 bytes, or `pg_dump` printed an error, **stop — you do not have a backup.**

`--format=custom` is required: it captures data **and** schema, is compressed, and
restores selectively with `pg_restore`. A `--schema-only` dump is not acceptable.

---

## 4. Step 2 — prove the artifact (sha256)

```bash
sha256sum "$FILE" | tee "${FILE}.sha256"
sha256sum -c "${FILE}.sha256"     # must print: maharanimaa-….dump: OK
```

Record the **filename, byte size, timestamp (UTC), and sha256** here:

```
filename : ______________________________
bytes    : ______________________________
taken at : ______________________________ (UTC)
sha256   : ______________________________
```

A sha256 taken *after* restore proves the file you restored is the file you took.
Without it, you cannot distinguish "restored correctly" from "restored a different file".

---

## 5. Step 3 — encrypt and store

The dump contains customer PII (16 accounts, retailer shop names, phones, 5
orders). **Do not leave it in plaintext on a laptop.**

```bash
gpg --symmetric --cipher-algo AES256 --output "${FILE}.gpg" "$FILE"
shred -u "$FILE"                       # remove the plaintext
sha256sum "${FILE}.gpg" > "${FILE}.gpg.sha256"
```

**Storage rules:**

- keep the `.gpg` **and** its `.sha256` **off the production host**;
- **never commit** either to git (they are not in the repo and must not be);
- **retention:** keep at least **30 days**, and keep one copy for the life of the
  data (a rollback after 30 days is otherwise impossible);
- keep the passphrase **separately** from the file (a backup you cannot decrypt
  is not a backup).

---

## 6. Step 4 — restore rehearsal (this is the part that makes it a backup)

```bash
# Isolated target — a local PG17, or a scratch Supabase project. NOT production.
createdb rehearsal_maharanimaa

pg_restore \
  --no-owner \
  --no-privileges \
  --verbose \
  --dbname=rehearsal_maharanimaa \
  "${FILE}.gpg"    # decrypt first if restoring the .gpg:
                   #   gpg --decrypt "${FILE}.gpg" > "$FILE"
echo "pg_restore exit: $?"
```

**`pg_restore` may emit warnings for objects owned by extensions.** Warnings are
acceptable; **errors about tables or data are not.** Re-run with
`--exit-on-error` to make it strict.

---

## 7. Step 5 — post-restore evidence checklist

Run against **`rehearsal_maharanimaa`** and compare to the production baseline
below (measured 2026-12-13). **Every row must match.**

```sql
select 'profiles'              as object, count(*) from public.profiles
union all select 'orders',              count(*) from public.orders
union all select 'order_items',         count(*) from public.order_items
union all select 'products',            count(*) from public.products
union all select 'product_packs',       count(*) from public.product_packs
union all select 'categories',          count(*) from public.categories
union all select 'retailers',           count(*) from public.retailers
union all select 'sellers',             count(*) from public.sellers
union all select 'super_admin_audit_logs', count(*) from public.super_admin_audit_logs
union all select 'account_invites',     count(*) from public.account_invites
order by object;
```

| object | production (2026-12-13) | restored | match |
|---|---|---|---|
| profiles | **16** | | ☐ |
| orders | **5** | | ☐ |
| order_items | **13** | | ☐ |
| products | **103** | | ☐ |
| product_packs | **103** | | ☐ |
| categories | **16** | | ☐ |
| retailers | **9** | | ☐ |
| sellers | **1** | | ☐ |
| super_admin_audit_logs | **68** | | ☐ |
| account_invites | **2** | | ☐ |

Structure checks:

```sql
select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and c.relkind='r';            -- expect 114 tables
select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public';                               -- expect 225 functions
select count(*) from pg_policies where schemaname='public';  -- expect 590 policies
select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and c.relkind='r' and not c.relrowsecurity;  -- expect 0
```

Small drift in table/function counts is acceptable **only** if you can explain it
(extension objects, for example). A **row-count** mismatch is not.

---

## 8. Permissions required

| action | required role |
|---|---|
| `pg_dump` | `read` on all tables + `usage` on schemas (the Supabase `postgres` user has this) |
| `pg_restore` into a scratch DB | `create` privilege on the target database |
| reading row counts | `select` |

The Supabase `postgres` role satisfies all of these. If you use a lesser role,
`pg_dump` will emit `permission denied` for some tables — **that is a failed
backup**, not a warning.

---

## 9. Version compatibility

| component | requirement |
|---|---|
| server | PostgreSQL **17.6.1.155** |
| `pg_dump` client | **17.x** — must be ≥ the server major version |
| `pg_restore` | **17.x** |
| restore target | **PostgreSQL 17** (a 16 target may reject 17 syntax/features) |

If `pg_dump: server version: 17.x; pg_dump version: 16.x` appears, **upgrade the
client** rather than forcing it — a version-mismatched dump can silently omit
objects.

---

## 10. Evidence to record in this file

```
☐ artifact filename, size, UTC timestamp, sha256 recorded (§4)
☐ encrypted copy stored off-host, passphrase stored separately (§5)
☐ pg_restore completed with no table/data errors (§6)
☐ all 10 row counts match (§7)
☐ 114 tables / 225 functions / 590 policies / 0 tables without RLS (§7)
☐ restore verified with `--exit-on-error` (§6)
☐ this checklist completed and signed
```

**Only when every box is ticked does D-08 become GREEN.**

---

## 11. What D-08 being BLOCKED means right now

| consequence | status |
|---|---|
| production migration (0132/0133) | **forbidden until green** |
| product restriction policy | **forbidden until green** (it is a migration) |
| seller identity reconciliation | **forbidden until green** (it changes privileged data) |
| **product deactivation** (a data change, not a migration) | *possible without a dump, but still needs owner approval* |

Note the last row: **withholding the 17 products is a data change, not a schema
change.** It is inherently low-risk and reversible (set `is_active` back), and the
live checkout body already refuses inactive products. So the P0-A safety action
does **not** need to wait for D-08 — only the schema changes do. That distinction
is deliberate, so the owner can stop selling drugs today without waiting for a
backup.
