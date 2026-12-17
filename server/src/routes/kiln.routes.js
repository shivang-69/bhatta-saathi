const express = require('express');
const { z } = require('zod');
const AppError = require('../utils/AppError');
const { Kiln, KILN_TYPES } = require('../models/Kiln');
const { recordAudit } = require('../services/audit.service');
const { validateAllFuelInventoryMappings } = require('../services/fuelInventory.service');
const { authenticate } = require('../middleware/auth');
const { scopeToKiln } = require('../middleware/tenantScope');
const { requireRole } = require('../middleware/roles');
const { validate } = require('../middleware/validate');

const router = express.Router();

const updateKilnSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  kilnType: z.enum(KILN_TYPES).optional(),
  location: z.string().trim().max(200).optional(),
  advanceLimitPaise: z.number().int().positive().nullable().optional(),
  maxPatherQuantityPerEntry: z.number().int().positive().optional(),
  allowJamadarPather: z.boolean().optional(),
  staleEntryDays: z.number().int().positive().optional(),
  maxKachiQuantityPerEntry: z.number().int().positive().optional(),
  allowJamadarKachi: z.boolean().optional(),
  maxNikashiQuantityPerEntry: z.number().int().positive().optional(),
  allowJamadarNikashi: z.boolean().optional(),
  maxKharabaQuantityPerEntry: z.number().int().positive().optional(),
  maxReportRangeDays: z.number().int().positive().optional(),
  allowJamadarJalayee: z.boolean().optional(),
  autoDeductJalayeeFuel: z.boolean().optional(),
  maxFuelQuantityMilliPerEntryByUnit: z
    .object({
      kg: z.number().int().positive().optional(),
      quintal: z.number().int().positive().optional(),
      tonne: z.number().int().positive().optional(),
      other: z.number().int().positive().optional(),
    })
    .optional(),
});

router.use(authenticate, scopeToKiln);

