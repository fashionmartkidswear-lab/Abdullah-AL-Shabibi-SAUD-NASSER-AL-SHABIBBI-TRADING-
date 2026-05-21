import express from "express";
import path from "path";
import cors from "cors";
import bodyParser from "body-parser";
import Database from "better-sqlite3";
import { createServer as createViteServer } from "vite";
import fs from "fs";
import multer from "multer";
import { GoogleGenAI } from "@google/genai";

let aiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY environment variable is required");
    }
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
  }
  return aiClient;
}

const app = express();
const PORT = 3000;
const DB_PATH = "local_ledger.db";

// Initialize SQLite database
let db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('cache_size = -64000'); // Use ~64MB cache memory instead of default 2MB
db.pragma('temp_store = MEMORY'); // Force temp tables and indices into RAM
db.pragma('mmap_size = 268435456'); // Memory-map the database up to 256MB for near-instant read access

// Multer for restore
const upload = multer({ dest: 'uploads/' });

// Core tables
db.exec(`
  CREATE TABLE IF NOT EXISTS collections (
    id TEXT PRIMARY KEY,
    collection_name TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS offline_users (
    uid TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT DEFAULT 'admin'
  );

  CREATE TABLE IF NOT EXISTS invoices (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS purchases (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    nameAr TEXT,
    code TEXT NOT NULL UNIQUE,
    barcode TEXT NOT NULL,
    category TEXT NOT NULL,
    unit TEXT NOT NULL,
    purchasePrice REAL DEFAULT 0,
    salePrice REAL DEFAULT 0,
    minStock REAL DEFAULT 0,
    currentStock REAL DEFAULT 0,
    vatRate REAL DEFAULT 5,
    supplierId TEXT,
    supplierName TEXT,
    brand TEXT,
    brandName TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS customers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    address TEXT,
    tinNumber TEXT,
    creditLimit REAL DEFAULT 0,
    currentBalance REAL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS suppliers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    address TEXT,
    tinNumber TEXT,
    currentBalance REAL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE INDEX IF NOT EXISTS idx_items_name ON items(name);
  CREATE INDEX IF NOT EXISTS idx_items_barcode ON items(barcode);
  CREATE INDEX IF NOT EXISTS idx_items_supplier ON items(supplierId);
  CREATE INDEX IF NOT EXISTS idx_items_code ON items(code);
  
  CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name);
  CREATE INDEX IF NOT EXISTS idx_suppliers_name ON suppliers(name);
`);

// Synchronize invoices, purchases, items, customers, suppliers on startup
try {
  const existingInvoices = db.prepare("SELECT * FROM collections WHERE collection_name = 'invoices'").all() as any[];
  for (const inv of existingInvoices) {
    db.prepare(`
      INSERT INTO invoices (id, data, created_at, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at
    `).run(inv.id, inv.data, inv.created_at, inv.updated_at);
  }
  const existingPurchases = db.prepare("SELECT * FROM collections WHERE collection_name = 'purchases'").all() as any[];
  for (const p of existingPurchases) {
    db.prepare(`
      INSERT INTO purchases (id, data, created_at, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at
    `).run(p.id, p.data, p.created_at, p.updated_at);
  }

  // Migrate Items
  const existingItems = db.prepare("SELECT * FROM collections WHERE collection_name = 'items'").all() as any[];
  for (const item of existingItems) {
    try {
      const parsed = JSON.parse(item.data);
      db.prepare(`
        INSERT INTO items (
          id, name, nameAr, code, barcode, category, unit, 
          purchasePrice, salePrice, minStock, currentStock, vatRate, 
          supplierId, supplierName, brand, brandName, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO NOTHING
      `).run(
        item.id,
        parsed.name || '',
        parsed.nameAr || '',
        parsed.code || '',
        parsed.barcode || '',
        parsed.category || '',
        parsed.unit || '',
        Number(parsed.purchasePrice || 0),
        Number(parsed.salePrice || 0),
        Number(parsed.minStock || 0),
        Number(parsed.currentStock || 0),
        Number(parsed.vatRate || 5),
        parsed.supplierId || '',
        parsed.supplierName || '',
        parsed.brand || '',
        parsed.brandName || '',
        item.created_at,
        item.updated_at
      );
    } catch (err) {}
  }

  // Migrate Customers
  const existingCustomers = db.prepare("SELECT * FROM collections WHERE collection_name = 'customers'").all() as any[];
  for (const cust of existingCustomers) {
    try {
      const parsed = JSON.parse(cust.data);
      db.prepare(`
        INSERT INTO customers (
          id, name, email, phone, address, tinNumber, 
          creditLimit, currentBalance, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO NOTHING
      `).run(
        cust.id,
        parsed.name || '',
        parsed.email || '',
        parsed.phone || '',
        parsed.address || '',
        parsed.tinNumber || '',
        Number(parsed.creditLimit || 0),
        Number(parsed.currentBalance || 0),
        cust.created_at,
        cust.updated_at
      );
    } catch (err) {}
  }

  // Migrate Suppliers
  const existingSuppliers = db.prepare("SELECT * FROM collections WHERE collection_name = 'suppliers'").all() as any[];
  for (const sup of existingSuppliers) {
    try {
      const parsed = JSON.parse(sup.data);
      db.prepare(`
        INSERT INTO suppliers (
          id, name, email, phone, address, tinNumber, 
          currentBalance, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO NOTHING
      `).run(
        sup.id,
        parsed.name || '',
        parsed.email || '',
        parsed.phone || '',
        parsed.address || '',
        parsed.tinNumber || '',
        Number(parsed.currentBalance || 0),
        sup.created_at,
        sup.updated_at
      );
    } catch (err) {}
  }
} catch (e) {
  console.error("Database startup synchronization error:", e);
}

