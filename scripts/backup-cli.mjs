#!/usr/bin/env node
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const require = createRequire(path.join(repoRoot, 'server', 'package.json'));

const dotenv = require('dotenv');
const mongoose = require('mongoose');
const AdmZip = require('adm-zip');
const { connectDB } = require('../server/src/db/connect');
const { streamKilnBackupZip, KILN_COLLECTIONS } = require('../server/src/services/backup.service');

const SUPPORTED_SCHEMA_VERSIONS = new Set([1, 2]);
const CREDENTIAL_FIELDS = ['pinHash', 'passwordHash', 'refreshTokens', 'mustChangePin'];
const KEY_TO_ENTRY_NAME = Object.fromEntries([
  ...KILN_COLLECTIONS.map((c) => [c.key, c.entryName]),
  ['users', 'collections/users.ndjson'],
]);

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--kilnId' && argv[i + 1]) {
      args.kilnId = argv[++i];
    } else if (token.startsWith('--kilnId=')) {
      args.kilnId = token.slice('--kilnId='.length);
    } else if (token === '--out' && argv[i + 1]) {
      args.out = argv[++i];
    } else if (token.startsWith('--out=')) {
      args.out = token.slice('--out='.length);
    }
  }
  return args;
}

function isInsideRepo(targetPath, rootPath) {
  const resolvedTarget = path.resolve(targetPath);
  const resolvedRoot = path.resolve(rootPath);
  const normTarget = process.platform === 'win32' ? resolvedTarget.toLowerCase() : resolvedTarget;
  const normRoot = process.platform === 'win32' ? resolvedRoot.toLowerCase() : resolvedRoot;
  const rel = path.relative(normRoot, normTarget);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function redactSecrets(message) {
  return String(message || '').replace(/mongodb(?:\+srv)?:\/\/[^\s'"]+/gi, '[REDACTED_URI]');
}

async function computeFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const rs = fs.createReadStream(filePath);
    rs.on('data', (chunk) => hash.update(chunk));
    rs.on('end', () => resolve(hash.digest('hex')));
    rs.on('error', reject);
  });
}