router.get('/', async (req, res, next) => {
  try {
    const kiln = await Kiln.findById(req.kilnId);
    if (!kiln) {
      throw new AppError('Kiln not found', 404, 'NOT_FOUND');
    }
    return res.json({
      success: true,
      data: {
        kiln: {
          id: String(kiln._id),
          name: kiln.name,
          kilnType: kiln.kilnType,
          location: kiln.location,
          settings: {
            currency: kiln.settings?.currency || 'INR',
            timezone: kiln.settings?.timezone || 'Asia/Kolkata',
            advanceLimitPaise: kiln.settings?.advanceLimitPaise ?? null,
            maxPatherQuantityPerEntry: kiln.settings?.maxPatherQuantityPerEntry ?? 100000,
            allowJamadarPather: Boolean(kiln.settings?.allowJamadarPather),
            staleEntryDays: kiln.settings?.staleEntryDays ?? 30,
            maxKachiQuantityPerEntry: kiln.settings?.maxKachiQuantityPerEntry ?? 100000,
            allowJamadarKachi: Boolean(kiln.settings?.allowJamadarKachi),
            maxNikashiQuantityPerEntry: kiln.settings?.maxNikashiQuantityPerEntry ?? 100000,
            allowJamadarNikashi: Boolean(kiln.settings?.allowJamadarNikashi),
            maxKharabaQuantityPerEntry: kiln.settings?.maxKharabaQuantityPerEntry ?? 100000,
            maxReportRangeDays: kiln.settings?.maxReportRangeDays ?? 366,
            allowJamadarJalayee: Boolean(kiln.settings?.allowJamadarJalayee),
            autoDeductJalayeeFuel: Boolean(kiln.settings?.autoDeductJalayeeFuel),
            maxFuelQuantityMilliPerEntryByUnit: {
              kg: kiln.settings?.maxFuelQuantityMilliPerEntryByUnit?.kg ?? 50000000,
              quintal: kiln.settings?.maxFuelQuantityMilliPerEntryByUnit?.quintal ?? 500000,
              tonne: kiln.settings?.maxFuelQuantityMilliPerEntryByUnit?.tonne ?? 50000,
              other: kiln.settings?.maxFuelQuantityMilliPerEntryByUnit?.other ?? 100000000,
            },
          },
        },
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.patch('/', requireRole('owner'), validate(updateKilnSchema), async (req, res, next) => {
  try {
    const kiln = await Kiln.findById(req.kilnId);
    if (!kiln) {
      throw new AppError('Kiln not found', 404, 'NOT_FOUND');
    }

    const before = kiln.toObject({ depopulate: true });
    if (req.body.name !== undefined) kiln.name = req.body.name;
    if (req.body.kilnType !== undefined) kiln.kilnType = req.body.kilnType;
    if (req.body.location !== undefined) kiln.location = req.body.location;
    if (req.body.advanceLimitPaise !== undefined) {
      kiln.settings = kiln.settings || {};
      kiln.settings.advanceLimitPaise = req.body.advanceLimitPaise;
    }
    if (req.body.maxPatherQuantityPerEntry !== undefined) {
      kiln.settings = kiln.settings || {};
      kiln.settings.maxPatherQuantityPerEntry = req.body.maxPatherQuantityPerEntry;
    }
    if (req.body.allowJamadarPather !== undefined) {
      kiln.settings = kiln.settings || {};
      kiln.settings.allowJamadarPather = req.body.allowJamadarPather;
    }
    if (req.body.staleEntryDays !== undefined) {
      kiln.settings = kiln.settings || {};
      kiln.settings.staleEntryDays = req.body.staleEntryDays;
    }
    if (req.body.maxKachiQuantityPerEntry !== undefined) {
      kiln.settings = kiln.settings || {};
      kiln.settings.maxKachiQuantityPerEntry = req.body.maxKachiQuantityPerEntry;
    }
    if (req.body.allowJamadarKachi !== undefined) {
      kiln.settings = kiln.settings || {};
      kiln.settings.allowJamadarKachi = req.body.allowJamadarKachi;
    }
    if (req.body.maxNikashiQuantityPerEntry !== undefined) {
      kiln.settings = kiln.settings || {};
      kiln.settings.maxNikashiQuantityPerEntry = req.body.maxNikashiQuantityPerEntry;
    }
    if (req.body.allowJamadarNikashi !== undefined) {
      kiln.settings = kiln.settings || {};
      kiln.settings.allowJamadarNikashi = req.body.allowJamadarNikashi;
    }
    if (req.body.maxKharabaQuantityPerEntry !== undefined) {
      kiln.settings = kiln.settings || {};
      kiln.settings.maxKharabaQuantityPerEntry = req.body.maxKharabaQuantityPerEntry;
    }
    if (req.body.maxReportRangeDays !== undefined) {
      kiln.settings = kiln.settings || {};
      kiln.settings.maxReportRangeDays = req.body.maxReportRangeDays;
    }
    if (req.body.allowJamadarJalayee !== undefined) {
      kiln.settings = kiln.settings || {};
      kiln.settings.allowJamadarJalayee = req.body.allowJamadarJalayee;
    }
    if (req.body.autoDeductJalayeeFuel !== undefined) {
      if (req.body.autoDeductJalayeeFuel === true) {
        await validateAllFuelInventoryMappings(req.kilnId);
      }
      kiln.settings = kiln.settings || {};
      kiln.settings.autoDeductJalayeeFuel = req.body.autoDeductJalayeeFuel;
    }
    if (req.body.maxFuelQuantityMilliPerEntryByUnit !== undefined) {
      kiln.settings = kiln.settings || {};
      kiln.settings.maxFuelQuantityMilliPerEntryByUnit = {
        kg: kiln.settings?.maxFuelQuantityMilliPerEntryByUnit?.kg ?? 50000000,
        quintal: kiln.settings?.maxFuelQuantityMilliPerEntryByUnit?.quintal ?? 500000,
        tonne: kiln.settings?.maxFuelQuantityMilliPerEntryByUnit?.tonne ?? 50000,
        other: kiln.settings?.maxFuelQuantityMilliPerEntryByUnit?.other ?? 100000000,
        ...req.body.maxFuelQuantityMilliPerEntryByUnit,
      };
    }
    await kiln.save();

    await recordAudit({
      kilnId: req.kilnId,
      actorId: req.user._id,
      action: 'update',
      entity: 'Kiln',
      entityId: kiln._id,
      before,
      after: kiln,
    });

    return res.json({
      success: true,
      data: {
        kiln: {
          id: String(kiln._id),
          name: kiln.name,
          kilnType: kiln.kilnType,
          location: kiln.location,
          settings: {
            currency: kiln.settings?.currency || 'INR',
            timezone: kiln.settings?.timezone || 'Asia/Kolkata',
            advanceLimitPaise: kiln.settings?.advanceLimitPaise ?? null,
            maxPatherQuantityPerEntry: kiln.settings?.maxPatherQuantityPerEntry ?? 100000,
            allowJamadarPather: Boolean(kiln.settings?.allowJamadarPather),
            staleEntryDays: kiln.settings?.staleEntryDays ?? 30,
            maxKachiQuantityPerEntry: kiln.settings?.maxKachiQuantityPerEntry ?? 100000,
            allowJamadarKachi: Boolean(kiln.settings?.allowJamadarKachi),
            maxNikashiQuantityPerEntry: kiln.settings?.maxNikashiQuantityPerEntry ?? 100000,
            allowJamadarNikashi: Boolean(kiln.settings?.allowJamadarNikashi),
            maxKharabaQuantityPerEntry: kiln.settings?.maxKharabaQuantityPerEntry ?? 100000,
            maxReportRangeDays: kiln.settings?.maxReportRangeDays ?? 366,
            allowJamadarJalayee: Boolean(kiln.settings?.allowJamadarJalayee),
            autoDeductJalayeeFuel: Boolean(kiln.settings?.autoDeductJalayeeFuel),
            maxFuelQuantityMilliPerEntryByUnit: {
              kg: kiln.settings?.maxFuelQuantityMilliPerEntryByUnit?.kg ?? 50000000,
              quintal: kiln.settings?.maxFuelQuantityMilliPerEntryByUnit?.quintal ?? 500000,
              tonne: kiln.settings?.maxFuelQuantityMilliPerEntryByUnit?.tonne ?? 50000,
              other: kiln.settings?.maxFuelQuantityMilliPerEntryByUnit?.other ?? 100000000,
            },
          },
        },
      },
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
