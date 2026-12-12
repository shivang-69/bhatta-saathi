import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientDir = path.resolve(__dirname, '..');

const templatePath = path.join(clientDir, 'vercel.template.json');
const outputPath = path.join(clientDir, 'vercel.json');

const rawApi = (process.env.API_ORIGIN || process.env.VITE_API_URL || '').trim();
const isProd = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';

let connectApi = '';

if (rawApi && !rawApi.startsWith('/')) {
  let parsed;
  try {
    parsed = new URL(rawApi);
  } catch {
    console.error(`Error: API_ORIGIN / VITE_API_URL is not a valid URL: ${rawApi}`);
    process.exit(1);
  }

  if (isProd && parsed.protocol !== 'https:') {
    console.error(
      `Error: Production Vercel build requires an https:// API_ORIGIN or VITE_API_URL (got "${parsed.origin}")`
    );
    process.exit(1);
  }

  connectApi = ` ${parsed.origin}`;
} else if (process.env.VERCEL === '1') {
  console.error(
    'Error: Vercel build requires VITE_API_URL or API_ORIGIN to be set to an https:// origin.'
  );
  process.exit(1);
}

const template = fs.readFileSync(templatePath, 'utf-8');
const generated = template.replace('__CONNECT_API__', connectApi);
JSON.parse(generated); // sanity-check valid JSON
fs.writeFileSync(outputPath, generated, 'utf-8');
console.log(`Generated client/vercel.json (connect-src 'self'${connectApi})`);
