const crypto = require('crypto');
const { PassThrough } = require('stream');
const { once } = require('events');
const mongoose = require('mongoose');
const archiver = require('archiver');
const { version: appVersion } = require('../../package.json');

const { Kiln } = require('../models/Kiln');
const { Membership } = require('../models/Membership');
const { User } = require('../models/User');
const { Labour } = require('../models/Labour');
const { Advance } = require('../models/Advance');
const { LabourPayment } = require('../models/LabourPayment');
const { Transaction } = require('../models/Transaction');
const { ProductItem } = require('../models/ProductItem');
const { PatherLocation } = require('../models/PatherLocation');
const { PatherEntry } = require('../models/PatherEntry');
const { Gher } = require('../models/Gher');
const { MittiSource } = require('../models/MittiSource');
const { MittiEntry } = require('../models/MittiEntry');
const { KachiBharayeeEntry } = require('../models/KachiBharayeeEntry');
const { Chakka } = require('../models/Chakka');
const { NikashiEntry } = require('../models/NikashiEntry');
const { KharabaEntry } = require('../models/KharabaEntry');
const { FuelType } = require('../models/FuelType');
const { JalayeeEntry } = require('../models/JalayeeEntry');
const { StockMovement } = require('../models/StockMovement');
const { Party } = require('../models/Party');
const { Sale } = require('../models/Sale');
const { PartyPayment } = require('../models/PartyPayment');
const { RawMaterial } = require('../models/RawMaterial');
const { RawMaterialMovement } = require('../models/RawMaterialMovement');
const { Purchase } = require('../models/Purchase');
const { AuditLog } = require('../models/AuditLog');

const SENSITIVE_META_KEYS = new Set([
  'pin',
  'pinhash',
  'newpin',
  'currentpin',
  'password',
  'passwordhash',
  'token',
  'refreshtoken',
  'refreshtokens',
  'secret',
]);

function sanitizeMetadata(value) {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(sanitizeMetadata);
  }
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (SENSITIVE_META_KEYS.has(k.toLowerCase())) {
      continue;
    }
    out[k] = sanitizeMetadata(v);
  }
  return out;
}

function assertSafeEntryName(name) {
  if (!/^collections\/[a-z0-9_]+\.ndjson$/.test(name)) {
    throw new Error(`Unsafe ZIP entry name: ${name}`);
  }
}

const KILN_COLLECTIONS = [
  { key: 'kiln', entryName: 'collections/kilns.ndjson', model: Kiln, buildFilter: (kilnId) => ({ _id: kilnId }) },
  { key: 'memberships', entryName: 'collections/memberships.ndjson', model: Membership, buildFilter: (kilnId) => ({ kilnId }) },
  // users is handled specially right after memberships using collected userIds
  { key: 'labours', entryName: 'collections/labours.ndjson', model: Labour, buildFilter: (kilnId) => ({ kilnId }) },
  { key: 'advances', entryName: 'collections/advances.ndjson', model: Advance, buildFilter: (kilnId) => ({ kilnId }) },
  { key: 'labourPayments', entryName: 'collections/labour_payments.ndjson', model: LabourPayment, buildFilter: (kilnId) => ({ kilnId }) },
  { key: 'transactions', entryName: 'collections/transactions.ndjson', model: Transaction, buildFilter: (kilnId) => ({ kilnId }) },
  { key: 'productItems', entryName: 'collections/product_items.ndjson', model: ProductItem, buildFilter: (kilnId) => ({ kilnId }) },
  { key: 'patherLocations', entryName: 'collections/pather_locations.ndjson', model: PatherLocation, buildFilter: (kilnId) => ({ kilnId }) },
  { key: 'patherEntries', entryName: 'collections/pather_entries.ndjson', model: PatherEntry, buildFilter: (kilnId) => ({ kilnId }) },
  { key: 'ghers', entryName: 'collections/ghers.ndjson', model: Gher, buildFilter: (kilnId) => ({ kilnId }) },
  { key: 'mittiSources', entryName: 'collections/mitti_sources.ndjson', model: MittiSource, buildFilter: (kilnId) => ({ kilnId }) },
  { key: 'mittiEntries', entryName: 'collections/mitti_entries.ndjson', model: MittiEntry, buildFilter: (kilnId) => ({ kilnId }) },
  { key: 'kachiBharayeeEntries', entryName: 'collections/kachi_bharayee_entries.ndjson', model: KachiBharayeeEntry, buildFilter: (kilnId) => ({ kilnId }) },
  { key: 'chakkas', entryName: 'collections/chakkas.ndjson', model: Chakka, buildFilter: (kilnId) => ({ kilnId }) },
  { key: 'nikashiEntries', entryName: 'collections/nikashi_entries.ndjson', model: NikashiEntry, buildFilter: (kilnId) => ({ kilnId }) },
  { key: 'kharabaEntries', entryName: 'collections/kharaba_entries.ndjson', model: KharabaEntry, buildFilter: (kilnId) => ({ kilnId }) },
  { key: 'fuelTypes', entryName: 'collections/fuel_types.ndjson', model: FuelType, buildFilter: (kilnId) => ({ kilnId }) },
  { key: 'jalayeeEntries', entryName: 'collections/jalayee_entries.ndjson', model: JalayeeEntry, buildFilter: (kilnId) => ({ kilnId }) },
  { key: 'stockMovements', entryName: 'collections/stock_movements.ndjson', model: StockMovement, buildFilter: (kilnId) => ({ kilnId }) },
  { key: 'parties', entryName: 'collections/parties.ndjson', model: Party, buildFilter: (kilnId) => ({ kilnId }) },
  { key: 'sales', entryName: 'collections/sales.ndjson', model: Sale, buildFilter: (kilnId) => ({ kilnId }) },
  { key: 'partyPayments', entryName: 'collections/party_payments.ndjson', model: PartyPayment, buildFilter: (kilnId) => ({ kilnId }) },
  { key: 'rawMaterials', entryName: 'collections/raw_materials.ndjson', model: RawMaterial, buildFilter: (kilnId) => ({ kilnId }) },
  { key: 'rawMaterialMovements', entryName: 'collections/raw_material_movements.ndjson', model: RawMaterialMovement, buildFilter: (kilnId) => ({ kilnId }) },
  { key: 'purchases', entryName: 'collections/purchases.ndjson', model: Purchase, buildFilter: (kilnId) => ({ kilnId }) },
  {
    key: 'auditLogs',
    entryName: 'collections/audit_logs.ndjson',
    model: AuditLog,
    buildFilter: (kilnId) => ({ kilnId }),
    transform: (doc) => ({
      ...doc,
      metadata: sanitizeMetadata(doc.metadata),
    }),
  },
];

