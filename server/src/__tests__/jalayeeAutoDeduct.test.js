const crypto = require('crypto');
const request = require('supertest');
const mongoose = require('mongoose');
const AdmZip = require('adm-zip');
const { createApp } = require('../app');
const { FuelType } = require('../models/FuelType');
const { Gher } = require('../models/Gher');
const { JalayeeEntry } = require('../models/JalayeeEntry');
const { Transaction } = require('../models/Transaction');
const { RawMaterialMovement } = require('../models/RawMaterialMovement');
const { getTodayIST } = require('../services/ledger.service');

function shiftDateIST(baseDateStr, deltaDays) {
  const d = new Date(`${baseDateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

const app = createApp();

async function registerOwner(mobile, kilnName = 'Jalayee Auto Kiln') {
  const res = await request(app).post('/api/v1/auth/register').send({
    kilnName,
    kilnType: 'BTK',
    ownerName: 'Owner',
    mobile,
    pin: '4729',
  });
  expect(res.status).toBe(201);
  return {
    token: res.body.data.accessToken,
    kilnId: res.body.data.activeKiln.id,
    userId: res.body.data.user.id,
  };
}

function binaryParser(res, callback) {
  const chunks = [];
  res.on('data', (chunk) => chunks.push(chunk));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
}

describe('Milestone C: Jalayee Auto-Deduction, Exports & ZIP Backup', () => {
  it('defaults autoDeductJalayeeFuel to false, validates FuelType mappings on enable, and preserves historical entries', async () => {
    const { token, kilnId } = await registerOwner('9833001101');

    const kilnGet = await request(app)
      .get('/api/v1/kiln')
      .set('Authorization', `Bearer ${token}`);
    expect(kilnGet.status).toBe(200);
    expect(kilnGet.body.data.kiln.settings.autoDeductJalayeeFuel).toBe(false);

    // Create a gher and record a historical JalayeeEntry while OFF
    const gherRes = await request(app)
      .post('/api/v1/ghers')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Gher 1' });
    const gherId = gherRes.body.data.gher.id;

    const fuels = await FuelType.find({ kilnId, isActive: true }).lean();
    const coalFuel = fuels.find((f) => f.nameEn === 'Coal');
    const woodFuel = fuels.find((f) => f.nameEn === 'Wood');
    const otherFuel = fuels.find((f) => f.nameEn === 'Other Fuel');

    const histEntry = await request(app)
      .post('/api/v1/jalayee')
      .set('Authorization', `Bearer ${token}`)
      .send({
        gherId,
        fuelTypeId: coalFuel._id,
        fuelQuantity: 2,
        fuelUnit: 'tonne',
        stage: 'started',
      });
    expect(histEntry.status).toBe(201);
    expect(histEntry.body.data.entry.stockManaged).toBe(false);

    // Enabling fails while FuelTypes are unmapped
    const failEnable = await request(app)
      .patch('/api/v1/kiln')
      .set('Authorization', `Bearer ${token}`)
      .send({ autoDeductJalayeeFuel: true });
    expect(failEnable.status).toBe(400);
    expect(failEnable.body.error.code).toBe('FUEL_INVENTORY_MAPPING_INCOMPLETE');

    // Verify still false
    const checkStillOff = await request(app)
      .get('/api/v1/kiln')
      .set('Authorization', `Bearer ${token}`);
    expect(checkStillOff.body.data.kiln.settings.autoDeductJalayeeFuel).toBe(false);

    // Map all 3 active FuelTypes to RawMaterials
    const coalMat = await request(app)
      .post('/api/v1/raw-materials')
      .set('Authorization', `Bearer ${token}`)
      .send({ nameHi: 'कोयला', nameEn: 'Coal Stock', category: 'coal', baseUnit: 'kg', fuelTypeId: coalFuel._id });
    const woodMat = await request(app)
      .post('/api/v1/raw-materials')
      .set('Authorization', `Bearer ${token}`)
      .send({ nameHi: 'लकड़ी', nameEn: 'Wood Stock', category: 'wood', baseUnit: 'kg', fuelTypeId: woodFuel._id });
    const otherMat = await request(app)
      .post('/api/v1/raw-materials')
      .set('Authorization', `Bearer ${token}`)
      .send({ nameHi: 'अन्य', nameEn: 'Other Fuel Stock', category: 'other', baseUnit: 'kg', fuelTypeId: otherFuel._id });
    expect(coalMat.status).toBe(201);
    expect(woodMat.status).toBe(201);
    expect(otherMat.status).toBe(201);

    // Enable succeeds now
    const okEnable = await request(app)
      .patch('/api/v1/kiln')
      .set('Authorization', `Bearer ${token}`)
      .send({ autoDeductJalayeeFuel: true });
    expect(okEnable.status).toBe(200);
    expect(okEnable.body.data.kiln.settings.autoDeductJalayeeFuel).toBe(true);

    // Historical entry was NOT backfilled
    expect(await RawMaterialMovement.countDocuments({ kilnId })).toBe(0);

    // Editing or deleting a historical (stockManaged: false) entry does not create stock movements
    const editHist = await request(app)
      .patch(`/api/v1/jalayee/${histEntry.body.data.entry.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ fuelQuantity: 3 });
    expect(editHist.status).toBe(200);
    expect(await RawMaterialMovement.countDocuments({ kilnId })).toBe(0);

    // While enabled, cannot unlink/deactivate mapped material or create unmapped FuelType
    const breakMat = await request(app)
      .patch(`/api/v1/raw-materials/${coalMat.body.data.material.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ isActive: false });
    expect(breakMat.status).toBe(400);
    expect(breakMat.body.error.code).toBe('FUEL_INVENTORY_MAPPING_INCOMPLETE');

    const newFuelBlocked = await request(app)
      .post('/api/v1/fuel-types')
      .set('Authorization', `Bearer ${token}`)
      .send({ nameHi: 'डीजल', nameEn: 'Diesel', defaultUnit: 'other' });
    expect(newFuelBlocked.status).toBe(400);
    expect(newFuelBlocked.body.error.code).toBe('FUEL_INVENTORY_MAPPING_INCOMPLETE');
  });

  it('handles atomic create, edit, delete, insufficient stock rollback, unit mismatch, munshi RBAC, and toggle OFF', async () => {
    const { token, kilnId } = await registerOwner('9833001102');

    const gherRes = await request(app)
      .post('/api/v1/ghers')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Gher A' });
    const gherId = gherRes.body.data.gher.id;

    const fuels = await FuelType.find({ kilnId, isActive: true }).lean();
    const coalFuel = fuels.find((f) => f.nameEn === 'Coal');
    const woodFuel = fuels.find((f) => f.nameEn === 'Wood');
    const otherFuel = fuels.find((f) => f.nameEn === 'Other Fuel');

    const coalMat = (
      await request(app)
        .post('/api/v1/raw-materials')
        .set('Authorization', `Bearer ${token}`)
        .send({ nameHi: 'कोयला', nameEn: 'Coal Stock', category: 'coal', baseUnit: 'kg', fuelTypeId: coalFuel._id })
    ).body.data.material;
    const woodMat = (
      await request(app)
        .post('/api/v1/raw-materials')
        .set('Authorization', `Bearer ${token}`)
        .send({ nameHi: 'लकड़ी', nameEn: 'Wood Stock', category: 'wood', baseUnit: 'kg', fuelTypeId: woodFuel._id })
    ).body.data.material;
    await request(app)
      .post('/api/v1/raw-materials')
      .set('Authorization', `Bearer ${token}`)
      .send({ nameHi: 'अन्य', nameEn: 'Other Stock', category: 'other', baseUnit: 'kg', fuelTypeId: otherFuel._id });

    await request(app)
      .patch('/api/v1/kiln')
      .set('Authorization', `Bearer ${token}`)
      .send({ autoDeductJalayeeFuel: true });

    // Seed 5000 kg Coal (5 tonne) and 1000 kg Wood (10 quintal)
    await request(app)
      .post('/api/v1/raw-stock/opening')
      .set('Authorization', `Bearer ${token}`)
      .send({ rawMaterialId: coalMat.id, quantity: 5, unit: 'tonne', reason: 'Opening' });
    await request(app)
      .post('/api/v1/raw-stock/opening')
      .set('Authorization', `Bearer ${token}`)
      .send({ rawMaterialId: woodMat.id, quantity: 10, unit: 'quintal', reason: 'Opening' });

    // Strict unit mismatch: 'other' unit on Coal (baseUnit kg) -> 400 UNIT_CONVERSION_NOT_CONFIGURED
    const unitMismatch = await request(app)
      .post('/api/v1/jalayee')
      .set('Authorization', `Bearer ${token}`)
      .send({
        gherId,
        fuelTypeId: coalFuel._id,
        fuelQuantity: 5,
        fuelUnit: 'other',
        stage: 'ongoing',
      });
    expect(unitMismatch.status).toBe(400);
    expect(unitMismatch.body.error.code).toBe('UNIT_CONVERSION_NOT_CONFIGURED');

    // Insufficient stock: 6 tonne Coal > 5 tonne available -> 409 INSUFFICIENT_RAW_STOCK & JalayeeEntry rolled back
    const countBefore = await JalayeeEntry.countDocuments({ kilnId });
    const insufRes = await request(app)
      .post('/api/v1/jalayee')
      .set('Authorization', `Bearer ${token}`)
      .send({
        gherId,
        fuelTypeId: coalFuel._id,
        fuelQuantity: 6,
        fuelUnit: 'tonne',
        stage: 'ongoing',
      });
    expect(insufRes.status).toBe(409);
    expect(insufRes.body.error.code).toBe('INSUFFICIENT_RAW_STOCK');
    expect(await JalayeeEntry.countDocuments({ kilnId })).toBe(countBefore);

    // Valid create: 2 tonne Coal -> Coal balance becomes 3000 kg (3,000,000)
    const j1 = await request(app)
      .post('/api/v1/jalayee')
      .set('Authorization', `Bearer ${token}`)
      .send({
        gherId,
        fuelTypeId: coalFuel._id,
        fuelQuantity: 2,
        fuelUnit: 'tonne',
        stage: 'ongoing',
      });
    expect(j1.status).toBe(201);
    expect(j1.body.data.entry.stockManaged).toBe(true);
    const j1Id = j1.body.data.entry.id;

    let sum = await request(app).get('/api/v1/raw-stock/summary').set('Authorization', `Bearer ${token}`);
    expect(sum.body.data.items.find((i) => i.rawMaterialId === coalMat.id).balanceMilli).toBe(3000000);

    // Edit failing due to insufficient stock (6 tonne Coal > 5 tonne total) rolls back cleanly
    const editFail = await request(app)
      .patch(`/api/v1/jalayee/${j1Id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ fuelQuantity: 6, fuelUnit: 'tonne' });
    expect(editFail.status).toBe(409);
    expect(editFail.body.error.code).toBe('INSUFFICIENT_RAW_STOCK');
    sum = await request(app).get('/api/v1/raw-stock/summary').set('Authorization', `Bearer ${token}`);
    expect(sum.body.data.items.find((i) => i.rawMaterialId === coalMat.id).balanceMilli).toBe(3000000);

    // Valid edit: switch j1 from 2 tonne Coal to 4 quintal (400 kg) Wood -> Coal back to 5000 kg, Wood becomes 600 kg
    const editOk = await request(app)
      .patch(`/api/v1/jalayee/${j1Id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ fuelTypeId: woodFuel._id, fuelQuantity: 4, fuelUnit: 'quintal' });
    expect(editOk.status).toBe(200);
    sum = await request(app).get('/api/v1/raw-stock/summary').set('Authorization', `Bearer ${token}`);
    expect(sum.body.data.items.find((i) => i.rawMaterialId === coalMat.id).balanceMilli).toBe(5000000);
    expect(sum.body.data.items.find((i) => i.rawMaterialId === woodMat.id).balanceMilli).toBe(600000);

    // Delete j1 -> appends positive reversal for 400 kg Wood, Wood returns to 1000 kg
    const delOk = await request(app)
      .delete(`/api/v1/jalayee/${j1Id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(delOk.status).toBe(200);
    sum = await request(app).get('/api/v1/raw-stock/summary').set('Authorization', `Bearer ${token}`);
    expect(sum.body.data.items.find((i) => i.rawMaterialId === woodMat.id).balanceMilli).toBe(1000000);

    // Munshi creates Jalayee entry (1 tonne Coal -> Coal becomes 4000 kg)
    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Munshi J', mobile: '9833001103', pin: '4829', role: 'munshi' });
    const temp = await request(app).post('/api/v1/auth/login').send({ mobile: '9833001103', pin: '4829' });
    await request(app)
      .post('/api/v1/auth/change-pin')
      .set('Authorization', `Bearer ${temp.body.data.accessToken}`)
      .send({ currentPin: '4829', newPin: '5937' });
    const mLogin = await request(app).post('/api/v1/auth/login').send({ mobile: '9833001103', pin: '5937' });
    const munshiToken = mLogin.body.data.accessToken;

    const mCreate = await request(app)
      .post('/api/v1/jalayee')
      .set('Authorization', `Bearer ${munshiToken}`)
      .send({ gherId, fuelTypeId: coalFuel._id, fuelQuantity: 1, fuelUnit: 'tonne', stage: 'ongoing' });
    expect(mCreate.status).toBe(201);

    // Turning autoDeductJalayeeFuel OFF does not erase previous movements
    await request(app)
      .patch('/api/v1/kiln')
      .set('Authorization', `Bearer ${token}`)
      .send({ autoDeductJalayeeFuel: false });
    sum = await request(app).get('/api/v1/raw-stock/summary').set('Authorization', `Bearer ${token}`);
    expect(sum.body.data.items.find((i) => i.rawMaterialId === coalMat.id).balanceMilli).toBe(4000000);
  });

  it('exports raw-materials, raw-stock-ledger, purchases, and role-separated parties-outstanding CSVs, and includes new collections in ZIP backup', async () => {
    const { token, kilnId, userId } = await registerOwner('9833001104');

    const supRes = await request(app)
      .post('/api/v1/parties')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Dual Supplier & Buyer',
        partyType: 'both',
        openingBalancePaise: 10000,
        supplierOpeningBalancePaise: -25000,
      });
    const partyId = supRes.body.data.party.id;

    // Legacy transaction without ledgerRole -> customer lane only
    await Transaction.create({
      kilnId,
      entryDate: '2026-12-01',
      accountType: 'party',
      accountId: partyId,
      debitPaise: 5000,
      creditPaise: 0,
      refType: 'sale',
      refId: new mongoose.Types.ObjectId(),
      narration: 'Legacy sale',
      createdBy: userId,
    });

    const coalMat = (
      await request(app)
        .post('/api/v1/raw-materials')
        .set('Authorization', `Bearer ${token}`)
        .send({ nameHi: 'कोयला', nameEn: 'Steam Coal', category: 'coal', baseUnit: 'kg', reorderLevel: 500 })
    ).body.data.material;

    const pRes = await request(app)
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${token}`)
      .send({
        supplierId: partyId,
        billNumber: 'BILL-99',
        lines: [{ rawMaterialId: coalMat.id, quantity: 100, ratePerUnitPaise: 1000 }],
        paidNowPaise: 20000,
      });
    expect(pRes.status).toBe(201);

    // 1. raw-materials CSV
    const rmCsv = await request(app)
      .get('/api/v1/exports/csv?dataset=raw-materials')
      .set('Authorization', `Bearer ${token}`);
    expect(rmCsv.status).toBe(200);
    expect(rmCsv.text).toContain('Steam Coal');
    expect(rmCsv.text).toContain('100000');

    // 2. raw-stock-ledger CSV
    const rslCsv = await request(app)
      .get('/api/v1/exports/csv?dataset=raw-stock-ledger')
      .set('Authorization', `Bearer ${token}`);
    expect(rslCsv.status).toBe(200);
    expect(rslCsv.text).toContain('purchase');
    expect(rslCsv.text).toContain('100000');

    // 3. purchases CSV
    const pCsv = await request(app)
      .get('/api/v1/exports/csv?dataset=purchases')
      .set('Authorization', `Bearer ${token}`);
    expect(pCsv.status).toBe(200);
    expect(pCsv.text).toContain('BILL-99');
    expect(pCsv.text).toContain('Dual Supplier & Buyer');
    expect(pCsv.text).toContain('1000.00');

    // 4. parties-outstanding CSV (Customer receivable = 150.00, Supplier payable = 1050.00)
    const poCsv = await request(app)
      .get('/api/v1/exports/csv?dataset=parties-outstanding')
      .set('Authorization', `Bearer ${token}`);
    expect(poCsv.status).toBe(200);
    expect(poCsv.text).toContain('CustomerReceivableRupees');
    expect(poCsv.text).toContain('SupplierPayableRupees');
    expect(poCsv.text).toContain('150.00');
    expect(poCsv.text).toContain('1050.00');

    // 5. transactions CSV includes LedgerRole
    const txCsv = await request(app)
      .get('/api/v1/exports/csv?dataset=transactions')
      .set('Authorization', `Bearer ${token}`);
    expect(txCsv.status).toBe(200);
    expect(txCsv.text).toContain('LedgerRole');
    expect(txCsv.text).toContain('supplier');
    expect(txCsv.text).toContain('customer');

    // 6. Backup summary counts
    const sumRes = await request(app)
      .get('/api/v1/backup/summary')
      .set('Authorization', `Bearer ${token}`);
    expect(sumRes.status).toBe(200);
    expect(sumRes.body.data.counts.rawMaterials).toBe(1);
    expect(sumRes.body.data.counts.rawMaterialMovements).toBe(1);
    expect(sumRes.body.data.counts.purchases).toBe(1);

    // 7. Backup ZIP includes RawMaterial, RawMaterialMovement, Purchase with schemaVersion 2 & valid SHA-256
    const zipRes = await request(app)
      .get('/api/v1/backup/zip')
      .set('Authorization', `Bearer ${token}`)
      .buffer(true)
      .parse(binaryParser);
    expect(zipRes.status).toBe(200);

    const zip = new AdmZip(zipRes.body);
    const manifest = JSON.parse(zip.readAsText('manifest.json'));

    expect(manifest.schemaVersion).toBe(2);
    expect(manifest.counts.rawMaterials).toBe(1);
    expect(manifest.counts.rawMaterialMovements).toBe(1);
    expect(manifest.counts.purchases).toBe(1);

    for (const entryName of [
      'collections/raw_materials.ndjson',
      'collections/raw_material_movements.ndjson',
      'collections/purchases.ndjson',
    ]) {
      const buf = zip.readFile(entryName);
      expect(buf).toBeTruthy();
      const sha = crypto.createHash('sha256').update(buf).digest('hex');
      expect(manifest.sha256[entryName]).toBe(sha);
    }
  });

  it('blocks /fuel-types/seed while autoDeductJalayeeFuel is ON, preserves historical as-of balances on edit/delete, and fails closed if source movement is missing or raced', async () => {
    const { token, kilnId } = await registerOwner('9833001105', 'Jalayee Hardening Kiln');
    const today = getTodayIST();
    const pastDate = shiftDateIST(today, -2);

    // Seed works normally while OFF
    const seedOff = await request(app)
      .post('/api/v1/fuel-types/seed')
      .set('Authorization', `Bearer ${token}`);
    expect(seedOff.status).toBe(200);

    const gherId = (
      await request(app)
        .post('/api/v1/ghers')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Gher H' })
    ).body.data.gher.id;

    const fuels = await FuelType.find({ kilnId, isActive: true }).lean();
    const coalFuel = fuels.find((f) => f.nameEn === 'Coal');
    const woodFuel = fuels.find((f) => f.nameEn === 'Wood');
    const otherFuel = fuels.find((f) => f.nameEn === 'Other Fuel');

    const coalMat = (
      await request(app)
        .post('/api/v1/raw-materials')
        .set('Authorization', `Bearer ${token}`)
        .send({ nameHi: 'कोयला', nameEn: 'Coal Stock', category: 'coal', baseUnit: 'kg', fuelTypeId: coalFuel._id })
    ).body.data.material;
    await request(app)
      .post('/api/v1/raw-materials')
      .set('Authorization', `Bearer ${token}`)
      .send({ nameHi: 'लकड़ी', nameEn: 'Wood Stock', category: 'wood', baseUnit: 'kg', fuelTypeId: woodFuel._id });
    await request(app)
      .post('/api/v1/raw-materials')
      .set('Authorization', `Bearer ${token}`)
      .send({ nameHi: 'अन्य', nameEn: 'Other Stock', category: 'other', baseUnit: 'kg', fuelTypeId: otherFuel._id });

    await request(app)
      .patch('/api/v1/kiln')
      .set('Authorization', `Bearer ${token}`)
      .send({ autoDeductJalayeeFuel: true });

    // Seed blocked while autoDeductJalayeeFuel is ON
    const seedOn = await request(app)
      .post('/api/v1/fuel-types/seed')
      .set('Authorization', `Bearer ${token}`);
    expect(seedOn.status).toBe(400);
    expect(seedOn.body.error.code).toBe('FUEL_INVENTORY_MAPPING_INCOMPLETE');

    // Opening 5000 kg on pastDate
    await request(app)
      .post('/api/v1/raw-stock/opening')
      .set('Authorization', `Bearer ${token}`)
      .send({ rawMaterialId: coalMat.id, entryDate: pastDate, quantity: 5000, unit: 'kg', reason: 'Opening' });

    // Create stock-managed JalayeeEntry on pastDate (2000 kg)
    const jRes = await request(app)
      .post('/api/v1/jalayee')
      .set('Authorization', `Bearer ${token}`)
      .send({
        entryDate: pastDate,
        gherId,
        fuelTypeId: coalFuel._id,
        fuelQuantity: 2000,
        fuelUnit: 'kg',
        stage: 'ongoing',
      });
    expect(jRes.status).toBe(201);
    const jId = jRes.body.data.entry.id;

    // Edit today to 1500 kg -> correction movements dated today IST, so pastDate asOf remains 3000 kg and today is 3500 kg
    const editRes = await request(app)
      .patch(`/api/v1/jalayee/${jId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ fuelQuantity: 1500 });
    expect(editRes.status).toBe(200);

    const revMov = await RawMaterialMovement.findOne({
      kilnId,
      refType: 'jalayee_reversal',
      refId: jId,
      refRevision: 1,
    }).lean();
    const newMov = await RawMaterialMovement.findOne({
      kilnId,
      refType: 'jalayee_entry',
      refId: jId,
      refRevision: 1,
    }).lean();
    expect(revMov.entryDate).toBe(today);
    expect(newMov.entryDate).toBe(today);

    const pastSum = await request(app)
      .get(`/api/v1/raw-stock/summary?asOf=${pastDate}`)
      .set('Authorization', `Bearer ${token}`);
    expect(pastSum.body.data.items[0].balanceMilli).toBe(3000000);

    const todaySum = await request(app)
      .get(`/api/v1/raw-stock/summary?asOf=${today}`)
      .set('Authorization', `Bearer ${token}`);
    expect(todaySum.body.data.items[0].balanceMilli).toBe(3500000);

    // Concurrent PATCH + DELETE on the same entry: at most one succeeds cleanly without duplicate corrections
    const [racePatch, raceDelete] = await Promise.all([
      request(app)
        .patch(`/api/v1/jalayee/${jId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ fuelQuantity: 1000 }),
      request(app)
        .delete(`/api/v1/jalayee/${jId}`)
        .set('Authorization', `Bearer ${token}`),
    ]);
    // After delete wins (either directly or after patch), entry is deleted and stock returns to 5000 kg (never double-reversed)
    if (raceDelete.status === 200) {
      const afterRaceSum = await request(app)
        .get('/api/v1/raw-stock/summary')
        .set('Authorization', `Bearer ${token}`);
      expect(afterRaceSum.body.data.items[0].balanceMilli).toBe(5000000);
    } else {
      // If patch won and delete got 409 CONCURRENT_MODIFICATION, delete now succeeds cleanly
      expect([409, 500]).toContain(raceDelete.status);
      const delNow = await request(app)
        .delete(`/api/v1/jalayee/${jId}`)
        .set('Authorization', `Bearer ${token}`);
      expect(delNow.status).toBe(200);
      const afterCleanDel = await request(app)
        .get('/api/v1/raw-stock/summary')
        .set('Authorization', `Bearer ${token}`);
      expect(afterCleanDel.body.data.items[0].balanceMilli).toBe(5000000);
    }

    // Fail closed when expected source movement is missing
    const j2Res = await request(app)
      .post('/api/v1/jalayee')
      .set('Authorization', `Bearer ${token}`)
      .send({
        gherId,
        fuelTypeId: coalFuel._id,
        fuelQuantity: 500,
        fuelUnit: 'kg',
        stage: 'ongoing',
      });
    const j2Id = j2Res.body.data.entry.id;

    // Simulate missing/corrupted source movement by soft-deleting it directly
    await RawMaterialMovement.updateMany(
      { kilnId, refType: 'jalayee_entry', refId: j2Id },
      { $set: { isDeleted: true, deletedAt: new Date() } }
    );

    const patchMissing = await request(app)
      .patch(`/api/v1/jalayee/${j2Id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ fuelQuantity: 600 });
    expect(patchMissing.status).toBe(409);
    expect(patchMissing.body.error.code).toBe('JALAYEE_STOCK_MOVEMENT_MISSING');

    const delMissing = await request(app)
      .delete(`/api/v1/jalayee/${j2Id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(delMissing.status).toBe(409);
    expect(delMissing.body.error.code).toBe('JALAYEE_STOCK_MOVEMENT_MISSING');

    // Entry j2 remains unmodified and not deleted, and zero reversal movements were created for j2
    const j2Check = await JalayeeEntry.findOne({ _id: j2Id, kilnId }).lean();
    expect(j2Check.fuelQuantityMilli).toBe(500000);
    expect(j2Check.isDeleted).toBe(false);
    expect(await RawMaterialMovement.countDocuments({ kilnId, refId: j2Id, refType: 'jalayee_reversal' })).toBe(0);
  });

  it('keeps JalayeeEntry and stock movements consistent across overlapping PATCHes and preserves historical as-of balances on DELETE', async () => {
    const { token, kilnId } = await registerOwner('9833001106', 'Overlap Patch & Delete Kiln');
    const today = getTodayIST();
    const pastDate = shiftDateIST(today, -3);

    const gherId = (
      await request(app)
        .post('/api/v1/ghers')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Gher Overlap' })
    ).body.data.gher.id;

    const fuels = await FuelType.find({ kilnId, isActive: true }).lean();
    const coalFuel = fuels.find((f) => f.nameEn === 'Coal');
    const woodFuel = fuels.find((f) => f.nameEn === 'Wood');
    const otherFuel = fuels.find((f) => f.nameEn === 'Other Fuel');

    const coalMat = (
      await request(app)
        .post('/api/v1/raw-materials')
        .set('Authorization', `Bearer ${token}`)
        .send({ nameHi: 'कोयला', nameEn: 'Coal Stock', category: 'coal', baseUnit: 'kg', fuelTypeId: coalFuel._id })
    ).body.data.material;
    const woodMat = (
      await request(app)
        .post('/api/v1/raw-materials')
        .set('Authorization', `Bearer ${token}`)
        .send({ nameHi: 'लकड़ी', nameEn: 'Wood Stock', category: 'wood', baseUnit: 'kg', fuelTypeId: woodFuel._id })
    ).body.data.material;
    await request(app)
      .post('/api/v1/raw-materials')
      .set('Authorization', `Bearer ${token}`)
      .send({ nameHi: 'अन्य', nameEn: 'Other Stock', category: 'other', baseUnit: 'kg', fuelTypeId: otherFuel._id });

    await request(app)
      .patch('/api/v1/kiln')
      .set('Authorization', `Bearer ${token}`)
      .send({ autoDeductJalayeeFuel: true });

    // Opening: 5000 kg Coal, 5000 kg Wood on pastDate
    await request(app)
      .post('/api/v1/raw-stock/opening')
      .set('Authorization', `Bearer ${token}`)
      .send({ rawMaterialId: coalMat.id, entryDate: pastDate, quantity: 5000, unit: 'kg', reason: 'Open coal' });
    await request(app)
      .post('/api/v1/raw-stock/opening')
      .set('Authorization', `Bearer ${token}`)
      .send({ rawMaterialId: woodMat.id, entryDate: pastDate, quantity: 5000, unit: 'kg', reason: 'Open wood' });

    // 1. Explicit DELETE historical-balance test
    const oldEntryRes = await request(app)
      .post('/api/v1/jalayee')
      .set('Authorization', `Bearer ${token}`)
      .send({
        entryDate: pastDate,
        gherId,
        fuelTypeId: coalFuel._id,
        fuelQuantity: 1000,
        fuelUnit: 'kg',
        stage: 'ongoing',
      });
    expect(oldEntryRes.status).toBe(201);
    const oldEntryId = oldEntryRes.body.data.entry.id;

    const delRes = await request(app)
      .delete(`/api/v1/jalayee/${oldEntryId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(delRes.status).toBe(200);

    const delRevMov = await RawMaterialMovement.findOne({
      kilnId,
      refType: 'jalayee_reversal',
      refId: oldEntryId,
    }).lean();
    expect(delRevMov.entryDate).toBe(today);

    // Historical asOf pastDate still shows 4000 kg Coal, today shows 5000 kg Coal
    const pastSum = await request(app)
      .get(`/api/v1/raw-stock/summary?asOf=${pastDate}`)
      .set('Authorization', `Bearer ${token}`);
    expect(pastSum.body.data.items.find((i) => i.rawMaterialId === coalMat.id).balanceMilli).toBe(4000000);

    const todaySum = await request(app)
      .get(`/api/v1/raw-stock/summary?asOf=${today}`)
      .set('Authorization', `Bearer ${token}`);
    expect(todaySum.body.data.items.find((i) => i.rawMaterialId === coalMat.id).balanceMilli).toBe(5000000);

    // 2. Overlapping two PATCH requests: one changes fuelTypeId to Wood, one changes fuelQuantity to 800
    const j2Res = await request(app)
      .post('/api/v1/jalayee')
      .set('Authorization', `Bearer ${token}`)
      .send({
        gherId,
        fuelTypeId: coalFuel._id,
        fuelQuantity: 500,
        fuelUnit: 'kg',
        stage: 'ongoing',
      });
    expect(j2Res.status).toBe(201);
    const j2Id = j2Res.body.data.entry.id;

    const [pFuel, pQty] = await Promise.all([
      request(app)
        .patch(`/api/v1/jalayee/${j2Id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ fuelTypeId: woodFuel._id }),
      request(app)
        .patch(`/api/v1/jalayee/${j2Id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ fuelQuantity: 800 }),
    ]);

    const finalEntry = await JalayeeEntry.findOne({ _id: j2Id, kilnId }).lean();
    const finalMovement = await RawMaterialMovement.findOne({
      kilnId,
      refType: 'jalayee_entry',
      refId: j2Id,
      refRevision: finalEntry.stockRevision,
    }).lean();

    // Final entry and final stock-consumption movement must agree 100%
    expect(finalMovement).toBeTruthy();
    expect(String(finalEntry.rawMaterialId)).toBe(String(finalMovement.rawMaterialId));
    expect(finalEntry.fuelQuantityMilli).toBe(Math.abs(finalMovement.originalQuantityMilli));
    expect(finalEntry.fuelUnit).toBe(finalMovement.originalUnit);

    const finalSummary = await request(app)
      .get('/api/v1/raw-stock/summary')
      .set('Authorization', `Bearer ${token}`);
    const finalCoalBal = finalSummary.body.data.items.find((i) => i.rawMaterialId === coalMat.id).balanceMilli;
    const finalWoodBal = finalSummary.body.data.items.find((i) => i.rawMaterialId === woodMat.id).balanceMilli;

    // Exactly one of the two PATCHes succeeded (or if both ran sequentially, revision=2),
    // and Coal + Wood balances always match the final entry's material & quantity
    if (String(finalEntry.fuelTypeId) === String(woodFuel._id)) {
      expect(pFuel.status).toBe(200);
      expect(finalCoalBal).toBe(5000000);
      expect(finalWoodBal).toBe(5000000 - finalEntry.fuelQuantityMilli);
    } else {
      expect(pQty.status).toBe(200);
      expect(finalWoodBal).toBe(5000000);
      expect(finalCoalBal).toBe(5000000 - finalEntry.fuelQuantityMilli);
    }
  });
});
