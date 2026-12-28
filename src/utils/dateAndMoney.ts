import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import {
  AppData,
  BalanceAccount,
  BillingCycle,
  Category,
  CurrencyCode,
  ExchangeRateConfig,
  PaymentMethod,
  SavingsConfig,
  SavingsReminderConfig,
  SubscriptionItem,
  Transaction,
} from '../types';
import {
  CURRENCY_META,
  DEFAULT_BALANCE_ACCOUNTS,
  DEFAULT_CATEGORIES,
  DEFAULT_DIRECT_PAYMENT_METHODS,
  DEFAULT_RATES_TO_CNY,
} from '../constants';

export const STORAGE_KEY = 'zhouyueji_app_data_v1';

/** Trigger Android native KEYBOARD_TAP haptic feedback (strictly follows system haptics setting) */
export function triggerKeyHaptic(): void {
  try {
    const bridge = (window as any).ZhouYueJiNative;
    if (bridge && typeof bridge.keyTapHaptic === 'function') {
      bridge.keyTapHaptic();
    }
  } catch {
    // ignore on web
  }
}

export function formatDateYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatMonthYM(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function parseYMD(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function getWeekMonday(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

export function getWeekRange(anchorDate: Date): {
  start: Date;
  end: Date;
  startStr: string;
  endStr: string;
  days: string[];
} {
  const start = getWeekMonday(anchorDate);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  const days: string[] = [];
  for (let i = 0; i < 7; i++) {
    const cur = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    days.push(formatDateYMD(cur));
  }
  return {
    start,
    end,
    startStr: formatDateYMD(start),
    endStr: formatDateYMD(end),
    days,
  };
}

/** Remaining days in the given week (1..7). Future weeks = 7, past weeks = 1, current week = days from today to Sunday inclusive. */
export function getRemainingDaysInWeek(weekStartStr: string, weekEndStr: string, today: Date = new Date()): number {
  const todayStr = formatDateYMD(today);
  if (todayStr < weekStartStr) return 7;
  if (todayStr > weekEndStr) return 1;
  const endDate = parseYMD(weekEndStr);
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diff = Math.round((endDate.getTime() - todayMidnight.getTime()) / 86400000) + 1;
  return Math.min(7, Math.max(1, diff));
}

export function getWeekdayCN(ymd: string): string {
  const names = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return names[parseYMD(ymd).getDay()];
}

export function formatMoney(amount: number, currency: CurrencyCode = 'CNY', showDecimals = true): string {
  const sym = CURRENCY_META[currency]?.symbol || '¥';
  const sign = amount < 0 ? '-' : '';
  const absVal = Math.abs(amount);
  const fixed = showDecimals
    ? absVal.toFixed(2).replace(/\.00$/, '')
    : Math.round(absVal).toString();
  return `${sign}${sym}${fixed}`;
}

export function convertToCNY(amount: number, currency: CurrencyCode, rates: Record<CurrencyCode, number>): number {
  if (currency === 'CNY') return Number(amount.toFixed(2));
  const rate = rates[currency] ?? DEFAULT_RATES_TO_CNY[currency] ?? 1;
  return Number((amount * rate).toFixed(2));
}

export function convertCNYToCurrency(
  cnyAmount: number,
  targetCurrency: CurrencyCode,
  rates: Record<CurrencyCode, number>
): number {
  if (targetCurrency === 'CNY') return Number(cnyAmount.toFixed(2));
  const rate = rates[targetCurrency] ?? DEFAULT_RATES_TO_CNY[targetCurrency] ?? 1;
  return Number((cnyAmount / (rate || 1)).toFixed(2));
}

export function getEffectiveSubRate(
  sub: SubscriptionItem,
  rates: Record<CurrencyCode, number>
): number {
  if (sub.currency === 'CNY') return 1;
  if (sub.lockedRate && sub.lockedRate > 0) return sub.lockedRate;
  return rates[sub.currency] ?? DEFAULT_RATES_TO_CNY[sub.currency] ?? 1;
}

export function convertSubToCNY(
  sub: SubscriptionItem,
  rates: Record<CurrencyCode, number>
): number {
  if (sub.currency === 'CNY') return Number((sub.amount || 0).toFixed(2));
  const rate = getEffectiveSubRate(sub, rates);
  return Number(((sub.amount || 0) * rate).toFixed(2));
}

export function getMonthlyEquivalentCNY(sub: SubscriptionItem, rates: Record<CurrencyCode, number>): number {
  const cny = convertSubToCNY(sub, rates);
  if (sub.cycle === 'monthly') return cny;
  if (sub.cycle === 'quarterly') return Number((cny / 3).toFixed(2));
  return Number((cny / 12).toFixed(2));
}

export function getCycleLabel(cycle: BillingCycle): string {
  if (cycle === 'monthly') return '每月';
  if (cycle === 'quarterly') return '每季';
  return '每年';
}

export function getDaysInMonth(year: number, month1Based: number): number {
  return new Date(year, month1Based, 0).getDate();
}

export function clampBillingDay(year: number, month1Based: number, billingDay: number): number {
  const maxDay = getDaysInMonth(year, month1Based);
  return Math.min(Math.max(1, billingDay), maxDay);
}

export function isBillingMonth(sub: SubscriptionItem, targetYM: string): boolean {
  const [ty, tm] = targetYM.split('-').map(Number);
  if (sub.cycle === 'yearly' && sub.billingMonth) {
    return tm === sub.billingMonth;
  }
  const baseYM = sub.startDate ? sub.startDate.slice(0, 7) : sub.startMonth || targetYM;
  const [sy, sm] = baseYM.split('-').map(Number);
  const diffMonths = (ty - sy) * 12 + (tm - sm);
  if (diffMonths < 0) return false;
  if (sub.cycle === 'monthly') return true;
  if (sub.cycle === 'quarterly') return diffMonths % 3 === 0;
  return diffMonths % 12 === 0;
}

export function getNextBillingInfo(sub: SubscriptionItem, today: Date = new Date()): { nextDateStr: string; daysLeft: number } {
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const effectiveDay =
    sub.billingEndOfMonth
      ? 31
      : sub.cycle === 'quarterly' && sub.startDate
      ? Number(sub.startDate.slice(8, 10)) || sub.billingDay
      : sub.billingDay;

  for (let offset = 0; offset <= 24; offset++) {
    const d = new Date(todayMidnight.getFullYear(), todayMidnight.getMonth() + offset, 1);
    const ym = formatMonthYM(d);
    if (!isBillingMonth(sub, ym)) continue;
    const day = clampBillingDay(d.getFullYear(), d.getMonth() + 1, effectiveDay);
    const candidate = new Date(d.getFullYear(), d.getMonth(), day);
    if (candidate.getTime() >= todayMidnight.getTime()) {
      const daysLeft = Math.round((candidate.getTime() - todayMidnight.getTime()) / 86400000);
      return { nextDateStr: formatDateYMD(candidate), daysLeft };
    }
  }
  return { nextDateStr: formatDateYMD(todayMidnight), daysLeft: 0 };
}

/** Build unified selectable payment channels combining Direct Payment Methods + Prepaid Balance Accounts */
export function getUnifiedChannels(
  directMethods: PaymentMethod[],
  balanceAccounts: BalanceAccount[]
): {
  allMap: Map<string, PaymentMethod & { balanceAccount?: BalanceAccount }>;
  primaryList: (PaymentMethod & { balanceAccount?: BalanceAccount })[];
  secondaryBalanceList: (PaymentMethod & { balanceAccount: BalanceAccount })[];
} {
  const allMap = new Map<string, PaymentMethod & { balanceAccount?: BalanceAccount }>();
  const primaryList: (PaymentMethod & { balanceAccount?: BalanceAccount })[] = [];
  const secondaryBalanceList: (PaymentMethod & { balanceAccount: BalanceAccount })[] = [];

  // 1. Pinned top-level balance accounts (e.g. 校园卡) appear right at the top of primaryList!
  for (const acc of balanceAccounts) {
    const pmId = acc.id === 'bal_campus' ? 'pm_bal_campus' : `pm_${acc.id}`;
    const item = {
      id: pmId,
      name: acc.name,
      color: acc.color,
      icon: acc.icon,
      linkedBalanceId: acc.id,
      balanceAccount: acc,
    };
    allMap.set(pmId, item);
    if (acc.pinnedTopLevel) {
      primaryList.push(item);
    } else {
      secondaryBalanceList.push(item);
    }
  }

  // 2. Direct payment methods
  for (const pm of directMethods) {
    if (pm.linkedBalanceId) continue;
    allMap.set(pm.id, pm);
    primaryList.push(pm);
  }

  return { allMap, primaryList, secondaryBalanceList };
}

/** Deduct or refund balance account for an expense transaction */
export function revertBalanceForTx(
  accounts: BalanceAccount[],
  tx: Transaction
): BalanceAccount[] {
  if (!tx.deductedBalanceId || !tx.deductedNativeAmount) return accounts;
  return accounts.map((acc) => {
    if (acc.id !== tx.deductedBalanceId) return acc;
    const restored = Number((acc.balance + tx.deductedNativeAmount!).toFixed(2));
    return {
      ...acc,
      balance: restored,
      logs: acc.logs.filter((l) => !l.id.endsWith(`_${tx.id}`)),
    };
  });
}

export function deductBalanceForTx(
  accounts: BalanceAccount[],
  tx: Transaction,
  directMethods: PaymentMethod[],
  rates: Record<CurrencyCode, number>
): { accounts: BalanceAccount[]; tx: Transaction } {
  if (tx.type !== 'expense' || !tx.paymentMethodId) {
    return {
      accounts,
      tx: { ...tx, deductedBalanceId: undefined, deductedNativeAmount: undefined },
    };
  }

  const { allMap } = getUnifiedChannels(directMethods, accounts);
  const channel = allMap.get(tx.paymentMethodId);
  const acc = channel?.balanceAccount;
  if (!acc) {
    return {
      accounts,
      tx: { ...tx, deductedBalanceId: undefined, deductedNativeAmount: undefined },
    };
  }

  // Compute exact amount in the balance account's native currency
  let nativeDeduct = 0;
  if (tx.originalCurrency && tx.originalCurrency === acc.currency && tx.originalAmount) {
    nativeDeduct = Number(tx.originalAmount.toFixed(2));
  } else if (acc.currency === 'CNY') {
    nativeDeduct = Number(tx.amount.toFixed(2));
  } else {
    nativeDeduct = convertCNYToCurrency(tx.amount, acc.currency, rates);
  }

  const nextAccs = accounts.map((item) => {
    if (item.id !== acc.id) return item;
    const nextBal = Number((item.balance - nativeDeduct).toFixed(2));
    const logEntry = {
      id: `blog_${Date.now().toString(36)}_${tx.id}`,
      type: 'deduct' as const,
      amount: -nativeDeduct,
      balanceAfter: nextBal,
      date: tx.date,
      note: tx.note || '消费扣款',
      createdAt: Date.now(),
    };
    return {
      ...item,
      balance: nextBal,
      logs: [logEntry, ...item.logs].slice(0, 120),
    };
  });

  return {
    accounts: nextAccs,
    tx: {
      ...tx,
      deductedBalanceId: acc.id,
      deductedNativeAmount: nativeDeduct,
    },
  };
}

/**
 * Smart Meal-First Weekly Category Budget Auto-Allocation:
 * Meal-First Allocation: allocates ONLY to the 3 meals (早餐 : 午餐 : 晚餐 = 1 : 8 : 8, breakfast ≈ 1/8 of lunch/dinner),
 * using ~75% of weeklyTotal so the remaining ~25% stays freely assignable in real-time remaining budget.
 */
export function allocateMealFirstBudgets(
  weeklyTotal: number,
  categories: Category[]
): Record<string, number> {
  if (weeklyTotal <= 0) return {};
  const expCats = categories.filter((c) => c.type === 'expense' && c.id !== 'exp_subscription');
  const catIds = new Set(expCats.map((c) => c.id));

  const mealPool = Number((weeklyTotal * 0.75).toFixed(2));
  const weights: { id: string; ratio: number }[] = [
    { id: 'exp_breakfast', ratio: 1 },
    { id: 'exp_lunch', ratio: 8 },
    { id: 'exp_dinner', ratio: 8 },
  ].filter((w) => catIds.has(w.id));

  if (weights.length === 0) {
    return {};
  }

  const totalRatio = weights.reduce((s, w) => s + w.ratio, 0);
  const result: Record<string, number> = {};
  let allocatedSum = 0;

  for (let i = 0; i < weights.length; i++) {
    const w = weights[i];
    if (i === weights.length - 1) {
      result[w.id] = Math.max(0, Math.round(mealPool - allocatedSum));
    } else {
      const val = Math.round(mealPool * (w.ratio / totalRatio));
      result[w.id] = val;
      allocatedSum += val;
    }
  }
  return result;
}

export function getEffectiveWeekBudget(
  data: AppData,
  weekStartStr: string,
  weekEndStr: string
): {
  weeklyTotal: number;
  categoryWeekly: Record<string, number>;
  source: 'override' | 'income' | 'default';
  budgetIncomeTotal: number;
  savingsDeducted: number;
} {
  const budgetIncomeTotal = Number(
    data.transactions
      .filter(
        (t) =>
          t.type === 'income' &&
          t.date >= weekStartStr &&
          t.date <= weekEndStr &&
          (t.incomeDestination === 'budget' ||
            (!t.incomeDestination && t.categoryId === 'inc_allowance'))
      )
      .reduce((s, t) => s + t.amount, 0)
      .toFixed(2)
  );

  const weeklySavingsGoal =
    data.savings.goalPeriod === 'weekly'
      ? Math.max(0, data.savings.weeklyGoal || 0)
      : Math.max(0, Math.round((data.savings.monthlyGoal || 0) / 4.33));

  const override = data.budgets.weeklyOverrides?.[weekStartStr];
  if (override) {
    return {
      weeklyTotal: override.weeklyTotal,
      categoryWeekly: override.categoryWeekly,
      source: 'override',
      budgetIncomeTotal,
      savingsDeducted: 0,
    };
  }

  if (budgetIncomeTotal > 0) {
    const netWeeklyBudget = Math.max(
      0,
      Number((budgetIncomeTotal - weeklySavingsGoal).toFixed(2))
    );
    return {
      weeklyTotal: netWeeklyBudget,
      categoryWeekly: allocateMealFirstBudgets(netWeeklyBudget, data.categories),
      source: 'income',
      budgetIncomeTotal,
      savingsDeducted: Math.min(budgetIncomeTotal, weeklySavingsGoal),
    };
  }

  return {
    weeklyTotal: data.budgets.weeklyTotal,
    categoryWeekly: data.budgets.categoryWeekly,
    source: 'default',
    budgetIncomeTotal: 0,
    savingsDeducted: 0,
  };
}

export function applyAutoSubscriptionBilling(data: AppData, today: Date = new Date()): AppData {
  const todayYMD = formatDateYMD(today);
  const currentYM = formatMonthYM(today);
  const processedSet = new Set(data.processedBillingKeys || []);
  let currentAccounts = data.balanceAccounts;
  let updatedSubs = data.subscriptions;
  const newTransactions: Transaction[] = [];
  let changed = false;

  for (const sub of data.subscriptions) {
    if (sub.status !== 'active') continue;
    if (sub.billingMode === 'variable') continue;

    const [sy, sm] = (sub.startMonth || currentYM).split('-').map(Number);
    const [cy, cm] = currentYM.split('-').map(Number);
    const totalDiff = (cy - sy) * 12 + (cm - sm);
    const startOffset = Math.max(0, totalDiff - 12);

    let latestBillRate: number | undefined;
    let latestBillDate: string | undefined;

    for (let mOff = startOffset; mOff <= totalDiff; mOff++) {
      const d = new Date(sy, sm - 1 + mOff, 1);
      const ym = formatMonthYM(d);
      if (!isBillingMonth(sub, ym)) continue;

      const day = clampBillingDay(
        d.getFullYear(),
        d.getMonth() + 1,
        sub.billingEndOfMonth ? 31 : sub.billingDay
      );
      const billDateStr = formatDateYMD(new Date(d.getFullYear(), d.getMonth(), day));
      if (billDateStr > todayYMD) continue;

      const periodKey = `${sub.id}_${ym}`;
      if (processedSet.has(periodKey)) continue;

      // On billing day: calculate exchange rate once and lock it for this cycle until next billing day
      const rateAtBilling =
        sub.currency === 'CNY'
          ? 1
          : data.exchangeRates.ratesToCNY[sub.currency] ?? DEFAULT_RATES_TO_CNY[sub.currency] ?? 1;
      const cnyAmount = Number((sub.amount * rateAtBilling).toFixed(2));
      latestBillRate = rateAtBilling;
      latestBillDate = billDateStr;

      const rawTx: Transaction = {
        id: `tx_auto_${periodKey}_${Date.now().toString(36)}`,
        type: 'expense',
        amount: cnyAmount,
        originalAmount: sub.currency !== 'CNY' ? sub.amount : undefined,
        originalCurrency: sub.currency !== 'CNY' ? sub.currency : undefined,
        categoryId: sub.categoryId || 'exp_subscription',
        date: billDateStr,
        note: `${sub.name}（自动扣费${
          sub.currency !== 'CNY' ? ` ${CURRENCY_META[sub.currency].symbol}${sub.amount}` : ''
        }）`,
        paymentMethodId: sub.paymentMethodId,
        subscriptionId: sub.id,
        billingPeriodKey: periodKey,
        createdAt: Date.now(),
      };

      const deducted = deductBalanceForTx(
        currentAccounts,
        rawTx,
        data.paymentMethods,
        data.exchangeRates.ratesToCNY
      );
      currentAccounts = deducted.accounts;
      newTransactions.push(deducted.tx);
      processedSet.add(periodKey);
      changed = true;
    }

    if (latestBillRate !== undefined && sub.currency !== 'CNY') {
      updatedSubs = updatedSubs.map((s) =>
        s.id === sub.id
          ? { ...s, lockedRate: latestBillRate, lockedRateDate: latestBillDate }
          : s
      );
    }
  }

  if (!changed) return data;
  return {
    ...data,
    subscriptions: updatedSubs,
    balanceAccounts: currentAccounts,
    transactions: [...newTransactions, ...data.transactions],
    processedBillingKeys: Array.from(processedSet),
  };
}

export function createDefaultSavingsConfig(): SavingsConfig {
  return {
    goalPeriod: 'monthly',
    monthlyGoal: 500,
    weeklyGoal: 120,
    targetDreamName: '心愿存钱目标',
    targetTotalAmount: 10000,
    expectedMonthlyIncome: 2000,
    records: [],
    reminder: {
      enabled: false,
      mode: 'monthly',
      dayOfMonth: 1,
      dayOfWeek: 7,
      hour: 10,
      minute: 0,
    },
  };
}

export function createInitialAppData(): AppData {
  const cats = DEFAULT_CATEGORIES;
  return {
    version: 4,
    theme: 'light',
    monthlyCalcMode: 'actual',
    budgetPhase: 'allowance',
    pocketMoney: {
      balance: 0,
      minThreshold: 500,
    },
    lastPaymentMethodId: 'pm_wechat',
    categories: cats,
    paymentMethods: DEFAULT_DIRECT_PAYMENT_METHODS,
    balanceAccounts: DEFAULT_BALANCE_ACCOUNTS,
    transactions: [],
    subscriptions: [],
    budgets: {
      weeklyTotal: 350,
      monthlyTotal: 1800,
      categoryWeekly: allocateMealFirstBudgets(350, cats),
      weeklyOverrides: {},
    },
    exchangeRates: {
      ratesToCNY: { ...DEFAULT_RATES_TO_CNY },
      displayCurrency: 'USD',
      lastUpdated: '默认基准汇率',
      manualOverrides: {},
    },
    savings: createDefaultSavingsConfig(),
    processedBillingKeys: [],
  };
}

export function loadAppData(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialAppData();
    const parsed = JSON.parse(raw) as Partial<AppData>;
    const init = createInitialAppData();
    const defaultSav = createDefaultSavingsConfig();

    // Migrate categories: ensure 洗浴热水 exists
    const cats = parsed.categories?.length ? [...parsed.categories] : [...init.categories];
    if (!cats.some((c) => c.id === 'exp_hotwater')) {
      const fruitIdx = cats.findIndex((c) => c.id === 'exp_fruit');
      cats.splice(fruitIdx >= 0 ? fruitIdx + 1 : 5, 0, {
        id: 'exp_hotwater',
        name: '洗浴热水',
        type: 'expense',
        icon: 'Droplets',
        color: '#68A4B8',
        isSystem: true,
        defaultChannelId: 'pm_bal_campus',
      });
    }

    // Migrate direct payment methods according to user's finalized list:
    // 1. Rename 储蓄卡 -> 银行卡; 2. Rename Visa外币卡 -> Visa & add 万事达 + 花呗/信用付; 3. Move 校园卡/川大一卡通 to BalanceAccount(bal_campus)
    let pms: PaymentMethod[] = parsed.paymentMethods?.length
      ? parsed.paymentMethods
          .filter((p) => p.id !== 'pm_campus' && p.id !== 'pm_bal_campus' && p.id !== 'pm_credit')
          .map((p) => {
            if (p.id === 'pm_bank') return { ...p, name: '银行卡' };
            if (p.id === 'pm_visa') return { ...p, name: 'Visa' };
            return p;
          })
      : [...DEFAULT_DIRECT_PAYMENT_METHODS];

    for (const defPm of DEFAULT_DIRECT_PAYMENT_METHODS) {
      if (!pms.some((p) => p.id === defPm.id)) {
        pms.push(defPm);
      }
    }

    // Migrate Balance Accounts: v4 starts completely empty unless user has active/recharged accounts
    const LEGACY_PRESET_IDS = new Set([
      'bal_campus',
      'bal_jp_node',
      'bal_deepseek',
      'bal_scu_net',
      'bal_dorm_elec',
    ]);
    let balAccounts: BalanceAccount[] = Array.isArray(parsed.balanceAccounts)
      ? parsed.balanceAccounts.map((b) => {
          if (b.id === 'bal_campus') {
            return { ...b, name: b.name.replace('川大校园卡', '校园卡').replace('一卡通', '校园卡'), pinnedTopLevel: true };
          }
          if (b.id === 'bal_jp_node' && b.name === '日本节点余额') {
            return { ...b, name: '云服务器余额', icon: 'Server' };
          }
          return b;
        })
      : [];

    if (!parsed.version || parsed.version < 4) {
      balAccounts = balAccounts.filter((b) => {
        const isUntouchedLegacy =
          LEGACY_PRESET_IDS.has(b.id) &&
          b.balance === 0 &&
          (!b.logs || b.logs.length === 0) &&
          !b.apiKey;
        return !isUntouchedLegacy;
      });
    }

    // Migrate legacy transaction/subscription paymentMethodId 'pm_campus' -> 'pm_bal_campus'
    const txs = (Array.isArray(parsed.transactions) ? parsed.transactions : []).map((t) =>
      t.paymentMethodId === 'pm_campus' ? { ...t, paymentMethodId: 'pm_bal_campus' } : t
    );
    const subs = (Array.isArray(parsed.subscriptions) ? parsed.subscriptions : []).map((s) =>
      s.paymentMethodId === 'pm_campus' ? { ...s, paymentMethodId: 'pm_bal_campus' } : s
    );

    const weeklyTotal = parsed.budgets?.weeklyTotal ?? init.budgets.weeklyTotal;
    let catWeekly = { ...(parsed.budgets?.categoryWeekly || {}) };
    if (Object.keys(catWeekly).length === 0 && weeklyTotal > 0) {
      catWeekly = allocateMealFirstBudgets(weeklyTotal, cats);
    }

    const merged: AppData = {
      ...init,
      ...parsed,
      version: 4,
      budgetPhase: parsed.budgetPhase === 'pocket' ? 'pocket' : 'allowance',
      pocketMoney: {
        balance: typeof parsed.pocketMoney?.balance === 'number' ? parsed.pocketMoney.balance : 0,
        minThreshold:
          typeof parsed.pocketMoney?.minThreshold === 'number'
            ? parsed.pocketMoney.minThreshold
            : 500,
      },
      lastPaymentMethodId:
        parsed.lastPaymentMethodId === 'pm_campus'
          ? balAccounts.some((b) => b.id === 'bal_campus')
            ? 'pm_bal_campus'
            : 'pm_wechat'
          : parsed.lastPaymentMethodId &&
            (!parsed.lastPaymentMethodId.startsWith('pm_bal_') ||
              balAccounts.some(
                (b) =>
                  (b.id === 'bal_campus' ? 'pm_bal_campus' : `pm_${b.id}`) ===
                  parsed.lastPaymentMethodId
              ))
          ? parsed.lastPaymentMethodId
          : 'pm_wechat',
      categories: cats,
      paymentMethods: pms,
      balanceAccounts: balAccounts,
      transactions: txs,
      subscriptions: subs,
      budgets: {
        ...init.budgets,
        ...(parsed.budgets || {}),
        weeklyTotal,
        categoryWeekly: catWeekly,
      },
      exchangeRates: {
        ...init.exchangeRates,
        ...(parsed.exchangeRates || {}),
        ratesToCNY: { ...DEFAULT_RATES_TO_CNY, ...(parsed.exchangeRates?.ratesToCNY || {}) },
      },
      savings: {
        ...defaultSav,
        ...(parsed.savings || {}),
        records: Array.isArray(parsed.savings?.records) ? parsed.savings!.records : [],
        reminder: {
          ...defaultSav.reminder,
          ...(parsed.savings?.reminder || {}),
        },
      },
      processedBillingKeys: Array.isArray(parsed.processedBillingKeys) ? parsed.processedBillingKeys : [],
    };
    return applyAutoSubscriptionBilling(merged);
  } catch {
    return createInitialAppData();
  }
}

export function saveAppData(data: AppData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (e) {
    console.error('Failed to save data', e);
  }
}

export function syncSavingsReminderToNative(
  reminder: SavingsReminderConfig,
  monthlyGoal: number
): void {
  try {
    const bridge = (window as any).ZhouYueJiNative;
    if (bridge && typeof bridge.configureSavingsReminder === 'function') {
      const payload = {
        ...reminder,
        title: '💰 周月记 · 存钱目标提醒',
        body:
          reminder.mode === 'weekly'
            ? `本周记账复盘时间到！快看看周预算省下了多少钱，顺手转入小金库吧（月目标 ¥${monthlyGoal || 0}）。`
            : `今天是每月存钱日！记得先转存本月目标 ¥${monthlyGoal || 0} 到小金库，先存后花更省钱！`,
      };
      bridge.configureSavingsReminder(JSON.stringify(payload));
    }
  } catch {
    // ignore
  }
}

export function triggerNativeTestNotification(monthlyGoal: number): boolean {
  try {
    const bridge = (window as any).ZhouYueJiNative;
    if (bridge && typeof bridge.sendTestNotification === 'function') {
      bridge.sendTestNotification(
        '💰 周月记 · 存钱提醒测试',
        `通知功能正常！到设定时间将准时提醒你完成每月 ¥${monthlyGoal || 500} 存款目标。`
      );
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

export function openPortalUrl(url: string, title = '自助查账'): void {
  try {
    const bridge = (window as any).ZhouYueJiNative;
    if (bridge && typeof bridge.openEmbeddedPortal === 'function') {
      bridge.openEmbeddedPortal(url, title);
      return;
    }
  } catch {
    // fallback
  }
  window.open(url, '_blank');
}

export async function fetchLiveExchangeRates(
  current: ExchangeRateConfig,
  respectManual = false
): Promise<{ config: ExchangeRateConfig; ok: boolean; message: string }> {
  const targets: CurrencyCode[] = ['USD', 'HKD', 'EUR', 'JPY', 'GBP'];
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/CNY');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();
    if (!json?.rates) throw new Error('Invalid payload');

    const nextRates: Record<CurrencyCode, number> = { ...current.ratesToCNY, CNY: 1 };
    for (const code of targets) {
      if (respectManual && current.manualOverrides?.[code]) continue;
      const foreignPerCNY = json.rates[code];
      if (typeof foreignPerCNY === 'number' && foreignPerCNY > 0) {
        const cnyPerUnit = 1 / foreignPerCNY;
        nextRates[code] = Number(cnyPerUnit.toFixed(code === 'JPY' ? 4 : 3));
      }
    }
    const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });
    return {
      config: {
        ratesToCNY: nextRates,
        lastUpdated: nowStr,
        manualOverrides: respectManual ? current.manualOverrides : {},
      },
      ok: true,
      message: '已联网更新最新实时汇率',
    };
  } catch {
    try {
      const res2 = await fetch('https://api.frankfurter.app/latest?from=CNY&to=USD,HKD,EUR,JPY,GBP');
      if (!res2.ok) throw new Error('Fallback failed');
      const json2 = await res2.json();
      const nextRates: Record<CurrencyCode, number> = { ...current.ratesToCNY, CNY: 1 };
      for (const code of targets) {
        if (respectManual && current.manualOverrides?.[code]) continue;
        const foreignPerCNY = json2?.rates?.[code];
        if (typeof foreignPerCNY === 'number' && foreignPerCNY > 0) {
          const cnyPerUnit = 1 / foreignPerCNY;
          nextRates[code] = Number(cnyPerUnit.toFixed(code === 'JPY' ? 4 : 3));
        }
      }
      const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });
      return {
        config: {
          ratesToCNY: nextRates,
          lastUpdated: nowStr,
          manualOverrides: respectManual ? current.manualOverrides : {},
        },
        ok: true,
        message: '已通过备用源更新实时汇率',
      };
    } catch {
      return {
        config: current,
        ok: false,
        message: '网络连接失败，当前使用本地汇率（可手动微调）',
      };
    }
  }
}

