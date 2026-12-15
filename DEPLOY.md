# Bhatta Saathi — Production Deployment Guide (तैनाती मार्गदर्शिका)

This guide covers deploying **Bhatta Saathi** with:
- **Frontend (React PWA)** on **Vercel** at `https://app.<domain>`
- **Backend API (Node.js)** on a **container host** at `https://api.<domain>`

Both share the same registrable `<domain>`, so cookies remain **same-site** (`SameSite=Lax`).

---

## 1. काम जो आपको खुद करने होंगे / Manual Steps You Must Do Yourself

1. **Buy a domain** (e.g., `bhattasaathi.in`) and manage its DNS records.
2. **Create your Vercel account** and connect the GitHub repo.
   - **Important Licensing Note**: **Vercel's Hobby plan is for non-commercial use only.** For commercial SaaS use, you must use a **Vercel Pro plan** (or another commercial static host).
3. **Create your Container Host account** (e.g., Render, Fly.io, Railway, DigitalOcean App Platform) for the API.
4. **Configure MongoDB Atlas** (cluster, database user, IP allowlist, backups, alerts).
5. **Generate and paste production secrets** into your container host's Environment Variables dashboard (never commit them to git or paste them in chat).

---

## 2. डोमेन और DNS रिकॉर्ड्स / Domain & DNS Records

In your DNS provider, create two records for your domain `<domain>`:

| Host / Name | Type | Target | Purpose |
|---|---|---|---|
| `app` (`app.<domain>`) | `CNAME` (or `A` per Vercel) | `cname.vercel-dns.com` | React PWA on Vercel |
| `api` (`api.<domain>`) | `CNAME` (or `A` per host) | `<your-container-host-domain>` | Node.js API |

> **Why ONE registrable domain (`app.<domain>` + `api.<domain>`)?**
> Browsers treat `app.<domain>` and `api.<domain>` as **same-site**, so `COOKIE_SAMESITE=lax` works reliably on all mobile browsers (including iOS Safari). Hosting on two unrelated domains (e.g., `*.vercel.app` + `*.onrender.com`) is **not recommended** because it is cross-site and requires `SameSite=None`, which is frequently blocked by third-party cookie restrictions.

---

## 3. Vercel फ्रंटएंड सेटअप / Vercel Project Setup (`client`)

1. Import the GitHub repository in Vercel and configure:
   - **Root Directory**: `client`
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build` *(runs `node scripts/generate-vercel-config.mjs && vite build`, generating `client/vercel.json` with CSP `connect-src 'self' https://api.<domain>` and failing if `VITE_API_URL` is not `https://`)*
   - **Output Directory**: `dist`
2. Add Environment Variable in Vercel (Preview & Production):
   - `VITE_API_URL` = `https://api.<domain>/api/v1`
3. **Commit `client/vercel.json` once your real `https://api.<domain>` is known** *(Vercel reads `vercel.json` **before** running the build command, so headers/rewrites must be in the committed `client/vercel.json`)*:
   ```bash
   API_ORIGIN=https://api.<domain> npm --prefix client run generate:vercel
   ```
   Then remove `client/vercel.json` from `.gitignore` and commit `client/vercel.json` (it contains no secrets; CI will verify it stays in sync with `client/vercel.template.json`).
4. Attach Custom Domain `app.<domain>` in Vercel -> *Settings -> Domains* and wait for SSL.

---

## 4. API कंटेनर होस्ट सेटअप / Container Host Setup (`server`)

Generate **three separate** 64-character random secrets locally (never commit):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Configure your container host:
- **Dockerfile**: Root `Dockerfile` (or `npm --prefix server start` with Node 20)
- **Health Check Path**: `/healthz`
- **Custom Domain**: `api.<domain>` with HTTPS enabled
- **Environment Variables**:

| Variable | Production Value | Notes |
|---|---|---|
| `NODE_ENV` | `production` | Required |
| `PORT` | `5000` | Or host-assigned port |
| `MONGODB_URI` | Atlas SRV URI | Never commit |
| `JWT_ACCESS_SECRET` | 64-char hex | Unique |
| `JWT_REFRESH_SECRET` | 64-char hex | Unique, distinct from access |
| `PIN_PEPPER` | 64-char hex | Unique |
| `SERVE_CLIENT` | `false` | API-only (client is on Vercel) |
| `CLIENT_ORIGIN` | `https://app.<domain>` | Exact origin, never `*` |
| `COOKIE_SAMESITE` | `lax` | Same-site across subdomains |
| `COOKIE_DOMAIN` | *(leave unset/blank)* | **Leave unset** so cookies stay host-only on `api.<domain>` and are not exposed to other subdomains on `<domain>`. |
| `TRUST_PROXY` | `1` (or host hop count) | Number of reverse-proxy hops in front of Node (e.g., `1` on Render/Railway/Fly; `2` if behind Cloudflare + host LB) so rate limits & HTTPS checks see the real client IP. |
| `LOG_LEVEL` | `info` | Redacted JSON logs |
| `REGISTRATION_MODE` | `closed` | Keep `closed` for the pilot (default if unset) |

> **HSTS Note**: The server and `vercel.json` start with a short `Strict-Transport-Security: max-age=300` (5 minutes, no `preload`, no `includeSubDomains`). Once you have verified HTTPS works cleanly for both `app.<domain>` and `api.<domain>`, you may raise `maxAge` (e.g. `31536000`). Only enable `includeSubDomains` if **every** subdomain under `<domain>` serves valid HTTPS.

