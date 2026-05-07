const express = require('express');
const db = require('../../config/db');

const router = express.Router();

const parseId = (value) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) return null;
  return id;
};

const normalizeType = (value) => String(value || '').trim().toUpperCase();

const getPartyById = db.prepare(
  `SELECT id, type, name, phone, address, is_active, created_at
   FROM parties
   WHERE id = ?`
);

router.get('/', (req, res) => {
  const type = normalizeType(req.query?.type);
  const search = String(req.query?.search || '').trim();

  if (type && !['CUSTOMER', 'SUPPLIER'].includes(type)) {
    return res.status(400).json({ error: 'type must be CUSTOMER or SUPPLIER' });
  }

  let rows = [];
  if (type && search) {
    rows = db.prepare(
      `SELECT id, type, name, phone, address, is_active, created_at
       FROM parties
       WHERE type = ? AND (name LIKE ? OR phone LIKE ?)
       ORDER BY name ASC`
    ).all(type, `%${search}%`, `%${search}%`);
  } else if (type) {
    rows = db.prepare(
      `SELECT id, type, name, phone, address, is_active, created_at
       FROM parties
       WHERE type = ?
       ORDER BY name ASC`
    ).all(type);
  } else if (search) {
    rows = db.prepare(
      `SELECT id, type, name, phone, address, is_active, created_at
       FROM parties
       WHERE name LIKE ? OR phone LIKE ?
       ORDER BY type ASC, name ASC`
    ).all(`%${search}%`, `%${search}%`);
  } else {
    rows = db.prepare(
      `SELECT id, type, name, phone, address, is_active, created_at
       FROM parties
       ORDER BY type ASC, name ASC`
    ).all();
  }

  return res.json({ data: rows });
});

router.post('/', (req, res) => {
  const type = normalizeType(req.body?.type);
  const name = String(req.body?.name || '').trim();
  const phone = req.body?.phone ? String(req.body.phone).trim() : null;
  const address = req.body?.address ? String(req.body.address).trim() : null;

  if (!['CUSTOMER', 'SUPPLIER'].includes(type)) {
    return res.status(400).json({ error: 'type must be CUSTOMER or SUPPLIER' });
  }
  if (!name) {
    return res.status(400).json({ error: 'name is required' });
  }

  const result = db.prepare(
    `INSERT INTO parties (type, name, phone, address, is_active)
     VALUES (?, ?, ?, ?, 1)`
  ).run(type, name, phone, address);

  const created = getPartyById.get(result.lastInsertRowid);
  return res.status(201).json({ data: created });
});

router.put('/:id', (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid party id' });

  const existing = getPartyById.get(id);
  if (!existing) return res.status(404).json({ error: 'party not found' });

  const nextType = req.body?.type ? normalizeType(req.body.type) : existing.type;
  const nextName = Object.hasOwn(req.body || {}, 'name') ? String(req.body.name || '').trim() : existing.name;
  const nextPhone = Object.hasOwn(req.body || {}, 'phone') ? (req.body.phone ? String(req.body.phone).trim() : null) : existing.phone;
  const nextAddress = Object.hasOwn(req.body || {}, 'address') ? (req.body.address ? String(req.body.address).trim() : null) : existing.address;
  const nextActive = Object.hasOwn(req.body || {}, 'is_active') ? Number(req.body.is_active) : existing.is_active;

  if (!['CUSTOMER', 'SUPPLIER'].includes(nextType)) {
    return res.status(400).json({ error: 'type must be CUSTOMER or SUPPLIER' });
  }
  if (!nextName) {
    return res.status(400).json({ error: 'name is required' });
  }
  if (![0, 1].includes(nextActive)) {
    return res.status(400).json({ error: 'is_active must be 0 or 1' });
  }

  db.prepare(
    `UPDATE parties
     SET type = ?, name = ?, phone = ?, address = ?, is_active = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(nextType, nextName, nextPhone, nextAddress, nextActive, id);

  const updated = getPartyById.get(id);
  return res.json({ data: updated });
});

router.delete('/:id', (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid party id' });

  const existing = getPartyById.get(id);
  if (!existing) return res.status(404).json({ error: 'party not found' });

  const grnRef = db.prepare('SELECT COUNT(1) AS count FROM grn_headers WHERE party_id = ?').get(id);
  const salesRef = db.prepare('SELECT COUNT(1) AS count FROM sales_headers WHERE party_id = ?').get(id);
  if (grnRef.count > 0 || salesRef.count > 0) {
    return res.status(409).json({
      error: 'party cannot be deleted because related GRN or Sales entries exist',
      references: {
        grn_headers: grnRef.count,
        sales_headers: salesRef.count,
      },
    });
  }

  db.prepare('DELETE FROM parties WHERE id = ?').run(id);
  return res.json({ message: 'party deleted successfully' });
});

module.exports = router;
