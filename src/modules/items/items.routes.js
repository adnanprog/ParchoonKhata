const express = require('express');
const db = require('../../config/db');

const router = express.Router();

const parseNumber = (value, fallback) => {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }
  return Number(value);
};

const parseId = (value) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    return null;
  }
  return id;
};

const mapItemInput = (body = {}, { partial = false } = {}) => {
  const out = {};

  if (!partial || Object.hasOwn(body, 'barcode') || Object.hasOwn(body, 'sku')) {
    const barcodeInput = Object.hasOwn(body, 'barcode') ? body.barcode : body.sku;
    out.sku = barcodeInput === undefined || barcodeInput === null ? null : String(barcodeInput).trim();
  }

  if (!partial || Object.hasOwn(body, 'name')) {
    if (body.name === undefined || body.name === null || typeof body.name !== 'string' || !body.name.trim()) {
      return { error: 'name is required' };
    }
    out.name = body.name.trim();
  }

  if (!partial || Object.hasOwn(body, 'unit')) {
    out.unit = body.unit && String(body.unit).trim() ? String(body.unit).trim() : 'pcs';
  }
  if (!partial || Object.hasOwn(body, 'sales_price')) out.sales_price = parseNumber(body.sales_price, 0);

  if (!partial || Object.hasOwn(body, 'min_level')) out.min_level = parseNumber(body.min_level, 0);
  if (!partial || Object.hasOwn(body, 'max_level')) out.max_level = parseNumber(body.max_level, 0);
  if (!partial || Object.hasOwn(body, 'reorder_level')) out.reorder_level = parseNumber(body.reorder_level, 0);
  if (!partial || Object.hasOwn(body, 'current_stock')) out.current_stock = parseNumber(body.current_stock, 0);
  if (!partial || Object.hasOwn(body, 'is_active')) {
    out.is_active = body.is_active === undefined ? 1 : Number(body.is_active);
  }

  const numericKeys = ['sales_price', 'min_level', 'max_level', 'reorder_level', 'current_stock', 'is_active'];
  for (const key of numericKeys) {
    if (Object.hasOwn(out, key) && Number.isNaN(out[key])) {
      return { error: 'numeric fields must be valid numbers' };
    }
  }

  for (const key of ['sales_price', 'min_level', 'max_level', 'reorder_level', 'current_stock']) {
    if (Object.hasOwn(out, key) && out[key] < 0) {
      return { error: 'stock and level values cannot be negative' };
    }
  }

  if (Object.hasOwn(out, 'is_active') && ![0, 1].includes(out.is_active)) {
    return { error: 'is_active must be 0 or 1' };
  }

  return { data: out };
};

const getItemById = db.prepare(
  `SELECT i.id, i.sku AS barcode, i.name, i.unit, i.sales_price, i.min_level, i.max_level, i.reorder_level, i.current_stock, i.is_active,
          COALESCE((
            SELECT gl.rate
            FROM grn_lines gl
            JOIN grn_headers gh ON gh.id = gl.grn_id
            WHERE gl.item_id = i.id
            ORDER BY gh.grn_date DESC, gl.id DESC
            LIMIT 1
          ), 0) AS last_purchase_rate
   FROM items i
   WHERE i.id = ?`
);

router.get('/', (req, res) => {
  const { barcode, search } = req.query || {};
  let items = [];

  if (barcode && String(barcode).trim()) {
    items = db
      .prepare(
        `SELECT i.id, i.sku AS barcode, i.name, i.unit, i.sales_price, i.min_level, i.max_level, i.reorder_level, i.current_stock, i.is_active,
                COALESCE((
                  SELECT gl.rate
                  FROM grn_lines gl
                  JOIN grn_headers gh ON gh.id = gl.grn_id
                  WHERE gl.item_id = i.id
                  ORDER BY gh.grn_date DESC, gl.id DESC
                  LIMIT 1
                ), 0) AS last_purchase_rate
         FROM items i
         WHERE i.sku = ?
         ORDER BY i.id DESC`
      )
      .all(String(barcode).trim());
  } else if (search && String(search).trim()) {
    const q = `%${String(search).trim()}%`;
    items = db
      .prepare(
        `SELECT i.id, i.sku AS barcode, i.name, i.unit, i.sales_price, i.min_level, i.max_level, i.reorder_level, i.current_stock, i.is_active,
                COALESCE((
                  SELECT gl.rate
                  FROM grn_lines gl
                  JOIN grn_headers gh ON gh.id = gl.grn_id
                  WHERE gl.item_id = i.id
                  ORDER BY gh.grn_date DESC, gl.id DESC
                  LIMIT 1
                ), 0) AS last_purchase_rate
         FROM items i
         WHERE i.name LIKE ? OR i.sku LIKE ?
         ORDER BY i.id DESC
         LIMIT 50`
      )
      .all(q, q);
  } else {
    items = db
      .prepare(
        `SELECT i.id, i.sku AS barcode, i.name, i.unit, i.sales_price, i.min_level, i.max_level, i.reorder_level, i.current_stock, i.is_active,
                COALESCE((
                  SELECT gl.rate
                  FROM grn_lines gl
                  JOIN grn_headers gh ON gh.id = gl.grn_id
                  WHERE gl.item_id = i.id
                  ORDER BY gh.grn_date DESC, gl.id DESC
                  LIMIT 1
                ), 0) AS last_purchase_rate
         FROM items i
         ORDER BY i.id DESC`
      )
      .all();
  }

  res.json({ data: items });
});