// Backup Endpoint
app.get("/api/backup", (req, res) => {
  res.download(DB_PATH, "ledger_backup.db");
});

// Restore Endpoint
app.post("/api/restore", upload.single('database'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No file uploaded" });
  
  try {
    db.close();
    fs.copyFileSync(req.file.path, DB_PATH);
    db = new Database(DB_PATH);
    fs.unlinkSync(req.file.path);
    res.json({ status: "success", message: "Database restored" });
  } catch (e) {
    res.status(500).json({ error: "Restore failed: " + (e as Error).message });
  }
});

// Seed default admin if not exists
const adminCount = db.prepare("SELECT count(*) as count FROM offline_users").get() as any;
if (adminCount.count === 0) {
  db.prepare("INSERT INTO offline_users (uid, email, password) VALUES (?, ?, ?)").run("admin-id", "admin@offline.local", "admin123");
}

app.use(cors());
app.use(bodyParser.json({ limit: '50mb' }));

// --- API ENDPOINTS ---

// Translation Endpoint using Gemini 3.5 Flash
app.post("/api/translate-arabic", async (req, res) => {
  const { text } = req.body;
  if (!text) {
    return res.status(400).json({ error: "Text to translate is missing." });
  }

  try {
    const ai = getGeminiClient();
    const prompt = `Translate the following product name or inventory item name from English into a accurate, natural and concise Arabic name/description suitable for a commercial retail/distributor catalog. Provide ONLY the translated Arabic words (do not include English letters, unless it is a widely-accepted brand abbreviation like HP or IBM). Do not wrap the translated text in quotes or provide any notes, introduction, preamble, markdown formatting or explanations.
Input: ${text}`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
    });

    const translatedText = response.text ? response.text.trim() : "";
    res.json({ translated: translatedText });
  } catch (error) {
    console.error("Gemini Translation Error:", error);
    res.status(500).json({ error: (error as Error).message });
  }
});

