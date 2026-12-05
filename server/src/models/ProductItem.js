const mongoose = require('mongoose');
const softDeletePlugin = require('../db/softDeletePlugin');
const { tenantPlugin } = require('../db/tenantPlugin');

const productItemSchema = new mongoose.Schema(
  {
    nameHi: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    nameEn: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 200,
      default: '',
    },
    unit: {
      type: String,
      enum: ['brick'],
      default: 'brick',
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

productItemSchema.plugin(softDeletePlugin);
productItemSchema.plugin(tenantPlugin);

productItemSchema.index({ kilnId: 1, isActive: 1 });

const ProductItem = mongoose.model('ProductItem', productItemSchema);

const DEFAULT_PRODUCT_ITEMS = [
  { nameHi: 'अव्वल ईंट', nameEn: 'First Class Brick', note: 'Standard 9x4.5x3"', unit: 'brick' },
  { nameHi: 'दोयम ईंट', nameEn: 'Second Class Brick', note: 'Standard', unit: 'brick' },
  { nameHi: 'चटका ईंट', nameEn: 'Over-burnt Brick', note: 'Chatka', unit: 'brick' },
];

async function seedDefaultProductItems(kilnId, session = null) {
  const existingCount = await ProductItem.countDocuments({ kilnId }).session(session || null);
  if (existingCount > 0) return;

  const docs = DEFAULT_PRODUCT_ITEMS.map((item) => ({
    ...item,
    kilnId,
    isActive: true,
  }));

  if (session) {
    await ProductItem.create(docs, { session, ordered: true });
  } else {
    await ProductItem.create(docs);
  }
}

module.exports = { ProductItem, DEFAULT_PRODUCT_ITEMS, seedDefaultProductItems };
