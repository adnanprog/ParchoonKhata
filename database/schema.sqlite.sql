-- Inventory Reorder App - SQLite Schema
-- Works with Expo SQLite / SQLite 3

PRAGMA foreign_keys = ON;

DROP VIEW IF EXISTS v_low_stock;
DROP TABLE IF EXISTS stock_ledger;
DROP TABLE IF EXISTS sales_lines;
DROP TABLE IF EXISTS sales_headers;
DROP TABLE IF EXISTS grn_lines;
DROP TABLE IF EXISTS grn_headers;
DROP TABLE IF EXISTS parties;
DROP TABLE IF EXISTS items;

CREATE TABLE items (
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

CREATE INDEX idx_items_name ON items(name);

CREATE TABLE parties (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL CHECK (type IN ('CUSTOMER','SUPPLIER')),
  name TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_parties_type_name ON parties(type, name);

CREATE TABLE grn_headers (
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

CREATE INDEX idx_grn_date ON grn_headers(grn_date);

CREATE TABLE grn_lines (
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

CREATE INDEX idx_grn_lines_grn_id ON grn_lines(grn_id);
CREATE INDEX idx_grn_lines_item_id ON grn_lines(item_id);

CREATE TABLE sales_headers (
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

CREATE INDEX idx_sale_date ON sales_headers(sale_date);

CREATE TABLE sales_lines (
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

CREATE INDEX idx_sales_lines_sale_id ON sales_lines(sale_id);
CREATE INDEX idx_sales_lines_item_id ON sales_lines(item_id);

CREATE TABLE stock_ledger (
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

CREATE INDEX idx_stock_ledger_item_date ON stock_ledger(item_id, txn_date);

CREATE VIEW v_low_stock AS
SELECT
  i.id,
  i.sku,
  i.name,
  i.unit,
  i.current_stock,
  i.reorder_level,
  i.max_level,
  (i.max_level - i.current_stock) AS suggested_reorder_qty
FROM items i
WHERE i.is_active = 1
  AND i.current_stock <= i.reorder_level;
