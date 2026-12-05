# Bhatta Saathi (भट्टा साथी)

Bilingual (Hindi + English) mobile-first PWA for brick kiln (*bhatta*) management.

See [SPEC.md](./SPEC.md) for architecture and data models, and [FEATURES.md](./FEATURES.md) for feature specifications.

## Structure
- `/shared/brand.json` — Single config file for product name, Hindi name, and tagline.
- `/server` — Node.js + Express + MongoDB (Mongoose) API.
- `/client` — React + Vite + Tailwind CSS + PWA frontend.

## Quick Start

### 1. Server
```bash
cd server
cp .env.example .env
npm install
npm run dev
```

### 2. Client
```bash
cd client
cp .env.example .env
npm install
npm run dev
```

### 3. Tests
```bash
# Backend (Jest + Supertest + mongodb-memory-server)
npm --prefix server test

# Frontend (Vitest + Testing Library)
npm --prefix client test
```
