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

  describe('verify subcommand', () => {
    async function createSampleBackupZip(outDir) {
      const reg = await request(app).post('/api/v1/auth/register').send({
        kilnName: 'Verify Secret Kiln Name',
        kilnType: 'BTK',
        ownerName: 'Verify Owner',
        mobile: '9888888888',
        pin: '7913',
      });
      expect(reg.status).toBe(201);
      const kilnId = reg.body.data.activeKiln.id;
      const mongoUri = getTestMongoUri();

      const { stdout } = await runCli(['--kilnId', kilnId, '--out', outDir], {
        MONGODB_URI: mongoUri,
      });
      const match = stdout.match(/Backup created:\s*(.+)/);
      return match[1].trim();
    }

    it('passes for a valid ZIP without connecting to the database or printing data', async () => {
      const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-verify-ok-'));
      try {
        const zipPath = await createSampleBackupZip(outDir);
        const { stdout, stderr } = await runCli(['verify', zipPath], {
          MONGODB_URI: '',
        });
        expect(stderr).toBe('');
        expect(stdout).toContain('PASS');
        expect(stdout).toContain('Counts:');
        expect(stdout).toContain('"kiln":1');
        expect(stdout).not.toContain('Verify Secret Kiln Name');
        expect(stdout).not.toContain('Verify Owner');
      } finally {
        fs.rmSync(outDir, { recursive: true, force: true });
      }
    });

    it('fails when one byte in a collection file is modified', async () => {
      const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-verify-tamper-'));
      try {
        const zipPath = await createSampleBackupZip(outDir);
        const tamperedPath = path.join(outDir, 'tampered.zip');
        const zip = new AdmZip(zipPath);
        const kilnsBuf = Buffer.from(zip.readAsText('collections/kilns.ndjson'), 'utf8');
        // Flip one character inside the kiln name
        const idx = kilnsBuf.indexOf('Verify Secret Kiln Name');
        expect(idx).toBeGreaterThan(-1);
        kilnsBuf[idx] = kilnsBuf[idx] === 86 ? 88 : 86; // 'V' -> 'X'
        zip.updateFile('collections/kilns.ndjson', kilnsBuf);
        zip.writeZip(tamperedPath);

        try {
          await runCli(['verify', tamperedPath], { MONGODB_URI: '' });
          throw new Error('Expected verify to fail on tampered ZIP');
        } catch (err) {
          expect(err.code).toBe(1);
          expect(err.stderr).toContain('FAIL');
          expect(err.stderr).toContain('SHA-256 mismatch');
        }
      } finally {
        fs.rmSync(outDir, { recursive: true, force: true });
      }
    });

    it('fails when a file listed in manifest.json is missing', async () => {
      const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-verify-missing-'));
      try {
        const zipPath = await createSampleBackupZip(outDir);
        const missingPath = path.join(outDir, 'missing.zip');
        const zip = new AdmZip(zipPath);
        zip.deleteFile('collections/users.ndjson');
        zip.writeZip(missingPath);

        try {
          await runCli(['verify', missingPath], { MONGODB_URI: '' });
          throw new Error('Expected verify to fail when a listed file is missing');
        } catch (err) {
          expect(err.code).toBe(1);
          expect(err.stderr).toContain('FAIL');
          expect(err.stderr).toContain('Missing listed file');
        }
      } finally {
        fs.rmSync(outDir, { recursive: true, force: true });
      }
    });

    it('fails when a credential field such as pinHash is planted in the ZIP', async () => {
      const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-verify-cred-'));
      try {
        const zipPath = await createSampleBackupZip(outDir);
        const credPath = path.join(outDir, 'planted-cred.zip');
        const zip = new AdmZip(zipPath);
        const usersText = zip.readAsText('collections/users.ndjson');
        const userObj = JSON.parse(usersText.trim());
        userObj.pinHash = '$2b$10$plantedfakehashvalue';
        const newUsersBuf = Buffer.from(`${JSON.stringify(userObj)}\n`, 'utf8');
        const newHash = crypto.createHash('sha256').update(newUsersBuf).digest('hex');

        // Even if manifest checksum is updated, credential scan must reject it
        const manifest = JSON.parse(zip.readAsText('manifest.json'));
        manifest.sha256['collections/users.ndjson'] = newHash;
        zip.updateFile('collections/users.ndjson', newUsersBuf);
        zip.updateFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'));
        zip.writeZip(credPath);

        try {
          await runCli(['verify', credPath], { MONGODB_URI: '' });
          throw new Error('Expected verify to fail when pinHash is planted');
        } catch (err) {
          expect(err.code).toBe(1);
          expect(err.stderr).toContain('FAIL');
          expect(err.stderr).toContain('pinHash');
        }
      } finally {
        fs.rmSync(outDir, { recursive: true, force: true });
      }
    });
  });
});
