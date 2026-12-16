# Bhatta Saathi — Project State

## Goal
Enterprise brick-kiln management SaaS (`भट्ठा साथी` / Bhatta Saathi) covering production entries (Mitti, Pather, Kacchi Bharai, Jalai, Nikashi, Kharaba), worker & party ledgers, stock movements, sales, and role-based operations for kiln owners, munshis, and accountants.

## Stack & Setup
- **Backend**: Node.js, Express, MongoDB + Mongoose (atomic transactions via `runAtomic`), Zod validation, JWT access + refresh tokens, Jest + Supertest + `mongodb-memory-server`.
- **Frontend**: React 18, Vite, React Router v6, Tailwind CSS, `i18next` (`bilingual`, `hi`, `en`), Lucide icons, Vitest + React Testing Library, `vite-plugin-pwa`.
- **Local Commands**:
  - Backend tests: `npm --prefix server test`
  - Frontend tests: `npm --prefix client test`
  - Frontend build: `npm --prefix client run build`
  - Dev servers: `npm run dev:server` (port 5000), `npm run dev:client` (port 5173)

## Hard Rules
- Never commit real `.env` files, keys, certificates, or logs (`.gitignore` keeps only `.env.example` tracked).
- Preserve all backend APIs, calculations, schemas, tenant isolation (`scopeToKiln`), and role permissions (`owner`, `munshi`, `accountant`).
- Never log or audit raw PINs; set `Cache-Control: no-store` on PIN reset/change responses; do not cache or idempotency-replay PIN endpoints.
- Never force-push or rewrite history on shared branches.

## What Is Built by Step
- **Core Backend & Phase 1–6**: Multi-kiln auth, RBAC, labour & advance ledger, Pather/Kachi/Mitti/Jalayee/Nikashi/Kharaba entries & reports, Stock summary/ledger/adjustments/rebuild, Party & Sales ledger.
- **Step 7A + PIN Security Hardening (`master`)**:
  - Owner-only staff PIN reset (`POST /users/:id/reset-pin`) with cross-kiln 404, self/owner 403, multi-kiln `409 USER_HAS_OTHER_KILN`, lockout clearing, refresh token revocation, `Cache-Control: no-store`, and `mustChangePin: true`.
  - Newly created staff (`POST /users`) receive `mustChangePin: true`.
  - Fresh DB-backed `mustChangePin` check in `authenticate` middleware blocking all routes (`403 MUST_CHANGE_PIN`) except `change-pin`, `me`, `logout`, and `refresh`, paired with `/change-pin` (`ChangePinPage`) on the client.
  - Shared `isTrivialPin` + `generateSecurePin` enforced on `register`, `POST /users`, and `change-pin` (`PIN_TOO_WEAK`, `PIN_SAME_AS_OLD`), plus failed `change-pin` lockout counting.
  - `bs_display_mode` cleared on logout so new sessions default to `bilingual`.
- **UI Redesign (`ui-redesign` merged to `master`)**:
  - `LoginPage`, `RegisterKilnPage`, `AppShell`, `HomePage` dashboard, `WorkHubPage`, `MittiEntryPage`, `PatherBulkEntryPage`, `KachiBulkEntryPage`, `JalayeeEntryPage`, `NikashiBulkEntryPage`, `KharabaEntryPage`, `LabourListPage` (+ Give Advance modal), `PatherReportsPage`, `KachiMittiReportsPage`, `NikashiKharabaReportsPage`, `JalayeeReportsPage`, and `StockSummaryPage`.
- **Step 7B — Hardened Export & Streaming ZIP Backup (`master`)**:
  - Backend Exports: `GET /api/v1/exports/csv` (`owner`/`accountant`, behind `mustChangePin` guard) supporting 14 datasets (`labour`, `pather`, `kachi`, `nikashi`, `kharaba`, `jalayee`, `mitti`, `sales`, `sales-register`, `transactions`, `stock-ledger`, `stock-summary`, `party-ledger`, `parties-outstanding`), `BigInt` paise-to-rupees formatting (`server/src/utils/money.js`), totals rows, 366-day & row-count caps with bilingual errors, cursor streaming with abort cleanup, and `exportRateLimiter`.
  - Backend Backup: `streamKilnBackupZip` (`server/src/services/backup.service.js`) + `GET /api/v1/backup/zip` (`owner`-only, DB-backed 3/hr rate limit via `AuditLog`, `Cache-Control: no-store`, cursor abort handling) producing a single ZIP with `manifest.json` (`schemaVersion`, `appVersion`, `kiln`, `createdAt`, `consistency: 'snapshot' | 'best-effort'`, `counts`, `sha256`) and 24 NDJSON collection files (including soft-deleted rows, stripping all user credentials/lockout/other-kiln data).
  - CLI: `scripts/backup-cli.mjs` (`--kilnId` required, refuses output inside git repo, restrictive file permissions, prints SHA-256 & counts, never prints DB URI/secrets; `backups/` & `*.zip` ignored in `.gitignore`), plus offline `node scripts/backup-cli.mjs verify <zip>` (validates `manifest.json`, `schemaVersion`, file presence, SHA-256, line counts, and scans for credential fields without connecting to DB or printing data).
  - Frontend: `ExportPage` (`/exports`) with all 14 datasets & bilingual cap errors, `BackupPage` (`/settings/backup`) with ZIP download, last backup timestamp, and `best-effort` note, plus `HomePage` 7-day backup reminder card for owners.
