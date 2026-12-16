# Bhatta Saathi (भट्टा साथी) — Technical Specification

> **Source of Truth**: Keep this document updated as modules are designed and built.
> **Feature Backlog**: See [FEATURES.md](./FEATURES.md) for detailed feature requirements and acceptance criteria.
> **Branding**: Product name, Hindi name, and tagline live in a single config file: [`shared/brand.json`](./shared/brand.json).

---

## 1. Goal & Target Users
A mobile-first, installable PWA for Indian brick kiln (*bhatta*) owners and their *munshis* (supervisors), designed for low-literacy and semi-literate users. Manages labour, brick production (*pather*, *kachi bharayee*, *jalayee*, *nikashi*, *kharaba*), stock, sales/purchases, and accounts across multiple kilns (multi-tenant).

---

## 2. Stack
- **Frontend (`/client`)**: React + Vite, React Router, Tailwind CSS, `vite-plugin-pwa` (installable PWA), `react-i18next`, Vitest + Testing Library.
- **Backend (`/server`)**: Node.js + Express, MongoDB + Mongoose, JWT (access + refresh), `zod`, `helmet`, `express-rate-limit`, `bcryptjs` + HMAC-SHA256 (`PIN_PEPPER`), Jest + Supertest + `mongodb-memory-server`.
- **Monorepo**: `/client`, `/server`, `/shared/brand.json`.

---

## 3. Language & UI Rules
- **Bilingual on the SAME screen**: Every label, button, and heading renders Hindi as the main text (larger, bolder) with English below or beside it (smaller, lighter), via `<BiText k="..." />` backed by `hi.json` and `en.json`. Zero hardcoded UI strings.
- **3 User Display Modes** (stored per user):
  1. `bilingual` — Hindi + English (default)
  2. `hi` — Hindi only
  3. `en` — English only
- **Brick Kiln Vocabulary**:
  - खाता (`Ledger`)
  - पेशगी (`Advance`)
  - माल (`Stock`)
  - पाथर (`Pather` / brick moulding)
  - कच्ची भराई (`Kachi Bharayee` / kiln loading)
  - जलाई (`Jalayee` / firing)
  - निकासी (`Nikashi` / unloading)
  - खराबा (`Kharaba` / wastage)
- **Simplicity & Colour Semantics**:
  - Minimum `48px` touch targets, large fonts, high contrast, icon + short bilingual text, one task per screen.
  - Fixed colour meaning: **Green** = OK / received / production, **Red** = due / loss / pending money, **Yellow** = attention / advance.

---

## 4. Hard Rules & Architecture
1. **Multi-Tenancy & Membership**:
   - `User` has a globally unique `mobile` number and does **not** embed `kilnId`/`role` directly.
   - `Membership` (`{ userId, kilnId, role }`) links users to one or more kilns. Login returns the user's memberships; the active kiln is selected and `req.kilnId` + `req.role` are derived strictly from the verified `Membership` in the database (never from `req.body`).
   - All tenant-scoped models use `tenantPlugin`, which **fails closed**: any `find`, `findOne`, `countDocuments`, `findOneAndUpdate`, `updateOne`, `aggregate`, or `populate` query without `kilnId` throws an error.
2. **Money as Integer Paise**:
   - All monetary values are stored as integers in **paise** (₹1 = 100 paise). Never use floating-point numbers for money.
3. **Soft Deletes & Append-Only AuditLog**:
   - No hard deletes for business data. `softDeletePlugin` adds `isDeleted`, `deletedBy`, `deletedAt` and filters out deleted records across `find`, `findOne`, `countDocuments`, `findOneAndUpdate`, `updateOne`, `aggregate`, and `populate`.
   - `AuditLog` records `{ kilnId, actorId, action, entity, entityId, before, after, createdAt }` for every create/update/soft-delete.
   - `AuditLog` is **append-only** (updates/deletes blocked at schema and API level) and automatically **redacts** sensitive fields (`pinHash`, `passwordHash`, `refreshTokens`, `tokens`, `pin`, `password`).
4. **Dates — `entryDate` (IST) vs `createdAt` (UTC)**:
   - Every operational/financial entry stores `entryDate` (business date in IST, e.g., `YYYY-MM-DD` string or IST midnight Date representing the kiln workday) separately from `createdAt` / `updatedAt` (system UTC timestamps).
