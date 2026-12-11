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
- **UI Redesign (`ui-redesign` branch, separate from `master`)**:
  - Phase 1 (already merged to `master` via PR #1): `LoginPage`, `RegisterKilnPage`, `AppShell`, `HomePage` dashboard.
  - Phase 2 (on `ui-redesign`): `WorkHubPage`, `MittiEntryPage`, `PatherBulkEntryPage`, `KachiBulkEntryPage`, `JalayeeEntryPage`, `NikashiBulkEntryPage`, `KharabaEntryPage`, `LabourListPage` (+ Give Advance modal), `PatherReportsPage`, `KachiMittiReportsPage`, `NikashiKharabaReportsPage`, `JalayeeReportsPage`, and `StockSummaryPage`.

## What Is Next
- Review and merge `ui-redesign` into `master` (dry-run merge from `master` currently shows 0 conflicts).
- Continue any remaining secondary UI screens (e.g., Party/Sales pages, Settings, or Master Setup pages) if desired.

## Open Questions
- When to merge `ui-redesign` into `master` and delete/archive `fix-7a-pin-gaps` if no longer needed.

## Known Gaps
- `POST /users` and `POST /auth/register` now reject trivial PINs (`PIN_TOO_WEAK`), so any external/manual test scripts using `1234` or `1111` must use non-trivial 4-digit PINs.
- Client production bundle has a Vite chunk-size warning (`> 500 kB` minified) — code-splitting via dynamic imports is deferred.