async function initSnapshotSession(kilnId, forceBestEffort = false) {
  if (forceBestEffort) {
    return { session: null, consistency: 'best-effort', kiln: null };
  }
  let session = null;
  try {
    session = await mongoose.startSession();
    session.startTransaction({
      readConcern: { level: 'snapshot' },
      readPreference: 'primary',
    });
    const kiln = await Kiln.findOne({ _id: kilnId })
      .setOptions({ includeDeleted: true })
      .session(session)
      .lean();
    return { session, consistency: 'snapshot', kiln };
  } catch (err) {
    if (session) {
      try {
        if (session.inTransaction()) {
          await session.abortTransaction();
        }
      } catch (_) {
        // ignore abort error
      }
      try {
        await session.endSession();
      } catch (_) {
        // ignore endSession error
      }
    }
    return { session: null, consistency: 'best-effort', kiln: null };
  }
}

async function streamCollectionEntry({
  archive,
  entryName,
  cursor,
  transform,
  signal,
}) {
  assertSafeEntryName(entryName);
  const pass = new PassThrough();
  const hash = crypto.createHash('sha256');
  let count = 0;

  const entryWritten = new Promise((resolve, reject) => {
    const onEntry = (entry) => {
      if (entry.name === entryName) {
        cleanup();
        resolve();
      }
    };
    const onError = (err) => {
      cleanup();
      reject(err);
    };
    const onAbort = () => {
      cleanup();
      reject(new Error('Backup aborted'));
    };
    const cleanup = () => {
      archive.off('entry', onEntry);
      archive.off('error', onError);
      if (signal) {
        signal.removeEventListener('abort', onAbort);
      }
    };
    if (signal?.aborted) {
      reject(new Error('Backup aborted'));
      return;
    }
    archive.on('entry', onEntry);
    archive.on('error', onError);
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });

  archive.append(pass, { name: entryName });

  try {
    for await (const doc of cursor) {
      if (signal?.aborted) {
        await cursor.close();
        pass.destroy(new Error('Backup aborted'));
        throw new Error('Backup aborted');
      }
      const out = transform ? transform(doc) : doc;
      const line = `${JSON.stringify(out)}\n`;
      hash.update(line);
      count += 1;
      if (!pass.write(line)) {
        await once(pass, 'drain', signal ? { signal } : undefined);
      }
    }
    pass.end();
    await entryWritten;
  } catch (err) {
    try {
      await cursor.close();
    } catch (_) {
      // ignore close error
    }
    if (!pass.destroyed) {
      pass.destroy();
    }
    throw err;
  }

  return { count, sha256: hash.digest('hex') };
}