// Helper to map DB row to client format
function mapRowToDoc(collectionName: string, row: any) {
  if (!row) return null;
  if (collectionName === 'items') {
    return {
      id: row.id,
      name: row.name,
      nameAr: row.nameAr,
      code: row.code,
      barcode: row.barcode,
      category: row.category,
      unit: row.unit,
      purchasePrice: Number(row.purchasePrice || 0),
      salePrice: Number(row.salePrice || 0),
      minStock: Number(row.minStock || 0),
      currentStock: Number(row.currentStock || 0),
      vatRate: Number(row.vatRate || 5),
      supplierId: row.supplierId || '',
      supplierName: row.supplierName || '',
      brand: row.brand || '',
      brandName: row.brandName || '',
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }
  if (collectionName === 'customers') {
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      phone: row.phone,
      address: row.address,
      tinNumber: row.tinNumber,
      creditLimit: Number(row.creditLimit || 0),
      currentBalance: Number(row.currentBalance || 0),
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }
  if (collectionName === 'suppliers') {
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      phone: row.phone,
      address: row.address,
      tinNumber: row.tinNumber,
      currentBalance: Number(row.currentBalance || 0),
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }
  return { id: row.id, ...JSON.parse(row.data) };
}

// Helper to save document into structured tables
function saveDocToDb(collectionName: string, id: string, docData: any, merge = false) {
  let finalData = docData;
  if (merge) {
    let existingRow: any;
    if (['items', 'customers', 'suppliers'].includes(collectionName)) {
      existingRow = db.prepare(`SELECT * FROM ${collectionName} WHERE id = ?`).get(id);
      if (existingRow) {
        const mapped = mapRowToDoc(collectionName, existingRow);
        finalData = { ...mapped, ...docData };
      }
    } else {
      existingRow = db.prepare("SELECT data FROM collections WHERE collection_name = ? AND id = ?").get(collectionName, id);
      if (existingRow) {
        finalData = { ...JSON.parse(existingRow.data), ...docData };
      }
    }
  }

  if (collectionName === 'items') {
    db.prepare(`
      INSERT INTO items (
        id, name, nameAr, code, barcode, category, unit, 
        purchasePrice, salePrice, minStock, currentStock, vatRate, 
        supplierId, supplierName, brand, brandName, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        nameAr = excluded.nameAr,
        code = excluded.code,
        barcode = excluded.barcode,
        category = excluded.category,
        unit = excluded.unit,
        purchasePrice = excluded.purchasePrice,
        salePrice = excluded.salePrice,
        minStock = excluded.minStock,
        currentStock = excluded.currentStock,
        vatRate = excluded.vatRate,
        supplierId = excluded.supplierId,
        supplierName = excluded.supplierName,
        brand = excluded.brand,
        brandName = excluded.brandName,
        updated_at = CURRENT_TIMESTAMP
    `).run(
      id,
      finalData.name || '',
      finalData.nameAr || '',
      finalData.code || '',
      finalData.barcode || '',
      finalData.category || '',
      finalData.unit || '',
      Number(finalData.purchasePrice || 0),
      Number(finalData.salePrice || 0),
      Number(finalData.minStock || 0),
      Number(finalData.currentStock || 0),
      Number(finalData.vatRate || 5),
      finalData.supplierId || '',
      finalData.supplierName || '',
      finalData.brand || '',
      finalData.brandName || ''
    );
  } else if (collectionName === 'customers') {
    db.prepare(`
      INSERT INTO customers (
        id, name, email, phone, address, tinNumber, 
        creditLimit, currentBalance, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        email = excluded.email,
        phone = excluded.phone,
        address = excluded.address,
        tinNumber = excluded.tinNumber,
        creditLimit = excluded.creditLimit,
        currentBalance = excluded.currentBalance,
        updated_at = CURRENT_TIMESTAMP
    `).run(
      id,
      finalData.name || '',
      finalData.email || '',
      finalData.phone || '',
      finalData.address || '',
      finalData.tinNumber || '',
      Number(finalData.creditLimit || 0),
      Number(finalData.currentBalance || 0)
    );
  } else if (collectionName === 'suppliers') {
    db.prepare(`
      INSERT INTO suppliers (
        id, name, email, phone, address, tinNumber, 
        currentBalance, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        email = excluded.email,
        phone = excluded.phone,
        address = excluded.address,
        tinNumber = excluded.tinNumber,
        currentBalance = excluded.currentBalance,
        updated_at = CURRENT_TIMESTAMP
    `).run(
      id,
      finalData.name || '',
      finalData.email || '',
      finalData.phone || '',
      finalData.address || '',
      finalData.tinNumber || '',
      Number(finalData.currentBalance || 0)
    );
  }

  // Backup mirror logic
  const dataStr = JSON.stringify(finalData);
  if (['invoices', 'purchases'].includes(collectionName)) {
    db.prepare(`
      INSERT INTO ${collectionName} (id, data, updated_at) 
      VALUES (?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = CURRENT_TIMESTAMP
    `).run(id, dataStr);
  }

  db.prepare(`
    INSERT INTO collections (id, collection_name, data, updated_at) 
    VALUES (?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = CURRENT_TIMESTAMP
  `).run(id, collectionName, dataStr);
}

// Generic Query
app.get("/api/db/:collection", (req, res) => {
  const { collection } = req.params;
  const query = req.query;
  
  console.log(`[DB] GET collection: ${collection}`, query);

  if (['items', 'customers', 'suppliers'].includes(collection)) {
    let sql = `SELECT * FROM ${collection}`;
    const whereClauses: string[] = [];
    const params: any[] = [];

    // Check search / pagination queries
    const search = query.search as string;
    const page = Number(query.page || 0);
    const limit = Number(query.limit || 0);

    if (search && collection === 'items') {
      const tokens = search.trim().split(/\s+/).filter(Boolean);
      if (tokens.length > 0) {
        const tokenClauses: string[] = [];
        
        tokens.forEach(token => {
          let cleanToken = token;
          let altToken = '';
          if (cleanToken.toLowerCase().endsWith('s') && cleanToken.length > 3) {
            altToken = cleanToken.slice(0, -1);
          }
          
          if (altToken) {
            tokenClauses.push(`(
              name LIKE ? OR name LIKE ? OR REPLACE(name, ' ', '') LIKE ? OR REPLACE(name, ' ', '') LIKE ? OR
              nameAr LIKE ? OR nameAr LIKE ? OR REPLACE(nameAr, ' ', '') LIKE ? OR REPLACE(nameAr, ' ', '') LIKE ? OR
              code LIKE ? OR code LIKE ? OR
              barcode LIKE ?
            )`);
            const wild1 = `%${cleanToken}%`;
            const wild2 = `%${altToken}%`;
            params.push(wild1, wild2, wild1, wild2, wild1, wild2, wild1, wild2, wild1, wild2, wild1);
          } else {
            tokenClauses.push(`(
              name LIKE ? OR REPLACE(name, ' ', '') LIKE ? OR
              nameAr LIKE ? OR REPLACE(nameAr, ' ', '') LIKE ? OR
              code LIKE ? OR
              barcode LIKE ?
            )`);
            const wild = `%${cleanToken}%`;
            params.push(wild, wild, wild, wild, wild, wild);
          }
        });
        
        whereClauses.push('(' + tokenClauses.join(' AND ') + ')');
      }
    } else if (search && (collection === 'customers' || collection === 'suppliers')) {
      const tokens = search.trim().split(/\s+/).filter(Boolean);
      if (tokens.length > 0) {
        const tokenClauses = tokens.map(token => {
          params.push(`%${token}%`, `%${token}%`, `%${token}%`);
          return '(name LIKE ? OR email LIKE ? OR phone LIKE ?)';
        });
        whereClauses.push('(' + tokenClauses.join(' AND ') + ')');
      }
    }

    // Process generic where filter modifiers
    Object.keys(query).forEach(key => {
      if (key.startsWith('where_')) {
        const parts = key.split('_');
        const field = parts[1];
        const op = parts[2];
        const val = query[key];

        let sqlOp = '=';
        if (op === '==' || op === '===') sqlOp = '=';
        else if (op === '!=') sqlOp = '!=';
        else if (op === '>') sqlOp = '>';
        else if (op === '<') sqlOp = '<';
        else if (op === '>=') sqlOp = '>=';
        else if (op === '<=') sqlOp = '<=';

        whereClauses.push(`${field} ${sqlOp} ?`);
        params.push(val);
      }
    });

    if (whereClauses.length > 0) {
      sql += ' WHERE ' + whereClauses.join(' AND ');
    }

    // Sorting
    if (query.orderBy) {
      const orderBy = query.orderBy as string;
      const orderDir = (query.orderDir as string || 'asc').toLowerCase() === 'desc' ? 'DESC' : 'ASC';
      sql += ` ORDER BY ${orderBy} ${orderDir}`;
    } else {
      sql += ` ORDER BY name ASC`;
    }

    let total = 0;
    if (page > 0 && limit > 0) {
      let countSql = `SELECT COUNT(*) as count FROM ${collection}`;
      if (whereClauses.length > 0) {
        countSql += ' WHERE ' + whereClauses.join(' AND ');
      }
      const countRes = db.prepare(countSql).get(params) as any;
      total = countRes ? countRes.count : 0;

      sql += ` LIMIT ? OFFSET ?`;
      params.push(limit, (page - 1) * limit);
    } else if (limit > 0) {
      sql += ` LIMIT ?`;
      params.push(limit);
    }

    const rows = db.prepare(sql).all(params) as any[];
    const mapped = rows.map(r => mapRowToDoc(collection, r));

    if (page > 0 && limit > 0) {
      res.json({
        data: mapped,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit)
        }
      });
    } else {
      res.json(mapped);
    }
    return;
  }

  // Fallback generic collection
  let data: any[] = [];
  if (collection === 'invoices' || collection === 'purchases') {
    const rows = db.prepare(`SELECT * FROM ${collection}`).all() as any[];
    data = rows.map(r => ({ id: r.id, ...JSON.parse(r.data) }));
  } else {
    let sql = "SELECT * FROM collections WHERE collection_name = ?";
    const params: any[] = [collection];
    const rows = db.prepare(sql).all(params) as any[];
    data = rows.map(r => ({ id: r.id, ...JSON.parse(r.data) }));
  }

  // Apply filters from query params (simple where_field_op=val)
  Object.keys(query).forEach(key => {
    if (key.startsWith('where_')) {
      const parts = key.split('_');
      const field = parts[1];
      const op = parts[2];
      const val = query[key];

      data = data.filter(item => {
        const itemVal = item[field];
        if (op === '==' || op === '===') return String(itemVal) === String(val);
        if (op === '!=') return String(itemVal) !== String(val);
        
        const nA = Number(itemVal);
        const nB = Number(val);
        if (!isNaN(nA) && !isNaN(nB) && typeof itemVal !== 'string') {
          if (op === '>') return nA > nB;
          if (op === '<') return nA < nB;
          if (op === '>=') return nA >= nB;
          if (op === '<=') return nA <= nB;
        } else {
          const sA = String(itemVal);
          const sB = String(val);
          if (op === '>') return sA > sB;
          if (op === '<') return sA < sB;
          if (op === '>=') return sA >= sB;
          if (op === '<=') return sA <= sB;
        }
        return true;
      });
    }
  });

  // Apply OrderBy
  if (query.orderBy) {
    const field = query.orderBy as string;
    const dir = (query.orderDir as string || 'asc').toLowerCase();
    data.sort((a, b) => {
      const valA = a[field];
      const valB = b[field];
      if (valA < valB) return dir === 'asc' ? -1 : 1;
      if (valA > valB) return dir === 'asc' ? 1 : -1;
      return 0;
    });
  }

  // Apply Limit
  if (query.limit) {
    data = data.slice(0, Number(query.limit));
  }

  res.json(data);
});

