# Bhatta Saathi (भट्टा साथी) — Features

> Paste or maintain the detailed feature backlog and acceptance criteria in this file.
> Referenced by [SPEC.md](./SPEC.md).

<!-- Paste your feature specifications below -->
# Bhatta Saathi — Feature Checklist (parity with eBrickkiln + our extras)
All UI is bilingual (Hindi main + English sub). Mark [x] when done.

## Phase 1 — Foundation
- [x] Kiln registration, multi-kiln support (one owner, many kilns); pilot `REGISTRATION_MODE=closed|open|invite` (defaults to `closed`), `/api/v1/config/public` (`{ registrationMode }`), `scripts/create-kiln.mjs` CLI (`mustChangePin: true`), and invite-based registration (`scripts/create-invite.mjs` single-use 16-char codes stored as SHA-256 `codeHash`, optional mobile lock, expiry, atomic consumption in provisioning transaction, per-IP + DB-backed global rate limits, generic `403 INVALID_INVITE` response, and owner-selected PIN with `mustChangePin: false`)
- [x] Roles: owner / munshi / accountant, mobile + PIN login
- [x] Settings: kiln type (BTK, zigzag, high draft, vertical shaft, Hoffman, other), advance limit (`advanceLimitPaise`) *(financial year & products deferred)*
- [x] Audit log, soft delete, CSV export (`owner`/`accountant`), and JSON kiln backup (`owner`-only) *(restore UI deferred)*
- [x] Display modes: Hindi+English / Hindi / English *(persisted per user; cleared on logout)*
- [x] Staff PIN reset (owner-only, single-kiln check, one-time display, sets `mustChangePin`) & self-service PIN change (blocks `MUST_CHANGE_PIN` routes until changed, rejects `PIN_SAME_AS_OLD` and trivial `PIN_TOO_WEAK` patterns); PWA update banner with unsaved-form guard
- [x] Login page redesign (`ui-redesign`): two-panel desktop / stacked mobile layout, self-hosted Noto Sans Devanagari & Inter fonts, `<Logo />` brand mark, Remember-me mobile-only storage, Forgot-PIN help, and bilingual lockout/error mapping

## Phase 2 — Labour (मज़दूर)
- [x] Labour master (pathera, jamadar/mate, kachi bharayee, jalayee, nikashi, other) with agent/contractor link
- [x] Advance (पेशगी), wage payment, advance return, settlement (hisaab), ledger per labour *(wages from production in Phase 3; partial settlement/write-off deferred)*
- [ ] Salaried staff list with attendance and salary *(deferred)*
- [x] Defaulter flag (private to kiln) *(universal cross-kiln search deferred)*
- [ ] Bulk payment utility *(deferred)*

## Phase 3 — Production (उत्पादन)
- [x] Mitti / Sand record (location-wise, quantity in milli-units + unit, optional cost) *(supplier ledger deferred)*
- [x] Pather / Daily: bricks made per pathera, per agent/jamadar, per date, per pather location *(pather balance / bricks given vs taken to kiln deferred)*
- [x] Kachi Bharayee: kiln loading, per labour, per gher, daily & by-labour reports *(kachi stock by shed/location deferred)*
- [x] Jalayee / Phukayee: daily firing lines, fuel types & quantity per gher/stage, fuel-per-1000 report *(fuel stock/ledger, excess-burn alert, and per-round jalayee wages deferred)*
- [x] Nikashi: unloading per labour, item/grade-wise, stack (chakka) wise, percentage per day/gher/season *(stock postings from nikashi deferred)*
- [x] Kharaba / Wastage: record incl. rain damage
- [x] Labour pay auto-calculated from production entries *(done for Pather, Kachi Bharayee & Nikashi `per_thousand`; Jalayee in later step)*

## Phase 4 — Stock & parties
- [x] Stock: kacha and pakka separate, grade/item-wise, stack (chakka)-wise, stock ledger, opening/adjustments, and rebuild *(location-wise kacha stock, sale reducing pakka stock, pather balance, and rupee valuation deferred)*
- [ ] Raw material stock (coal, sand, etc.) with requirement/low-stock estimate
- [x] Party master (customers, suppliers, agents) with ledger *(Cash customer seeded at registration; cross-kiln search deferred)*
- [x] Debtors / creditors list *(outstanding parties & party summary)*

## Phase 5 — Sale, purchase, accounts
- [x] Sale and invoicing *(per-1000 brick rate, vehicleNo, discount, receivedNow, pakka stock deduction; order booking, trolley/truck pricing, GST/e-way bill, and invoice PDF/printing deferred)*
- [ ] Purchase entry, credit voucher
- [x] Receipts/payments *(party receipts & refunds linked to party ledger; cash/bank book & general vouchers deferred)*
- [ ] Financial accounting: ledgers, trial balance, P&L, balance sheet (basic)
- [ ] GST reporting and e-way bill support
- [ ] Financial year closing

## Phase 6 — Reports & owner view
- [ ] MIS reports: daily, pather-wise, labour-wise, party-wise, item-wise, season-wise
- [ ] Owner dashboard "आज का हिसाब" (made / sold / dues / advances)
- [ ] Loss/profit area analysis, wastage %, fuel per round

## Phase 7 — Mobile, comms, extras
- [ ] PWA with FULL data entry on mobile (not view-only), offline-first sync
- [ ] Multi-kiln switch in one app
- [ ] Bulk SMS broadcast, telephone diary
- [ ] Online sale order feature
- [ ] Daily WhatsApp report to owner
- [ ] Voice entry (Hindi) with confirm screen, read-aloud button
- [ ] Alerts: advance limit crossed, low stock, high wastage
- [x] Data export & kiln backup *(14 CSV datasets with UTF-8 BOM, formula-injection escaping, BigInt paise-to-rupees totals, 366-day/row caps; streaming ZIP backup with manifest.json, SHA-256 checksums, snapshot/best-effort consistency, DB rate limit 3/hr, CLI `scripts/backup-cli.mjs` + offline `verify`, and 7-day owner reminder; XLSX deferred)*
- [x] Production readiness *(Step 7C + Vercel Split-Subdomain Prep: family-bound in-memory CSRF token + httpOnly refresh/CSRF cookies, CORS Expose-Headers `Content-Disposition`, `client/vercel.template.json` + build-time `generate-vercel-config.mjs` HTTPS guard, Zod env validation, trust proxy + HTTPS/CSP/short-HSTS/CORS, `/healthz` & `/readyz`, redacted JSON logging, graceful shutdown, anti-enumeration login, `SERVE_CLIENT=true`, Dockerfile/docker-compose, CI with Gitleaks, `DEPLOY.md`)*
- [ ] Preformatted printable documents / PDF reports
- [ ] Optional data-entry assistance for kilns (later, as a service)