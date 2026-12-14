import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import {
  initDb,
  initUser,
  getUserId,
  addTransaction,
  getTransactions,
  getCashFlowSummary,
  addSubsidy,
  getSubsidies,
  updateSubsidyStatus,
  getDb,
  getLatestCashFlowSnapshot,
  computeAndSaveCashFlowSnapshot,
  computeAndSaveAllUserSnapshots,
} from '../server/db.js';

const TEST_USER = 'testuser';

describe('Database', () => {
  beforeAll(async () => {
    await initDb();
  });

  beforeEach(() => {
    const db = getDb();
    db.exec('DELETE FROM transactions');
    db.exec('DELETE FROM subsidies');
    db.exec('DELETE FROM users');
  });

  it('creates and retrieves a user', () => {
    const id = initUser(TEST_USER);
    expect(id).toBeGreaterThan(0);
    const userId = getUserId(TEST_USER);
    expect(userId).toBe(id);
  });

  it('adds and retrieves transactions', () => {
    const userId = initUser(TEST_USER);
    const txId = addTransaction({
      user_id: userId,
      type: 'rent',
      amount: 1200,
      description: 'January rent',
      due_date: '2025-01-01',
    });
    expect(txId).toBeGreaterThan(0);

    const transactions = getTransactions(userId);
    expect(transactions).toHaveLength(1);
    expect(transactions[0].type).toBe('rent');
    expect(transactions[0].amount).toBe(1200);
    expect(transactions[0].description).toBe('January rent');
  });

  it('computes cash flow summary correctly', () => {
    const userId = initUser(TEST_USER);
    addTransaction({ user_id: userId, type: 'cash_in', amount: 2000, description: 'Paycheck' });
    addTransaction({
      user_id: userId,
      type: 'rent',
      amount: 1200,
      description: 'Rent',
      due_date: '2025-01-01',
    });
    addTransaction({
      user_id: userId,
      type: 'utility',
      amount: 150,
      description: 'Electric',
      due_date: '2025-01-05',
    });
    addTransaction({ user_id: userId, type: 'cash_out', amount: 50, description: 'Groceries' });

    const summary = getCashFlowSummary(userId);
    expect(summary.balance).toBe(600); // 2000 - 1200 - 150 - 50
    expect(summary.upcoming.length).toBeGreaterThanOrEqual(0);
  });

  it('handles subsidies', () => {
    const userId = initUser(TEST_USER);
    const subId = addSubsidy({ user_id: userId, name: 'LIHEAP', amount: 300, status: 'pending' });
    expect(subId).toBeGreaterThan(0);

    const subsidies = getSubsidies(userId);
    expect(subsidies).toHaveLength(1);
    expect(subsidies[0].name).toBe('LIHEAP');
    expect(subsidies[0].status).toBe('pending');

    updateSubsidyStatus(subId, 'claimed');
    const updated = getSubsidies(userId);
    expect(updated[0].status).toBe('claimed');
  });
});

describe('API Endpoints', () => {
  let app: any;
  let server: any;

  beforeAll(async () => {
    await initDb();
    const appModule = await import('../server/index.js');
    app = appModule.default;
    server = app.listen(0);
  });

  afterAll(() => {
    server.close();
  });

  beforeEach(() => {
    const db = getDb();
    db.exec('DELETE FROM transactions');
    db.exec('DELETE FROM subsidies');
    db.exec('DELETE FROM users');
  });

  it('GET /health returns ok', async () => {
    const res = await request(server).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.timestamp).toBeDefined();
  });

  it('POST /api/transactions creates a transaction', async () => {
    const res = await request(server)
      .post('/api/transactions?username=testuser')
      .send({ type: 'rent', amount: 1200, description: 'January rent', due_date: '2025-01-01' });
    expect(res.status).toBe(201);
    expect(res.body.id).toBeDefined();
    expect(res.body.type).toBe('rent');
    expect(res.body.amount).toBe(1200);
  });

  it('rejects invalid transaction type', async () => {
    const res = await request(server)
      .post('/api/transactions?username=testuser')
      .send({ type: 'invalid', amount: 100 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBeDefined();
  });

  it('rejects non-positive amount', async () => {
    const res = await request(server)
      .post('/api/transactions?username=testuser')
      .send({ type: 'rent', amount: 0 });
    expect(res.status).toBe(400);
  });

  it('GET /api/transactions returns transactions', async () => {
    await request(server)
      .post('/api/transactions?username=testuser')
      .send({ type: 'cash_in', amount: 500, description: 'Test' });
    const res = await request(server).get('/api/transactions?username=testuser');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
  });

  it('GET /api/summary returns cash flow summary', async () => {
    await request(server)
      .post('/api/transactions?username=testuser')
      .send({ type: 'cash_in', amount: 1000 });
    await request(server)
      .post('/api/transactions?username=testuser')
      .send({ type: 'rent', amount: 800, due_date: '2025-01-01' });

    const res = await request(server).get('/api/summary?username=testuser');
    expect(res.status).toBe(200);
    expect(res.body.balance).toBe(200);
    expect(res.body.upcoming).toBeDefined();
    expect(res.body.overdue).toBeDefined();
  });

  it('POST /api/subsidies creates a subsidy', async () => {
    const res = await request(server)
      .post('/api/subsidies?username=testuser')
      .send({ name: 'Test Subsidy', amount: 200 });
    expect(res.status).toBe(201);
    expect(res.body.id).toBeDefined();
    expect(res.body.name).toBe('Test Subsidy');
    expect(res.body.status).toBe('pending');
  });

  it('POST /api/subsidies/:id/claim updates status', async () => {
    const createRes = await request(server)
      .post('/api/subsidies?username=testuser')
      .send({ name: 'Test', amount: 100 });
    const subId = createRes.body.id;

    const claimRes = await request(server).post(`/api/subsidies/${subId}/claim?username=testuser`);
    expect(claimRes.status).toBe(200);
    expect(claimRes.body.status).toBe('claimed');
  });

  it('POST /api/notify returns notification', async () => {
    await request(server)
      .post('/api/transactions?username=testuser')
      .send({ type: 'cash_in', amount: 1000 });
    await request(server)
      .post('/api/transactions?username=testuser')
      .send({ type: 'rent', amount: 800, due_date: '2025-01-01' });

    const res = await request(server).post('/api/notify?username=testuser');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.notification).toBeDefined();
    expect(res.body.notification.message).toBeDefined();
  });
});

