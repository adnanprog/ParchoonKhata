-- Inventory Reorder App - MySQL Schema
-- Tested for MySQL 8+

CREATE DATABASE IF NOT EXISTS inventory_reorder_app
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE inventory_reorder_app;

SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS stock_ledger;
DROP TABLE IF EXISTS sales_lines;
DROP TABLE IF EXISTS sales_headers;
DROP TABLE IF EXISTS grn_lines;
DROP TABLE IF EXISTS grn_headers;
DROP TABLE IF EXISTS parties;
DROP TABLE IF EXISTS items;

SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  sku VARCHAR(60) NULL,
  name VARCHAR(150) NOT NULL,
  unit VARCHAR(20) NOT NULL DEFAULT 'pcs',
  sales_price DECIMAL(12,2) NOT NULL DEFAULT 0,
  min_level DECIMAL(12,3) NOT NULL DEFAULT 0,
  max_level DECIMAL(12,3) NOT NULL DEFAULT 0,
  reorder_level DECIMAL(12,3) NOT NULL DEFAULT 0,
  current_stock DECIMAL(12,3) NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_items_sku (sku),
  KEY idx_items_name (name),
  CONSTRAINT chk_items_levels
    CHECK (sales_price >= 0 AND min_level >= 0 AND max_level >= 0 AND reorder_level >= 0 AND current_stock >= 0),
  CONSTRAINT chk_items_min_max
    CHECK (max_level >= min_level),
  CONSTRAINT chk_items_reorder_max
    CHECK (reorder_level <= max_level)
) ENGINE=InnoDB;

CREATE TABLE parties (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  type ENUM('CUSTOMER','SUPPLIER') NOT NULL,
  name VARCHAR(150) NOT NULL,
  phone VARCHAR(30) NULL,
  address VARCHAR(255) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_parties_type_name (type, name)
) ENGINE=InnoDB;

CREATE TABLE grn_headers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  grn_no VARCHAR(40) NOT NULL,
  party_id BIGINT UNSIGNED NULL,
  supplier_name VARCHAR(150) NULL,
  grn_date DATE NOT NULL,
  note VARCHAR(255) NULL,
  total_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_grn_no (grn_no),
  KEY idx_grn_date (grn_date),
  KEY idx_grn_party_id (party_id),
  CONSTRAINT fk_grn_party
    FOREIGN KEY (party_id) REFERENCES parties(id)
      ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE grn_lines (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  grn_id BIGINT UNSIGNED NOT NULL,
  item_id BIGINT UNSIGNED NOT NULL,
  qty DECIMAL(12,3) NOT NULL,
  rate DECIMAL(12,4) NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_grn_lines_grn_id (grn_id),
  KEY idx_grn_lines_item_id (item_id),
  CONSTRAINT fk_grn_lines_grn
    FOREIGN KEY (grn_id) REFERENCES grn_headers(id)
      ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_grn_lines_item
    FOREIGN KEY (item_id) REFERENCES items(id)
      ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT chk_grn_lines_qty_rate
    CHECK (qty > 0 AND rate >= 0 AND amount >= 0)
) ENGINE=InnoDB;

CREATE TABLE sales_headers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  bill_no VARCHAR(40) NOT NULL,
  party_id BIGINT UNSIGNED NULL,
  sale_date DATE NOT NULL,
  payment_mode ENUM('CASH','CARD','MOBILE','CREDIT') NOT NULL DEFAULT 'CASH',
  note VARCHAR(255) NULL,
  total_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_bill_no (bill_no),
  KEY idx_sale_date (sale_date),
  KEY idx_sale_party_id (party_id),
  CONSTRAINT fk_sale_party
    FOREIGN KEY (party_id) REFERENCES parties(id)
      ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE sales_lines (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  sale_id BIGINT UNSIGNED NOT NULL,
  item_id BIGINT UNSIGNED NOT NULL,
  qty DECIMAL(12,3) NOT NULL,
  rate DECIMAL(12,4) NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_sales_lines_sale_id (sale_id),
  KEY idx_sales_lines_item_id (item_id),
  CONSTRAINT fk_sales_lines_sale
    FOREIGN KEY (sale_id) REFERENCES sales_headers(id)
      ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_sales_lines_item
    FOREIGN KEY (item_id) REFERENCES items(id)
      ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT chk_sales_lines_qty_rate
    CHECK (qty > 0 AND rate >= 0 AND amount >= 0)
) ENGINE=InnoDB;

CREATE TABLE stock_ledger (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  item_id BIGINT UNSIGNED NOT NULL,
  txn_type ENUM('OPENING','GRN','SALE','ADJUST') NOT NULL,
  qty_in DECIMAL(12,3) NOT NULL DEFAULT 0,
  qty_out DECIMAL(12,3) NOT NULL DEFAULT 0,
  rate DECIMAL(12,4) NULL,
  ref_type ENUM('ITEM','GRN','SALE','ADJUST') NOT NULL,
  ref_id BIGINT UNSIGNED NOT NULL,
  txn_date DATE NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_stock_ledger_item_date (item_id, txn_date),
  CONSTRAINT fk_stock_ledger_item
    FOREIGN KEY (item_id) REFERENCES items(id)
      ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT chk_stock_ledger_qty
    CHECK (qty_in >= 0 AND qty_out >= 0 AND NOT (qty_in > 0 AND qty_out > 0))
) ENGINE=InnoDB;

-- Helpful view for low-stock list
CREATE OR REPLACE VIEW v_low_stock AS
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
