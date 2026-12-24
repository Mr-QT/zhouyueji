export type TransactionType = 'expense' | 'income';

export type CurrencyCode = 'CNY' | 'USD' | 'HKD' | 'EUR' | 'JPY' | 'GBP';

export type BillingCycle = 'monthly' | 'quarterly' | 'yearly';

export type SubscriptionStatus = 'active' | 'paused' | 'cancelled';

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
  amount: number;
  currency: CurrencyCode;
  cycle: BillingCycle;
  billingDay: number; // 1-31
  startMonth: string; // YYYY-MM (used for quarterly/yearly anchor & auto-billing start)
  paymentMethodId?: string;
  categoryId: string;
  status: SubscriptionStatus;
  note: string;
  createdAt: number;
}

export interface BudgetConfig {
  weeklyTotal: number; // 0 means unset
  monthlyTotal: number; // 0 means unset
  categoryWeekly: Record<string, number>; // categoryId -> weekly budget in CNY
}

export interface ExchangeRateConfig {
  ratesToCNY: Record<CurrencyCode, number>; // 1 unit of foreign currency = X CNY
  lastUpdated: string;
  manualOverrides: Partial<Record<CurrencyCode, boolean>>;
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
  processedBillingKeys: string[];
}

export interface SubscriptionTemplate {
  name: string;
  icon: string;
  color: string;
  defaultAmount: number;
  currency: CurrencyCode;
  cycle: BillingCycle;
  note: string;
}
