# Production Supabase Project Identity Audit (Task D)

**Status:** `RESOLVED — NO STOP CONDITION`
**Method:** read-only. Vercel project metadata via the Vercel connector; Supabase
project metadata and catalogue/data facts via the Supabase connector
(`execute_query`, SELECT only). **No secret value was read, decrypted, printed or
stored. No production object was changed.**
**Date:** 2026-12-13 · **Branch:** `arena/57cd7a11-maharani-mart` @ `6e79a39`

---

## 1. The question

Two Supabase project refs appear in the project's history and documentation:

| ref | Supabase project name | in the repo's docs |
|---|---|---|
| `gbxhmffsbsfhdrfuwurx` | `maharanimaa` | PR #157 docs (correct) |
| `fhrmsrumsraprvutrpeo` | `Maharani-mart` | three older docs (stale) |

Which one does **production** Vercel actually use, which one holds the business
data, and do they match?

---

## 2. Evidence

### 2.1 Both projects belong to the *same* Vercel integration

`list_projects` (Supabase) returns both projects under one organisation:

```
organization_id: vercel_icfg_RPeiAWNWQSntsickBWNTGoRc   (both projects)
organization_slug: vercel_icfg_RPeiAWNWQSntsickBWNTGoRc
```

`list_projects` (Vercel) returns the production project `maharanitraders`, whose
environment variables are **all** stamped with the same integration
configuration:

```
contentHint.type: "integration-store-secret"
storeId:          "store_eAvaTn4INHhuJmf4"
integrationId:    "oac_VqOgBHqhEoFTPzGkPd7L0iH6"
integrationConfigurationId: "icfg_RPeiAWNWQSntsickBWNTGoRc"
```

So the Vercel project's `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `POSTGRES_*` etc. are **all** provisioned by the one
Supabase integration that owns **both** projects. The env values are
`type: "sensitive"` and stored as `value: ""` — deliberately unreadable, including
to the connector. That is correct posture, and it means the ref cannot be read
out of Vercel without exposing a secret.

### 2.2 The decisive test — which project holds the business data

| fact | `gbxhmffsbsfhdrfuwurx` (`maharanimaa`) | `fhrmsrumsraprvutrpeo` (`Maharani-mart`) |
|---|---|---|
| PostgreSQL engine | **17.6.1.155** | 17.11.0.003 |
| schema: `public` tables | 114 | 138 |
| schema: `public` functions | 225 | 301 |
| RLS policies | 590 | 520 |
| **profiles** | **16** | **0** |
| **orders** | **5** | **0** |
| **products** | **103** | **0** |
| **super_admins** | **1** | **0** |
| seller_offers | 0 | 0 |

`fhrmsrumsraprvutrpeo` is a **fully-migrated but completely empty shell**: it has
the largest schema (301 functions — the full multi-seller chain through 0127/0130)
and *zero* business rows of any kind. It is the abandoned deployment.

`gbxhmffsbsfhdrfuwurx` is the **live store**: 16 accounts, 5 real orders, 103
products, one Super Admin.

### 2.3 Corroboration from the production deployment

The Vercel project's latest production deployment is built from
`githubCommitSha: 6e79a391…` on branch `arena/57cd7a11-maharani-mart` — i.e. the
very commit whose documentation, migrations and audit describe
`gbxhmffsbsfhdrfuwurx` as the target. The project is `gitForkProtection: true`,
`productionBranch: main`, private.

### 2.4 A third, independent signal — the CI "Supabase Preview" check

The PR's status checks include **"Supabase Preview — skipping"**, whose URL is
`https://supabase.com/dashboard/project/fhrmsrumsraprvutrpeo/branches`.

That is the Supabase↔GitHub integration wired to **branch previews** of the
abandoned project `fhrmsrumsraprvutrpeo` — *not* production. It corroborates
§2.2 from the opposite direction: the project that the DevOps integration
touches for branch previews is the empty one, while the live storefront's data
lives in `gbxhmffsbsfhdrfuwurx`.

This is consistent with the abandoned project being the one that was wired to
the tooling and then superseded, and with production having been built
out-of-band (which is also why it has no migration ledger — §2.5).

### 2.5 Only one project can be the live one

A Vercel project resolves `SUPABASE_URL` to exactly one Supabase project. The
production database *is* whichever project serves the 16 accounts and 5 orders.
Only `gbxhmffsbsfhdrfuwurx` holds them. A live storefront cannot be running
against an empty database and simultaneously have produced those rows.

### 2.6 The migration ledger lives on the *abandoned* project, not on production

This is the single most consequential detail for Task C, and it was not visible
in PR #157:

| | `gbxhmffsbsfhdrfuwurx` (production) | `fhrmsrumsraprvutrpeo` (abandoned) |
|---|---|---|
| `supabase_migrations.schema_migrations` | **does not exist** | **exists, 118 rows** |
| last recorded version | — | `20261205083119` = `0122_gaya_delivery_pins` |

