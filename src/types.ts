export type TransactionType = 'expense' | 'income';

export type CurrencyCode = 'CNY' | 'USD' | 'HKD' | 'EUR' | 'JPY' | 'GBP';

export type BillingCycle = 'monthly' | 'quarterly' | 'yearly';

export type SubscriptionStatus = 'active' | 'paused' | 'cancelled';

export type SubscriptionBillingMode = 'fixed' | 'variable';

export type ThemeMode = 'light' | 'dark' | 'system';

export type MonthlyCalcMode = 'actual' | 'amortized';

export interface Category {
  id: string;
  name: string;
  type: TransactionType;
  icon: string;
  color: string;
  isSystem?: boolean;
}

export interface PaymentMethod {
  id: string;
  name: string;
  color: string;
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
  subscriptionId?: string;
  billingPeriodKey?: string; // e.g., sub_123_2026-12
  createdAt: number;
}

export interface SubscriptionItem {
  id: string;
  name: string;
  icon: string;
  color: string;
  billingMode?: SubscriptionBillingMode; // 'fixed' (default) or 'variable' (usage-based like SCU network)
  amount: number; // Fixed fee, or estimated monthly reference for 'variable'
  currency: CurrencyCode;
  cycle: BillingCycle;
  billingDay: number; // 1-31
  startMonth: string; // YYYY-MM
  paymentMethodId?: string;
  categoryId: string;
  status: SubscriptionStatus;
  note: string;
  // Variable / Usage-based extra fields (e.g. SCU campus network)
  portalUrl?: string;
  freeQuota?: number; // e.g., 90 hours free
  unitPrice?: number; // e.g., 0.2 CNY per hour
  unitName?: string;  // e.g., '小时' | '度' | 'GB'
  createdAt: number;
}

export interface BudgetConfig {
  weeklyTotal: number; // 0 means unset
  monthlyTotal: number; // 0 means unset
  categoryWeekly: Record<string, number>; // categoryId -> weekly budget in CNY
}

export interface ExchangeRateConfig {
  ratesToCNY: Record<CurrencyCode, number>;
  lastUpdated: string;
  manualOverrides: Partial<Record<CurrencyCode, boolean>>;
}

export interface SavingsRecord {
  id: string;
  amount: number;
  date: string; // YYYY-MM-DD
  note: string;
  createdAt: number;
}

export interface SavingsReminderConfig {
  enabled: boolean;
  mode: 'monthly' | 'weekly';
  dayOfMonth: number; // 1..31
  dayOfWeek: number;  // 1=Mon .. 7=Sun
  hour: number;       // 0..23
  minute: number;     // 0..59
}

export interface SavingsConfig {
  monthlyGoal: number;
  expectedMonthlyIncome: number;
  records: SavingsRecord[];
  reminder: SavingsReminderConfig;
}

export interface AppData {
  version: number;
  theme: ThemeMode;
  monthlyCalcMode: MonthlyCalcMode;
  categories: Category[];
  paymentMethods: PaymentMethod[];
  transactions: Transaction[];
  subscriptions: SubscriptionItem[];
  budgets: BudgetConfig;
  exchangeRates: ExchangeRateConfig;
  savings: SavingsConfig;
  processedBillingKeys: string[];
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
  portalUrl?: string;
  freeQuota?: number;
  unitPrice?: number;
  unitName?: string;
}
