const express = require('express');
const { z } = require('zod');
const AppError = require('../utils/AppError');
const { Kiln, KILN_TYPES } = require('../models/Kiln');
const { recordAudit } = require('../services/audit.service');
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
          },
        },
      },
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