// Get Single Doc
app.get("/api/db/:collection/:id", (req, res) => {
  const { collection, id } = req.params;
  let row: any;
  if (['items', 'customers', 'suppliers'].includes(collection)) {
    row = db.prepare(`SELECT * FROM ${collection} WHERE id = ?`).get(id);
    if (!row) return res.status(404).json({ error: "Not found" });
    return res.json(mapRowToDoc(collection, row));
  }

  if (collection === 'invoices' || collection === 'purchases') {
    row = db.prepare(`SELECT data FROM ${collection} WHERE id = ?`).get(id);
  } else {
    row = db.prepare("SELECT data FROM collections WHERE collection_name = ? AND id = ?").get(collection, id);
  }
  if (!row) return res.status(404).json({ error: "Not found" });
  res.json({ id, ...JSON.parse(row.data) });
});

// Update or Create Doc (Full Overwrite)
app.post("/api/db/:collection/:id", (req, res) => {
  const { collection, id } = req.params;
  saveDocToDb(collection, id, req.body, false);
  res.json({ id, status: "success" });
});

// Update Single Doc (Partial Update)
app.patch("/api/db/:collection/:id", (req, res) => {
  const { collection, id } = req.params;
  saveDocToDb(collection, id, req.body, true);
  res.json({ id, status: "success" });
});

