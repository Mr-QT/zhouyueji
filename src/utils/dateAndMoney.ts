import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import {
  AppData,
  BillingCycle,
  CurrencyCode,
  ExchangeRateConfig,
  SavingsConfig,
  SavingsReminderConfig,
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

export function getWeekMonday(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay();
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
  const cny = convertToCNY(sub.amount || 0, sub.currency, rates);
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
  const [sy, sm] = (sub.startMonth || targetYM).split('-').map(Number);
  const [ty, tm] = targetYM.split('-').map(Number);
  const diffMonths = (ty - sy) * 12 + (tm - sm);
  if (diffMonths < 0) return false;
  if (sub.cycle === 'monthly') return true;
  if (sub.cycle === 'quarterly') return diffMonths % 3 === 0;
  return diffMonths % 12 === 0;
}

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
 * Auto-billing engine:
 * Only auto-generates fixed subscriptions (`billingMode !== 'variable'`).
 * Variable usage bills (like SCU campus network) wait for user confirmation / overage check.
 */
export function applyAutoSubscriptionBilling(data: AppData, today: Date = new Date()): AppData {
  const todayYMD = formatDateYMD(today);
  const currentYM = formatMonthYM(today);
  const processedSet = new Set(data.processedBillingKeys || []);
  const newTransactions: Transaction[] = [];
  let changed = false;

  for (const sub of data.subscriptions) {
    if (sub.status !== 'active') continue;
    if (sub.billingMode === 'variable') continue; // Do not auto-charge variable usage items!

    const [sy, sm] = (sub.startMonth || currentYM).split('-').map(Number);
    const [cy, cm] = currentYM.split('-').map(Number);
    const totalDiff = (cy - sy) * 12 + (cm - sm);
    const startOffset = Math.max(0, totalDiff - 12);

    for (let mOff = startOffset; mOff <= totalDiff; mOff++) {
      const d = new Date(sy, sm - 1 + mOff, 1);
      const ym = formatMonthYM(d);
      if (!isBillingMonth(sub, ym)) continue;

      const day = clampBillingDay(d.getFullYear(), d.getMonth() + 1, sub.billingDay);
      const billDateStr = formatDateYMD(new Date(d.getFullYear(), d.getMonth(), day));
      if (billDateStr > todayYMD) continue;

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

export function createDefaultSavingsConfig(): SavingsConfig {
  return {
    monthlyGoal: 500,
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
  return {
    version: 2,
    theme: 'light',
    monthlyCalcMode: 'actual',
    categories: DEFAULT_CATEGORIES,
    paymentMethods: DEFAULT_PAYMENT_METHODS,
    transactions: [],
    subscriptions: [],
    budgets: {
      weeklyTotal: 500,
      monthlyTotal: 2500,
      categoryWeekly: {},
    },
    exchangeRates: {
      ratesToCNY: { ...DEFAULT_RATES_TO_CNY },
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

    // Ensure any newly added system payment methods (like 川大一卡通) exist
    const existingPms = parsed.paymentMethods?.length ? [...parsed.paymentMethods] : init.paymentMethods;
    if (!existingPms.some((p) => p.id === 'pm_campus')) {
      existingPms.splice(2, 0, { id: 'pm_campus', name: '川大一卡通', color: '#C96F6F' });
    }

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
      savings: {
        ...defaultSav,
        ...(parsed.savings || {}),
        records: Array.isArray(parsed.savings?.records) ? parsed.savings!.records : [],
        reminder: {
          ...defaultSav.reminder,
          ...(parsed.savings?.reminder || {}),
        },
      },
      categories: parsed.categories?.length ? parsed.categories : init.categories,
      paymentMethods: existingPms,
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

/** Bridge helper: configure Android native savings notification schedule */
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
    // ignore on web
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

  const subscriptions: SubscriptionItem[] = [
    {
      id: 'sub_scu_net',
      name: '川大校园网（按量）',
      icon: 'Wifi',
      color: '#5B8FD9',
      billingMode: 'variable',
      amount: 15,
      currency: 'CNY',
      cycle: 'monthly',
      billingDay: 28,
      startMonth: ym,
      paymentMethodId: 'pm_campus',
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
    {
      id: 'sub_mobile',
      name: '手机话费月租',
      icon: 'Smartphone',
      color: '#6AA59A',
      billingMode: 'fixed',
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
      amount: 22,
      categoryId: 'exp_lunch',
      date: d2,
      note: '江安食堂二楼自选餐',
      paymentMethodId: 'pm_campus',
      createdAt: Date.now() - 86400000,
    },
    {
      id: 'tx_demo_3',
      type: 'expense',
      amount: 45.8,
      categoryId: 'exp_daily',
      date: d1,
      note: '抽纸一提 + 洗衣液',
      paymentMethodId: 'pm_alipay',
      createdAt: Date.now() - 86400000 * 2,
    },
    {
      id: 'tx_demo_4',
      type: 'expense',
      amount: 32,
      categoryId: 'exp_dinner',
      date: d0,
      note: '番茄牛腩米线',
      paymentMethodId: 'pm_wechat',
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
    subscriptions,
    transactions,
    budgets: {
      weeklyTotal: 350,
      monthlyTotal: 1700,
      categoryWeekly: {
        exp_lunch: 110,
        exp_dinner: 120,
        exp_daily: 80,
      },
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
