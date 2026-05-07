const express = require('express');
const db = require('../../config/db');

const router = express.Router();

const parseNumber = (value) => Number(value);

router.get('/', (_req, res) => {
  const headers = db
    .prepare(
      `SELECT sh.id, sh.bill_no, sh.party_id, p.name AS customer_name, sh.sale_date, sh.payment_mode, sh.total_amount, sh.created_at
       FROM sales_headers sh
       LEFT JOIN parties p ON p.id = sh.party_id
       ORDER BY sh.id DESC`
    )
    .all();

  res.json({ data: headers });
});

router.get('/next-number', (_req, res) => {
  const row = db
    .prepare(
      `SELECT COALESCE(MAX(CASE WHEN bill_no GLOB '[0-9]*' THEN CAST(bill_no AS INTEGER) END), 0) AS last_no
       FROM sales_headers`
    )
    .get();

  const nextNo = String((row?.last_no || 0) + 1);
  return res.json({ data: { next_bill_no: nextNo } });
});

router.post('/', (req, res) => {
  const { party_id, sale_date, payment_mode, note, lines } = req.body || {};

  if (!sale_date || typeof sale_date !== 'string' || !sale_date.trim()) {
    return res.status(400).json({ error: 'sale_date is required (YYYY-MM-DD)' });
  }

  const mode = payment_mode ? String(payment_mode).trim().toUpperCase() : 'CASH';
  if (!['CASH', 'CARD', 'MOBILE', 'CREDIT'].includes(mode)) {
    return res.status(400).json({ error: 'payment_mode must be CASH, CARD, MOBILE, or CREDIT' });
  }

  if (!Array.isArray(lines) || lines.length === 0) {
    return res.status(400).json({ error: 'at least one sales line is required' });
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

    normalizedLines.push({ item_id: itemId, qty, rate, amount: qty * rate });
  }

  const findItem = db.prepare('SELECT id, current_stock FROM items WHERE id = ?');
  const findCustomer = db.prepare(`SELECT id FROM parties WHERE id = ? AND type = 'CUSTOMER' AND is_active = 1`);
  const insertHeader = db.prepare(
    `INSERT INTO sales_headers (bill_no, party_id, sale_date, payment_mode, note, total_amount)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  const insertLine = db.prepare(
    `INSERT INTO sales_lines (sale_id, item_id, qty, rate, amount)
     VALUES (?, ?, ?, ?, ?)`
  );
  const updateStock = db.prepare(
    `UPDATE items
     SET current_stock = current_stock - ?, updated_at = datetime('now')
     WHERE id = ?`
  );
  const insertLedger = db.prepare(
    `INSERT INTO stock_ledger (item_id, txn_type, qty_in, qty_out, rate, ref_type, ref_id, txn_date)
     VALUES (?, 'SALE', 0, ?, ?, 'SALE', ?, ?)`
  );

  try {
    const result = db.transaction(() => {
      for (const line of normalizedLines) {
        const item = findItem.get(line.item_id);
        if (!item) throw new Error(`item not found: ${line.item_id}`);
        if (Number(item.current_stock) < line.qty) {
          throw new Error(`insufficient stock for item_id ${line.item_id}`);
        }
      }

      const totalAmount = normalizedLines.reduce((sum, line) => sum + line.amount, 0);
      const customerId = party_id === null || party_id === undefined || party_id === '' ? null : Number(party_id);
      if (customerId !== null) {
        if (!Number.isInteger(customerId)) throw new Error('customer party id is invalid');
        if (!findCustomer.get(customerId)) throw new Error(`customer party not found: ${customerId}`);
      }
      const nextNoRow = db
        .prepare(
          `SELECT COALESCE(MAX(CASE WHEN bill_no GLOB '[0-9]*' THEN CAST(bill_no AS INTEGER) END), 0) AS last_no
           FROM sales_headers`
        )
        .get();
      const autoBillNo = String((nextNoRow?.last_no || 0) + 1);

      const headerResult = insertHeader.run(
        autoBillNo,
        customerId,
        sale_date.trim(),
        mode,
        note ? String(note).trim() : null,
        totalAmount
      );

      const saleId = headerResult.lastInsertRowid;
      for (const line of normalizedLines) {
        insertLine.run(saleId, line.item_id, line.qty, line.rate, line.amount);
        updateStock.run(line.qty, line.item_id);
        insertLedger.run(line.item_id, line.qty, line.rate, saleId, sale_date.trim());
      }

      return { saleId };
    })();

    const created = db
      .prepare(
        `SELECT sh.id, sh.bill_no, sh.party_id, p.name AS customer_name, sh.sale_date, sh.payment_mode, sh.note, sh.total_amount, sh.created_at
         FROM sales_headers sh
         LEFT JOIN parties p ON p.id = sh.party_id
         WHERE sh.id = ?`
      )
      .get(result.saleId);

    return res.status(201).json({ data: created });
  } catch (error) {
    if (error?.message?.startsWith('item not found:')) {
      return res.status(400).json({ error: error.message });
    }
    if (error?.message?.startsWith('insufficient stock for item_id')) {
      return res.status(400).json({ error: error.message });
    }
    if (error?.message === 'customer party id is invalid' || error?.message?.startsWith('customer party not found:')) {
      return res.status(400).json({ error: error.message });
    }
    if (error?.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'bill_no already exists' });
    }

    return res.status(500).json({ error: 'failed to create sale' });
  }
});

module.exports = router;