- **Step 7C — Production Readiness & Vercel Split-Subdomain Prep (`master`)**:
  - Auth & Cookies: `httpOnly` `bs_refresh_token` + `httpOnly` `bs_csrf_token` cookies scoped to `/api/v1/auth` (`COOKIE_DOMAIN` unset for host-only isolation on `api.<domain>`); `csrfToken` returned in JSON (`/register`, `/login`, `/refresh`, `GET /auth/csrf`) and rotated/bound to `familyId`; in-memory `accessToken` + `csrfToken` only (legacy cookies/storage ignored & cleared on logout); startup silent refresh distinguishing `401` vs network error (`ProtectedRoute` retry screen); anti-enumeration `/login` with dummy bcrypt on missing/locked accounts.
  - Config, Transport & Ops: Zod env validation (`server/src/config/env.js`), `trust proxy`, HTTPS enforcement, strict `CLIENT_ORIGIN` CORS (`Access-Control-Expose-Headers: Content-Disposition`), Helmet PWA CSP + short initial HSTS (`max-age=300`), rate-limited `/healthz` & `/readyz`, redacted structured JSON logging (`X-Request-Id`), generic prod 500s, graceful `SIGTERM`/`SIGINT` shutdown, `SERVE_CLIENT=true` static serving.
  - Vercel, Infra & CI: `client/vercel.template.json` + build-time `client/scripts/generate-vercel-config.mjs` (fails prod build on non-HTTPS API URL), Node 20 pinned (`.nvmrc`, `engines`), multi-stage non-root `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `.github/workflows/ci.yml` (tests, build, `npm audit`, full-history `gitleaks`), and Vercel + Container Host `DEPLOY.md`.
- **Pilot Registration Control (`master`)**:
  - `REGISTRATION_MODE` (`open` | `closed` | `invite`, default `closed`; `setup.js` sets `open` for tests), `POST /auth/register` returns `403 REGISTRATION_CLOSED` in `closed` mode, and `scripts/create-kiln.mjs` provisions pilot kilns via shared `kilnProvisioning.service.js` with `mustChangePin: true`, `AuditLog` (`actorLabel: 'cli'`), `--confirm` + masked/stdin PIN in production.
- **Invite-Mode Registration (`REGISTRATION_MODE=invite`, Milestones 1–4 on `master`)**:
  - **Milestone 1 (`74022ab`)**: Tenant-agnostic `Invite` model (`codeHash` SHA-256, `lockedMobile`, `expiresAt`, `maxUses`, `usedAt`, `usedByKilnId`, `note`, `createdBy`; no `kilnId`), `AuditLog` CLI support (`entity: 'Invite'`, `actorLabel: 'cli'`, `inviteCode`/`codeHash` redaction), and `scripts/create-invite.mjs` (16-char code via `crypto.randomInt`, printed once, `--mobile`, `--days`, `--note`, `--confirm` in prod, DB name only).
  - **Milestone 2 (`69f63ad`)**: `POST /api/v1/auth/register` `invite` mode (`crypto.timingSafeEqual`, generic `403 INVALID_INVITE`, `mustChangePin: false`), atomic invite consumption inside `kilnProvisioning.service.js` `session.withTransaction` (`requireTransaction: true`), per-IP `inviteRateLimiter` + shared DB-backed `RateLimitBucket` (`inviteGlobalRateLimiter`), and `requestLogger` redaction (`invitecode`, `codehash`).
  - **Milestone 3 (`406924c`)**: `GET /api/v1/config/public` returning `{ success: true, data: { registrationMode } }`, `AuthContext` (`registrationMode` defaulting to `'closed'` + `configLoading`), `LoginPage` link visibility (`open` | `invite`), `App.jsx` `RegisterRoute` guard, `RegisterKilnPage` conditional `inviteCode` input & payload, and bilingual `hi.json`/`en.json` keys.
  - **Milestone 4**: Updated `DEPLOY.md`, `FEATURES.md`, `SPEC.md`, and `PROJECT_STATE.md`, verified full backend/frontend test suites + production build, and tagged `backup-invite-20261216`.

## What Is Next
- Deploy manually using `DEPLOY.md` (host account, domain/DNS, Atlas hardening, secrets), or build **Step 7D** safe restore-from-backup workflow (`SPEC.md`).

## Open Questions
- Whether to delete/archive merged branches (`ui-redesign`, `fix-7a-pin-gaps`) on local/origin.

## Known Gaps
- `POST /users` and `POST /auth/register` now reject trivial PINs (`PIN_TOO_WEAK`), so any external/manual test scripts using `1234` or `1111` must use non-trivial 4-digit PINs.
- Client production bundle has a Vite chunk-size warning (`> 500 kB` minified) — code-splitting via dynamic imports is deferred.