---

## 5. डेटाबेस सुरक्षा (MongoDB Atlas) / Atlas Hardening

1. **Minimum-role DB User**: Create a dedicated user (e.g., `bhatta_app`) with `readWrite` on **only** your application database (never `atlasAdmin`). Use a strong unique password.
2. **Network Access (IP Allowlist Trade-off)**:
   - If your container host provides static outbound IPs, allowlist only those IPs.
   - **Plain trade-off**: Many container hosts use **changing (dynamic) egress IPs**, so you may have to allow `0.0.0.0/0` in Atlas. In that case, your **strong unique database password**, **TLS encryption**, and **minimum-role database user** are the protection.
3. **Backups & Alerts**: Enable Atlas backups (if on a paid tier) and alerts for connections, disk >80%, and lag.

---

## 6. पायलट के लिए पहला भट्ठा बनाना / Creating the First Pilot Kiln

Because `REGISTRATION_MODE=closed` disables public sign-up (`POST /auth/register` returns `403 REGISTRATION_CLOSED` and the UI hides the register link), provision the first pilot kiln from the server/container shell or your local machine (pointing `MONGODB_URI` at Atlas) using `scripts/create-kiln.mjs`:

```bash
NODE_ENV=production node scripts/create-kiln.mjs \
  --kilnName "Your Bhatta Name" \
  --kilnType BTK \
  --location "City" \
  --ownerName "Owner Name" \
  --mobile 98XXXXXXXX \
  --confirm
```

- In `production`, `--pin` on the command line is **blocked**; enter the temporary 4-digit non-trivial PIN when prompted (masked, never echoed or printed).
- The script prints only the target **database name** (never the URI), creates the kiln, owner (`mustChangePin: true`), membership, default seeds, and `AuditLog` (`actor: "cli"`).
- Give the owner their mobile and temporary PIN; on first login, the app forces them to set a new personal PIN.

---

## 7. हर डिप्लॉय से पहले बैकअप / Pre-Deploy Backup & Verify

Before every production deploy or schema change, take a local backup outside the repo and verify it offline:

```bash
node scripts/backup-cli.mjs --kilnId <YOUR_KILN_ID> --out ~/bhatta-backups
node scripts/backup-cli.mjs verify ~/bhatta-backups/bhatta-saathi-backup-<YOUR_KILN_ID>-<TIMESTAMP>.zip
```

---

## 7. पोस्ट-डिप्लॉय ब्राउज़र चेकलिस्ट / Post-Deploy Verification Checklist

> **Important**: Real cookie (`Secure`, `SameSite=Lax`), CORS, and CSRF behavior **must be verified on HTTPS with your real `https://app.<domain>` and `https://api.<domain>` domains** in a real browser.

Check each item in Chrome DevTools (`https://app.<domain>`):

- [ ] **Health & Readiness**: `GET https://api.<domain>/healthz` -> `200 {"status":"ok"}`; `GET https://api.<domain>/readyz` -> `200 {"status":"ok"}`.
- [ ] **Zero CSP Console Errors**: Open DevTools -> **Console** on `/login`. Confirm fonts, styles, scripts, and `/sw.js` load with **zero** Content-Security-Policy violations.
- [ ] **Set-Cookie Flags**: Log in and inspect `POST https://api.<domain>/api/v1/auth/login` -> **Response Headers**:
  - `bs_refresh_token=...; Path=/api/v1/auth; HttpOnly; Secure; SameSite=Lax`
  - `bs_csrf_token=...; Path=/api/v1/auth; HttpOnly; Secure; SameSite=Lax`
- [ ] **No Tokens in Storage**: DevTools -> **Application** -> **Local Storage** and **Session Storage** contain **no** `accessToken`, `refreshToken`, or `csrfToken`.
- [ ] **CORS Preflight**: Inspect `OPTIONS` preflight in Network tab -> `Access-Control-Allow-Origin: https://app.<domain>`, `Access-Control-Allow-Credentials: true`, `Vary: Origin`.
- [ ] **CSRF Working After Refresh**: Reload the page (`F5`), confirm `GET /auth/csrf` -> `POST /auth/refresh` succeeds (`200`) with `X-CSRF-Token`, and subsequent API calls work.
- [ ] **Service Worker Does Not Cache `/api`**: DevTools -> **Application** -> **Cache Storage** -> confirm no `/api/` responses are cached.
- [ ] **Backup & Export Download Filename**: Download a CSV (`/exports`) and a ZIP backup (`/settings/backup`) from the browser; confirm `Content-Disposition` filename is preserved (`.csv` / `.zip`).
- [ ] **Logout**: Click Logout -> confirm `POST /auth/logout` clears cookies (`Expires=Thu, 01 Jan 1970`) and reloading keeps you on `/login`.

---

## 8. रोलबैक योजना / Rollback Plan

1. **Frontend (Vercel)**: In Vercel -> *Deployments*, click **Promote to Production** on the previous working deployment.
2. **Backend (Container Host)**: Redeploy/roll back to the previous working container image/commit.
3. **Database**: Never overwrite live production data with an older backup. Follow **Step 7D** in `SPEC.md` (verify first, restore only into an empty DB or a brand-new kiln).