5. **Roles & Permissions (Backend Enforced)**:
   - `owner`: Full access to kiln settings, staff management, all operational entries, accounts, and reports.
   - `munshi`: Can create operational entries only (cannot view full accounts/reports or manage staff/settings).
   - *Future rule (planned)*: `munshi` may edit their own operational entries on the **same business day (`entryDate`)** with mandatory `AuditLog` tracking.
   - `accountant`: Access to accounts, ledgers, sales/purchases, and reports.
6. **Security**:
   - `helmet`, IP rate limiting on `/api/v1/auth/*`, Zod validation, `.env` for all secrets.
   - 4-digit PIN is HMAC-SHA256 hashed with server-side `PIN_PEPPER` before `bcrypt`.
   - Per-account escalating lockout after 5 failed login attempts (5m -> 15m -> 60m).
   - Refresh tokens stored hashed in a capped array (`max 5` per user) with token family tracking; reuse of a rotated/revoked token revokes the entire token family.
   - *Future plan*: Move refresh tokens from JSON body to `httpOnly`, `Secure`, `SameSite=Strict` cookies with CSRF protection.
7. **Kiln Type Setting**:
   - `kilnType` enum: `BTK`, `zigzag`, `high_draft`, `vertical_shaft`, `hoffman`, `other`.

---

## 5. Planned Modules (In Order)
1. **Core, Auth, Membership, Audit & Shell** *(Done)*
2. **Labour & Advances (`Labour`, `Advance`, `LabourPayment`, `Transaction` ledger)** *(Done — Phase 2A; salaried staff attendance, bulk payment, partial settlement/write-off, and cross-kiln defaulter search deferred)*
3. **Production Part A — Pather (`ProductItem`, `PatherLocation`, `PatherEntry`)** *(Done — Phase 3A; integer `BigInt` half-up wages posting `pather_entry` credit `Transaction`s; pather balance deferred)*
4. **Production Part B — Mitti/Sand & Kachi Bharayee (`MittiSource`, `MittiEntry`, `Gher`, `KachiBharayeeEntry`)** *(Done — Phase 3B; Mitti `quantityMilli` 1/1000 unit, summary grouped by `source x material x unit`, `KachiBharayeeEntry` posting `kachi_bharayee_entry` credit `Transaction`s; supplier ledger for Mitti deferred)*
5. **Production Part C — Nikashi & Kharaba (`Chakka`, `NikashiEntry`, `KharabaEntry`)** *(Done — Phase 3C; `NikashiEntry` posting `nikashi_entry` credit `Transaction`s, largest-remainder integer `basisPoints` grade-percentage, `munshi` today/yesterday IST date rule; stock postings from nikashi, pather/kiln balance, and dispatch deferred)*
6. **Production Part D — Jalayee / Phukayee & Fuel (`FuelType`, `JalayeeEntry`)** *(Done — Phase 3D; BTK kiln / `Gher`-based firing stages `started|ongoing|completed`, milli-unit fuel quantities with per-unit caps `maxFuelQuantityMilliPerEntryByUnit`, optional `fuelCostPaise` hidden from `munshi`, no auto-posted `Transaction` since jalayee labour is monthly/daily; fuel stock/ledger, excess-burn alerts, and per-round jalayee wages deferred)*
7. **Stock Ledger (`StockMovement`)** *(Done — Phase 4A)*
   - `StockMovement` is the single source of truth for kacha and pakka brick stock; balances are always aggregated from movements, never stored as mutable counters.
   - Automatic movements written inside the same `runAtomic` transaction/session as source entries & `AuditLog`:
     - `PatherEntry`: `+quantity` `kacha` for `productItemId` *(pather quantity is total raw bricks made; pather-stage kharaba is deducted from it)*.
     - `KachiBharayeeEntry`: `-quantity` `kacha` for `productItemId`.
     - `NikashiEntry`: `+quantity` `pakka` for `productItemId` (grade) and `chakkaId` (`null` grouped under `"No chakka / बिना चक्का"`).
     - `KharabaEntry`: `pather` or `kachi_bharayee` stage deducts `-quantity` `kacha`; `jalayee`, `nikashi`, and `other` stages create no stock movement for now *(record-only assumption)*.
   - Kacha items and pakka grades are separate ledgers with no automatic conversion/mapping between them.
   - Partial unique index on `(kilnId, refType, refId)` where `movementType = "production"` and `isDeleted = false` prevents duplicate active movements on retries/rebuilds.
   - Negative stock is allowed (out-of-order entries) with non-blocking warnings (`STOCK_NEGATIVE` with balance for `owner`/`accountant`; generic `STOCK_CHECK_NEEDED` without quantities/balances for `munshi`).
   - Manual `opening` / `adjustment` movements require `owner`/`accountant`, non-zero integer `quantity`, and mandatory `reason`. `POST /stock/rebuild` (`owner`-only) reconciles production movements in ~200-item batches via diff without touching manual movements.
   - *Deferred*: sale reducing pakka stock *(now done in Phase 5A)*, fuel/raw-material stock, pather balance, location-wise kacha stock, stock valuation in rupees.
