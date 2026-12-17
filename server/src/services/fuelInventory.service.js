const AppError = require('../utils/AppError');
const { FuelType } = require('../models/FuelType');
const { RawMaterial } = require('../models/RawMaterial');
const { JalayeeEntry } = require('../models/JalayeeEntry');
const {
  resolveConversionFactor,
  convertQuantityMilliToBase,
} = require('../utils/unitConversion');

/**
 * Validate that every active FuelType in the kiln has an active mapped RawMaterial
 * and valid unit conversions for its defaultUnit and all units used by existing Jalayee entries.
 */
async function validateAllFuelInventoryMappings(
  kilnId,
  {
    overrideFuelType = null,
    excludeFuelTypeId = null,
    overrideMaterial = null,
  } = {}
) {
  const fuelTypes = await FuelType.find({ kilnId, isActive: true }).lean();
  let effectiveFuelTypes = fuelTypes.filter(
    (ft) => !excludeFuelTypeId || String(ft._id) !== String(excludeFuelTypeId)
  );
  if (overrideFuelType) {
    const idx = effectiveFuelTypes.findIndex(
      (ft) => String(ft._id) === String(overrideFuelType._id)
    );
    if (overrideFuelType.isActive) {
      if (idx >= 0) effectiveFuelTypes[idx] = overrideFuelType;
      else effectiveFuelTypes.push(overrideFuelType);
    } else if (idx >= 0) {
      effectiveFuelTypes.splice(idx, 1);
    }
  }

  const materials = await RawMaterial.find({
    kilnId,
    isActive: true,
    fuelTypeId: { $ne: null },
  }).lean();
  let effectiveMaterials = [...materials];
  if (overrideMaterial) {
    const mIdx = effectiveMaterials.findIndex(
      (m) => String(m._id) === String(overrideMaterial._id)
    );
    if (overrideMaterial.isActive && overrideMaterial.fuelTypeId) {
      if (mIdx >= 0) effectiveMaterials[mIdx] = overrideMaterial;
      else effectiveMaterials.push(overrideMaterial);
    } else if (mIdx >= 0) {
      effectiveMaterials.splice(mIdx, 1);
    }
  }

  const materialByFuelId = new Map(
    effectiveMaterials.map((m) => [String(m.fuelTypeId), m])
  );

  for (const ft of effectiveFuelTypes) {
    const mat = materialByFuelId.get(String(ft._id));
    if (!mat) {
      throw new AppError(
        `Active raw material mapping missing for fuel type "${ft.nameEn}"`,
        400,
        'FUEL_INVENTORY_MAPPING_INCOMPLETE'
      );
    }

    const usedUnits = await JalayeeEntry.distinct('fuelUnit', {
      kilnId,
      fuelTypeId: ft._id,
    });
    const unitsToCheck = [...new Set([ft.defaultUnit, ...usedUnits])];

    for (const u of unitsToCheck) {
      try {
        resolveConversionFactor({
          fromUnit: u,
          baseUnit: mat.baseUnit,
          unitConversions: mat.unitConversions,
        });
      } catch (err) {
        throw new AppError(
          `Conversion from "${u}" to "${mat.baseUnit}" is not configured for fuel type "${ft.nameEn}"`,
          400,
          'FUEL_INVENTORY_MAPPING_INCOMPLETE'
        );
      }
    }
  }
}

/**
 * Resolve the active RawMaterial mapped to a FuelType and convert fuelQuantityMilli
 * to the material's canonical baseUnit milli-units.
 */
async function resolveFuelMaterialAndConvert({
  kilnId,
  fuelTypeId,
  fuelQuantityMilli,
  fuelUnit,
  session = null,
}) {
  const material = await RawMaterial.findOne({
    kilnId,
    fuelTypeId,
    isActive: true,
  })
    .session(session || null)
    .lean();
  if (!material) {
    throw new AppError(
      'Active raw material mapping not found for this fuel type',
      400,
      'FUEL_MATERIAL_NOT_MAPPED'
    );
  }

  const baseQuantityMilli = convertQuantityMilliToBase({
    quantityMilli: fuelQuantityMilli,
    fromUnit: fuelUnit,
    baseUnit: material.baseUnit,
    unitConversions: material.unitConversions,
  });

  return { material, baseQuantityMilli };
}

module.exports = {
  validateAllFuelInventoryMappings,
  resolveFuelMaterialAndConvert,
};
