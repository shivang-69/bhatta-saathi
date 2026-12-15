#!/usr/bin/env node
import path from 'path';
import readline from 'readline';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const require = createRequire(path.join(repoRoot, 'server', 'package.json'));

const dotenv = require('dotenv');
const mongoose = require('mongoose');
const { connectDB } = require('../server/src/db/connect');
const { User } = require('../server/src/models/User');
const { Membership } = require('../server/src/models/Membership');
const { isTrivialPin } = require('../server/src/utils/pin');
const { hashPin } = require('../server/src/services/token.service');
const { runAtomic } = require('../server/src/services/ledger.service');
const { recordAudit } = require('../server/src/services/audit.service');

const PLACEHOLDER_RE = /(replace-with|changeme|placeholder|example|your-secret|default-secret)/i;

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

async function readStdinLines() {
  return new Promise((resolve, reject) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      data += chunk;
    });
    process.stdin.on('end', () => resolve(data.split(/\r?\n/)));
    process.stdin.on('error', reject);
  });
}

function askMaskedPrompt(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });

    const origWrite = rl._writeToOutput;
    rl._writeToOutput = function writeMasked(str) {
      if (str.includes(question)) {
        origWrite.call(this, question);
      } else if (str === '\r\n' || str === '\n' || str === '\r') {
        origWrite.call(this, '\n');
      }
    };

    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function resetOwnerPinInDb({ mobile, pin }) {
  const user = await User.findOne({ mobile }).select('_id name mobile mustChangePin');
  if (!user) {
    throw new Error('Owner user not found for the given mobile number.');
  }

  const ownerMembership = await Membership.findOne({
    userId: user._id,
    role: 'owner',
    isActive: true,
  }).lean();
  if (!ownerMembership) {
    throw new Error('User does not have an active owner membership.');
  }

  const newPinHash = await hashPin(pin);

  await runAtomic(async (session) => {
    const opts = session ? { session } : {};
    const freshUser = await User.findById(user._id)
      .select('+pinHash +refreshTokens')
      .session(session || null);

    if (!freshUser) {
      throw new Error('Owner user not found inside transaction.');
    }

    freshUser.pinHash = newPinHash;
    freshUser.mustChangePin = true;
    freshUser.failedLoginAttempts = 0;
    freshUser.lockoutLevel = 0;
    freshUser.lockedUntil = null;
    freshUser.refreshTokens = [];
    await freshUser.save(opts);

    await recordAudit(
      {
        kilnId: ownerMembership.kilnId,
        actorId: freshUser._id,
        action: 'update',
        entity: 'User',
        entityId: freshUser._id,
        before: null,
        after: null,
        meta: {
          actor: 'cli',
          reason: 'pin_recovery',
          mustChangePin: true,
        },
      },
      session
    );
  });

  return {
    userId: String(user._id),
    kilnId: String(ownerMembership.kilnId),
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const isProd = process.env.NODE_ENV === 'production';

  if (args.pin !== undefined) {
    console.error('Error: --pin argument is not allowed. Provide the temporary PIN via masked prompt or stdin.');
    process.exit(1);
  }

  if (!args.mobile || !/^[6-9]\d{9}$/.test(String(args.mobile).trim())) {
    console.error('Error: --mobile is required and must be a valid 10-digit Indian mobile number.');
    process.exit(1);
  }

  if (!args.confirm) {
    console.error('Error: --confirm flag is required to reset an owner PIN.');
    process.exit(1);
  }

  const mobile = String(args.mobile).trim();

  let pin;
  if (process.stdin.isTTY) {
    pin = await askMaskedPrompt('New Temporary 4-digit PIN: ');
  } else {
    const lines = await readStdinLines();
    pin = (lines[0] || '').trim();
  }

  if (!/^\d{4}$/.test(pin)) {
    console.error('Error: Temporary PIN must be exactly 4 digits.');
    process.exit(1);
  }
  if (isTrivialPin(pin)) {
    console.error('Error: Temporary PIN is too weak (trivial pattern rejected).');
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

  const pinPepper = process.env.PIN_PEPPER || '';
  if (!pinPepper) {
    console.error('Error: PIN_PEPPER is not set in environment or server/.env.');
    process.exit(1);
  }
  if (isProd && (pinPepper.length < 32 || PLACEHOLDER_RE.test(pinPepper))) {
    console.error('Error: PIN_PEPPER must be a strong 32+ char production secret.');
    process.exit(1);
  }

  await connectDB(mongoUri);

  try {
    console.log(`Database: ${mongoose.connection.name}`);
    const result = await resetOwnerPinInDb({ mobile, pin });
    console.log(`Owner PIN recovered: userId=${result.userId}, kilnId=${result.kilnId}, mustChangePin=true`);
  } catch (err) {
    console.error('Owner PIN recovery failed:', redactSecrets(err?.message || err, [pin, pinPepper]));
    process.exit(1);
  } finally {
    await mongoose.disconnect();
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  main().catch((err) => {
    console.error('Owner PIN recovery failed:', redactSecrets(err?.message || err));
    process.exit(1);
  });
}

export { resetOwnerPinInDb };
