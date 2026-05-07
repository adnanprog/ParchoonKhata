const express = require('express');
const db = require('../../config/db');

const router = express.Router();

const parseNumber = (value) => Number(value);

router.get('/', (_req, res) => {
  const headers = db
    .prepare(
      `SELECT gh.id, gh.grn_no, gh.party_id, COALESCE(p.name, gh.supplier_name) AS supplier_name, gh.grn_date, gh.total_amount, gh.created_at
       FROM grn_headers gh
       LEFT JOIN parties p ON p.id = gh.party_id
       ORDER BY gh.id DESC`
    )
    .all();

  res.json({ data: headers });
});

router.get('/next-number', (_req, res) => {
  const row = db
    .prepare(
      `SELECT COALESCE(MAX(CASE WHEN grn_no GLOB '[0-9]*' THEN CAST(grn_no AS INTEGER) END), 0) AS last_no
       FROM grn_headers`
    )
    .get();

  const nextNo = String((row?.last_no || 0) + 1);
  return res.json({ data: { next_grn_no: nextNo } });
});

router.post('/', (req, res) => {
  const { party_id, supplier_name, grn_date, note, lines } = req.body || {};

  if (!grn_date || typeof grn_date !== 'string' || !grn_date.trim()) {
    return res.status(400).json({ error: 'grn_date is required (YYYY-MM-DD)' });
  }

  if (!Array.isArray(lines) || lines.length === 0) {
    return res.status(400).json({ error: 'at least one GRN line is required' });
  }

  const normalizedLines = [];
  for (const line of lines) {
    const itemId = Number(line.item_id);
    const qty = parseNumber(line.qty);
    const rate = parseNumber(line.rate);

    if (!Number.isInteger(itemId) || itemId <= 0) {
      return res.status(400).json({ error: 'each line must include a valid item_id' });
    }

    if (Number.isNaN(qty) || qty <= 0) {
      return res.status(400).json({ error: 'each line must include qty > 0' });
    }

    if (Number.isNaN(rate) || rate < 0) {
      return res.status(400).json({ error: 'each line must include rate >= 0' });
    }

    normalizedLines.push({
      item_id: itemId,
      qty,
      rate,
      amount: qty * rate,
    });
  }

  const findItem = db.prepare('SELECT id, current_stock FROM items WHERE id = ?');
  const findSupplier = db.prepare(`SELECT id FROM parties WHERE id = ? AND type = 'SUPPLIER' AND is_active = 1`);
  const insertHeader = db.prepare(
    `INSERT INTO grn_headers (grn_no, party_id, supplier_name, grn_date, note, total_amount)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  const insertLine = db.prepare(
    `INSERT INTO grn_lines (grn_id, item_id, qty, rate, amount)
     VALUES (?, ?, ?, ?, ?)`
  );
  const updateStock = db.prepare(
    `UPDATE items
     SET current_stock = current_stock + ?, updated_at = datetime('now')
     WHERE id = ?`
  );
  const insertLedger = db.prepare(
    `INSERT INTO stock_ledger (item_id, txn_type, qty_in, qty_out, rate, ref_type, ref_id, txn_date)
     VALUES (?, 'GRN', ?, 0, ?, 'GRN', ?, ?)`
  );

  try {
    const result = db.transaction(() => {
      for (const line of normalizedLines) {
        const item = findItem.get(line.item_id);
        if (!item) {
          throw new Error(`item not found: ${line.item_id}`);
        }
      }

      const totalAmount = normalizedLines.reduce((sum, line) => sum + line.amount, 0);
      const supplierId = party_id ? Number(party_id) : null;
      if (!supplierId || !Number.isInteger(supplierId)) {
        throw new Error('supplier party is required');
      }
      if (!findSupplier.get(supplierId)) {
        throw new Error(`supplier party not found: ${supplierId}`);
      }

      const nextNoRow = db
        .prepare(
          `SELECT COALESCE(MAX(CASE WHEN grn_no GLOB '[0-9]*' THEN CAST(grn_no AS INTEGER) END), 0) AS last_no
           FROM grn_headers`
        )
        .get();
      const autoGrnNo = String((nextNoRow?.last_no || 0) + 1);

      const headerResult = insertHeader.run(
        autoGrnNo,
        supplierId,
        supplier_name ? String(supplier_name).trim() : null,
        grn_date.trim(),
        note ? String(note).trim() : null,
        totalAmount
      );

      const grnId = headerResult.lastInsertRowid;

      for (const line of normalizedLines) {
        insertLine.run(grnId, line.item_id, line.qty, line.rate, line.amount);
        updateStock.run(line.qty, line.item_id);
        insertLedger.run(line.item_id, line.qty, line.rate, grnId, grn_date.trim());
      }

      return { grnId, totalAmount };
    })();

    const created = db
      .prepare(
        `SELECT gh.id, gh.grn_no, gh.party_id, COALESCE(p.name, gh.supplier_name) AS supplier_name, gh.grn_date, gh.note, gh.total_amount, gh.created_at
         FROM grn_headers gh
         LEFT JOIN parties p ON p.id = gh.party_id
         WHERE gh.id = ?`
      )
      .get(result.grnId);

    return res.status(201).json({ data: created });
  } catch (error) {
    if (error && error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'grn_no already exists' });
    }

    if (error && error.message && error.message.startsWith('item not found:')) {
      return res.status(400).json({ error: error.message });
    }
    if (error && error.message && (error.message === 'supplier party is required' || error.message.startsWith('supplier party not found:'))) {
      return res.status(400).json({ error: error.message });
    }

    return res.status(500).json({ error: 'failed to create GRN' });
  }
});

module.exports = router;
