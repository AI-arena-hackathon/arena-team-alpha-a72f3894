import { useState, useEffect } from 'react';

type TransactionType = 'rent' | 'utility' | 'cash_in' | 'cash_out';

interface Transaction {
  id: number;
  user_id: number;
  type: TransactionType;
  amount: number;
  description?: string;
  due_date?: string;
  date: string;
}

interface Subsidy {
  id: number;
  user_id: number;
  name: string;
  amount: number;
  status: 'pending' | 'claimed' | 'denied';
  claim_date?: string;
}

interface Summary {
  balance: number;
  upcoming: Transaction[];
  overdue: Transaction[];
}

interface Notification {
  balance: number;
  upcomingCount: number;
  overdueCount: number;
  message: string;
}

const API_BASE = '/api';
const DEFAULT_USER = 'demo';

async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...options });
  if (!res.ok) throw new Error(await res.text());
  return (await res.json()) as T;
}

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
  }).format(amount);
}

function formatDate(dateStr: string): string {
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function getTypeColor(type: TransactionType): 'income' | 'expense' {
  return type === 'cash_in' ? 'income' : 'expense';
}

function getTypeLabel(type: TransactionType): string {
  const labels: Record<TransactionType, string> = {
    rent: 'Rent',
    utility: 'Utility',
    cash_in: 'Income',
    cash_out: 'Expense',
  };
  return labels[type];
}

interface TransactionFormData {
  type: TransactionType;
  amount: number;
  description?: string;
  due_date?: string;
}

interface TransactionFormProps {
  onSubmit: (data: TransactionFormData) => Promise<void>;
  onClose: () => void;
  initialType?: TransactionType;
  initialAmount?: number;
}

function TransactionForm({
  onSubmit,
  onClose,
  initialType = 'cash_in',
  initialAmount,
}: TransactionFormProps) {
  const [type, setType] = useState<TransactionType>(initialType);
  const [amount, setAmount] = useState(initialAmount !== undefined ? String(initialAmount) : '');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || parseFloat(amount) <= 0) return;
    setSubmitting(true);
    try {
      await onSubmit({
        type,
        amount: parseFloat(amount),
        description: description || undefined,
        due_date: dueDate || undefined,
      });
      onClose();
    } catch (err) {
      console.error('Failed to submit transaction:', err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="card">
      <h3 className="card-title">Add Entry</h3>
      <div className="form-group">
        <label>Type</label>
        <select value={type} onChange={e => setType(e.target.value as TransactionType)}>
          <option value="cash_in">💵 Cash In</option>
          <option value="cash_out">💸 Cash Out</option>
          <option value="rent">🏠 Rent</option>
          <option value="utility">⚡ Utility</option>
        </select>
      </div>
      <div className="form-group">
        <label>Amount</label>
        <input
          type="number"
          step="0.01"
          min="0.01"
          placeholder="0.00"
          value={amount}
          onChange={e => setAmount(e.target.value)}
          required
        />
      </div>
      <div className="form-group">
        <label>Description (optional)</label>
        <input
          type="text"
          placeholder="e.g., January rent, electric bill"
          value={description}
          onChange={e => setDescription(e.target.value)}
        />
      </div>
      {(type === 'rent' || type === 'utility') && (
        <div className="form-group">
          <label>Due Date</label>
          <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} />
        </div>
      )}
      <button type="submit" className="btn btn-primary" disabled={submitting || !amount}>
        {submitting ? 'Saving...' : 'Save Entry'}
      </button>
      <button
        type="button"
        className="btn btn-secondary"
        style={{ marginTop: '8px' }}
        onClick={onClose}
      >
        Cancel
      </button>
    </form>
  );
}