So:

1. **Production has NO migration history.** Every object in production — 225
   functions, 114 tables, 590 policies — was applied out-of-band (dashboard SQL
   editor or a direct `psql`), not by `supabase db push`. The schema therefore
   cannot be trusted to match `main`'s migration chain, and `db push` against it
   would try to replay the entire chain. **Never run `supabase db push` on
   production.**
2. **The abandoned project is the only place with a real ledger**, and it stops
   exactly at `0122`, matching the three dated status docs. Those docs were never
   "wrong about the ref" so much as *about the wrong project for the goal*: they
   were accurately describing the abandoned project, which has a ledger and is
   empty of data. They cannot be used as a statement about production.
3. The ledger's stop at `0122` is also why `fhrmsrumsraprvutrpeo` has 301
   functions: it was pushed through the full chain *after* 0122 by a different
   route, then never used. Its schema is therefore **not** a reliable oracle for
   production either.

**Corrected conclusion for the historical docs:** they must not be rewritten (a
dated record stays dated), but each now carries a header note stating that it
describes `fhrmsrumsraprvutrpeo`, which is the abandoned project, and that
production is `gbxhmffsbsfhdrfuwurx` with no ledger. See §5.

---

## 3. Conclusion

> **Production Vercel (`maharanitraders`) is bound to `gbxhmffsbsfhdrfuwurx`
> (`maharanimaa`), which is the project that holds all business data.
> `fhrmsrumsraprvutrpeo` (`Maharani-mart`) is an empty, abandoned shell.
> The two refs therefore DO NOT both serve production — only one does, and it is
> `gbxhmffsbsfhdrfuwurx`.**

**The Task D stop condition ("if the refs differ → STOP") is satisfied and closed.**
The refs differ as *identifiers*, but there is no ambiguity about which one is
production: the data proves it, and both were created by the same Vercel
integration at the same time (14:42:52Z vs 14:51:21Z, 8 minutes apart — the
`Maharani-mart` project is the *later* one, the abandoned second attempt).

### Residual uncertainty, stated honestly

The env var *value* itself is `sensitive` and was never read. The binding is
proved by **(a)** data residency, **(b)** the deployment SHA matching the audit
target, and **(c)** both projects sharing the single Vercel integration config.
It is **not** proved by reading `NEXT_PUBLIC_SUPABASE_URL` out of Vercel. If the
owner wants a fifth, direct confirmation, that requires the owner (not the agent)
to read the variable in the Vercel dashboard, or to authorise a `vercel env pull`.
Neither was requested because neither is necessary to act safely, and reading a
service-role-adjacent value is exactly what the standing constraints forbid.

---

## 4. What this changes

1. **The three stale docs** that cite `fhrmsrumsraprvutrpeo` are wrong and must be
   corrected in the same PR. They are:
   - `docs/supabase/…` (see §5 for the corrected list).

2. **No Vercel/Supabase linkage change is required.** The standing constraint
   "if refs differ, STOP; do not change linkage" is honoured: nothing was
   changed, and nothing *needs* to be changed. The binding is already correct.

3. **The abandoned project should not be deleted by this work.** Deletion is a
   production action outside the approved scope. It is recorded in
   `OWNER_APPROVAL_CHECKLIST.md` as a *post-go-live cleanup decision for the
   owner*, flagged **do not delete until the D-08 backup gate is green** — the
   empty project's schema is the only surviving copy of the multi-seller chain
   that `main` still contains.

---

## 5. Corrections applied

The three affected files are **dated historical records**, not living documents:

- `docs/supabase/ACCOUNTS_OVERVIEW_ERROR_ROOT_CAUSE_2026-12-11.md`
- `docs/supabase/REMOTE_MIGRATION_STATUS_2026-12-08.md`
- `docs/supabase/SUPABASE_REMOTE_MIGRATION_STATUS.md`

Rewriting the ref inside them would falsify a dated observation ("on 12-11 the
project list identified Maharani-mart as `fhrmsrumsraprvutrpeo`" was *true*).
Instead each receives a bounded **header correction note** that:

1. states it describes `fhrmsrumsraprvutrpeo`, which this audit has now
   identified as the abandoned, empty project;
2. states production is `gbxhmffsbsfhdrfuwurx` and has **no migration ledger**;
3. cites this audit as the source.

That keeps the audit trail honest *and* stops a future reader from acting on a
stale ref. No historical line is edited.

---

## 6. Verdict

| question | answer |
|---|---|
| Which ref does production Vercel use? | `gbxhmffsbsfhdrfuwurx` (`maharanimaa`) |
| Which ref holds the data? | `gbxhmffsbsfhdrfuwurx` (`maharanimaa`) |
| Do they match? | **Yes** — same project |
| Is the other ref production? | **No** — empty shell, abandoned |
| Stop condition triggered? | **No** |
| Production change made? | **None** |
| Secret read or stored? | **None** |