router.get('/:id', (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: 'invalid item id' });
  }

  const item = getItemById.get(id);
  if (!item) {
    return res.status(404).json({ error: 'item not found' });
  }

  return res.json({ data: item });
});

router.post('/', (req, res) => {
  const parsed = mapItemInput(req.body, { partial: false });
  if (parsed.error) {
    return res.status(400).json({ error: parsed.error });
  }

  const payload = parsed.data;

  if (payload.max_level < payload.min_level) {
    return res.status(400).json({ error: 'max_level must be greater than or equal to min_level' });
  }

  if (payload.reorder_level > payload.max_level) {
    return res.status(400).json({ error: 'reorder_level cannot be greater than max_level' });
  }

  try {
    const result = db
      .prepare(
        `INSERT INTO items (sku, name, unit, sales_price, min_level, max_level, reorder_level, current_stock, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        payload.sku,
        payload.name,
        payload.unit,
        payload.sales_price,
        payload.min_level,
        payload.max_level,
        payload.reorder_level,
        payload.current_stock,
        payload.is_active
      );

    const createdItem = getItemById.get(result.lastInsertRowid);
    return res.status(201).json({ data: createdItem });
  } catch (error) {
    if (error && error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'barcode already exists' });
    }

    return res.status(500).json({ error: 'failed to create item' });
  }
});

router.put('/:id', (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: 'invalid item id' });
  }

  const existingItem = getItemById.get(id);
  if (!existingItem) {
    return res.status(404).json({ error: 'item not found' });
  }

  const parsed = mapItemInput(req.body, { partial: true });
  if (parsed.error) {
    return res.status(400).json({ error: parsed.error });
  }

  const input = parsed.data;
  const merged = {
    sku: Object.hasOwn(input, 'sku') ? input.sku : existingItem.barcode,
    name: Object.hasOwn(input, 'name') ? input.name : existingItem.name,
    unit: Object.hasOwn(input, 'unit') ? input.unit : existingItem.unit,
    sales_price: Object.hasOwn(input, 'sales_price') ? input.sales_price : existingItem.sales_price,
    min_level: Object.hasOwn(input, 'min_level') ? input.min_level : existingItem.min_level,
    max_level: Object.hasOwn(input, 'max_level') ? input.max_level : existingItem.max_level,
    reorder_level: Object.hasOwn(input, 'reorder_level') ? input.reorder_level : existingItem.reorder_level,
    current_stock: Object.hasOwn(input, 'current_stock') ? input.current_stock : existingItem.current_stock,
    is_active: Object.hasOwn(input, 'is_active') ? input.is_active : existingItem.is_active,
  };

  if (merged.max_level < merged.min_level) {
    return res.status(400).json({ error: 'max_level must be greater than or equal to min_level' });
  }

  if (merged.reorder_level > merged.max_level) {
    return res.status(400).json({ error: 'reorder_level cannot be greater than max_level' });
  }

  try {
    db.prepare(
      `UPDATE items
       SET sku = ?, name = ?, unit = ?, sales_price = ?, min_level = ?, max_level = ?, reorder_level = ?,
           current_stock = ?, is_active = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      merged.sku,
      merged.name,
      merged.unit,
      merged.sales_price,
      merged.min_level,
      merged.max_level,
      merged.reorder_level,
      merged.current_stock,
      merged.is_active,
      id
    );

    const updatedItem = getItemById.get(id);
    return res.json({ data: updatedItem });
  } catch (error) {
    if (error && error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'barcode already exists' });
    }

    return res.status(500).json({ error: 'failed to update item' });
  }
});

router.delete('/:id', (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: 'invalid item id' });
  }

  const existingItem = getItemById.get(id);
  if (!existingItem) {
    return res.status(404).json({ error: 'item not found' });
  }

  const grnRef = db
    .prepare('SELECT COUNT(1) AS count FROM grn_lines WHERE item_id = ?')
    .get(id);
  const salesRef = db
    .prepare('SELECT COUNT(1) AS count FROM sales_lines WHERE item_id = ?')
    .get(id);

  if (grnRef.count > 0 || salesRef.count > 0) {
    return res.status(409).json({
      error: 'item cannot be deleted because related GRN or Sales entries exist',
      references: {
        grn_lines: grnRef.count,
        sales_lines: salesRef.count,
      },
    });
  }

  db.prepare('DELETE FROM items WHERE id = ?').run(id);
  return res.json({ message: 'item deleted successfully' });
});

module.exports = router;
