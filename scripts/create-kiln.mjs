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
const { KILN_TYPES } = require('../server/src/models/Kiln');
const { isTrivialPin } = require('../server/src/utils/pin');
const { provisionKilnWithOwner } = require('../server/src/services/kilnProvisioning.service');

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

function redactSecrets(message, extraSecret = '') {
  let out = String(message || '').replace(/mongodb(?:\+srv)?:\/\/[^\s'"]+/gi, '[REDACTED_URI]');
  if (extraSecret && out.includes(extraSecret)) {
    out = out.split(extraSecret).join('[REDACTED]');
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

function askPrompt(question, { masked = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });

    if (masked) {
      const origWrite = rl._writeToOutput;
      rl._writeToOutput = function writeMasked(str) {
        if (str.includes(question)) {
          origWrite.call(this, question);
        } else if (str === '\r\n' || str === '\n' || str === '\r') {
          origWrite.call(this, '\n');
        }
      };
    }

    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd && args.pin !== undefined) {
    console.error('Error: --pin is not allowed in production. Enter the PIN via masked prompt or stdin.');
    process.exit(1);
  }

  if (isProd && !args.confirm) {
    console.error('Error: --confirm is required when running in production.');
    process.exit(1);
  }

  if (!isProd && args.pin !== undefined) {
    console.error('Warning: --pin passed via command line may appear in shell history.');
  }

  let stdinLines = null;
  let stdinIdx = 0;
  const nextLine = async (question, { masked = false } = {}) => {
    if (process.stdin.isTTY) {
      return askPrompt(question, { masked });
    }
    if (!stdinLines) {
      stdinLines = await readStdinLines();
    }
    return (stdinLines[stdinIdx++] || '').trim();
  };

  const kilnName = (args.kilnName || (await nextLine('Kiln Name: '))).trim();
  const kilnType = (args.kilnType || 'BTK').trim();
  const location = (args.location || '').trim();
  const ownerName = (args.ownerName || (await nextLine('Owner Name: '))).trim();
  const mobile = (args.mobile || (await nextLine('Owner Mobile (10 digits): '))).trim();
  const pin = (args.pin !== undefined ? String(args.pin) : await nextLine('Temporary 4-digit PIN: ', { masked: true })).trim();

  if (kilnName.length < 2) {
    console.error('Error: Kiln name must be at least 2 characters.');
    process.exit(1);
  }
  if (!KILN_TYPES.includes(kilnType)) {
    console.error(`Error: Invalid kilnType "${kilnType}". Allowed: ${KILN_TYPES.join(', ')}`);
    process.exit(1);
  }
  if (ownerName.length < 2) {
    console.error('Error: Owner name must be at least 2 characters.');
    process.exit(1);
  }
  if (!/^[6-9]\d{9}$/.test(mobile)) {
    console.error('Error: Mobile must be a valid 10-digit Indian mobile number.');
    process.exit(1);
  }
  if (!/^\d{4}$/.test(pin)) {
    console.error('Error: PIN must be exactly 4 digits.');
    process.exit(1);
  }
  if (isTrivialPin(pin)) {
    console.error('Error: PIN is too weak (trivial pattern rejected).');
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
  if (isProd && (pinPepper.length < 32 || /(replace-with|changeme|placeholder|example|your-secret|default-secret)/i.test(pinPepper))) {
    console.error('Error: PIN_PEPPER must be a strong 32+ char production secret matching your API server.');
    process.exit(1);
  }

  await connectDB(mongoUri);

  try {
    console.log(`Database: ${mongoose.connection.name}`);

    if (!args.confirm) {
      if (!process.stdin.isTTY) {
        console.error('Error: Pass --confirm when running non-interactively.');
        process.exit(1);
      }
      const reply = (await askPrompt(`Create kiln "${kilnName}" in database "${mongoose.connection.name}"? (yes/no): `)).toLowerCase();
      if (reply !== 'yes' && reply !== 'y') {
        console.error('Aborted.');
        process.exit(1);
      }
    }

    const { createdKiln, createdUser } = await provisionKilnWithOwner({
      kilnName,
      kilnType,
      location,
      ownerName,
      mobile,
      pin,
      mustChangePin: true,
      actorMarker: 'cli',
    });

    console.log(`Kiln created: ${createdKiln._id} (${createdKiln.name})`);
    console.log(`Owner created: ${createdUser._id} (mustChangePin: ${Boolean(createdUser.mustChangePin)})`);
  } catch (err) {
    console.error('Create kiln failed:', redactSecrets(err?.message || err, pin));
    process.exit(1);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('Create kiln failed:', redactSecrets(err?.message || err));
  process.exit(1);
});
