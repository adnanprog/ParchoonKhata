const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const dbPath = process.env.DB_PATH
  ? path.resolve(__dirname, '..', '..', process.env.DB_PATH)
  : path.resolve(__dirname, '..', '..', '..', 'database', 'app.db');

const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const db = new Database(dbPath);

// Keep foreign keys enforced for relational integrity.
db.pragma('foreign_keys = ON');

const hasCoreTables = db
  .prepare(
    `SELECT COUNT(1) AS count
     FROM sqlite_master
     WHERE type = 'table'
       AND name IN ('items', 'grn_headers', 'grn_lines', 'sales_headers', 'sales_lines', 'stock_ledger')`
  )
  .get();

if (Number(hasCoreTables?.count || 0) < 6) {
  const schemaCandidates = [
    path.resolve(process.cwd(), '..', 'database', 'schema.sqlite.sql'),
    path.resolve(process.cwd(), 'database', 'schema.sqlite.sql'),
    path.resolve(__dirname, '..', '..', 'database', 'schema.sqlite.sql'),
  ];
  const schemaPath = schemaCandidates.find((p) => fs.existsSync(p));
  const schemaSql = schemaPath
    ? fs.readFileSync(schemaPath, 'utf8')
    : `
CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sku TEXT UNIQUE,
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'pcs',
  sales_price REAL NOT NULL DEFAULT 0 CHECK (sales_price >= 0),
  min_level REAL NOT NULL DEFAULT 0 CHECK (min_level >= 0),
  max_level REAL NOT NULL DEFAULT 0 CHECK (max_level >= min_level),
  reorder_level REAL NOT NULL DEFAULT 0 CHECK (reorder_level >= 0 AND reorder_level <= max_level),
  current_stock REAL NOT NULL DEFAULT 0 CHECK (current_stock >= 0),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_items_name ON items(name);

CREATE TABLE IF NOT EXISTS parties (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL CHECK (type IN ('CUSTOMER','SUPPLIER')),
  name TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_parties_type_name ON parties(type, name);

CREATE TABLE IF NOT EXISTS grn_headers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  grn_no TEXT NOT NULL UNIQUE,
  party_id INTEGER,
  supplier_name TEXT,
  grn_date TEXT NOT NULL,
  note TEXT,
  total_amount REAL NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (party_id) REFERENCES parties(id) ON UPDATE CASCADE ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_grn_date ON grn_headers(grn_date);

CREATE TABLE IF NOT EXISTS grn_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  grn_id INTEGER NOT NULL,
  item_id INTEGER NOT NULL,
  qty REAL NOT NULL CHECK (qty > 0),
  rate REAL NOT NULL CHECK (rate >= 0),
  amount REAL NOT NULL CHECK (amount >= 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (grn_id) REFERENCES grn_headers(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  FOREIGN KEY (item_id) REFERENCES items(id) ON UPDATE CASCADE ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_grn_lines_grn_id ON grn_lines(grn_id);
CREATE INDEX IF NOT EXISTS idx_grn_lines_item_id ON grn_lines(item_id);

CREATE TABLE IF NOT EXISTS sales_headers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bill_no TEXT NOT NULL UNIQUE,
  party_id INTEGER,
  sale_date TEXT NOT NULL,
  payment_mode TEXT NOT NULL DEFAULT 'CASH'
    CHECK (payment_mode IN ('CASH','CARD','MOBILE','CREDIT')),
  note TEXT,
  total_amount REAL NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (party_id) REFERENCES parties(id) ON UPDATE CASCADE ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_sale_date ON sales_headers(sale_date);

CREATE TABLE IF NOT EXISTS sales_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sale_id INTEGER NOT NULL,
  item_id INTEGER NOT NULL,
  qty REAL NOT NULL CHECK (qty > 0),
  rate REAL NOT NULL CHECK (rate >= 0),
  amount REAL NOT NULL CHECK (amount >= 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (sale_id) REFERENCES sales_headers(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  FOREIGN KEY (item_id) REFERENCES items(id) ON UPDATE CASCADE ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_sales_lines_sale_id ON sales_lines(sale_id);
CREATE INDEX IF NOT EXISTS idx_sales_lines_item_id ON sales_lines(item_id);

CREATE TABLE IF NOT EXISTS stock_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,
  txn_type TEXT NOT NULL CHECK (txn_type IN ('OPENING','GRN','SALE','ADJUST')),
  qty_in REAL NOT NULL DEFAULT 0 CHECK (qty_in >= 0),
  qty_out REAL NOT NULL DEFAULT 0 CHECK (qty_out >= 0),
  rate REAL,
  ref_type TEXT NOT NULL CHECK (ref_type IN ('ITEM','GRN','SALE','ADJUST')),
  ref_id INTEGER NOT NULL,
  txn_date TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (item_id) REFERENCES items(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CHECK (NOT (qty_in > 0 AND qty_out > 0))
);
CREATE INDEX IF NOT EXISTS idx_stock_ledger_item_date ON stock_ledger(item_id, txn_date);
`;
  db.exec(schemaSql);
}

// Lightweight auto-migration for local SQLite deployments.
db.exec(`
CREATE TABLE IF NOT EXISTS parties (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL CHECK (type IN ('CUSTOMER','SUPPLIER')),
  name TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_parties_type_name ON parties(type, name);
`);

const grnCols = db.prepare(`PRAGMA table_info(grn_headers)`).all();
if (!grnCols.some((col) => col.name === 'party_id')) {
  db.exec(`ALTER TABLE grn_headers ADD COLUMN party_id INTEGER REFERENCES parties(id) ON UPDATE CASCADE ON DELETE RESTRICT`);
}

const salesCols = db.prepare(`PRAGMA table_info(sales_headers)`).all();
if (!salesCols.some((col) => col.name === 'party_id')) {
  db.exec(`ALTER TABLE sales_headers ADD COLUMN party_id INTEGER REFERENCES parties(id) ON UPDATE CASCADE ON DELETE RESTRICT`);
}

const itemCols = db.prepare(`PRAGMA table_info(items)`).all();
if (!itemCols.some((col) => col.name === 'sales_price')) {
  db.exec(`ALTER TABLE items ADD COLUMN sales_price REAL NOT NULL DEFAULT 0`);
}

module.exports = db;
