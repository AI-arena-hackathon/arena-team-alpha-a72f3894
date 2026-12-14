import express from 'express';
import cors from 'cors';
import cron from 'node-cron';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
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
  getLatestCashFlowSnapshot,
  computeAndSaveAllUserSnapshots,
} from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());
const isCompiled = __dirname.includes('dist' + 'server');
const staticDir = isCompiled ? join(__dirname, '..') : join(__dirname, '..', 'dist');
app.use(express.static(staticDir));
app.use(express.static(join(__dirname, '..', 'public')));

const DEFAULT_USER = 'demo';

function getOrCreateUserId(username: string = DEFAULT_USER): number {
  let userId = getUserId(username);
  if (!userId) {
    userId = initUser(username);
  }
  return userId;
}

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/api/user', (req, res) => {
  try {
    const username = (req.query.username as string) || DEFAULT_USER;
    const userId = getOrCreateUserId(username);
    res.json({ userId, username });
  } catch (e) {
    res.status(500).json({ error: 'Failed to get user' });
  }
});

type TransactionType = 'rent' | 'utility' | 'cash_in' | 'cash_out';

interface TransactionBody {
  type: TransactionType;
  amount: number;
  description?: string;
  due_date?: string;
  date?: string;
}

app.post('/api/transactions', (req, res) => {
  try {
    const username = (req.query.username as string) || DEFAULT_USER;
    const userId = getOrCreateUserId(username);
    const { type, amount, description, due_date, date } = req.body as TransactionBody;

    const validTypes: TransactionType[] = ['rent', 'utility', 'cash_in', 'cash_out'];
    if (!type || !validTypes.includes(type)) {
      return res.status(400).json({ error: 'Invalid transaction type' });
    }
    if (typeof amount !== 'number' || amount <= 0) {
      return res.status(400).json({ error: 'Amount must be a positive number' });
    }

    const id = addTransaction({ user_id: userId, type, amount, description, due_date, date });
    res.status(201).json({ id, user_id: userId, type, amount, description, due_date, date });
  } catch (e) {
    res.status(500).json({ error: 'Failed to create transaction' });
  }
});

app.get('/api/transactions', (req, res) => {
  try {
    const username = (req.query.username as string) || DEFAULT_USER;
    const userId = getOrCreateUserId(username);
    const transactions = getTransactions(userId);
    res.json(transactions);
  } catch (e) {
    res.status(500).json({ error: 'Failed to get transactions' });
  }
});

app.get('/api/summary', (req, res) => {
  try {
    const username = (req.query.username as string) || DEFAULT_USER;
    const userId = getOrCreateUserId(username);
    const snapshot = getLatestCashFlowSnapshot(userId);
    if (snapshot) {
      res.json({
        balance: snapshot.balance,
        upcoming: snapshot.upcoming,
        overdue: snapshot.overdue,
        cached: true,
        computed_at: snapshot.computed_at,
      });
    } else {
      const summary = getCashFlowSummary(userId);
      res.json({ ...summary, cached: false });
    }
  } catch (e) {
    res.status(500).json({ error: 'Failed to get summary' });
  }
});

interface SubsidyBody {
  name: string;
  amount: number;
}

app.post('/api/subsidies', (req, res) => {
  try {
    const username = (req.query.username as string) || DEFAULT_USER;
    const userId = getOrCreateUserId(username);
    const { name, amount } = req.body as SubsidyBody;

    if (!name || typeof amount !== 'number' || amount <= 0) {
      return res.status(400).json({ error: 'Name and positive amount required' });
    }

    const id = addSubsidy({ user_id: userId, name, amount, status: 'pending' });
    res.status(201).json({ id, user_id: userId, name, amount, status: 'pending' });
  } catch (e) {
    res.status(500).json({ error: 'Failed to create subsidy' });
  }
});

app.get('/api/subsidies', (req, res) => {
  try {
    const username = (req.query.username as string) || DEFAULT_USER;
    const userId = getOrCreateUserId(username);
    const subsidies = getSubsidies(userId);
    res.json(subsidies);
  } catch (e) {
    res.status(500).json({ error: 'Failed to get subsidies' });
  }
});

app.post('/api/subsidies/:id/claim', (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      return res.status(400).json({ error: 'Invalid subsidy ID' });
    }
    updateSubsidyStatus(id, 'claimed');
    res.json({ id, status: 'claimed', claim_date: new Date().toISOString().split('T')[0] });
  } catch (e) {
    res.status(500).json({ error: 'Failed to claim subsidy' });
  }
});

app.get('/api/subsidy-mock', (_req, res) => {
  const mockSubsidies = [
    {
      id: 'liheap',
      name: 'LIHEAP',
      description: 'Low Income Home Energy Assistance Program',
      maxAmount: 500,
      eligibility: 'Income ≤ 150% FPL',
    },
    {
      id: 'section8',
      name: 'Section 8',
      description: 'Housing Choice Voucher Program',
      maxAmount: 1200,
      eligibility: 'Income ≤ 50% AMI',
    },
    {
      id: 'era',
      name: 'Emergency Rental Assistance',
      description: 'COVID-19 rental relief',
      maxAmount: 3000,
      eligibility: 'Pandemic-impacted, income ≤ 80% AMI',
    },
    {
      id: 'local',
      name: 'Local Rent Relief',
      description: 'City/county emergency rental aid',
      maxAmount: 1000,
      eligibility: 'Varies by jurisdiction',
    },
  ];
  res.json({
    subsidies: mockSubsidies,
    disclaimer: 'Mock data — replace with real API integration',
  });
});

app.post('/api/notify', (req, res) => {
  try {
    const username = (req.query.username as string) || DEFAULT_USER;
    const userId = getOrCreateUserId(username);
    const summary = getCashFlowSummary(userId);

    const notification = {
      userId,
      balance: summary.balance,
      upcomingCount: summary.upcoming.length,
      overdueCount: summary.overdue.length,
      message: generateNotificationMessage(summary),
      timestamp: new Date().toISOString(),
    };

    console.log('[NOTIFICATION]', JSON.stringify(notification));
    res.json({ success: true, notification });
  } catch (e) {
    res.status(500).json({ error: 'Failed to send notification' });
  }
});

interface SummaryTransaction {
  due_date?: string;
  type: string;
  amount: number;
}

function generateNotificationMessage(summary: {
  balance: number;
  upcoming: SummaryTransaction[];
  overdue: SummaryTransaction[];
}): string {
  if (summary.overdue.length > 0) {
    return `URGENT: You have ${summary.overdue.length} overdue payment(s). Current balance: $${summary.balance.toFixed(2)}`;
  }
  if (summary.upcoming.length > 0) {
    return `Reminder: ${summary.upcoming.length} payment(s) due in the next 7 days. Current balance: $${summary.balance.toFixed(2)}`;
  }
  return `All caught up! Current balance: $${summary.balance.toFixed(2)}`;
}

app.get('*', (_req, res) => {
  res.sendFile(join(__dirname, '..', 'dist', 'index.html'));
});

await initDb();

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  startCronJobs();
});

function startCronJobs(): void {
  cron.schedule('0 2 * * *', () => {
    console.log('[CRON] Running nightly cash-flow computation...');
    try {
      const count = computeAndSaveAllUserSnapshots();
      console.log(`[CRON] Computed cash-flow snapshots for ${count} user(s)`);
    } catch (err) {
      console.error('[CRON] Failed to compute cash-flow snapshots:', err);
    }
  });
  console.log('[CRON] Nightly cash-flow job scheduled (0 2 * * *)');
}

export default app;
