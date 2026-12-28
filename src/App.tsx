import React, { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { CalendarDays, Repeat, Wallet, PieChart, Plus } from 'lucide-react';
import {
  AppData,
  BalanceAccount,
  BudgetConfig,
  BudgetPhaseMode,
  Category,
  ExchangeRateConfig,
  MonthlyCalcMode,
  PaymentMethod,
  PocketMoneyConfig,
  SavingsConfig,
  SubscriptionItem,
  SubscriptionStatus,
  ThemeMode,
  Transaction,
} from './types';
import {
  applyAutoSubscriptionBilling,
  buildSampleDemoData,
  convertToCNY,
  createInitialAppData,
  deductBalanceForTx,
  formatDateYMD,
  formatMonthYM,
  getEffectiveWeekBudget,
  getWeekRange,
  loadAppData,
  parseYMD,
  revertBalanceForTx,
  saveAppData,
  syncSavingsReminderToNative,
  triggerKeyHaptic,
} from './utils/dateAndMoney';
import { fetchDeepSeekOpenPlatformBalance } from './utils/deepseek';
import { WeeklyTab } from './components/WeeklyTab';
import { SubscriptionsTab } from './components/SubscriptionsTab';
import { BalancesTab } from './components/BalancesTab';
import { AnalyticsTab } from './components/AnalyticsTab';
import { SettingsModal } from './components/SettingsTab';
import { TransactionModal } from './components/TransactionModal';
import { SearchModal } from './components/SearchModal';
import { UpdateModal } from './components/UpdateModal';
import { SavingsVaultModal } from './components/SavingsVaultModal';
import { BudgetModal } from './components/BudgetModal';
import { DailyAllowanceModal } from './components/DailyAllowanceModal';
import { ConfirmDialog, ConfirmState } from './components/ConfirmDialog';
import { checkAppUpdate, ReleaseCheckResult } from './utils/updater';
import { popTopBackHandler } from './utils/backStack';

declare global {
  interface Window {
    __handleAndroidBack?: () => 'handled' | 'exit';
  }
}

type ActiveTab = 'weekly' | 'subscriptions' | 'balances' | 'analytics';

export const App: React.FC = () => {
  const [data, setData] = useState<AppData>(() => loadAppData());
  const [activeTab, setActiveTab] = useState<ActiveTab>('weekly');
  const [weekAnchor, setWeekAnchor] = useState<Date>(() => new Date());

  const [isTxModalOpen, setIsTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isSavingsOpen, setIsSavingsOpen] = useState(false);
  const [isBudgetModalOpen, setIsBudgetModalOpen] = useState(false);
  const [isDailyAllowanceOpen, setIsDailyAllowanceOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const [toast, setToast] = useState<string | null>(null);
  const [latestRelease, setLatestRelease] = useState<ReleaseCheckResult | null>(null);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [syncingDeepSeek, setSyncingDeepSeek] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

  const lastRootBackTimeRef = useRef<number>(0);
  const activeTabRef = useRef<ActiveTab>(activeTab);
  activeTabRef.current = activeTab;

  // Global Android Back Button / Edge-Swipe Back Router
  useEffect(() => {
    window.__handleAndroidBack = () => {
      if (popTopBackHandler()) {
        return 'handled';
      }
      if (activeTabRef.current !== 'weekly') {
        setActiveTab('weekly');
        return 'handled';
      }
      const now = Date.now();
      if (now - lastRootBackTimeRef.current < 2000) {
        return 'exit';
      }
      lastRootBackTimeRef.current = now;
      setToast('再滑一次返回手机桌面');
      return 'handled';
    };
    return () => {
      delete window.__handleAndroidBack;
    };
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    saveAppData(data);
  }, [data]);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const applyTheme = () => {
      const isDark =
        data.theme === 'dark' || (data.theme === 'system' && media.matches);
      document.documentElement.classList.toggle('dark', isDark);
      if (Capacitor.isNativePlatform()) {
        StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
        StatusBar.setBackgroundColor({
          color: isDark ? '#0F131D' : '#F6F7FB',
        }).catch(() => {});
        StatusBar.setStyle({
          style: isDark ? Style.Dark : Style.Light,
        }).catch(() => {});
      }
    };
    applyTheme();
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [data.theme]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('demo') === '1' && data.transactions.length === 0) {
      setData(buildSampleDemoData(new Date()));
    }
    const tabParam = params.get('tab');
    if (tabParam === 'settings') {
      setIsSettingsOpen(true);
    } else if (
      tabParam &&
      ['weekly', 'subscriptions', 'balances', 'analytics'].includes(tabParam)
    ) {
      setActiveTab(tabParam as ActiveTab);
    }
    if (params.get('modal') === 'daily') setIsDailyAllowanceOpen(true);
    if (params.get('modal') === 'budget') setIsBudgetModalOpen(true);
    if (params.get('modal') === 'savings') setIsSavingsOpen(true);
    if (params.get('theme') === 'dark') {
      setData((prev) => ({ ...prev, theme: 'dark' }));
    }

    syncSavingsReminderToNative(data.savings.reminder, data.savings.monthlyGoal);

    checkAppUpdate()
      .then((res) => {
        if (res.ok) {
          setLatestRelease(res);
          if (res.hasUpdate) {
            setIsUpdateModalOpen(true);
          }
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleManualCheckUpdate = async () => {
    if (latestRelease?.hasUpdate) {
      setIsUpdateModalOpen(true);
      return;
    }
    setCheckingUpdate(true);
    const res = await checkAppUpdate();
    setCheckingUpdate(false);
    setLatestRelease(res);
    if (!res.ok) {
      showToast(res.errorMessage || '检查更新失败，请稍后重试');
      return;
    }
    if (res.hasUpdate) {
      setIsUpdateModalOpen(true);
    } else {
      showToast(`当前已是最新版本 v${res.currentVersion}`);
    }
  };

  /** Reversible Balance-Aware, Pocket-Money-Aware & Per-Week-Budget-Aware Save Transaction */
  const handleSaveTransaction = (
    txInput: Omit<Transaction, 'id' | 'createdAt'>,
    existingId?: string
  ) => {
    setData((prev) => {
      let workingAccounts = prev.balanceAccounts;
      let workingPocketBal = prev.pocketMoney.balance;
      let workingOverrides = { ...(prev.budgets.weeklyOverrides || {}) };
      let nextTxs = prev.transactions;
      const isPocketMode = prev.budgetPhase === 'pocket';

      const resolveIncomeDest = (tx: { type: string; incomeDestination?: string; categoryId: string }) => {
        if (tx.type !== 'income') return undefined;
        if (isPocketMode) return 'pocket';
        if (tx.incomeDestination === 'budget' || tx.incomeDestination === 'pocket') {
          return tx.incomeDestination;
        }
        return tx.categoryId === 'inc_allowance' ? 'budget' : 'pocket';
      };

      const adjustWeekOverrideForBudgetIncome = (dateStr: string, delta: number) => {
        if (!delta) return;
        const wkStart = getWeekRange(parseYMD(dateStr)).startStr;
        const existingOv = workingOverrides[wkStart];
        if (existingOv) {
          workingOverrides[wkStart] = {
            ...existingOv,
            weeklyTotal: Math.max(0, Number((existingOv.weeklyTotal + delta).toFixed(2))),
          };
        }
      };

      const nextIncomeDest = resolveIncomeDest(txInput);

      if (existingId) {
        const oldTx = prev.transactions.find((t) => t.id === existingId);
        if (oldTx) {
          workingAccounts = revertBalanceForTx(workingAccounts, oldTx);
          if (typeof oldTx.affectedPocketDelta === 'number') {
            workingPocketBal = Number((workingPocketBal - oldTx.affectedPocketDelta).toFixed(2));
          }
          if (oldTx.type === 'income' && oldTx.incomeDestination === 'budget') {
            adjustWeekOverrideForBudgetIncome(oldTx.date, -oldTx.amount);
          }
        }

        const affectsPocketNow =
          txInput.type === 'income'
            ? nextIncomeDest === 'pocket'
            : isPocketMode || txInput.paymentMethodId === 'pm_wechat';
        const nextPocketDelta = affectsPocketNow
          ? txInput.type === 'income'
            ? Number(txInput.amount.toFixed(2))
            : Number((-txInput.amount).toFixed(2))
          : undefined;
        if (nextPocketDelta !== undefined) {
          workingPocketBal = Number((workingPocketBal + nextPocketDelta).toFixed(2));
        }
        if (txInput.type === 'income' && nextIncomeDest === 'budget') {
          adjustWeekOverrideForBudgetIncome(txInput.date, txInput.amount);
        }

        const updatedRaw: Transaction = {
          ...(oldTx || { id: existingId, createdAt: Date.now() }),
          ...txInput,
          incomeDestination: nextIncomeDest,
          affectedPocketDelta: nextPocketDelta,
        };
        const deducted = deductBalanceForTx(
          workingAccounts,
          updatedRaw,
          prev.paymentMethods,
          prev.exchangeRates.ratesToCNY
        );
        workingAccounts = deducted.accounts;
        nextTxs = prev.transactions.map((t) => (t.id === existingId ? deducted.tx : t));
      } else {
        const affectsPocketNow =
          txInput.type === 'income'
            ? nextIncomeDest === 'pocket'
            : isPocketMode || txInput.paymentMethodId === 'pm_wechat';
        const nextPocketDelta = affectsPocketNow
          ? txInput.type === 'income'
            ? Number(txInput.amount.toFixed(2))
            : Number((-txInput.amount).toFixed(2))
          : undefined;
        if (nextPocketDelta !== undefined) {
          workingPocketBal = Number((workingPocketBal + nextPocketDelta).toFixed(2));
        }
        if (txInput.type === 'income' && nextIncomeDest === 'budget') {
          adjustWeekOverrideForBudgetIncome(txInput.date, txInput.amount);
        }

        const createdRaw: Transaction = {
          ...txInput,
          id: `tx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          incomeDestination: nextIncomeDest,
          affectedPocketDelta: nextPocketDelta,
          createdAt: Date.now(),
        };
        const deducted = deductBalanceForTx(
          workingAccounts,
          createdRaw,
          prev.paymentMethods,
          prev.exchangeRates.ratesToCNY
        );
        workingAccounts = deducted.accounts;
        nextTxs = [deducted.tx, ...prev.transactions];
      }

      return {
        ...prev,
        lastPaymentMethodId: txInput.paymentMethodId || prev.lastPaymentMethodId,
        balanceAccounts: workingAccounts,
        budgets: {
          ...prev.budgets,
          weeklyOverrides: workingOverrides,
        },
        pocketMoney: {
          ...prev.pocketMoney,
          balance: workingPocketBal,
        },
        transactions: nextTxs,
      };
    });
    showToast(existingId ? '已更新账单记录（关联余额已同步修正）' : '已记下一笔');
  };

  const handleDeleteTransaction = (id: string) => {
    setData((prev) => {
      const target = prev.transactions.find((t) => t.id === id);
      const restoredAccounts = target
        ? revertBalanceForTx(prev.balanceAccounts, target)
        : prev.balanceAccounts;
      const restoredPocket =
        target && typeof target.affectedPocketDelta === 'number'
          ? Number((prev.pocketMoney.balance - target.affectedPocketDelta).toFixed(2))
          : prev.pocketMoney.balance;
      const workingOverrides = { ...(prev.budgets.weeklyOverrides || {}) };
      if (target && target.type === 'income' && target.incomeDestination === 'budget') {
        const wkStart = getWeekRange(parseYMD(target.date)).startStr;
        const ov = workingOverrides[wkStart];
        if (ov) {
          workingOverrides[wkStart] = {
            ...ov,
            weeklyTotal: Math.max(0, Number((ov.weeklyTotal - target.amount).toFixed(2))),
          };
        }
      }
      return {
        ...prev,
        balanceAccounts: restoredAccounts,
        budgets: {
          ...prev.budgets,
          weeklyOverrides: workingOverrides,
        },
        pocketMoney: {
          ...prev.pocketMoney,
          balance: restoredPocket,
        },
        transactions: prev.transactions.filter((t) => t.id !== id),
      };
    });
    showToast('已删除该笔记录（扣减余额已自动退回）');
  };

  const handleRechargeBalance = (
    accountId: string,
    nativeAmount: number,
    note: string,
    sourceChannelName: string
  ) => {
    setData((prev) => ({
      ...prev,
      balanceAccounts: prev.balanceAccounts.map((acc) => {
        if (acc.id !== accountId) return acc;
        const nextBal = Number((acc.balance + nativeAmount).toFixed(2));
        const log = {
          id: `blog_rec_${Date.now().toString(36)}`,
          type: 'recharge' as const,
          amount: nativeAmount,
          balanceAfter: nextBal,
          date: formatDateYMD(new Date()),
          note: note ? `${sourceChannelName}充值 · ${note}` : `${sourceChannelName}充值`,
          createdAt: Date.now(),
        };
        return {
          ...acc,
          balance: nextBal,
          logs: [log, ...acc.logs].slice(0, 120),
        };
      }),
    }));
    showToast(`已通过「${sourceChannelName}」充值入池（不占用周预算）`);
  };

  const handleUpdateBalanceAccount = (
    accountId: string,
    patch: Omit<BalanceAccount, 'id' | 'logs'>
  ) => {
    setData((prev) => ({
      ...prev,
      balanceAccounts: prev.balanceAccounts.map((acc) => {
        if (acc.id !== accountId) return acc;
        const nextBal = Number(patch.balance.toFixed(2));
        const diff = Number((nextBal - acc.balance).toFixed(2));
        const nextLogs =
          diff !== 0
            ? [
                {
                  id: `blog_edit_${Date.now().toString(36)}`,
                  type: 'adjust' as const,
                  amount: diff,
                  balanceAfter: nextBal,
                  date: formatDateYMD(new Date()),
                  note: '编辑账户信息并调整余额',
                  createdAt: Date.now(),
                },
                ...acc.logs,
              ].slice(0, 120)
            : acc.logs;
        return {
          ...acc,
          ...patch,
          balance: nextBal,
          logs: nextLogs,
        };
      }),
    }));
    showToast(`余额账户「${patch.name}」已更新`);
  };

  const handleCalibrateBalance = (accountId: string, newNativeBalance: number) => {
    setData((prev) => ({
      ...prev,
      balanceAccounts: prev.balanceAccounts.map((acc) => {
        if (acc.id !== accountId) return acc;
        const diff = Number((newNativeBalance - acc.balance).toFixed(2));
        const log = {
          id: `blog_cal_${Date.now().toString(36)}`,
          type: 'adjust' as const,
          amount: diff,
          balanceAfter: newNativeBalance,
          date: formatDateYMD(new Date()),
          note: '手动校准真实余额',
          createdAt: Date.now(),
        };
        return {
          ...acc,
          balance: newNativeBalance,
          lastSyncedBalance: acc.provider === 'deepseek_api' ? newNativeBalance : acc.lastSyncedBalance,
          logs: [log, ...acc.logs].slice(0, 120),
        };
      }),
    }));
    showToast('账户余额已校准对齐');
  };

  const handleAddBalanceAccount = (input: Omit<BalanceAccount, 'id' | 'logs'>) => {
    const created: BalanceAccount = {
      ...input,
      id: `bal_${Date.now().toString(36)}`,
      logs:
        input.balance > 0
          ? [
              {
                id: `blog_init_${Date.now().toString(36)}`,
                type: 'recharge',
                amount: input.balance,
                balanceAfter: input.balance,
                date: formatDateYMD(new Date()),
                note: '初始余额建账',
                createdAt: Date.now(),
              },
            ]
          : [],
    };
    setData((prev) => ({
      ...prev,
      balanceAccounts: [...prev.balanceAccounts, created],
    }));
    showToast(`已创建余额池「${created.name}」`);
  };

  const handleDeleteBalanceAccount = (accountId: string) => {
    setData((prev) => ({
      ...prev,
      balanceAccounts: prev.balanceAccounts.filter((b) => b.id !== accountId),
    }));
    showToast('已删除该余额账户');
  };

  /** Sync DeepSeek Open Platform Real-Time Balance & Auto-Accumulate Monthly Usage Expense */
  const handleSaveDeepSeekKeyAndSync = async (apiKey: string) => {
    setSyncingDeepSeek(true);
    const res = await fetchDeepSeekOpenPlatformBalance(apiKey);
    setSyncingDeepSeek(false);

    if (!res.ok || !res.data) {
      showToast(res.error || '同步 DeepSeek 余额失败');
      return;
    }

    const info = res.data;
    const nowTime = new Date().toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' });
    const ym = formatMonthYM(new Date());
    const periodKey = `deepseek_usage_${ym}`;

    let toastSummary = `DeepSeek 已同步：可用余额 ${info.currency === 'USD' ? '$' : '¥'}${info.totalBalance}`;

    setData((prev) => {
      const dsAcc = prev.balanceAccounts.find(
        (b) => b.provider === 'deepseek_api' || b.id === 'bal_deepseek'
      );
      const prevSynced = dsAcc?.lastSyncedBalance;
      let consumedDeltaCNY = 0;

      if (prevSynced !== undefined && info.totalBalance < prevSynced) {
        const deltaNative = Number((prevSynced - info.totalBalance).toFixed(2));
        consumedDeltaCNY = convertToCNY(deltaNative, info.currency, prev.exchangeRates.ratesToCNY);
        toastSummary = `DeepSeek 消耗 ${info.currency === 'USD' ? '$' : '¥'}${deltaNative}（已计入本月用量），余 ${info.currency === 'USD' ? '$' : '¥'}${info.totalBalance}`;
      } else if (prevSynced !== undefined && info.totalBalance > prevSynced) {
        const rechargedNative = Number((info.totalBalance - prevSynced).toFixed(2));
        toastSummary = `检测到 DeepSeek 充值 +${info.currency === 'USD' ? '$' : '¥'}${rechargedNative}，余 ${info.currency === 'USD' ? '$' : '¥'}${info.totalBalance}`;
      }

      const nextAccounts = dsAcc
        ? prev.balanceAccounts.map((acc) => {
            if (acc.id !== dsAcc.id) return acc;
            const nextLogs = [...acc.logs];
            if (prevSynced !== undefined && info.totalBalance !== prevSynced) {
              const diff = Number((info.totalBalance - prevSynced).toFixed(2));
              nextLogs.unshift({
                id: `blog_ds_${Date.now().toString(36)}`,
                type: diff > 0 ? 'recharge' : 'api_sync',
                amount: diff,
                balanceAfter: info.totalBalance,
                date: formatDateYMD(new Date()),
                note: diff > 0 ? '检测到开放平台充值入账' : 'API 调用消耗自动同步',
                createdAt: Date.now(),
              });
            }
            return {
              ...acc,
              apiKey: apiKey.trim(),
              currency: info.currency,
              balance: info.totalBalance,
              grantedBalance: info.grantedBalance,
              toppedUpBalance: info.toppedUpBalance,
              lastSyncedBalance: info.totalBalance,
              lastSyncTime: `今日 ${nowTime}`,
              logs: nextLogs.slice(0, 120),
            };
          })
        : [
            ...prev.balanceAccounts,
            {
              id: 'bal_deepseek',
              name: 'DeepSeek API 余额',
              icon: 'Bot',
              color: '#4F7CAC',
              currency: info.currency,
              balance: info.totalBalance,
              pinnedTopLevel: false,
              provider: 'deepseek_api' as const,
              apiKey: apiKey.trim(),
              grantedBalance: info.grantedBalance,
              toppedUpBalance: info.toppedUpBalance,
              lastSyncedBalance: info.totalBalance,
              lastSyncTime: `今日 ${nowTime}`,
              logs: [
                {
                  id: `blog_ds_init_${Date.now().toString(36)}`,
                  type: 'recharge' as const,
                  amount: info.totalBalance,
                  balanceAfter: info.totalBalance,
                  date: formatDateYMD(new Date()),
                  note: '首次接入 DeepSeek 开放平台余额',
                  createdAt: Date.now(),
                },
              ],
            },
          ];

      let nextTransactions = prev.transactions;
      if (consumedDeltaCNY > 0) {
        const existingTx = prev.transactions.find((t) => t.billingPeriodKey === periodKey);
        if (existingTx) {
          const nextAmt = Number((existingTx.amount + consumedDeltaCNY).toFixed(2));
          nextTransactions = prev.transactions.map((t) =>
            t.id === existingTx.id
              ? {
                  ...t,
                  amount: nextAmt,
                  date: formatDateYMD(new Date()),
                  note: `DeepSeek API 本月累计消耗 (余 ${info.totalBalance})`,
                }
              : t
          );
        } else {
          const dsTx: Transaction = {
            id: `tx_ds_${periodKey}_${Date.now().toString(36)}`,
            type: 'expense',
            amount: consumedDeltaCNY,
            categoryId: 'exp_subscription',
            date: formatDateYMD(new Date()),
            note: `DeepSeek API 本月累计消耗 (余 ${info.totalBalance})`,
            paymentMethodId: 'pm_bal_deepseek',
            billingPeriodKey: periodKey,
            createdAt: Date.now(),
          };
          nextTransactions = [dsTx, ...prev.transactions];
        }
      }

      return {
        ...prev,
        balanceAccounts: nextAccounts,
        transactions: nextTransactions,
      };
    });

    showToast(toastSummary);
  };

  /** Sync Campus Network Balance when scraped from SCU embedded WebView */
  const handleScrapedCampusBalance = (balanceCNY: number) => {
    setData((prev) => ({
      ...prev,
      balanceAccounts: prev.balanceAccounts.map((acc) =>
        acc.id === 'bal_scu_net'
          ? {
              ...acc,
              balance: Number(balanceCNY.toFixed(2)),
              logs: [
                {
                  id: `blog_scu_${Date.now().toString(36)}`,
                  type: 'api_sync' as const,
                  amount: Number((balanceCNY - acc.balance).toFixed(2)),
                  balanceAfter: Number(balanceCNY.toFixed(2)),
                  date: formatDateYMD(new Date()),
                  note: '从川大校园网自服务自动抓取余额',
                  createdAt: Date.now(),
                },
                ...acc.logs,
              ].slice(0, 120),
            }
          : acc
      ),
    }));
  };

  const handleSaveSubscription = (
    subInput: Omit<SubscriptionItem, 'id' | 'createdAt'>,
    existingId?: string
  ) => {
    setData((prev) => {
      let nextSubs: SubscriptionItem[];
      if (existingId) {
        nextSubs = prev.subscriptions.map((s) =>
          s.id === existingId ? { ...s, ...subInput } : s
        );
      } else {
        const created: SubscriptionItem = {
          ...subInput,
          id: `sub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          createdAt: Date.now(),
        };
        nextSubs = [created, ...prev.subscriptions];
      }
      return applyAutoSubscriptionBilling({ ...prev, subscriptions: nextSubs });
    });
    showToast(existingId ? '项目已更新' : '已添加周期项目');
  };

  const handleDeleteSubscription = (id: string) => {
    setData((prev) => ({
      ...prev,
      subscriptions: prev.subscriptions.filter((s) => s.id !== id),
    }));
    showToast('已删除该项目（历史账单已保留）');
  };

  const handleChangeSubStatus = (id: string, status: SubscriptionStatus) => {
    setData((prev) => {
      const nextSubs = prev.subscriptions.map((s) => (s.id === id ? { ...s, status } : s));
      return applyAutoSubscriptionBilling({ ...prev, subscriptions: nextSubs });
    });
    const label = status === 'active' ? '生效中' : status === 'paused' ? '已暂停' : '已取消';
    showToast(`状态已切换为：${label}`);
  };

  const handleSettleVariableBill = (
    sub: SubscriptionItem,
    actualAmountCNY: number,
    noteDetail: string
  ) => {
    const ym = formatMonthYM(new Date());
    const periodKey = `${sub.id}_${ym}`;
    setData((prev) => {
      let workingAccounts = prev.balanceAccounts;
      const oldSettled = prev.transactions.find((t) => t.billingPeriodKey === periodKey);
      if (oldSettled) {
        workingAccounts = revertBalanceForTx(workingAccounts, oldSettled);
      }
      const filteredTxs = prev.transactions.filter((t) => t.billingPeriodKey !== periodKey);
      const nextKeys = Array.from(new Set([...prev.processedBillingKeys, periodKey]));

      if (actualAmountCNY <= 0) {
        return {
          ...prev,
          balanceAccounts: workingAccounts,
          transactions: filteredTxs,
          processedBillingKeys: nextKeys,
        };
      }
      const settledRaw: Transaction = {
        id: `tx_var_${periodKey}_${Date.now().toString(36)}`,
        type: 'expense',
        amount: actualAmountCNY,
        categoryId: sub.categoryId || 'exp_subscription',
        date: formatDateYMD(new Date()),
        note: `${sub.name}（${noteDetail}）`,
        paymentMethodId: sub.paymentMethodId,
        subscriptionId: sub.id,
        billingPeriodKey: periodKey,
        createdAt: Date.now(),
      };
      const deducted = deductBalanceForTx(
        workingAccounts,
        settledRaw,
        prev.paymentMethods,
        prev.exchangeRates.ratesToCNY
      );
      return {
        ...prev,
        balanceAccounts: deducted.accounts,
        transactions: [deducted.tx, ...filteredTxs],
        processedBillingKeys: nextKeys,
      };
    });
    showToast(
      actualAmountCNY <= 0
        ? `已标记「${sub.name}」本月未超额 (0元免扣)`
        : `已将「${sub.name}」本月实付 ¥${actualAmountCNY} 记入账单`
    );
  };

  const handleChangeBudgetPhase = (budgetPhase: BudgetPhaseMode) => {
    setData((prev) => ({ ...prev, budgetPhase }));
    showToast(
      budgetPhase === 'pocket'
        ? '已切换至「零钱模式」'
        : '已切换至「预算模式」'
    );
  };

  const handleUpdatePocketMoney = (pocketMoney: PocketMoneyConfig) => {
    setData((prev) => ({ ...prev, pocketMoney }));
    showToast('零钱余额与最低保有限额已更新');
  };

  const handleReorderBalanceAccounts = (orderedIds: string[]) => {
    setData((prev) => {
      const map = new Map(prev.balanceAccounts.map((a) => [a.id, a]));
      const next = orderedIds
        .map((id) => map.get(id))
        .filter(Boolean) as BalanceAccount[];
      for (const a of prev.balanceAccounts) {
        if (!orderedIds.includes(a.id)) next.push(a);
      }
      return { ...prev, balanceAccounts: next };
    });
  };

  const handleReorderSubscriptions = (orderedIds: string[]) => {
    setData((prev) => {
      const map = new Map(prev.subscriptions.map((s) => [s.id, s]));
      const next = orderedIds
        .map((id) => map.get(id))
        .filter(Boolean) as SubscriptionItem[];
      for (const s of prev.subscriptions) {
        if (!orderedIds.includes(s.id)) next.push(s);
      }
      return { ...prev, subscriptions: next };
    });
  };

  const handleQuickAddCategory = (cat: Category) => {
    setData((prev) => ({ ...prev, categories: [...prev.categories, cat] }));
    showToast(`已添加分类「${cat.name}」`);
  };

  const handleQuickAddPaymentMethod = (pm: PaymentMethod) => {
    setData((prev) => ({ ...prev, paymentMethods: [...prev.paymentMethods, pm] }));
    showToast(`已添加支付方式「${pm.name}」`);
  };

  const handleUpdateRates = (exchangeRates: ExchangeRateConfig) => {
    setData((prev) => ({ ...prev, exchangeRates }));
  };

  const handleChangeMonthlyCalcMode = (monthlyCalcMode: MonthlyCalcMode) => {
    setData((prev) => ({ ...prev, monthlyCalcMode }));
  };

  const handleChangeTheme = (theme: ThemeMode) => {
    setData((prev) => ({ ...prev, theme }));
  };

  const handleUpdateBudgets = (budgets: BudgetConfig) => {
    setData((prev) => ({ ...prev, budgets }));
  };

  const handleUpdateCategories = (categories: Category[]) => {
    setData((prev) => ({ ...prev, categories }));
  };

  const handleUpdatePaymentMethods = (paymentMethods: PaymentMethod[]) => {
    setData((prev) => ({ ...prev, paymentMethods }));
  };

  const handleUpdateSavings = (savings: SavingsConfig) => {
    setData((prev) => ({ ...prev, savings }));
  };

  const handleApplyRecommendedBudgets = (savings: SavingsConfig, budgets: BudgetConfig) => {
    setData((prev) => ({ ...prev, savings, budgets }));
  };

  const handleLoadDemo = () => {
    setData(buildSampleDemoData(new Date()));
    setWeekAnchor(new Date());
    showToast('已载入示例账单、校园卡余额与云服务器订阅');
  };

  const handleResetFactory = () => {
    const fresh = createInitialAppData();
    setData(fresh);
    setWeekAnchor(new Date());
    setActiveTab('weekly');
    setIsSettingsOpen(false);
    syncSavingsReminderToNative(fresh.savings.reminder, fresh.savings.monthlyGoal);
    showToast('已恢复为最新初始设置');
  };

  const handleClearAll = () => {
    setData((prev) => ({
      ...prev,
      transactions: [],
      subscriptions: [],
      balanceAccounts: prev.balanceAccounts.map((b) => ({ ...b, balance: 0, logs: [] })),
      savings: { ...prev.savings, records: [] },
      processedBillingKeys: [],
    }));
    showToast('已清空全部记录，现在可以开始正式记账啦');
  };

  const anchorWeek = getWeekRange(weekAnchor);
  const anchorWeekLabel = `${anchorWeek.startStr.slice(5).replace('-', '/')}-${anchorWeek.endStr.slice(5).replace('-', '/')}`;
  const anchorWeekBudget = getEffectiveWeekBudget(data, anchorWeek.startStr, anchorWeek.endStr);

  const curWeek = getWeekRange(new Date());
  const curWeekBudget = getEffectiveWeekBudget(data, curWeek.startStr, curWeek.endStr);
  const curWeekDailySpent = data.transactions
    .filter(
      (t) =>
        t.type === 'expense' &&
        t.date >= curWeek.startStr &&
        t.date <= curWeek.endStr &&
        !t.subscriptionId &&
        t.categoryId !== 'exp_subscription'
    )
    .reduce((s, t) => s + t.amount, 0);
  const weeklyUnspentBuffer =
    curWeekBudget.weeklyTotal > curWeekDailySpent
      ? Number((curWeekBudget.weeklyTotal - curWeekDailySpent).toFixed(2))
      : 0;

  return (
    <div className="h-dvh max-w-md mx-auto bg-[var(--bg-page)] text-[var(--text-primary)] relative flex flex-col overflow-hidden">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[80] px-4 py-2 rounded-full bg-[#1E2433] dark:bg-white text-white dark:text-[#1E2433] text-xs font-semibold shadow-lg max-w-[90vw] truncate">
          {toast}
        </div>
      )}

      {/* Main Views (Fixed App Shell: Header & Bottom Bar never scroll) */}
      <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {activeTab === 'weekly' && (
        <WeeklyTab
          data={data}
          weekAnchor={weekAnchor}
          hasUpdateBadge={Boolean(latestRelease?.hasUpdate)}
          onChangeWeek={(delta) =>
            setWeekAnchor((prev) => {
              const d = new Date(prev);
              d.setDate(d.getDate() + delta * 7);
              return d;
            })
          }
          onResetToday={() => setWeekAnchor(new Date())}
          onEditTx={(tx) => {
            setEditingTx(tx);
            setIsTxModalOpen(true);
          }}
          onOpenAdd={() => {
            setEditingTx(null);
            setIsTxModalOpen(true);
          }}
          onOpenSearch={() => setIsSearchOpen(true)}
          onOpenBudgetModal={() => setIsBudgetModalOpen(true)}
          onOpenDailyAllowance={() => setIsDailyAllowanceOpen(true)}
          onOpenSavingsVault={() => setIsSavingsOpen(true)}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onChangeBudgetPhase={handleChangeBudgetPhase}
          onUpdatePocketMoney={handleUpdatePocketMoney}
          onRequestConfirm={setConfirmState}
          onLoadDemoData={handleLoadDemo}
        />
      )}

      {activeTab === 'subscriptions' && (
        <SubscriptionsTab
          data={data}
          onSaveSubscription={handleSaveSubscription}
          onDeleteSubscription={handleDeleteSubscription}
          onReorderSubscriptions={handleReorderSubscriptions}
          onChangeStatus={handleChangeSubStatus}
          onSettleVariableBill={handleSettleVariableBill}
          onScrapedCampusBalance={handleScrapedCampusBalance}
          onSaveDeepSeekKeyAndSync={handleSaveDeepSeekKeyAndSync}
          syncingDeepSeek={syncingDeepSeek}
          onUpdateExchangeRates={handleUpdateRates}
          onRequestConfirm={setConfirmState}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onShowToast={showToast}
        />
      )}

      {activeTab === 'balances' && (
        <BalancesTab
          data={data}
          onRechargeBalance={handleRechargeBalance}
          onCalibrateBalance={handleCalibrateBalance}
          onUpdateBalanceAccount={handleUpdateBalanceAccount}
          onAddBalanceAccount={handleAddBalanceAccount}
          onDeleteBalanceAccount={handleDeleteBalanceAccount}
          onReorderBalanceAccounts={handleReorderBalanceAccounts}
          onSaveDeepSeekKeyAndSync={handleSaveDeepSeekKeyAndSync}
          onRequestConfirm={setConfirmState}
          onOpenSettings={() => setIsSettingsOpen(true)}
          syncingDeepSeek={syncingDeepSeek}
        />
      )}

      {activeTab === 'analytics' && (
        <AnalyticsTab
          data={data}
          onChangeMonthlyCalcMode={handleChangeMonthlyCalcMode}
          onEditTx={(tx) => {
            setEditingTx(tx);
            setIsTxModalOpen(true);
          }}
          onOpenBudgetSettings={() => setIsBudgetModalOpen(true)}
        />
      )}
      </main>

      {/* Bottom Tab Bar: Fixed inside App Shell (shrink-0, never scrolls) */}
      <nav className="shrink-0 z-40 bg-[var(--bg-card)]/95 backdrop-blur-md border-t border-[var(--border-soft)]">
        <div className="max-w-md mx-auto grid grid-cols-5 items-center h-16 px-2">
          <button
            onClick={() => setActiveTab('weekly')}
            className={`flex flex-col items-center justify-center gap-0.5 py-1 ${
              activeTab === 'weekly'
                ? 'text-[var(--accent)] font-bold'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <CalendarDays className="w-5 h-5" />
            <span className="text-[10px]">每周花销</span>
          </button>

          <button
            onClick={() => setActiveTab('subscriptions')}
            className={`flex flex-col items-center justify-center gap-0.5 py-1 ${
              activeTab === 'subscriptions'
                ? 'text-[var(--accent)] font-bold'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <Repeat className="w-5 h-5" />
            <span className="text-[10px]">自动扣费</span>
          </button>

          {/* Center + Button cleanly aligned INSIDE bottom navigation bar (zero border collision!) */}
          <div className="flex items-center justify-center">
            <button
              onClick={() => {
                triggerKeyHaptic();
                setEditingTx(null);
                setIsTxModalOpen(true);
              }}
              aria-label="记一笔"
              className="w-11 h-11 rounded-2xl bg-[var(--accent)] text-white shadow-md shadow-[var(--accent)]/30 flex items-center justify-center active:scale-92 transition-transform"
            >
              <Plus className="w-6 h-6 stroke-[2.5]" />
            </button>
          </div>

          <button
            onClick={() => setActiveTab('balances')}
            className={`flex flex-col items-center justify-center gap-0.5 py-1 ${
              activeTab === 'balances'
                ? 'text-[var(--accent)] font-bold'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <Wallet className="w-5 h-5" />
            <span className="text-[10px]">余额管理</span>
          </button>

          <button
            onClick={() => setActiveTab('analytics')}
            className={`flex flex-col items-center justify-center gap-0.5 py-1 ${
              activeTab === 'analytics'
                ? 'text-[var(--accent)] font-bold'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <PieChart className="w-5 h-5" />
            <span className="text-[10px]">周月统计</span>
          </button>
        </div>
      </nav>

      {/* Global Modals & Secondary Views */}
      <TransactionModal
        isOpen={isTxModalOpen}
        onClose={() => setIsTxModalOpen(false)}
        categories={data.categories}
        paymentMethods={data.paymentMethods}
        balanceAccounts={data.balanceAccounts}
        lastPaymentMethodId={data.lastPaymentMethodId}
        budgetPhase={data.budgetPhase}
        editingTx={editingTx}
        onSave={handleSaveTransaction}
        onDelete={handleDeleteTransaction}
        onQuickAddCategory={handleQuickAddCategory}
        onQuickAddPaymentMethod={handleQuickAddPaymentMethod}
        onRequestConfirm={setConfirmState}
      />

      <BudgetModal
        isOpen={isBudgetModalOpen}
        onClose={() => setIsBudgetModalOpen(false)}
        budgets={data.budgets}
        categories={data.categories}
        weekStartStr={anchorWeek.startStr}
        weekLabel={anchorWeekLabel}
        effectiveWeekTotal={anchorWeekBudget.weeklyTotal}
        effectiveCategoryWeekly={anchorWeekBudget.categoryWeekly}
        onSaveBudgets={handleUpdateBudgets}
        onRequestConfirm={setConfirmState}
        onShowToast={showToast}
      />

      <DailyAllowanceModal
        isOpen={isDailyAllowanceOpen}
        onClose={() => setIsDailyAllowanceOpen(false)}
        data={data}
        weekAnchor={weekAnchor}
        onOpenBudgetEditor={() => setIsBudgetModalOpen(true)}
      />

      <SavingsVaultModal
        isOpen={isSavingsOpen}
        onClose={() => setIsSavingsOpen(false)}
        data={data}
        weeklyUnspentBuffer={weeklyUnspentBuffer}
        onUpdateSavings={handleUpdateSavings}
        onApplyRecommendedBudgets={handleApplyRecommendedBudgets}
        onRequestConfirm={setConfirmState}
        onShowToast={showToast}
      />

      <SearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        data={data}
        onEditTx={(tx) => {
          setEditingTx(tx);
          setIsTxModalOpen(true);
        }}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        data={data}
        onOpenBudgetModal={() => setIsBudgetModalOpen(true)}
        onChangeTheme={handleChangeTheme}
        onUpdateCategories={handleUpdateCategories}
        onUpdatePaymentMethods={handleUpdatePaymentMethods}
        onImportBackup={(restored) => setData(applyAutoSubscriptionBilling(restored))}
        onResetFactory={handleResetFactory}
        onClearAllRecords={handleClearAll}
        onRequestConfirm={setConfirmState}
        onShowToast={showToast}
        latestRelease={latestRelease}
        checkingUpdate={checkingUpdate}
        onManualCheckUpdate={handleManualCheckUpdate}
      />

      <UpdateModal
        release={isUpdateModalOpen ? latestRelease : null}
        onClose={() => setIsUpdateModalOpen(false)}
      />

      <ConfirmDialog state={confirmState} onClose={() => setConfirmState(null)} />
    </div>
  );
};