export async function exportBackupJSON(data: AppData): Promise<string> {
  const filename = `周月记备份_${formatDateYMD(new Date())}.json`;
  const content = JSON.stringify(data, null, 2);

  if (Capacitor.isNativePlatform()) {
    try {
      const written = await Filesystem.writeFile({
        path: filename,
        data: content,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      });
      await Share.share({
        title: '周月记数据备份',
        text: '周月记 JSON 备份文件',
        url: written.uri,
        dialogTitle: '保存或发送备份文件',
      });
      return '已调起系统分享/保存面板';
    } catch (err) {
      console.warn('Native share fallback', err);
    }
  }

  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return `已导出备份文件：${filename}`;
}

export function validateAndNormalizeBackup(rawText: string): AppData {
  const parsed = JSON.parse(rawText);
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.transactions)) {
    throw new Error('备份文件格式不正确');
  }
  const init = createInitialAppData();
  const defSav = createDefaultSavingsConfig();
  return {
    ...init,
    ...parsed,
    budgets: { ...init.budgets, ...(parsed.budgets || {}) },
    exchangeRates: {
      ...init.exchangeRates,
      ...(parsed.exchangeRates || {}),
      ratesToCNY: { ...DEFAULT_RATES_TO_CNY, ...(parsed.exchangeRates?.ratesToCNY || {}) },
    },
    balanceAccounts: Array.isArray(parsed.balanceAccounts)
      ? parsed.balanceAccounts
      : init.balanceAccounts,
    savings: {
      ...defSav,
      ...(parsed.savings || {}),
      records: Array.isArray(parsed.savings?.records) ? parsed.savings.records : [],
      reminder: { ...defSav.reminder, ...(parsed.savings?.reminder || {}) },
    },
  };
}

