#!/usr/bin/env node
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const require = createRequire(path.join(repoRoot, 'server', 'package.json'));

const dotenv = require('dotenv');
const mongoose = require('mongoose');
const { connectDB } = require('../server/src/db/connect');
const {
  Invite,
  DEFAULT_INVITE_DAYS,
  generateInviteCode,
  hashInviteCode,
} = require('../server/src/models/Invite');
const { recordAudit } = require('../server/src/services/audit.service');

function parseArgs(argv) {
  const args = { confirm: false };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--confirm') {
      args.confirm = true;
    } else if (token.startsWith('--') && token.includes('=')) {
      const eq = token.indexOf('=');
      args[token.slice(2, eq)] = token.slice(eq + 1);
    } else if (token.startsWith('--') && argv[i + 1] && !argv[i + 1].startsWith('--')) {
      args[token.slice(2)] = argv[++i];
    }
  }
  return args;
}

function redactSecrets(message, extraSecrets = []) {
  let out = String(message || '').replace(/mongodb(?:\+srv)?:\/\/[^\s'"]+/gi, '[REDACTED_URI]');
  for (const s of extraSecrets) {
    if (s && typeof s === 'string' && out.includes(s)) {
      out = out.split(s).join('[REDACTED]');
    }
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd && !args.confirm) {
    console.error('Error: --confirm is required when running in production.');
    process.exit(1);
  }

  const lockedMobile = args.mobile ? String(args.mobile).trim() : null;
  if (lockedMobile && !/^[6-9]\d{9}$/.test(lockedMobile)) {
    console.error('Error: --mobile must be a valid 10-digit Indian mobile number.');
    process.exit(1);
  }

  let days = DEFAULT_INVITE_DAYS;
  if (args.days !== undefined) {
    days = Number(args.days);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      console.error('Error: --days must be an integer between 1 and 365.');
      process.exit(1);
    }
  }

  const note = args.note ? String(args.note).trim() : '';
  if (note.length > 200) {
    console.error('Error: --note cannot exceed 200 characters.');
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

  const code = generateInviteCode();
  const codeHash = hashInviteCode(code);
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

  await connectDB(mongoUri);

  try {
    console.log(`Database: ${mongoose.connection.name}`);

    const invite = await Invite.create({
      codeHash,
      lockedMobile,
      expiresAt,
      maxUses: 1,
      note,
      createdBy: 'cli',
    });

    await recordAudit({
      kilnId: null,
      actorId: null,
      actorLabel: 'cli',
      action: 'create',
      entity: 'Invite',
      entityId: invite._id,
      before: null,
      after: null,
      meta: {
        actor: 'cli',
        lockedMobile: Boolean(lockedMobile),
        expiresAt: invite.expiresAt.toISOString(),
        hasNote: Boolean(note),
      },
    });

    console.log(`Invite ID: ${invite._id}`);
    console.log(`Invite code (save now, shown once): ${code}`);
    console.log(`Expires at: ${invite.expiresAt.toISOString()}`);
  } catch (err) {
    console.error('Create invite failed:', redactSecrets(err?.message || err, [code, codeHash]));
    process.exit(1);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('Create invite failed:', redactSecrets(err?.message || err));
  process.exit(1);
});
