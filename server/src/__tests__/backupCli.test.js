const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');
const mongoose = require('mongoose');
const AdmZip = require('adm-zip');
const request = require('supertest');
const { createApp } = require('../app');

const execFileAsync = promisify(execFile);
const app = createApp();
const repoRoot = path.resolve(__dirname, '..', '..', '..');
const cliPath = path.join(repoRoot, 'scripts', 'backup-cli.mjs');

function runCli(args, envOverrides = {}) {
  return execFileAsync(process.execPath, [cliPath, ...args], {
    cwd: repoRoot,
    env: { ...process.env, ...envOverrides },
    timeout: 20000,
  });
}

function getTestMongoUri() {
  const url = new URL(process.env.__MONGO_URI__);
  url.pathname = `/${mongoose.connection.name}`;
  return url.toString();
}

describe('Backup CLI (scripts/backup-cli.mjs)', () => {
  it('exits with an error when --kilnId is missing', async () => {
    await expect(runCli(['--out', os.tmpdir()])).rejects.toMatchObject({
      code: 1,
    });
  });

  it('refuses output paths inside the git repository', async () => {
    const fakeId = new mongoose.Types.ObjectId().toString();
    const insidePath = path.join(repoRoot, 'backups');
    try {
      await runCli(['--kilnId', fakeId, '--out', insidePath]);
      throw new Error('Expected CLI to reject inside-repo output path');
    } catch (err) {
      expect(err.code).toBe(1);
      expect(err.stderr).toContain('outside the git repository');
    }
  });

  it('exits with an error when --kilnId does not exist in the database', async () => {
    const missingId = new mongoose.Types.ObjectId().toString();
    const mongoUri = getTestMongoUri();
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-cli-missing-'));
    try {
      await runCli(['--kilnId', missingId, '--out', outDir], {
        MONGODB_URI: mongoUri,
      });
      throw new Error('Expected CLI to fail for non-existent kilnId');
    } catch (err) {
      expect(err.code).toBe(1);
      expect(err.stderr).not.toContain(mongoUri);
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });

  it('writes a verified ZIP backup outside the repo, prints SHA-256 and counts, and never prints MONGODB_URI', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      kilnName: 'CLI Test Bhatta',
      kilnType: 'BTK',
      ownerName: 'CLI Owner',
      mobile: '9877777777',
      pin: '7913',
    });
    expect(reg.status).toBe(201);
    const kilnId = reg.body.data.activeKiln.id;
    const mongoUri = getTestMongoUri();

    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-cli-ok-'));
    try {
      const { stdout, stderr } = await runCli(
        ['--kilnId', kilnId, '--out', outDir],
        { MONGODB_URI: mongoUri }
      );

      expect(stderr).toBe('');
      expect(stdout).not.toContain(mongoUri);
      expect(stdout).toContain('SHA-256:');
      expect(stdout).toContain('Counts:');

      const match = stdout.match(/Backup created:\s*(.+)/);
      expect(match).toBeTruthy();
      const zipPath = match[1].trim();
      expect(fs.existsSync(zipPath)).toBe(true);

      const actualZipSha = crypto
        .createHash('sha256')
        .update(fs.readFileSync(zipPath))
        .digest('hex');
      expect(stdout).toContain(`SHA-256: ${actualZipSha}`);

      const zip = new AdmZip(zipPath);
      const manifest = JSON.parse(zip.readAsText('manifest.json'));
      expect(manifest.kiln._id).toBe(kilnId);
      expect(manifest.counts.kiln).toBe(1);
      expect(stdout).toContain(`"kiln":1`);
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });
});