8. **Party Ledger, Sale & Party Receipts (`Party`, `Sale`, `PartyPayment`)** *(Done — Phase 5A)*
   - Bricks are sold at a `ratePerThousandPaise` rate (`rateUnit = per_thousand` only; trolley/truck pricing deferred). Line amounts and totals are computed server-side using shared integer round-half-up arithmetic (`BigInt`).
   - One `Transaction` ledger (`accountType = 'party'`) covers both advance-paying and credit customers: `balance = openingBalancePaise + sum(debit) - sum(credit)`. Positive (`> 0`) = party owes us (receivable, red); negative (`< 0`) = we hold their advance (green). Sale posts DEBIT; receipt posts CREDIT; refund posts DEBIT.
   - Each sale atomically writes `Sale`, party DEBIT `Transaction`, optional linked `PartyPayment` (`receipt` for `receivedNowPaise`) + CREDIT `Transaction`, negative `pakka` `StockMovement`s (`refType = 'sale_line'`, `refId = line._id`), and `AuditLog`s in ONE `runAtomic` callback. `POST /stock/rebuild` leaves `sale_line` movements untouched.
   - Only `owner` and `accountant` can create/view parties, sales, receipts, and sale reports (`munshi` receives `403`; money-free dispatch slip deferred).
   - Default `"नकद ग्राहक / Cash customer"` party is seeded at kiln registration and via owner-only idempotent `POST /parties/seed-default` (never on read).
   - *Deferred*: purchase, order booking, vehicle P&L, agent commission, GST/e-way bill, invoice PDF/printing, kharaba-during-sale, and munshi dispatch slips.
9. **First-Day UX & Security Hardening (Step 7A)** *(Done)*
   - **Display Mode & PWA Caching**: `AuthContext` resets `bs_display_mode` to `'bilingual'` on logout/401 and honors `user.displayMode` on login. `vite.config.js` uses `registerType: 'prompt'`, `cleanupOutdatedCaches: true`, and `NetworkOnly` for `/api/*`. `PwaUpdateBanner` guards against reloading while `[data-unsaved="true"]` is active.
   - **PIN Management**: `POST /users/:id/reset-pin` (owner-only, rejects self/owner and users with memberships in other kilns via `409 USER_HAS_OTHER_KILN`, generates a non-trivial 4-digit PIN via `crypto.randomInt`, clears lockout, revokes refresh tokens, returns `Cache-Control: no-store`, and logs `AuditLog` without the PIN). `POST /auth/change-pin` lets any logged-in user change their own PIN.
   - **Empty Master Hints, Home Layout & Disambiguation**: `EmptyMasterHint` guides owners/accountants to `+ जोड़ें / Add` and munshis to ask the owner. `munshi` Home places entry action buttons above summary cards; `StatCard` uses softer borders with a `common.view` hint; non-ledger empty lists use `common.noEntries`; `LabourListPage` and `BulkBrickSheet` show `[village, jamadar]` under worker names.
10. **Login Page Redesign (`ui-redesign`)** *(Done)*
   - **Design Tokens & Fonts**: Tailwind tokens (`brick #A6451F`, `forest #14532D`, `cream #FBF7F1`, `ink #1F1B16`, `muted #6B6258`, `placeholder #8A8176`, `line #EDE5DA`, `accent #F4B860`, `danger #B42318`), radii (`14/18/24px`), card shadow, and self-hosted `@fontsource/noto-sans-devanagari` + `@fontsource/inter`.
   - **Logo & Responsive Login**: Reusable `<Logo variant="full | mark | reversed" />` reading from `shared/brand.json`; `>=1024px` two-panel layout and `<1024px` stacked layout with `+91` mobile prefix, Show/Hide PIN toggle, Remember-me (mobile only), Forgot-PIN help panel, pre-login language pill, `showTerms` / `allowPublicRegister` flags, and bilingual error mapping (`INVALID_CREDENTIALS`, `ACCOUNT_LOCKED` wait time, network error, `mustChangePin`).