describe('Cash Flow Snapshots', () => {
  beforeAll(async () => {
    await initDb();
  });

  beforeEach(() => {
    const db = getDb();
    db.exec('DELETE FROM transactions');
    db.exec('DELETE FROM subsidies');
    db.exec('DELETE FROM cash_flow_snapshots');
    db.exec('DELETE FROM users');
  });

  it('saves and retrieves a cash flow snapshot', () => {
    const userId = initUser(TEST_USER);
    addTransaction({ user_id: userId, type: 'cash_in', amount: 2000 });
    addTransaction({ user_id: userId, type: 'rent', amount: 1200, due_date: '2025-01-01' });

    const snapshot = computeAndSaveCashFlowSnapshot(userId);
    expect(snapshot.user_id).toBe(userId);
    expect(snapshot.balance).toBe(800);
    expect(snapshot.upcoming.length).toBeGreaterThanOrEqual(0);

    const retrieved = getLatestCashFlowSnapshot(userId);
    expect(retrieved).not.toBeNull();
    expect(retrieved!.user_id).toBe(userId);
    expect(retrieved!.balance).toBe(800);
    expect(retrieved!.computed_at).toBeDefined();
  });

  it('returns null for user with no snapshots', () => {
    const userId = initUser(TEST_USER);
    const retrieved = getLatestCashFlowSnapshot(userId);
    expect(retrieved).toBeNull();
  });

  it('computeAndSaveAllUserSnapshots computes for all users', () => {
    const userId1 = initUser('user1');
    const userId2 = initUser('user2');
    addTransaction({ user_id: userId1, type: 'cash_in', amount: 1000 });
    addTransaction({ user_id: userId2, type: 'cash_in', amount: 2000 });

    const count = computeAndSaveAllUserSnapshots();
    expect(count).toBe(2);

    const snap1 = getLatestCashFlowSnapshot(userId1);
    const snap2 = getLatestCashFlowSnapshot(userId2);
    expect(snap1).not.toBeNull();
    expect(snap2).not.toBeNull();
    expect(snap1!.balance).toBe(1000);
    expect(snap2!.balance).toBe(2000);
  });
});

describe('Subsidy Mock Endpoint', () => {
  let app: any;
  let server: any;

  beforeAll(async () => {
    await initDb();
    const appModule = await import('../server/index.js');
    app = appModule.default;
    server = app.listen(0);
  });

  afterAll(() => {
    server.close();
  });

  it('GET /api/subsidy-mock returns mock subsidies', async () => {
    const res = await request(server).get('/api/subsidy-mock');
    expect(res.status).toBe(200);
    expect(res.body.subsidies).toBeDefined();
    expect(Array.isArray(res.body.subsidies)).toBe(true);
    expect(res.body.subsidies.length).toBeGreaterThan(0);
    expect(res.body.subsidies[0]).toHaveProperty('id');
    expect(res.body.subsidies[0]).toHaveProperty('name');
    expect(res.body.subsidies[0]).toHaveProperty('description');
    expect(res.body.subsidies[0]).toHaveProperty('maxAmount');
    expect(res.body.subsidies[0]).toHaveProperty('eligibility');
    expect(res.body.disclaimer).toBeDefined();
  });
});