function TransactionList({ transactions }: { transactions: Transaction[] }) {
  if (transactions.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon">📭</div>
        <p>No entries yet. Tap + to add your first transaction.</p>
      </div>
    );
  }

  return (
    <ul className="transaction-list">
      {transactions.map(tx => (
        <li key={tx.id} className="transaction-item">
          <div className="transaction-info">
            <span className="transaction-type">{getTypeLabel(tx.type)}</span>
            {tx.description && <span className="transaction-desc">{tx.description}</span>}
            {tx.due_date && (
              <span className="transaction-desc">
                Due: {formatDate(tx.due_date)}
                {new Date(tx.due_date) < new Date() && ' (OVERDUE)'}
              </span>
            )}
          </div>
          <span className={`transaction-amount ${getTypeColor(tx.type)}`}>
            {tx.type === 'cash_in' ? '+' : '-'}
            {formatCurrency(tx.amount)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function SummaryCard({
  summary,
  notification,
}: {
  summary: Summary;
  notification: Notification | null;
}) {
  const balanceClass = summary.balance > 0 ? 'positive' : summary.balance < 0 ? 'negative' : 'zero';
  let alertClass = 'ok';
  if (notification) {
    if (notification.overdueCount > 0) alertClass = 'urgent';
    else if (notification.upcomingCount > 0) alertClass = '';
  }

  return (
    <div className="card">
      {notification && (
        <div className={`alert-banner ${alertClass}`}>
          <strong>
            {notification.overdueCount > 0 ? '⚠️ ' : notification.upcomingCount > 0 ? '📅 ' : '✅ '}
          </strong>
          {notification.message}
        </div>
      )}
      <div className="card-title">Current Balance</div>
      <div className={`balance ${balanceClass}`}>{formatCurrency(summary.balance)}</div>
      <div
        style={{
          display: 'flex',
          gap: '16px',
          justifyContent: 'center',
          fontSize: '0.875rem',
          color: 'var(--text-muted)',
        }}
      >
        <span>📅 {summary.upcoming.length} upcoming</span>
        <span>⚠️ {summary.overdue.length} overdue</span>
      </div>
    </div>
  );
}

function UpcomingPayments({ transactions }: { transactions: Transaction[] }) {
  const upcoming = transactions.filter(
    tx =>
      tx.due_date &&
      new Date(tx.due_date) >= new Date() &&
      (tx.type === 'rent' || tx.type === 'utility')
  );
  const overdue = transactions.filter(
    tx =>
      tx.due_date &&
      new Date(tx.due_date) < new Date() &&
      (tx.type === 'rent' || tx.type === 'utility')
  );

  if (upcoming.length === 0 && overdue.length === 0) {
    return (
      <div className="card">
        <div className="card-title">Upcoming Payments</div>
        <div className="empty-state">
          <div className="empty-state-icon">📅</div>
          <p>No upcoming payments scheduled.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="card-title">Upcoming Payments</div>
      <ul className="transaction-list">
        {[...overdue, ...upcoming].map(tx => (
          <li key={tx.id} className="transaction-item">
            <div className="transaction-info">
              <span className="transaction-type">{getTypeLabel(tx.type)}</span>
              <span className="transaction-desc">{tx.description || 'No description'}</span>
              <span className="transaction-desc">Due: {formatDate(tx.due_date!)}</span>
            </div>
            <div style={{ textAlign: 'right' }}>
              <span
                className={`badge ${new Date(tx.due_date!) < new Date() ? 'badge-overdue' : 'badge-upcoming'}`}
              >
                {new Date(tx.due_date!) < new Date() ? 'Overdue' : 'Upcoming'}
              </span>
              <br />
              <span className="transaction-amount expense">{formatCurrency(tx.amount)}</span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SubsidySection() {
  const [subsidies, setSubsidies] = useState<Subsidy[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');

  useEffect(() => {
    void loadSubsidies();
  }, []);

  const loadSubsidies = async () => {
    try {
      const data = await fetchJson<Subsidy[]>(`${API_BASE}/subsidies?username=${DEFAULT_USER}`);
      setSubsidies(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleAddSubsidy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !amount || parseFloat(amount) <= 0) return;
    try {
      await fetchJson(`${API_BASE}/subsidies?username=${DEFAULT_USER}`, {
        method: 'POST',
        body: JSON.stringify({ name, amount: parseFloat(amount) }),
      });
      setName('');
      setAmount('');
      setShowForm(false);
      void loadSubsidies();
    } catch (e) {
      console.error(e);
    }
  };

  const handleClaim = async (id: number) => {
    try {
      await fetchJson(`${API_BASE}/subsidies/${id}/claim?username=${DEFAULT_USER}`, {
        method: 'POST',
      });
      void loadSubsidies();
    } catch (e) {
      console.error(e);
    }
  };

  if (loading)
    return (
      <div className="card">
        <div className="empty-state">Loading...</div>
      </div>
    );

  return (
    <div className="card">
      <div className="section-header">
        <h3 className="section-title">Subsidies & Assistance</h3>
        <button
          className="btn btn-secondary"
          style={{ padding: '8px 16px', fontSize: '0.875rem' }}
          onClick={() => void setShowForm(!showForm)}
        >
          {showForm ? 'Cancel' : '+ Add Subsidy'}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleAddSubsidy}
          className="card"
          style={{ marginBottom: '16px', background: 'var(--bg)' }}
        >
          <div className="form-group">
            <label>Program Name</label>
            <input
              type="text"
              placeholder="e.g., LIHEAP, Section 8, Local Rent Relief"
              value={name}
              onChange={e => setName(e.target.value)}
              required
            />
          </div>
          <div className="form-group">
            <label>Amount</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              placeholder="0.00"
              value={amount}
              onChange={e => setAmount(e.target.value)}
              required
            />
          </div>
          <button type="submit" className="btn btn-primary">
            Add Subsidy
          </button>
        </form>
      )}

      <div className="subsidy-list">
        {subsidies.length === 0 ? (
          <div className="empty-state" style={{ padding: '24px' }}>
            <div className="empty-state-icon">🏛️</div>
            <p>No subsidies tracked. Add local assistance programs you qualify for.</p>
          </div>
        ) : (
          subsidies.map(sub => (
            <div key={sub.id} className="subsidy-item">
              <div className="subsidy-info">
                <span className="subsidy-name">{sub.name}</span>
                <span className="subsidy-amount">{formatCurrency(sub.amount)}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span
                  className={`badge ${sub.status === 'claimed' ? 'badge-claimed' : sub.status === 'pending' ? 'badge-pending' : ''}`}
                >
                  {sub.status}
                </span>
                {sub.status === 'pending' && (
                  <button
                    className="btn btn-success"
                    style={{ padding: '8px 16px', fontSize: '0.875rem' }}
                    onClick={() => void handleClaim(sub.id)}
                  >
                    Claim
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function QuickAddButtons({
  onQuickAdd,
}: {
  onQuickAdd: (type: TransactionType, presetAmount?: number) => void;
}) {
  return (
    <div className="quick-add">
      <button className="btn btn-primary" onClick={() => void onQuickAdd('cash_in', 500)}>
        + Income ($500)
      </button>
      <button className="btn btn-secondary" onClick={() => void onQuickAdd('cash_out', 50)}>
        - Expense ($50)
      </button>
      <button className="btn btn-secondary" onClick={() => void onQuickAdd('rent', 1200)}>
        🏠 Rent ($1,200)
      </button>
      <button className="btn btn-secondary" onClick={() => void onQuickAdd('utility', 150)}>
        ⚡ Utility ($150)
      </button>
    </div>
  );
}

export default function App() {
  const [summary, setSummary] = useState<Summary>({ balance: 0, upcoming: [], overdue: [] });
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [notification, setNotification] = useState<Notification | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [quickAddData, setQuickAddData] = useState<{
    type: TransactionType;
    presetAmount?: number;
  } | null>(null);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'transactions' | 'subsidies'>(
    'dashboard'
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void loadData();
    const interval = setInterval(() => void loadData(), 30000);
    return () => clearInterval(interval);
  }, []);

  const loadData = async () => {
    try {
      const [summaryData, transactionsData, notificationData] = await Promise.all([
        fetchJson<Summary>(`${API_BASE}/summary?username=${DEFAULT_USER}`),
        fetchJson<Transaction[]>(`${API_BASE}/transactions?username=${DEFAULT_USER}`),
        fetchJson<Notification>(`${API_BASE}/notify?username=${DEFAULT_USER}`),
      ]);
      setSummary(summaryData);
      setTransactions(transactionsData);
      setNotification(notificationData);
    } catch (e) {
      console.error('Failed to load data:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleAddTransaction = async (data: TransactionFormData) => {
    await fetchJson(`${API_BASE}/transactions?username=${DEFAULT_USER}`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
    await loadData();
  };

  const handleQuickAdd = (type: TransactionType, presetAmount?: number) => {
    setShowForm(true);
    setQuickAddData({ type, presetAmount });
  };

  if (loading) {
    return (
      <div className="app">
        <header>
          <h1>Rent‑Ready Budget</h1>
          <p className="subtitle">Loading...</p>
        </header>
      </div>
    );
  }

  return (
    <div className="app">
      <header>
        <h1>Rent‑Ready Budget</h1>
        <p className="subtitle">Your cash‑flow snapshot</p>
      </header>

      <div className="tabs">
        <button
          className={`tab ${activeTab === 'dashboard' ? 'active' : ''}`}
          onClick={() => void setActiveTab('dashboard')}
        >
          Dashboard
        </button>
        <button
          className={`tab ${activeTab === 'transactions' ? 'active' : ''}`}
          onClick={() => void setActiveTab('transactions')}
        >
          Entries
        </button>
        <button
          className={`tab ${activeTab === 'subsidies' ? 'active' : ''}`}
          onClick={() => void setActiveTab('subsidies')}
        >
          Subsidies
        </button>
      </div>

      {activeTab === 'dashboard' && (
        <>
          <SummaryCard summary={summary} notification={notification} />
          <UpcomingPayments transactions={transactions} />
          <QuickAddButtons onQuickAdd={handleQuickAdd} />
        </>
      )}

      {activeTab === 'transactions' && (
        <>
          {showForm && (
            <TransactionForm
              onSubmit={handleAddTransaction}
              onClose={() => {
                setShowForm(false);
                setQuickAddData(null);
              }}
              initialType={quickAddData?.type}
              initialAmount={quickAddData?.presetAmount}
            />
          )}
          {!showForm && (
            <button className="btn btn-primary" onClick={() => void setShowForm(true)}>
              + Add Entry
            </button>
          )}
          <TransactionList transactions={transactions} />
        </>
      )}

      {activeTab === 'subsidies' && <SubsidySection />}
    </div>
  );
}
