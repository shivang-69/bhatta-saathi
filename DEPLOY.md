# Bhatta Saathi — Production Deployment Guide (तैनाती मार्गदर्शिका)

This guide is written step by step for deploying **Bhatta Saathi** safely to any standard static + container host (or a single container host serving both API and frontend).

---

## 1. काम जो आपको खुद करने होंगे / Manual Steps You Must Do Yourself

The codebase is deploy-ready, but these account and secret steps can only be done by you:
1. Create your hosting account(s) (e.g., a container host for the Node.js API, and optionally a static host for `client/dist`).
2. Buy/configure your domain name and DNS records.
3. Configure MongoDB Atlas (cluster, database user, IP allowlist, alerts/backups).
4. Generate and paste the production secrets into your hosting provider's **Environment Variables** dashboard (never commit them to git or share them in chat).

---

## 2. डोमेन और एक-साइट आर्किटेक्चर / Recommended Architecture: ONE Site

**Recommended setup (Use ONE site):**
Deploy the frontend and API on **one site** so the browser treats the `httpOnly` refresh cookie as **same-site** and `COOKIE_SAMESITE=lax` works reliably on all mobile browsers (including iOS Safari):

- **Option A — Subdomains of the same domain (Static host + Container host)**:
  - Frontend: `https://app.yourdomain.com` (`VITE_API_URL=https://api.yourdomain.com/api/v1`)
  - API: `https://api.yourdomain.com`
  - Server env: `CLIENT_ORIGIN=https://app.yourdomain.com`, `COOKIE_DOMAIN=.yourdomain.com`, `COOKIE_SAMESITE=lax`
- **Option B — Single origin behind one host/proxy (`SERVE_CLIENT=true`)**:
  - Frontend + API both on `https://app.yourdomain.com` (`VITE_API_URL=/api/v1`)
  - Server env: `CLIENT_ORIGIN=https://app.yourdomain.com`, `SERVE_CLIENT=true`, `COOKIE_SAMESITE=lax` (leave `COOKIE_DOMAIN` blank)

> **Avoid two unrelated domains (Cross-Site):**
> Hosting the frontend on `something.hostA.com` and the API on `something.hostB.com` is **not recommended**. Browsers treat those as cross-site, which requires `COOKIE_SAMESITE=none`, mandatory HTTPS, and is increasingly blocked by Safari ITP and mobile privacy settings.

---

## 3. मज़बूत सीक्रेट और एनवायरनमेंट वेरिएबल्स / Secrets & Environment Variables

Generate **three separate** 64-character random secrets (run locally, never commit):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Run that 3 times to get distinct values for:
- `JWT_ACCESS_SECRET`
- `JWT_REFRESH_SECRET`
- `PIN_PEPPER`

Set these in your container host's Environment Variables panel (see [server/.env.example](./server/.env.example)):