5. **Parties, Sales & Purchases (`Party`, `Sale`, `Purchase`)**
6. **Accounts & Common Ledger (`Transaction`)**
7. **Reports & Owner Dashboard**

---

## 6. Common `Transaction` / Ledger Design
All money-impacting modules (Labour advances/payments/settlements, Production wages, Sales, Purchases, Expenses) post standardized ledger entries into `Transaction`:
- `kilnId`, `entryDate` (IST `YYYY-MM-DD`), `createdAt` (UTC)
- `accountType`: `'labour'` *(extensible to `'party' | 'cash' | 'bank'`)*
- `accountId`: ObjectId of the account (e.g. `labourId`)
- `debitPaise`, `creditPaise`: non-negative integers
- `refType`: `'advance' | 'wage_payment' | 'advance_return' | 'settlement'` *(extensible for production/sale/purchase)*
- `refId`: ObjectId of the originating document
- `narration`, `createdBy`, `isDeleted`
- **Sign Convention (Labour Ledger)**:
  - `balance = openingBalancePaise + sum(debitPaise) - sum(creditPaise)`
  - **Positive (`> 0`)**: labour owes us (e.g., `Advance`, `wage_payment` post **DEBIT**).
  - **Negative (`< 0`)**: we owe labour (e.g., `advance_return` and future production wages post **CREDIT**).
  - **Settlement (`POST /labour/:id/settle`)**: server computes `balancePaise` and posts the clearing `creditPaise` (if `> 0`) or `debitPaise` (if `< 0`) to bring balance to `0`.
  - **Immutability**: posted `Transaction` records are never mutated; editing an `Advance` or `LabourPayment` soft-deletes the old `Transaction` and creates a new one atomically with a single `AuditLog` entry.

---

## 7. Data Model Draft

| Collection | Key Fields | Notes |
|---|---|---|
| **Kiln** | `name`, `kilnType` (`BTK\|zigzag\|high_draft\|vertical_shaft\|hoffman\|other`), `location`, `ownerUserId`, `settings`, soft-delete | Tenant root |
| **User** | `name`, `mobile` (globally unique), `pinHash`, `passwordHash?`, `displayMode` (`bilingual\|hi\|en`), `failedLoginAttempts`, `lockoutLevel`, `lockedUntil`, `mustChangePin`, `refreshTokens[]`, soft-delete | Global identity |
| **Membership** | `userId`, `kilnId`, `role` (`owner\|munshi\|accountant`), `isActive`, soft-delete | Links User <-> Kiln |
| **Labour** | `kilnId`, `name`, `mobile?`, `roleType` (`pather\|bharayee\|jalayee\|nikashi\|other`), `ratePaise`, `unit`, soft-delete | Worker master |
| **Advance** | `kilnId`, `labourId`, `entryDate`, `amountPaise`, `type` (`given\|recovered`), `notes`, `createdBy`, soft-delete | पेशगी |
| **PatherEntry** | `kilnId`, `labourId`, `entryDate`, `rawBricksCount`, `ratePaise`, `totalPaise`, `createdBy`, soft-delete | पाथर |
| **KachiBharayee** | `kilnId`, `labourId?`, `entryDate`, `chamberNo`, `bricksLoaded`, `createdBy`, soft-delete | कच्ची भराई |
| **Jalayee** | `kilnId`, `entryDate`, `chamberNo`, `coalKg`, `woodKg`, `status`, `createdBy`, soft-delete | जलाई |
| **Nikashi** | `kilnId`, `entryDate`, `chamberNo`, `gradeCounts` (`avval`, `doyam`, `seyyam`, `chatka`), `createdBy`, soft-delete | निकासी |
| **Kharaba** | `kilnId`, `entryDate`, `stage`, `bricksWasted`, `reason`, `createdBy`, soft-delete | खराबा |
| **StockItem** | `kilnId`, `category` (`raw_brick\|fired_brick\|coal\|other`), `grade?`, `quantity`, `unit`, `updatedAt`, soft-delete | माल |
| **Party** | `kilnId`, `name`, `mobile?`, `type` (`customer\|supplier\|both`), `address?`, soft-delete | Buyer/Supplier |
| **Sale** | `kilnId`, `partyId`, `entryDate`, `items[]` (grade, qty, ratePaise), `totalPaise`, `paidPaise`, `duePaise`, `createdBy`, soft-delete | Brick sales |
| **Purchase** | `kilnId`, `partyId`, `entryDate`, `itemName`, `quantity`, `unit`, `totalPaise`, `paidPaise`, `duePaise`, `createdBy`, soft-delete | Coal/material purchase |
| **Transaction** | `kilnId`, `entryDate`, `sourceType`, `sourceId`, `direction`, `amountPaise`, `paymentMode`, `createdBy`, soft-delete | खाता / Common ledger |
| **AuditLog** | `kilnId?`, `actorId?`, `actorLabel?`, `action`, `entity`, `entityId`, `before`, `after`, `createdAt` | Append-only, redacted; supports tenant-agnostic CLI entries (`entity: 'Invite'`, `actorLabel: 'cli'`) |
| **Invite** | `codeHash` (SHA-256 hex, unique), `lockedMobile`, `expiresAt`, `maxUses`, `usedAt`, `usedByKilnId`, `note`, `createdBy` | Tenant-agnostic (no `kilnId`) single-use invite |
| **RateLimitBucket** | `key` (unique), `count`, `expiresAt` (TTL) | Shared DB-backed global rate-limit counters |