/**
 * Streams a complete ZIP backup for a single kiln to `outputStream`.
 * Returns the generated manifest object once the archive has finalized.
 */
async function streamKilnBackupZip({
  kilnId,
  outputStream,
  signal,
  forceBestEffort = false,
}) {
  const { session, consistency, kiln: snapshotKiln } = await initSnapshotSession(
    kilnId,
    forceBestEffort
  );

  const kiln =
    snapshotKiln ||
    (await Kiln.findOne({ _id: kilnId })
      .setOptions({ includeDeleted: true })
      .lean());

  if (!kiln) {
    if (session) {
      try {
        if (session.inTransaction()) await session.abortTransaction();
        await session.endSession();
      } catch (_) {
        // ignore
      }
    }
    const err = new Error('Kiln not found');
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }

  const archive = archiver('zip', { zlib: { level: 6 } });
  const outputFinished = new Promise((resolve, reject) => {
    outputStream.once('finish', resolve);
    outputStream.once('close', resolve);
    outputStream.once('error', reject);
    archive.once('error', reject);
  });

  archive.pipe(outputStream);

  const abortListener = () => {
    try {
      archive.abort();
    } catch (_) {
      // ignore
    }
  };
  if (signal) {
    signal.addEventListener('abort', abortListener, { once: true });
  }

  const counts = {};
  const sha256 = {};
  const roleByUserId = new Map();

  try {
    for (const col of KILN_COLLECTIONS) {
      if (signal?.aborted) {
        throw new Error('Backup aborted');
      }
      const query = col.model
        .find(col.buildFilter(kilnId))
        .setOptions({ includeDeleted: true })
        .sort({ _id: 1 })
        .lean();
      if (session) {
        query.session(session);
      }
      const cursor = query.cursor({ batchSize: 500 });

      const transform =
        col.key === 'memberships'
          ? (doc) => {
              if (doc.userId) {
                roleByUserId.set(String(doc.userId), doc.role);
              }
              return doc;
            }
          : col.transform;

      const res = await streamCollectionEntry({
        archive,
        entryName: col.entryName,
        cursor,
        transform,
        signal,
      });
      counts[col.key] = res.count;
      sha256[col.entryName] = res.sha256;

      if (col.key === 'memberships') {
        const userIds = Array.from(roleByUserId.keys());
        const userQuery = User.find({ _id: { $in: userIds } })
          .setOptions({ includeDeleted: true })
          .select('_id name mobile displayMode isDeleted deletedAt deletedBy createdAt updatedAt')
          .sort({ _id: 1 })
          .lean();
        if (session) {
          userQuery.session(session);
        }
        const userCursor = userQuery.cursor({ batchSize: 500 });
        const userRes = await streamCollectionEntry({
          archive,
          entryName: 'collections/users.ndjson',
          cursor: userCursor,
          transform: (u) => ({
            _id: u._id,
            name: u.name,
            mobile: u.mobile,
            displayMode: u.displayMode,
            role: roleByUserId.get(String(u._id)) || null,
            isDeleted: Boolean(u.isDeleted),
            deletedAt: u.deletedAt || null,
            deletedBy: u.deletedBy || null,
            createdAt: u.createdAt,
            updatedAt: u.updatedAt,
          }),
          signal,
        });
        counts.users = userRes.count;
        sha256['collections/users.ndjson'] = userRes.sha256;
      }
    }

    const manifest = {
      schemaVersion: 2,
      appVersion,
      kiln: {
        _id: String(kiln._id),
        name: kiln.name,
        location: kiln.location || '',
      },
      createdAt: new Date().toISOString(),
      consistency,
      counts,
      sha256,
    };

    const manifestJson = JSON.stringify(manifest, null, 2);
    archive.append(manifestJson, { name: 'manifest.json' });
    await archive.finalize();
    await outputFinished;

    if (session) {
      await session.commitTransaction();
      await session.endSession();
    }

    return manifest;
  } catch (err) {
    try {
      archive.abort();
    } catch (_) {
      // ignore
    }
    if (session) {
      try {
        if (session.inTransaction()) await session.abortTransaction();
      } catch (_) {
        // ignore
      }
      try {
        await session.endSession();
      } catch (_) {
        // ignore
      }
    }
    throw err;
  } finally {
    if (signal) {
      signal.removeEventListener('abort', abortListener);
    }
  }
}

module.exports = {
  streamKilnBackupZip,
  KILN_COLLECTIONS,
};
