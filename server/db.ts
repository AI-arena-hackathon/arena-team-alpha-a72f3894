import type { Database, BindParams } from 'sql.js';
import initSqlJs from 'sql.js';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const dataDir = join(__dirname, '..', 'data');
const dbPath = join(dataDir, 'rentready.sqlite');
const wasmPath = join(__dirname, '..', 'public', 'sql-wasm.wasm');

if (!existsSync(dataDir)) {
  mkdirSync(dataDir, { recursive: true });
}

let db: Database | null = null;

export async function initDb(): Promise<Database> {
  if (db) return db;

  const wasmBinary = readFileSync(wasmPath);
  const SQL = await initSqlJs({
    wasmBinary: new Uint8Array(wasmBinary).buffer,
  });

  let fileBuffer: Uint8Array | undefined;
  if (existsSync(dbPath)) {
    fileBuffer = readFileSync(dbPath);
  }

  db = new SQL.Database(fileBuffer);

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('rent', 'utility', 'cash_in', 'cash_out')),
      amount REAL NOT NULL,
      description TEXT,
      due_date DATE,
      date DATE NOT NULL DEFAULT (DATE('now')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS subsidies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      amount REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'claimed', 'denied')),
      claim_date DATE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE INDEX IF NOT EXISTS idx_transactions_user_date ON transactions(user_id, date);
    CREATE INDEX IF NOT EXISTS idx_transactions_due_date ON transactions(due_date);

    CREATE TABLE IF NOT EXISTS cash_flow_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      balance REAL NOT NULL,
      upcoming_json TEXT NOT NULL,
      overdue_json TEXT NOT NULL,
      computed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE INDEX IF NOT EXISTS idx_cash_flow_snapshots_user_computed ON cash_flow_snapshots(user_id, computed_at DESC);
  `);

  saveDb();
  return db;
}

function saveDb(): void {
  if (!db) return;
  const data = db.export();
  writeFileSync(dbPath, Buffer.from(data));
}

function execAndGetLastId(sql: string, params: BindParams): number {
  const db = getDb();
  const stmt = db.prepare(sql);
  stmt.run(params);
  stmt.free();
  const result = db.exec('SELECT last_insert_rowid() as id');
  saveDb();
  return result[0]?.values[0]?.[0] as number;
}

export function getDb(): Database {
  if (!db) throw new Error('Database not initialized. Call initDb() first.');
  return db;
}

export function initUser(username: string): number {
  const db = getDb();
  const stmt = db.prepare('INSERT OR IGNORE INTO users (username) VALUES (?)');
  stmt.run([username]);
  stmt.free();
  saveDb();
  const selectStmt = db.prepare('SELECT id FROM users WHERE username = ?');
  selectStmt.bind([username]);
  selectStmt.step();
  const result = selectStmt.getAsObject();
  selectStmt.free();
  return (result.id as number) ?? 0;
}

export function getUserId(username: string): number | null {
  const db = getDb();
  const stmt = db.prepare('SELECT id FROM users WHERE username = ?');
  stmt.bind([username]);
  stmt.step();
  const result = stmt.getAsObject();
  stmt.free();
  return (result.id as number) ?? null;
}

export interface Transaction {
  id?: number;
  user_id: number;
  type: 'rent' | 'utility' | 'cash_in' | 'cash_out';
  amount: number;
  description?: string;
  due_date?: string;
  date?: string;
}

export function addTransaction(tx: Transaction): number {
  return execAndGetLastId(
    `INSERT INTO transactions (user_id, type, amount, description, due_date, date)
     VALUES (?, ?, ?, ?, ?, COALESCE(?, DATE('now')))`,
    [tx.user_id, tx.type, tx.amount, tx.description ?? null, tx.due_date ?? null, tx.date ?? null]
  );
}

export function getTransactions(userId: number): Transaction[] {
  const db = getDb();
  const stmt = db.prepare('SELECT * FROM transactions WHERE user_id = ? ORDER BY date DESC');
  stmt.bind([userId]);
  const results: Transaction[] = [];
  while (stmt.step()) {
    const row = stmt.getAsObject();
    results.push({
      id: row.id as number,
      user_id: row.user_id as number,
      type: row.type as Transaction['type'],
      amount: row.amount as number,
      description: row.description as string | undefined,
      due_date: row.due_date as string | undefined,
      date: row.date as string | undefined,
    });
  }
  stmt.free();
  return results;
}

export function getUpcomingTransactions(userId: number, days: number = 7): Transaction[] {
  const db = getDb();
  const stmt = db.prepare(`
    SELECT * FROM transactions 
    WHERE user_id = ? AND due_date IS NOT NULL AND due_date <= DATE('now', '+' || ? || ' days')
    ORDER BY due_date ASC
  `);
  stmt.bind([userId, days]);
  const results: Transaction[] = [];
  while (stmt.step()) {
    const row = stmt.getAsObject();
    results.push({
      id: row.id as number,
      user_id: row.user_id as number,
      type: row.type as Transaction['type'],
      amount: row.amount as number,
      description: row.description as string | undefined,
      due_date: row.due_date as string | undefined,
      date: row.date as string | undefined,
    });
  }
  stmt.free();
  return results;
}

export interface Subsidy {
  id?: number;
  user_id: number;
  name: string;
  amount: number;
  status: 'pending' | 'claimed' | 'denied';
  claim_date?: string;
}

export function addSubsidy(subsidy: Subsidy): number {
  return execAndGetLastId(
    `INSERT INTO subsidies (user_id, name, amount, status, claim_date)
     VALUES (?, ?, ?, ?, ?)`,
    [subsidy.user_id, subsidy.name, subsidy.amount, subsidy.status, subsidy.claim_date ?? null]
  );
}

export function getSubsidies(userId: number): Subsidy[] {
  const db = getDb();
  const stmt = db.prepare('SELECT * FROM subsidies WHERE user_id = ? ORDER BY created_at DESC');
  stmt.bind([userId]);
  const results: Subsidy[] = [];
  while (stmt.step()) {
    const row = stmt.getAsObject();
    results.push({
      id: row.id as number,
      user_id: row.user_id as number,
      name: row.name as string,
      amount: row.amount as number,
      status: row.status as Subsidy['status'],
      claim_date: row.claim_date as string | undefined,
    });
  }
  stmt.free();
  return results;
}

export function updateSubsidyStatus(id: number, status: 'claimed' | 'denied'): void {
  const db = getDb();
  const stmt = db.prepare('UPDATE subsidies SET status = ?, claim_date = DATE("now") WHERE id = ?');
  stmt.run([status, id]);
  stmt.free();
  saveDb();
}

export function getCashFlowSummary(userId: number): {
  balance: number;
  upcoming: Transaction[];
  overdue: Transaction[];
} {
  const transactions = getTransactions(userId);
  const balance = transactions.reduce((sum, tx) => {
    if (tx.type === 'cash_in') return sum + tx.amount;
    if (tx.type === 'cash_out') return sum - tx.amount;
    if (tx.type === 'rent' || tx.type === 'utility') return sum - tx.amount;
    return sum;
  }, 0);

  const today = new Date().toISOString().split('T')[0];
  const upcoming = getUpcomingTransactions(userId, 7).filter(
    tx => tx.due_date && tx.due_date >= today
  );
  const overdue = transactions.filter(
    tx => tx.due_date && tx.due_date < today && (tx.type === 'rent' || tx.type === 'utility')
  );

  return { balance, upcoming, overdue };
}

export interface CashFlowSnapshot {
  id?: number;
  user_id: number;
  balance: number;
  upcoming: Transaction[];
  overdue: Transaction[];
  computed_at?: string;
}

export function saveCashFlowSnapshot(snapshot: CashFlowSnapshot): number {
  return execAndGetLastId(
    `INSERT INTO cash_flow_snapshots (user_id, balance, upcoming_json, overdue_json)
     VALUES (?, ?, ?, ?)`,
    [
      snapshot.user_id,
      snapshot.balance,
      JSON.stringify(snapshot.upcoming),
      JSON.stringify(snapshot.overdue),
    ]
  );
}

export function getLatestCashFlowSnapshot(userId: number): CashFlowSnapshot | null {
  const db = getDb();
  const stmt = db.prepare(
    'SELECT * FROM cash_flow_snapshots WHERE user_id = ? ORDER BY computed_at DESC LIMIT 1'
  );
  stmt.bind([userId]);
  let result: CashFlowSnapshot | null = null;
  if (stmt.step()) {
    const row = stmt.getAsObject();
    const upcomingJson = row.upcoming_json as string;
    const overdueJson = row.overdue_json as string;
    result = {
      id: row.id as number,
      user_id: row.user_id as number,
      balance: row.balance as number,
      upcoming: JSON.parse(upcomingJson) as Transaction[],
      overdue: JSON.parse(overdueJson) as Transaction[],
      computed_at: row.computed_at as string | undefined,
    };
  }
  stmt.free();
  return result;
}

export function computeAndSaveCashFlowSnapshot(userId: number): CashFlowSnapshot {
  const summary = getCashFlowSummary(userId);
  const snapshot: CashFlowSnapshot = {
    user_id: userId,
    balance: summary.balance,
    upcoming: summary.upcoming,
    overdue: summary.overdue,
  };
  saveCashFlowSnapshot(snapshot);
  return snapshot;
}

export function computeAndSaveAllUserSnapshots(): number {
  const db = getDb();
  const stmt = db.prepare('SELECT id FROM users');
  const userIds: number[] = [];
  while (stmt.step()) {
    userIds.push(stmt.getAsObject().id as number);
  }
  stmt.free();

  let count = 0;
  for (const userId of userIds) {
    computeAndSaveCashFlowSnapshot(userId);
    count++;
  }
  return count;
}
