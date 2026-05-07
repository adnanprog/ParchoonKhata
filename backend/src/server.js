require('dotenv').config();
const express = require('express');
const PDFDocument = require('pdfkit');
const itemsRouter = require('./modules/items/items.routes');
const grnRouter = require('./modules/grn/grn.routes');
const salesRouter = require('./modules/sales/sales.routes');
const partiesRouter = require('./modules/parties/parties.routes');

const app = express();
const port = Number(process.env.PORT || 4000);

app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.get('/dashboard/summary', (_req, res) => {
  const db = require('./config/db');
  const today = new Date().toISOString().slice(0, 10);

  const sales = db
    .prepare(
      `SELECT COALESCE(SUM(total_amount), 0) AS total, COUNT(*) AS count
       FROM sales_headers
       WHERE sale_date = ?`
    )
    .get(today);

  const purchase = db
    .prepare(
      `SELECT COALESCE(SUM(total_amount), 0) AS total, COUNT(*) AS count
       FROM grn_headers
       WHERE grn_date = ?`
    )
    .get(today);

  const lowStockItems = db
    .prepare(
      `SELECT
         id,
         sku AS barcode,
         name,
         unit,
         current_stock,
         reorder_level,
         max_level,
         (max_level - current_stock) AS suggested_reorder_qty
       FROM items
       WHERE is_active = 1
         AND current_stock < reorder_level
       ORDER BY (reorder_level - current_stock) DESC, name ASC`
    )
    .all();

  res.json({
    data: {
      date: today,
      today_sales_total: Number(sales.total || 0),
      today_sales_count: Number(sales.count || 0),
      today_purchase_total: Number(purchase.total || 0),
      today_purchase_count: Number(purchase.count || 0),
      low_stock_items: lowStockItems,
    },
  });
});

app.get('/dashboard/reorder-items', (req, res) => {
  const db = require('./config/db');
  const requestedPage = Math.max(Number(req.query.page || 1), 1);
  const limit = Math.max(Number(req.query.limit || 5), 1);

  const totalRow = db
    .prepare(
      `SELECT COUNT(*) AS total
       FROM items
       WHERE is_active = 1
         AND current_stock < reorder_level`
    )
    .get();

  const totalItems = Number(totalRow?.total || 0);
  const totalPages = Math.max(Math.ceil(totalItems / limit), 1);
  const page = Math.min(requestedPage, totalPages);
  const offset = (page - 1) * limit;

  const items = db
    .prepare(
      `SELECT
         id,
         sku AS barcode,
         name,
         unit,
         current_stock,
         reorder_level,
         max_level,
         (max_level - current_stock) AS suggested_reorder_qty
       FROM items
       WHERE is_active = 1
         AND current_stock < reorder_level
       ORDER BY (reorder_level - current_stock) DESC, name ASC
       LIMIT ? OFFSET ?`
    )
    .all(limit, offset);

  res.json({
    data: {
      page,
      limit,
      total_items: totalItems,
      total_pages: totalPages,
      items,
    },
  });
});

app.get('/dashboard/reorder-items/pdf', (_req, res) => {
  const db = require('./config/db');
  const today = new Date().toISOString().slice(0, 10);
  const items = db
    .prepare(
      `SELECT
         name,
         sku AS barcode,
         unit,
         current_stock,
         reorder_level,
         max_level,
         (max_level - current_stock) AS suggested_reorder_qty
       FROM items
       WHERE is_active = 1
         AND current_stock < reorder_level
       ORDER BY (reorder_level - current_stock) DESC, name ASC`
    )
    .all();

  const doc = new PDFDocument({ margin: 40 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="reorder-items-${today}.pdf"`
  );
  doc.pipe(res);

  doc.fontSize(18).text('Reorder Items Report');
  doc.moveDown(0.2);
  doc.fontSize(11).text(`Date: ${today}`);
  doc.moveDown();

  if (!items.length) {
    doc.fontSize(12).text('No reorder items for today.');
  } else {
    items.forEach((item, index) => {
      doc
        .fontSize(12)
        .text(`${index + 1}. ${item.name} (${item.barcode || '-'})`);
      doc
        .fontSize(10)
        .fillColor('#444444')
        .text(
          `Stock: ${item.current_stock} ${item.unit} | Reorder: ${item.reorder_level} | Suggested: ${item.suggested_reorder_qty}`
        )
        .fillColor('#000000');
      doc.moveDown(0.4);
    });
  }

  doc.end();
});

app.use('/items', itemsRouter);
app.use('/parties', partiesRouter);
app.use('/grn', grnRouter);
app.use('/sales', salesRouter);

app.listen(port, () => {
  console.log(`API running on http://localhost:${port}`);
});
