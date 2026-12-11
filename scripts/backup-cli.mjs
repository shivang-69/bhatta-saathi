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
const { connectDB } = require('../server/src/db/connect');
const { streamKilnBackupZip } = require('../server/src/services/backup.service');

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

async function main() {
  const { kilnId, out } = parseArgs(process.argv.slice(2));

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