export function buildSampleDemoData(today: Date = new Date()): AppData {
  const base = createInitialAppData();
  const ym = formatMonthYM(today);
  const prevMonthDate = new Date(today.getFullYear(), today.getMonth() - 1, 15);
  const prevYM = formatMonthYM(prevMonthDate);
  const week = getWeekRange(today);

  const d0 = week.days[0];
  const d1 = week.days[1];
  const d2 = week.days[2];
  const d3 = week.days[Math.min(3, week.days.indexOf(formatDateYMD(today)) >= 0 ? week.days.indexOf(formatDateYMD(today)) : 3)];

  const balanceAccounts: BalanceAccount[] = base.balanceAccounts.map((b) => {
    if (b.id === 'bal_campus') {
      return {
        ...b,
        balance: 146.5,
        logs: [
          { id: 'bl_1', type: 'recharge', amount: 200, balanceAfter: 200, date: `${ym}-01`, note: '月初充校园卡', createdAt: Date.now() - 86400000 * 10 },
        ],
      };
    }
    if (b.id === 'bal_jp_node') {
      return {
        ...b,
        balance: 24,
        logs: [
          { id: 'bl_2', type: 'recharge', amount: 30, balanceAfter: 30, date: `${prevYM}-20`, note: '官网充值 $30', createdAt: Date.now() - 86400000 * 20 },
        ],
      };
    }
    if (b.id === 'bal_deepseek') {
      return {
        ...b,
        balance: 38.4,
        toppedUpBalance: 38.4,
        grantedBalance: 0,
        lastSyncedBalance: 38.4,
        lastSyncTime: '示例演示余额',
      };
    }
    return b;
  });

  const subscriptions: SubscriptionItem[] = [
    {
      id: 'sub_jp_node',
      name: '海外云服务器 ($6/月)',
      icon: 'Server',
      color: '#6E7FE0',
      billingMode: 'fixed',
      amount: 6,
      currency: 'USD',
      cycle: 'monthly',
      billingDay: 1,
      startMonth: ym,
      paymentMethodId: 'pm_bal_jp_node',
      categoryId: 'exp_subscription',
      status: 'active',
      note: '自动从云服务器预充余额扣款',
      createdAt: Date.now() - 86400000 * 15,
    },
    {
      id: 'sub_scu_net',
      name: '川大校园网（按量）',
      icon: 'Wifi',
      color: '#5B8FD9',
      billingMode: 'variable',
      amount: 0,
      currency: 'CNY',
      cycle: 'monthly',
      billingDay: 28,
      startMonth: ym,
      paymentMethodId: 'pm_bal_scu_net',
      categoryId: 'exp_subscription',
      status: 'active',
      note: '超出90小时免费额度按 0.2元/小时 结算',
      portalUrl: 'https://serv.scu.edu.cn/',
      freeQuota: 90,
      unitPrice: 0.2,
      unitName: '小时',
      createdAt: Date.now() - 86400000 * 10,
    },
    {
      id: 'sub_gemini',
      name: 'Gemini Pro',
      icon: 'Sparkles',
      color: '#687CE8',
      billingMode: 'fixed',
      amount: 19.99,
      currency: 'USD',
      cycle: 'monthly',
      billingDay: Math.max(1, Math.min(28, today.getDate() - 4 > 0 ? today.getDate() - 4 : 5)),
      startMonth: prevYM,
      paymentMethodId: 'pm_visa',
      categoryId: 'exp_subscription',
      status: 'active',
      note: 'Google One AI Premium',
      createdAt: Date.now() - 86400000 * 20,
    },
  ];

  const transactions: Transaction[] = [
    {
      id: 'tx_demo_1',
      type: 'expense',
      amount: 7.5,
      categoryId: 'exp_breakfast',
      date: d3,
      note: '食堂豆浆 + 包子',
      paymentMethodId: 'pm_bal_campus',
      deductedBalanceId: 'bal_campus',
      deductedNativeAmount: 7.5,
      createdAt: Date.now() - 3600000 * 5,
    },
    {
      id: 'tx_demo_hw',
      type: 'expense',
      amount: 1.8,
      categoryId: 'exp_hotwater',
      date: d3,
      note: '寝室洗澡刷热水',
      paymentMethodId: 'pm_bal_campus',
      deductedBalanceId: 'bal_campus',
      deductedNativeAmount: 1.8,
      createdAt: Date.now() - 3600000 * 2,
    },
    {
      id: 'tx_demo_2',
      type: 'expense',
      amount: 16,
      categoryId: 'exp_lunch',
      date: d2,
      note: '江安食堂二楼自选餐',
      paymentMethodId: 'pm_bal_campus',
      deductedBalanceId: 'bal_campus',
      deductedNativeAmount: 16,
      createdAt: Date.now() - 86400000,
    },
    {
      id: 'tx_demo_3',
      type: 'expense',
      amount: 42,
      categoryId: 'exp_daily',
      date: d1,
      note: '抽纸一提 + 洗衣液',
      paymentMethodId: 'pm_wechat',
      createdAt: Date.now() - 86400000 * 2,
    },
    {
      id: 'tx_demo_4',
      type: 'expense',
      amount: 28.2,
      categoryId: 'exp_dinner',
      date: d0,
      note: '番茄牛腩米线',
      paymentMethodId: 'pm_bal_campus',
      deductedBalanceId: 'bal_campus',
      deductedNativeAmount: 28.2,
      createdAt: Date.now() - 86400000 * 3,
    },
    {
      id: 'tx_demo_inc1',
      type: 'income',
      amount: 2200,
      categoryId: 'inc_allowance',
      date: `${ym}-01`,
      note: '本月生活费入账',
      paymentMethodId: 'pm_bank',
      createdAt: Date.now() - 86400000 * 18,
    },
  ];

  const seeded: AppData = {
    ...base,
    lastPaymentMethodId: 'pm_bal_campus',
    balanceAccounts,
    subscriptions,
    transactions,
    budgets: {
      weeklyTotal: 350,
      monthlyTotal: 1700,
      categoryWeekly: allocateMealFirstBudgets(350, base.categories),
    },
    savings: {
      monthlyGoal: 500,
      expectedMonthlyIncome: 2200,
      records: [
        {
          id: 'sav_demo_1',
          amount: 500,
          date: `${ym}-02`,
          note: '月初先存后花 · 固定存款',
          createdAt: Date.now() - 86400000 * 16,
        },
      ],
      reminder: {
        enabled: true,
        mode: 'monthly',
        dayOfMonth: 2,
        dayOfWeek: 7,
        hour: 10,
        minute: 0,
      },
    },
  };

  return applyAutoSubscriptionBilling(seeded, today);
}
