export type TransactionType = 'expense' | 'income';

export type CurrencyCode = 'CNY' | 'USD' | 'HKD' | 'EUR' | 'JPY' | 'GBP';

export type BillingCycle = 'monthly' | 'quarterly' | 'yearly';

export type SubscriptionStatus = 'active' | 'paused' | 'cancelled';

export type SubscriptionBillingMode = 'fixed' | 'variable';

export type ThemeMode = 'light' | 'dark' | 'system';

export type MonthlyCalcMode = 'actual' | 'amortized';

export type BudgetPhaseMode = 'allowance' | 'pocket';

export type IncomeDestination = 'budget' | 'pocket';

export interface PocketMoneyConfig {
  balance: number;
  minThreshold: number;
}

export interface Category {
  id: string;
  name: string;
  type: TransactionType;
  icon: string;
  color: string;
  isSystem?: boolean;
  defaultChannelId?: string;
}

export interface PaymentMethod {
  id: string;
  name: string;
  color: string;
  icon?: string;
  /** If linked to a prepaid BalanceAccount, paying with this channel deducts from that balance pool */
  linkedBalanceId?: string;
}

export interface BalanceLog {
  id: string;
  type: 'recharge' | 'deduct' | 'adjust' | 'api_sync';
  amount: number; // Positive for recharge, negative for deduct (in account currency)
  balanceAfter: number;
  date: string;
  note: string;
  createdAt: number;
}

export interface BalanceAccount {
  id: string;
  name: string;
  icon: string;
  color: string;
  currency: CurrencyCode;
  balance: number;
  note?: string;
  /** If true (like 校园卡), pinned directly at top level of payment selector in addition to Balance tab */
  pinnedTopLevel?: boolean;
  provider?: 'standard' | 'deepseek_api' | 'scu_net';
  // DeepSeek Open Platform fields
  apiKey?: string;
  grantedBalance?: number;
  toppedUpBalance?: number;
  lastSyncedBalance?: number;
  lastSyncTime?: string;
  logs: BalanceLog[];
}

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number; // Always in CNY
  originalAmount?: number;
  originalCurrency?: CurrencyCode;
  categoryId: string;
  date: string; // YYYY-MM-DD
  note: string;
  paymentMethodId?: string;
  /** Bookkeeping link for reversible balance deduction on edit/delete */
  deductedBalanceId?: string;
  deductedNativeAmount?: number;
  /** Signed delta applied to pocketMoney.balance when created/edited in pocket mode (for exact rollback) */
  affectedPocketDelta?: number;
  /** For income transactions: 'budget' counts toward that week's budget; 'pocket' deposits into pocketMoney */
  incomeDestination?: IncomeDestination;
  subscriptionId?: string;
  billingPeriodKey?: string;
  createdAt: number;
}

export interface SubscriptionItem {
  id: string;
  name: string;
  icon: string;
  color: string;
  billingMode?: SubscriptionBillingMode;
  amount: number;
  currency: CurrencyCode;
  cycle: BillingCycle;
  billingDay: number;
  billingMonth?: number;
  /** If true, always uses the actual last day of each month (28/29/30/31) */
  billingEndOfMonth?: boolean;
  startMonth: string;
  startDate?: string;
  /** Exchange rate locked on the most recent billing day until the next billing cycle */
  lockedRate?: number;
  lockedRateDate?: string;
  paymentMethodId?: string;
  categoryId: string;
  status: SubscriptionStatus;
  note: string;
  portalUrl?: string;
  freeQuota?: number;
  unitPrice?: number;
  unitName?: string;
  createdAt: number;
}

export interface WeekBudgetOverride {
  weeklyTotal: number;
  categoryWeekly: Record<string, number>;
}

export interface BudgetConfig {
  weeklyTotal: number;
  monthlyTotal: number;
  categoryWeekly: Record<string, number>;
  /** Per-week independent budget overrides keyed by week Monday YYYY-MM-DD */
  weeklyOverrides?: Record<string, WeekBudgetOverride>;
}

export interface ExchangeRateConfig {
  ratesToCNY: Record<CurrencyCode, number>;
  displayCurrency?: CurrencyCode;
  lastUpdated: string;
  manualOverrides: Partial<Record<CurrencyCode, boolean>>;
}

export interface SavingsRecord {
  id: string;
  amount: number;
  date: string;
  note: string;
  createdAt: number;
}

export interface SavingsReminderConfig {
  enabled: boolean;
  mode: 'monthly' | 'weekly';
  dayOfMonth: number;
  dayOfWeek: number;
  hour: number;
  minute: number;
}

export interface SavingsConfig {
  goalPeriod?: 'monthly' | 'weekly';
  monthlyGoal: number;
  weeklyGoal?: number;
  targetDreamName?: string;
  targetTotalAmount?: number;
  expectedMonthlyIncome: number;
  expectedWeeklyIncome?: number;
  records: SavingsRecord[];
  reminder: SavingsReminderConfig;
}

export interface AppData {
  version: number;
  theme: ThemeMode;
  monthlyCalcMode: MonthlyCalcMode;
  budgetPhase: BudgetPhaseMode;
  pocketMoney: PocketMoneyConfig;
  lastPaymentMethodId: string;
  categories: Category[];
  paymentMethods: PaymentMethod[];
  balanceAccounts: BalanceAccount[];
  transactions: Transaction[];
  subscriptions: SubscriptionItem[];
  budgets: BudgetConfig;
  exchangeRates: ExchangeRateConfig;
  savings: SavingsConfig;
  processedBillingKeys: string[];
}

export interface BalanceTemplate {
  name: string;
  icon: string;
  color: string;
  currency: CurrencyCode;
  pinnedTopLevel?: boolean;
  provider?: 'standard' | 'deepseek_api' | 'scu_net';
  desc: string;
}

export interface SubscriptionTemplate {
  name: string;
  icon: string;
  color: string;
  billingMode?: SubscriptionBillingMode;
  defaultAmount: number;
  currency: CurrencyCode;
  cycle: BillingCycle;
  note: string;
  defaultPaymentMethodId?: string;
  portalUrl?: string;
  freeQuota?: number;
  unitPrice?: number;
  unitName?: string;
}