## Export & Backup Contracts
- **CSV Export (`GET /api/v1/exports/csv`)**: Owner & Accountant; cursor-streamed UTF-8 BOM CSV with formula-injection neutralization, `BigInt` paise-to-rupees formatting (`server/src/utils/money.js`), totals row, 366-day max range (`EXPORT_DATE_RANGE_EXCEEDED`), row cap (`EXPORT_ROW_LIMIT_EXCEEDED`), and rate limiting (`exportRateLimiter`). Datasets: `labour`, `pather`, `kachi`, `nikashi`, `kharaba`, `jalayee`, `mitti`, `sales`, `sales-register`, `transactions`, `stock-ledger`, `stock-summary`, `party-ledger`, `parties-outstanding`.
- **ZIP Backup (`GET /api/v1/backup/zip` & `scripts/backup-cli.mjs`)**: Owner-only (`BACKUP_RATE_LIMIT`: 3/hr per kiln backed by `AuditLog` count); streams all 24 kiln-scoped collections (including soft-deleted rows) as NDJSON into a ZIP with `manifest.json` (`schemaVersion`, `appVersion`, `kiln`, `createdAt`, `consistency: 'snapshot' | 'best-effort'`, `counts`, `sha256`). Strips all credentials, lockout state, and cross-kiln info from `Users`.
- **Backup Verification CLI (`node scripts/backup-cli.mjs verify <zip>`)**: Offline verification (no DB connection, no document data printed) that validates `manifest.json`, supported `schemaVersion`, presence of all listed files, SHA-256 digests, NDJSON line counts vs `manifest.counts`, and scans every file for credential fields (`pinHash`, `passwordHash`, `refreshTokens`, `mustChangePin`).
- **Step 7D — Restore from Backup (Deferred)**:
  - **Target safety**: Restore MUST only target an **empty database** or a **brand-new kiln** (with remapped `kilnId` / `_id`s if needed); **never** overwrite, merge into, or mutate live production kiln data.
  - **Mandatory pre-flight (`verify` + `--dry-run`)**: Run `verify` first (manifest, `schemaVersion`, SHA-256, counts, credential scan) and require an explicit `--dry-run` pass that reports planned inserts, target kiln/DB emptiness check, and any schema/reference warnings before applying writes.
  - **Idempotency & credentials**: Restore must be idempotent (e.g., deterministic `_id` / `restoreRunId` tracking inside a transaction or clean rollback on failure so re-running does not duplicate records). Because backups strip `pinHash` / `passwordHash` / `refreshTokens`, restored users must be provisioned with a temporary secure random PIN and `mustChangePin: true` rather than restoring credentials.