// Batch Ops (Simplified)
app.post("/api/db/batch", (req, res) => {
  const { operations } = req.body; // Array of { type: 'set|update|delete', collection, id, data }
  
  const transaction = db.transaction((ops) => {
    for (const op of ops) {
      const col = op.collection;
      if (op.type === 'set') {
        saveDocToDb(col, op.id, op.data, op.merge || false);
      } else if (op.type === 'update') {
        saveDocToDb(col, op.id, op.data, true);
      } else if (op.type === 'delete') {
        if (['items', 'customers', 'suppliers', 'invoices', 'purchases'].includes(col)) {
          db.prepare(`DELETE FROM ${col} WHERE id = ?`).run(op.id);
        }
        db.prepare("DELETE FROM collections WHERE collection_name = ? AND id = ?").run(col, op.id);
      }
    }
  });

  transaction(operations);
  res.json({ status: "success" });
});

// Add New Doc (generates ID)
app.post("/api/db/:collection", (req, res) => {
  const { collection } = req.params;
  const id = Math.random().toString(36).substring(2, 11) + Math.random().toString(36).substring(2, 11);
  saveDocToDb(collection, id, req.body, false);
  res.json({ id, status: "success" });
});

// Delete Doc
app.delete("/api/db/:collection/:id", (req, res) => {
  const { collection, id } = req.params;

  if (collection === 'items') {
    try {
      // Check in Invoices
      const invoicesQuery = db.prepare(`SELECT id, data FROM invoices`);
      const allInvoices = invoicesQuery.all() as { id: string; data: string }[];
      for (const inv of allInvoices) {
        try {
          const invData = JSON.parse(inv.data);
          if (invData && Array.isArray(invData.items)) {
            const hasItem = invData.items.some((i: any) => i.id === id);
            if (hasItem) {
              return res.status(400).json({ 
                error: `Cannot delete this item because it has transactions: Referenced in Sales Invoice #${invData.invoiceNumber || inv.id}.` 
              });
            }
          }
        } catch (e) {
          // ignore json parse error
        }
      }

      // Check in Purchases
      const purchasesQuery = db.prepare(`SELECT id, data FROM purchases`);
      const allPurchases = purchasesQuery.all() as { id: string; data: string }[];
      for (const pur of allPurchases) {
        try {
          const purData = JSON.parse(pur.data);
          if (purData && Array.isArray(purData.items)) {
            const hasItem = purData.items.some((i: any) => i.id === id);
            if (hasItem) {
              return res.status(400).json({ 
                error: `Cannot delete this item because it has transactions: Referenced in Purchase #${purData.purchaseNumber || pur.id}.` 
              });
            }
          }
        } catch (e) {
          // ignore json parse error
        }
      }
    } catch (dbError) {
      console.error("Database check failed before delete:", dbError);
    }
  }

  if (['items', 'customers', 'suppliers', 'invoices', 'purchases'].includes(collection)) {
    db.prepare(`DELETE FROM ${collection} WHERE id = ?`).run(id);
  }
  db.prepare("DELETE FROM collections WHERE collection_name = ? AND id = ?").run(collection, id);
  res.json({ status: "success" });
});

// Auth Mock
app.post("/api/auth/login", (req, res) => {
  const { email, password } = req.body;
  const user = db.prepare("SELECT * FROM offline_users WHERE email = ? AND password = ?").get(email, password) as any;
  if (user) {
    res.json({ uid: user.uid, email: user.email, role: user.role });
  } else {
    res.status(401).json({ error: "Invalid credentials" });
  }
});

// --- VITE MIDDLEWARE ---

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`OFFLINE ENGINE ACTIVE: http://localhost:${PORT}`);
    console.log(`DATABASE PATH: ${path.join(process.cwd(), "local_ledger.db")}`);
  });
}

startServer();
