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
  if (!schemaPath) {
    throw new Error('schema.sqlite.sql not found in expected locations');
  }
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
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