## Production Readiness (Step 7C & Vercel Split-Subdomain Prep)
- **Session & CSRF**: `bs_refresh_token` and `bs_csrf_token` are `httpOnly`, `Secure` (prod), `SameSite=Lax` cookies scoped to `/api/v1/auth` (with `COOKIE_DOMAIN` unset by default for host-only isolation on `api.<domain>`). `accessToken` and `csrfToken` are kept in memory only on the client (and `csrfToken` is returned in JSON by `/register`, `/login`, `/refresh`, and `GET /auth/csrf` for fresh page reloads). `POST /auth/refresh` and `POST /auth/logout` enforce `Origin`/`Referer` allowlist + rotated family-bound `X-CSRF-Token`. Logout clears both cookies (and any legacy JS-readable `bs_csrf_token` at `/`). Startup silent refresh distinguishes `401` (redirect to login) from network errors (bilingual retry screen).
- **Vercel + API Subdomain Split**: `client/scripts/generate-vercel-config.mjs` generates `client/vercel.json` from `client/vercel.template.json` at build time (failing production builds if `VITE_API_URL`/`API_ORIGIN` is not `https://`), setting SPA rewrites, asset/SW cache headers, and CSP/security headers. API CORS exposes `Content-Disposition` (`Access-Control-Expose-Headers`) for cross-origin CSV/ZIP filenames. HSTS starts with `max-age=300` (no `preload`, no `includeSubDomains` until verified).
- **Pilot Registration Control & Invite Mode (`REGISTRATION_MODE`)**:
  - `REGISTRATION_MODE` (`open` | `closed` | `invite`, default `closed` outside `test`) is Zod-validated in `server/src/config/env.js`.
  - **`closed`**: `POST /api/v1/auth/register` returns `403 REGISTRATION_CLOSED` and creates nothing.
  - **`invite`**: `POST /api/v1/auth/register` requires `inviteCode`, hashes it with SHA-256 (`hashInviteCode`), compares hashes with `crypto.timingSafeEqual` (equal-length buffer check), verifies `usedAt === null`, `maxUses >= 1`, `expiresAt > now`, and `lockedMobile` (if set), and atomically consumes the invite (`usedAt`, `usedByKilnId`) inside the same `runAtomic` / `session.withTransaction` callback as `Kiln`, `User`, `Membership`, default seeds, and `AuditLog` (`requireTransaction: true` ensures it never falls back outside a transaction). All invalid, expired, used, or mobile-mismatched cases return the identical `403 INVALID_INVITE` response. Protected by per-IP `inviteRateLimiter` (`RATE_LIMIT_INVITE_IP_MAX`, default `5`) and shared DB-backed `inviteGlobalRateLimiter` (`RATE_LIMIT_INVITE_GLOBAL_MAX`, default `30` via `RateLimitBucket`).
  - **Public Config & Client Fail-Closed Behavior**: `GET /api/v1/config/public` returns `{ success: true, data: { registrationMode } }` (`Cache-Control: no-store`, only `registrationMode` inside `data`). `AuthContext` initializes `registrationMode` to `'closed'` and `configLoading` to `true` (falling back to `'closed'` on error or malformed responses); `LoginPage` and `/register` (`RegisterRoute`) allow registration only in `'open'` or `'invite'` mode (blocking `/register` while `configLoading` is `true`); `RegisterKilnPage` renders and submits `inviteCode` only in `'invite'` mode.
  - **PIN & CLI Provisioning**: Self-registration in `open` and `invite` modes keeps `mustChangePin: false` (owner chooses their own non-trivial PIN). `scripts/create-kiln.mjs` provisions kilns in `closed` mode with `mustChangePin: true`, `AuditLog` (`actorLabel: 'cli'`), DB name only, and `--confirm` + masked/stdin PIN in production. `scripts/create-invite.mjs` creates single-use 16-char invites (default 7-day expiry, optional `--mobile`, `--days`, `--note`, `--confirm` in prod), prints the code once, stores only `codeHash`, and writes a redacted `AuditLog` (`entity: 'Invite'`, `actorLabel: 'cli'`).
- **Anti-Enumeration**: `POST /auth/login` returns identical `401 INVALID_CREDENTIALS` responses for unknown mobile, wrong PIN, and locked accounts, and runs a dummy `bcrypt` compare (`DUMMY_PIN_HASH` at cost 10) for unknown and locked accounts. *Remaining trade-off*: a minor ~1–5ms MongoDB lookup/save timing difference can still exist between missing and existing accounts; per-IP `authRateLimiter` mitigates statistical timing attacks.
- **Transport, Health & Logging**: Zod-validated startup env (`server/src/config/env.js`), `trust proxy`, HTTPS enforcement in prod, strict `CLIENT_ORIGIN` CORS, Helmet PWA CSP (`script-src 'self'`, `font-src 'self' data:`, no `unsafe-eval`), rate-limited `/healthz` & `/readyz`, redacted JSON request logging with `X-Request-Id`, generic prod 500s, graceful `SIGTERM`/`SIGINT` shutdown, optional `SERVE_CLIENT=true` static serving, `Dockerfile`, `docker-compose.yml`, `.github/workflows/ci.yml` (full-history Gitleaks + tests + build), and `DEPLOY.md`.
