import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import {
  AppData,
  BillingCycle,
  CurrencyCode,
  ExchangeRateConfig,
  SubscriptionItem,
  Transaction,
} from '../types';
import {
  CURRENCY_META,
  DEFAULT_CATEGORIES,
  DEFAULT_PAYMENT_METHODS,
  DEFAULT_RATES_TO_CNY,
} from '../constants';

export const STORAGE_KEY = 'zhouyueji_app_data_v1';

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

/** Returns Monday 00:00:00 of the week containing `date` */
export function getWeekMonday(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay(); // 0 = Sun, 1 = Mon...
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

export function getWeekRange(anchorDate: Date): { start: Date; end: Date; startStr: string; endStr: string; days: string[] } {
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

export function getWeekdayCN(ymd: string): string {
  const names = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return names[parseYMD(ymd).getDay()];
}

export function formatMoney(amount: number, currency: CurrencyCode = 'CNY', showDecimals = true): string {
  const sym = CURRENCY_META[currency]?.symbol || '¥';
  const fixed = showDecimals
    ? amount.toFixed(2).replace(/\.00$/, '')
    : Math.round(amount).toString();
  return `${sym}${fixed}`;
}

export function convertToCNY(amount: number, currency: CurrencyCode, rates: Record<CurrencyCode, number>): number {
  if (currency === 'CNY') return Number(amount.toFixed(2));
  const rate = rates[currency] ?? DEFAULT_RATES_TO_CNY[currency] ?? 1;
  return Number((amount * rate).toFixed(2));
}

export function getMonthlyEquivalentCNY(sub: SubscriptionItem, rates: Record<CurrencyCode, number>): number {
  const cny = convertToCNY(sub.amount, sub.currency, rates);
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

/** Check if a given YYYY-MM is a billing month for a subscription */
export function isBillingMonth(sub: SubscriptionItem, targetYM: string): boolean {
  const [sy, sm] = (sub.startMonth || targetYM).split('-').map(Number);
  const [ty, tm] = targetYM.split('-').map(Number);
  const diffMonths = (ty - sy) * 12 + (tm - sm);
  if (diffMonths < 0) return false;
  if (sub.cycle === 'monthly') return true;
  if (sub.cycle === 'quarterly') return diffMonths % 3 === 0;
  return diffMonths % 12 === 0;
}

/** Compute next billing date & days left from `today` */
export function getNextBillingInfo(sub: SubscriptionItem, today: Date = new Date()): { nextDateStr: string; daysLeft: number } {
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  for (let offset = 0; offset <= 24; offset++) {
    const d = new Date(todayMidnight.getFullYear(), todayMidnight.getMonth() + offset, 1);
    const ym = formatMonthYM(d);
    if (!isBillingMonth(sub, ym)) continue;
    const day = clampBillingDay(d.getFullYear(), d.getMonth() + 1, sub.billingDay);
    const candidate = new Date(d.getFullYear(), d.getMonth(), day);
    if (candidate.getTime() >= todayMidnight.getTime()) {
      const daysLeft = Math.round((candidate.getTime() - todayMidnight.getTime()) / 86400000);
      return { nextDateStr: formatDateYMD(candidate), daysLeft };
    }
  }
  return { nextDateStr: formatDateYMD(todayMidnight), daysLeft: 0 };
}

/**
 * Auto-billing engine: checks active subscriptions from their startMonth (up to current month)
 * and generates expense records on or after their billingDay if not yet in processedBillingKeys.
 */
export function applyAutoSubscriptionBilling(data: AppData, today: Date = new Date()): AppData {
  const todayYMD = formatDateYMD(today);
  const currentYM = formatMonthYM(today);
  const processedSet = new Set(data.processedBillingKeys || []);
  const newTransactions: Transaction[] = [];
  let changed = false;

  for (const sub of data.subscriptions) {
    if (sub.status !== 'active') continue;
    const [sy, sm] = (sub.startMonth || currentYM).split('-').map(Number);
    const [cy, cm] = currentYM.split('-').map(Number);
    // Scan at most last 12 months up to current month to avoid huge historical floods
    const totalDiff = (cy - sy) * 12 + (cm - sm);
    const startOffset = Math.max(0, totalDiff - 12);

    for (let mOff = startOffset; mOff <= totalDiff; mOff++) {
      const d = new Date(sy, sm - 1 + mOff, 1);
      const ym = formatMonthYM(d);
      if (!isBillingMonth(sub, ym)) continue;

      const day = clampBillingDay(d.getFullYear(), d.getMonth() + 1, sub.billingDay);
      const billDateStr = formatDateYMD(new Date(d.getFullYear(), d.getMonth(), day));
      if (billDateStr > todayYMD) continue; // Not reached billing day yet

      const periodKey = `${sub.id}_${ym}`;
      if (processedSet.has(periodKey)) continue;

      const cnyAmount = convertToCNY(sub.amount, sub.currency, data.exchangeRates.ratesToCNY);
      newTransactions.push({
        id: `tx_auto_${periodKey}_${Date.now().toString(36)}`,
        type: 'expense',
        amount: cnyAmount,
        originalAmount: sub.currency !== 'CNY' ? sub.amount : undefined,
        originalCurrency: sub.currency !== 'CNY' ? sub.currency : undefined,
        categoryId: sub.categoryId || 'exp_subscription',
        date: billDateStr,
        note: `${sub.name}（自动扣费${sub.currency !== 'CNY' ? ` ${CURRENCY_META[sub.currency].symbol}${sub.amount}` : ''}）`,
        paymentMethodId: sub.paymentMethodId,
        subscriptionId: sub.id,
        billingPeriodKey: periodKey,
        createdAt: Date.now(),
      });
      processedSet.add(periodKey);
      changed = true;
    }
  }

  if (!changed) return data;
  return {
    ...data,
    transactions: [...newTransactions, ...data.transactions],
    processedBillingKeys: Array.from(processedSet),
  };
}

export function createInitialAppData(): AppData {
  return {
    version: 1,
    theme: 'light',
    monthlyCalcMode: 'actual',
    categories: DEFAULT_CATEGORIES,
    paymentMethods: DEFAULT_PAYMENT_METHODS,
    transactions: [],
    subscriptions: [],
    budgets: {
      weeklyTotal: 600,
      monthlyTotal: 3000,
      categoryWeekly: {},
    },
    exchangeRates: {
      ratesToCNY: { ...DEFAULT_RATES_TO_CNY },
      lastUpdated: '默认基准汇率',
      manualOverrides: {},
    },
    processedBillingKeys: [],
  };
}

export function loadAppData(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialAppData();
    const parsed = JSON.parse(raw) as Partial<AppData>;
    const init = createInitialAppData();
    const merged: AppData = {
      ...init,
      ...parsed,
      budgets: {
        ...init.budgets,
        ...(parsed.budgets || {}),
        categoryWeekly: { ...(parsed.budgets?.categoryWeekly || {}) },
      },
      exchangeRates: {
        ...init.exchangeRates,
        ...(parsed.exchangeRates || {}),
        ratesToCNY: { ...DEFAULT_RATES_TO_CNY, ...(parsed.exchangeRates?.ratesToCNY || {}) },
      },
      categories: parsed.categories?.length ? parsed.categories : init.categories,
      paymentMethods: parsed.paymentMethods?.length ? parsed.paymentMethods : init.paymentMethods,
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      subscriptions: Array.isArray(parsed.subscriptions) ? parsed.subscriptions : [],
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

/** Fetch live exchange rates with fallback, respecting user manual overrides unless forceAll=true */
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

/** Export JSON Backup on Android Native or Web Browser */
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
  return {
    ...init,
    ...parsed,
    budgets: { ...init.budgets, ...(parsed.budgets || {}) },
    exchangeRates: {
      ...init.exchangeRates,
      ...(parsed.exchangeRates || {}),
      ratesToCNY: { ...DEFAULT_RATES_TO_CNY, ...(parsed.exchangeRates?.ratesToCNY || {}) },
    },
  };
}

/** Generate rich sample data anchored around `today` for instant preview / demo */
export function buildSampleDemoData(today: Date = new Date()): AppData {
  const base = createInitialAppData();
  const ym = formatMonthYM(today);
  const prevMonthDate = new Date(today.getFullYear(), today.getMonth() - 1, 15);
  const prevYM = formatMonthYM(prevMonthDate);
  const week = getWeekRange(today);
  const lastWeek = getWeekRange(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 7));

  const d0 = week.days[0]; // Mon
  const d1 = week.days[1]; // Tue
  const d2 = week.days[2]; // Wed
  const d3 = week.days[Math.min(3, week.days.indexOf(formatDateYMD(today)) >= 0 ? week.days.indexOf(formatDateYMD(today)) : 3)];

  const subscriptions: SubscriptionItem[] = [
    {
      id: 'sub_gemini',
      name: 'Gemini Pro',
      icon: 'Sparkles',
      color: '#687CE8',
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
    {
      id: 'sub_mobile',
      name: '手机话费月租',
      icon: 'Smartphone',
      color: '#6AA59A',
      amount: 39,
      currency: 'CNY',
      cycle: 'monthly',
      billingDay: 1,
      startMonth: prevYM,
      paymentMethodId: 'pm_wechat',
      categoryId: 'exp_subscription',
      status: 'active',
      note: '5G 流量套餐',
      createdAt: Date.now() - 86400000 * 25,
    },
    {
      id: 'sub_icloud',
      name: 'iCloud+ 200GB',
      icon: 'Cloud',
      color: '#6C98C9',
      amount: 21,
      currency: 'CNY',
      cycle: 'monthly',
      billingDay: Math.min(28, today.getDate() + 3),
      startMonth: ym,
      paymentMethodId: 'pm_alipay',
      categoryId: 'exp_subscription',
      status: 'active',
      note: '照片云备份',
      createdAt: Date.now() - 86400000 * 15,
    },
    {
      id: 'sub_bilibili',
      name: 'B站大会员',
      icon: 'Tv',
      color: '#DB869C',
      amount: 108,
      currency: 'CNY',
      cycle: 'yearly',
      billingDay: 10,
      startMonth: ym,
      paymentMethodId: 'pm_alipay',
      categoryId: 'exp_subscription',
      status: 'active',
      note: '年卡折算 ¥9/月',
      createdAt: Date.now() - 86400000 * 12,
    },
    {
      id: 'sub_music',
      name: '网易云黑胶VIP',
      icon: 'Music',
      color: '#CF7474',
      amount: 15,
      currency: 'CNY',
      cycle: 'monthly',
      billingDay: 18,
      startMonth: prevYM,
      paymentMethodId: 'pm_wechat',
      categoryId: 'exp_subscription',
      status: 'paused',
      note: '近期少听，暂时停订',
      createdAt: Date.now() - 86400000 * 30,
    },
  ];

  const transactions: Transaction[] = [
    {
      id: 'tx_demo_1',
      type: 'expense',
      amount: 9.5,
      categoryId: 'exp_breakfast',
      date: d3,
      note: '豆浆 + 鲜肉包',
      paymentMethodId: 'pm_wechat',
      createdAt: Date.now() - 3600000 * 5,
    },
    {
      id: 'tx_demo_2',
      type: 'expense',
      amount: 26,
      categoryId: 'exp_lunch',
      date: d3,
      note: '隆江猪脚饭加卤蛋',
      paymentMethodId: 'pm_wechat',
      createdAt: Date.now() - 3600000 * 2,
    },
    {
      id: 'tx_demo_3',
      type: 'expense',
      amount: 45.8,
      categoryId: 'exp_daily',
      date: d2,
      note: '抽纸一提 + 洗衣液补充装',
      paymentMethodId: 'pm_alipay',
      createdAt: Date.now() - 86400000 * 1,
    },
    {
      id: 'tx_demo_4',
      type: 'expense',
      amount: 34,
      categoryId: 'exp_dinner',
      date: d2,
      note: '番茄牛腩米线',
      paymentMethodId: 'pm_wechat',
      createdAt: Date.now() - 86400000 * 1 - 3600000,
    },
    {
      id: 'tx_demo_5',
      type: 'expense',
      amount: 14.5,
      categoryId: 'exp_snack',
      date: d1,
      note: '生椰拿铁',
      paymentMethodId: 'pm_wechat',
      createdAt: Date.now() - 86400000 * 2,
    },
    {
      id: 'tx_demo_6',
      type: 'expense',
      amount: 24,
      categoryId: 'exp_lunch',
      date: d1,
      note: '自选快餐两荤一素',
      paymentMethodId: 'pm_alipay',
      createdAt: Date.now() - 86400000 * 2 - 7200000,
    },
    {
      id: 'tx_demo_7',
      type: 'expense',
      amount: 88,
      categoryId: 'exp_dinner',
      date: d0,
      note: '和室友吃烤鱼 AA',
      paymentMethodId: 'pm_wechat',
      createdAt: Date.now() - 86400000 * 3,
    },
    {
      id: 'tx_demo_8',
      type: 'expense',
      amount: 16,
      categoryId: 'exp_transport',
      date: d0,
      note: '地铁通勤周卡充值',
      paymentMethodId: 'pm_alipay',
      createdAt: Date.now() - 86400000 * 3 - 3600000,
    },
    // Last week items for week-over-week comparison
    {
      id: 'tx_demo_lw1',
      type: 'expense',
      amount: 168,
      categoryId: 'exp_dinner',
      date: lastWeek.days[5],
      note: '周末聚餐火锅',
      paymentMethodId: 'pm_wechat',
      createdAt: Date.now() - 86400000 * 8,
    },
    {
      id: 'tx_demo_lw2',
      type: 'expense',
      amount: 79,
      categoryId: 'exp_daily',
      date: lastWeek.days[3],
      note: '电动牙刷刷头 & 洗发水',
      paymentMethodId: 'pm_alipay',
      createdAt: Date.now() - 86400000 * 10,
    },
    {
      id: 'tx_demo_lw3',
      type: 'expense',
      amount: 92,
      categoryId: 'exp_lunch',
      date: lastWeek.days[1],
      note: '工作日午餐汇总',
      paymentMethodId: 'pm_wechat',
      createdAt: Date.now() - 86400000 * 12,
    },
    // Monthly income record
    {
      id: 'tx_demo_inc1',
      type: 'income',
      amount: 4500,
      categoryId: 'inc_salary',
      date: `${ym}-01`,
      note: '本月生活费 / 薪资入账',
      paymentMethodId: 'pm_bank',
      createdAt: Date.now() - 86400000 * 18,
    },
  ];

  const seeded: AppData = {
    ...base,
    subscriptions,
    transactions,
    budgets: {
      weeklyTotal: 500,
      monthlyTotal: 2600,
      categoryWeekly: {
        exp_lunch: 140,
        exp_dinner: 180,
        exp_daily: 100,
      },
    },
  };

  return applyAutoSubscriptionBilling(seeded, today);
}