function verifyBackupZip(zipPath) {
  const failures = [];

  if (!zipPath) {
    console.error('FAIL: Missing <zip> path.');
    process.exit(1);
  }
  const resolvedZip = path.resolve(zipPath);
  if (!fs.existsSync(resolvedZip)) {
    console.error(`FAIL: File not found: ${resolvedZip}`);
    process.exit(1);
  }

  let zip;
  try {
    zip = new AdmZip(resolvedZip);
  } catch (err) {
    console.error(`FAIL: Unable to open ZIP archive (${err?.message || 'invalid zip'})`);
    process.exit(1);
  }

  const entries = zip.getEntries();
  const entryMap = new Map(entries.map((e) => [e.entryName, e]));

  const manifestEntry = entryMap.get('manifest.json');
  if (!manifestEntry) {
    console.error('FAIL: manifest.json is missing from archive.');
    process.exit(1);
  }

  let manifest;
  try {
    manifest = JSON.parse(manifestEntry.getData().toString('utf8'));
  } catch (err) {
    console.error(`FAIL: manifest.json is not valid JSON (${err?.message || 'parse error'})`);
    process.exit(1);
  }

  if (!SUPPORTED_SCHEMA_VERSIONS.has(manifest?.schemaVersion)) {
    failures.push(`Unsupported schemaVersion: ${manifest?.schemaVersion}`);
  }

  const shaMap = manifest?.sha256;
  const countsMap = manifest?.counts;
  if (!shaMap || typeof shaMap !== 'object' || Array.isArray(shaMap)) {
    failures.push('manifest.sha256 is missing or invalid');
  }
  if (!countsMap || typeof countsMap !== 'object' || Array.isArray(countsMap)) {
    failures.push('manifest.counts is missing or invalid');
  }

  if (shaMap && typeof shaMap === 'object') {
    for (const [entryName, expectedHash] of Object.entries(shaMap)) {
      const entry = entryMap.get(entryName);
      if (!entry) {
        failures.push(`Missing listed file: ${entryName}`);
        continue;
      }
      const actualHash = crypto.createHash('sha256').update(entry.getData()).digest('hex');
      if (actualHash !== expectedHash) {
        failures.push(`SHA-256 mismatch for ${entryName}`);
      }
    }
  }

  if (countsMap && typeof countsMap === 'object') {
    for (const [key, expectedCount] of Object.entries(countsMap)) {
      const entryName = KEY_TO_ENTRY_NAME[key];
      if (!entryName) {
        failures.push(`Unknown collection key in manifest.counts: ${key}`);
        continue;
      }
      const entry = entryMap.get(entryName);
      if (!entry) {
        failures.push(`Missing file for count key ${key}: ${entryName}`);
        continue;
      }
      const text = entry.getData().toString('utf8');
      const actualCount = text ? text.split('\n').filter((line) => line.length > 0).length : 0;
      if (actualCount !== expectedCount) {
        failures.push(`Line count mismatch for ${key}: expected ${expectedCount}, got ${actualCount}`);
      }
    }
  }

  for (const entry of entries) {
    const content = entry.getData().toString('utf8');
    for (const field of CREDENTIAL_FIELDS) {
      if (content.includes(field)) {
        failures.push(`Forbidden credential field "${field}" found in ${entry.entryName}`);
      }
    }
  }

  if (failures.length > 0) {
    console.error(`FAIL (${failures.length} error(s)):`);
    for (const msg of failures) {
      console.error(`- ${msg}`);
    }
    if (countsMap && typeof countsMap === 'object') {
      console.error(`Counts: ${JSON.stringify(countsMap)}`);
    }
    process.exit(1);
  }

  console.log('PASS: Backup ZIP verified.');
  console.log(`SchemaVersion: ${manifest.schemaVersion}`);
  console.log(`Consistency: ${manifest.consistency || 'unknown'}`);
  console.log(`Counts: ${JSON.stringify(countsMap)}`);
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv[0] === 'verify') {
    verifyBackupZip(argv[1]);
    return;
  }

  const { kilnId, out } = parseArgs(argv);

  if (!kilnId || !mongoose.Types.ObjectId.isValid(kilnId)) {
    console.error('Error: --kilnId is required and must be a valid ObjectId.');
    process.exit(1);
  }

  const outDir = path.resolve(out || path.join(os.homedir(), 'bhatta-saathi-backups'));
  if (isInsideRepo(outDir, repoRoot)) {
    console.error('Error: Output directory must be outside the git repository.');
    process.exit(1);
  }

  if (!process.env.MONGODB_URI) {
    dotenv.config({ path: path.join(repoRoot, 'server', '.env') });
  }

  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    console.error('Error: MONGODB_URI is not set in environment or server/.env.');
    process.exit(1);
  }

  await connectDB(mongoUri);

  try {
    fs.mkdirSync(outDir, { recursive: true, mode: 0o700 });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const zipPath = path.join(outDir, `bhatta-saathi-backup-${kilnId}-${stamp}.zip`);
    const outputStream = fs.createWriteStream(zipPath, { mode: 0o600 });

    const manifest = await streamKilnBackupZip({ kilnId, outputStream });

    try {
      fs.chmodSync(zipPath, 0o600);
    } catch (_) {
      // Ignore chmod errors on filesystems that do not support POSIX modes
    }

    const zipSha256 = await computeFileSha256(zipPath);

    console.log(`Backup created: ${zipPath}`);
    console.log(`Consistency: ${manifest.consistency}`);
    console.log(`SHA-256: ${zipSha256}`);
    console.log(`Counts: ${JSON.stringify(manifest.counts)}`);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('Backup failed:', redactSecrets(err?.message || err));
  process.exit(1);
});