| Variable | Production Value |
|---|---|
| `NODE_ENV` | `production` |
| `PORT` | `5000` (or your host's assigned port) |
| `MONGODB_URI` | Your Atlas SRV connection string |
| `JWT_ACCESS_SECRET` | Generated 64-char hex (unique) |
| `JWT_REFRESH_SECRET` | Generated 64-char hex (unique, distinct from access) |
| `PIN_PEPPER` | Generated 64-char hex (unique) |
| `CLIENT_ORIGIN` | `https://app.yourdomain.com` (never `*`) |
| `COOKIE_SAMESITE` | `lax` (recommended same-site) |
| `COOKIE_DOMAIN` | `.yourdomain.com` (for Option A) or blank (for Option B) |
| `TRUST_PROXY` | `1` (required behind HTTPS reverse proxy) |
| `SERVE_CLIENT` | `false` (Option A) or `true` (Option B) |
| `LOG_LEVEL` | `info` |

---

## 4. डेटाबेस सुरक्षा (MongoDB Atlas) / Atlas Hardening

1. **Minimum-role Database User**:
   - In Atlas -> *Database Access*, create a dedicated user (e.g., `bhatta_app`) with **Built-in Role: `readWrite` on only your application database** (never `atlasAdmin` or `readWriteAnyDatabase`).
   - Use a long, unique, randomly generated password.
2. **Network Access (IP Allowlist Trade-off)**:
   - If your container host provides **static outbound/egress IPs**, add only those IPs to Atlas -> *Network Access*.
   - **Plain trade-off**: Many modern container hosts use **changing (dynamic) egress IPs**. If your host does not offer static egress IPs, you may have to allow `0.0.0.0/0` in Atlas. In that case, your **strong unique database password**, **TLS encryption (enabled by default in Atlas)**, and **minimum-role database user** are your primary protection.
3. **Backups & Alerts**:
   - Enable Atlas Continuous/Cloud Backups if on a paid tier. If backups are OFF (e.g., M0 free tier), take regular local ZIP backups via `scripts/backup-cli.mjs`.
   - Enable Atlas alerts for high connections, disk usage >80%, and replication lag.

---

## 5. हर डिप्लॉय से पहले बैकअप और जाँच / Pre-Deploy Backup & Verify

Before every production deploy or database change, take a local backup **outside** the git repository and verify it offline:

```bash
node scripts/backup-cli.mjs --kilnId <YOUR_KILN_ID> --out ~/bhatta-backups
node scripts/backup-cli.mjs verify ~/bhatta-backups/bhatta-saathi-backup-<YOUR_KILN_ID>-<TIMESTAMP>.zip
```

Confirm the output says `PASS: Backup ZIP verified.` before deploying.

---

## 6. डोमेन, HTTPS, कुकी और CORS की जाँच / Verify HTTPS, Cookies & CORS

1. **Health & Readiness**:
   - `curl -i https://api.yourdomain.com/healthz` -> `200 OK` with `{"status":"ok"}`.
   - `curl -i https://api.yourdomain.com/readyz` -> `200 OK` with `{"status":"ok"}`.
2. **HTTPS Redirect**:
   - Visiting `http://api.yourdomain.com/healthz` (or any API path) over plain HTTP should be redirected/blocked by your proxy or `HTTPS_REQUIRED`.
3. **Cookies & CORS Check**:
   - Open `https://app.yourdomain.com` in Chrome DevTools -> **Network** -> log in.
   - Inspect `POST /api/v1/auth/login` response headers:
     - `Set-Cookie: bs_refresh_token=...; Path=/api/v1/auth; HttpOnly; Secure; SameSite=Lax`
     - `Set-Cookie: bs_csrf_token=...; Path=/; Secure; SameSite=Lax`
   - Check DevTools -> **Application** -> **Local Storage** and **Session Storage**: confirm **no** `accessToken` or `refreshToken` is stored there.
   - Reload the page (`F5`): confirm `POST /api/v1/auth/refresh` succeeds (`200`) and keeps you logged in.

---

## 7. पोस्ट-डिप्लॉय स्मोक चेकलिस्ट / Post-Deploy Smoke Checklist

- [ ] `GET /healthz` returns `200 {"status":"ok"}`
- [ ] `GET /readyz` returns `200 {"status":"ok"}`
- [ ] Login page loads cleanly with Hindi + English fonts and zero CSP errors in DevTools Console
- [ ] Owner login sets `httpOnly` `bs_refresh_token` and `bs_csrf_token`, and page reload silently refreshes the session
- [ ] Create one test Pather or Mitti entry and verify it appears in reports
- [ ] Owner can download a CSV export (`/exports`) and a full ZIP backup (`/settings/backup`)
- [ ] Logout clears session cookies and blocks `/auth/refresh` (`401`)

---

## 8. रोलबैक योजना / Rollback Plan

If a deploy causes errors:
1. **Application Rollback**: In your container/static host dashboard, immediately redeploy/promote the **previous working image or build**.
2. **Database Safety**: Do **not** restore a backup over a live production database with newer entries. Follow **Step 7D** in `SPEC.md`: verify the backup first (`backup-cli.mjs verify`), and restore only into an empty database or a brand-new kiln.
