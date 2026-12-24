import React, { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { CalendarDays, Repeat, PieChart, Settings, Plus } from 'lucide-react';
import {
  AppData,
  BudgetConfig,
  Category,
  ExchangeRateConfig,
  MonthlyCalcMode,
  PaymentMethod,
  SavingsConfig,
  SubscriptionItem,
  SubscriptionStatus,
  ThemeMode,
  Transaction,
} from './types';
import {
  applyAutoSubscriptionBilling,
  buildSampleDemoData,
  formatDateYMD,
  formatMonthYM,
  getWeekRange,
  loadAppData,
  saveAppData,
  syncSavingsReminderToNative,
} from './utils/dateAndMoney';
import { WeeklyTab } from './components/WeeklyTab';
import { SubscriptionsTab } from './components/SubscriptionsTab';
import { AnalyticsTab } from './components/AnalyticsTab';
import { SettingsTab } from './components/SettingsTab';
import { TransactionModal } from './components/TransactionModal';
import { SearchModal } from './components/SearchModal';
import { UpdateModal } from './components/UpdateModal';
import { SavingsVaultModal } from './components/SavingsVaultModal';
import { checkAppUpdate, ReleaseCheckResult } from './utils/updater';
import { popTopBackHandler } from './utils/backStack';

declare global {
  interface Window {
    __handleAndroidBack?: () => 'handled' | 'exit';
  }
}

type ActiveTab = 'weekly' | 'subscriptions' | 'analytics' | 'settings';

export const App: React.FC = () => {
  const [data, setData] = useState<AppData>(() => loadAppData());
  const [activeTab, setActiveTab] = useState<ActiveTab>('weekly');
  const [weekAnchor, setWeekAnchor] = useState<Date>(() => new Date());

  const [isTxModalOpen, setIsTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isSavingsOpen, setIsSavingsOpen] = useState(false);
  const [openBudgetInSettings, setOpenBudgetInSettings] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [latestRelease, setLatestRelease] = useState<ReleaseCheckResult | null>(null);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const lastRootBackTimeRef = useRef<number>(0);
  const activeTabRef = useRef<ActiveTab>(activeTab);
  activeTabRef.current = activeTab;

  // Global Android Back Button / Edge-Swipe Back Router
  useEffect(() => {
    window.__handleAndroidBack = () => {
      // 1. Close topmost open modal / bottom sheet / sub-screen ONLY
      if (popTopBackHandler()) {
        return 'handled';
      }
      // 2. If on any secondary tab, go back to main Weekly Home tab
      if (activeTabRef.current !== 'weekly') {
        setActiveTab('weekly');
        return 'handled';
      }
      // 3. On root Weekly Home tab: require double-back within 2s to exit to phone home screen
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

  // Persist data on change
  useEffect(() => {
    saveAppData(data);
  }, [data]);

  // Apply Dark/Light theme & sync Android Native StatusBar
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

  // Support URL query parameter `?demo=1&tab=...` for instant UI verification / screenshots
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('demo') === '1' && data.transactions.length === 0) {
      setData(buildSampleDemoData(new Date()));
    }
    const tabParam = params.get('tab') as ActiveTab | null;
    if (tabParam && ['weekly', 'subscriptions', 'analytics', 'settings'].includes(tabParam)) {
      setActiveTab(tabParam);
    }
    if (params.get('theme') === 'dark') {
      setData((prev) => ({ ...prev, theme: 'dark' }));
    }
    // Sync scheduled savings reminder on app boot
    syncSavingsReminderToNative(data.savings.reminder, data.savings.monthlyGoal);
    // Silent background check for new GitHub Release on launch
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

  const handleSaveTransaction = (
    txInput: Omit<Transaction, 'id' | 'createdAt'>,
    existingId?: string
  ) => {
    setData((prev) => {
      if (existingId) {
        return {
          ...prev,
          transactions: prev.transactions.map((t) =>
            t.id === existingId ? { ...t, ...txInput } : t
          ),
        };
      }
      const created: Transaction = {
        ...txInput,
        id: `tx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        createdAt: Date.now(),
      };
      return {
        ...prev,
        transactions: [created, ...prev.transactions],
      };
    });
    showToast(existingId ? '已更新账单记录' : '已记下一笔');
  };

  const handleDeleteTransaction = (id: string) => {
    setData((prev) => ({
      ...prev,
      transactions: prev.transactions.filter((t) => t.id !== id),
    }));
    showToast('已删除该笔记录');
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
    showToast(existingId ? '订阅项已更新' : '已添加订阅，到期将自动入账');
  };

  const handleDeleteSubscription = (id: string) => {
    setData((prev) => ({
      ...prev,
      subscriptions: prev.subscriptions.filter((s) => s.id !== id),
    }));
    showToast('已删除该订阅项（历史账单已保留）');
  };

  const handleChangeSubStatus = (id: string, status: SubscriptionStatus) => {
    setData((prev) => {
      const nextSubs = prev.subscriptions.map((s) => (s.id === id ? { ...s, status } : s));
      return applyAutoSubscriptionBilling({ ...prev, subscriptions: nextSubs });
    });
    const label = status === 'active' ? '生效中' : status === 'paused' ? '已暂停' : '已取消';
    showToast(`订阅状态已切换为：${label}`);
  };

  const handleSettleVariableBill = (
    sub: SubscriptionItem,
    actualAmountCNY: number,
    noteDetail: string
  ) => {
    const ym = formatMonthYM(new Date());
    const periodKey = `${sub.id}_${ym}`;
    setData((prev) => {
      const filteredTxs = prev.transactions.filter((t) => t.billingPeriodKey !== periodKey);
      const nextKeys = Array.from(new Set([...prev.processedBillingKeys, periodKey]));
      if (actualAmountCNY <= 0) {
        return {
          ...prev,
          transactions: filteredTxs,
          processedBillingKeys: nextKeys,
        };
      }
      const settledTx: Transaction = {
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
      return {
        ...prev,
        transactions: [settledTx, ...filteredTxs],
        processedBillingKeys: nextKeys,
      };
    });
    showToast(
      actualAmountCNY <= 0
        ? `已标记「${sub.name}」本月未超额 (0元免扣)`
        : `已将「${sub.name}」本月实付 ¥${actualAmountCNY} 记入账单`
    );
  };

  const handleUpdateSavings = (savings: SavingsConfig) => {
    setData((prev) => ({ ...prev, savings }));
  };

  const handleApplyRecommendedBudgets = (savings: SavingsConfig, budgets: BudgetConfig) => {
    setData((prev) => ({ ...prev, savings, budgets }));
  };

  // Compute current week's remaining unspent daily budget buffer for quick deposit suggestion
  const curWeek = getWeekRange(new Date());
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
    data.budgets.weeklyTotal > curWeekDailySpent
      ? Number((data.budgets.weeklyTotal - curWeekDailySpent).toFixed(2))
      : 0;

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

  const handleOpenBudgetSettings = () => {
    setOpenBudgetInSettings(true);
    setActiveTab('settings');
  };

  const handleLoadDemo = () => {
    setData(buildSampleDemoData(new Date()));
    setWeekAnchor(new Date());
    showToast('已载入示例账单与 Gemini Pro 等订阅数据');
  };

  const handleClearAll = () => {
    setData((prev) => ({
      ...prev,
      transactions: [],
      subscriptions: [],
      processedBillingKeys: [],
    }));
    showToast('已清空全部记录，现在可以开始正式记账啦');
  };

  return (
    <div className="min-h-screen max-w-md mx-auto bg-[var(--bg-page)] text-[var(--text-primary)] relative">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] px-4 py-2 rounded-full bg-[#1E2433] dark:bg-white text-white dark:text-[#1E2433] text-xs font-semibold shadow-lg whitespace-nowrap">
          {toast}
        </div>
      )}

      {/* Main Views */}
      {activeTab === 'weekly' && (
        <WeeklyTab
          data={data}
          weekAnchor={weekAnchor}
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
          onOpenBudgetSettings={handleOpenBudgetSettings}
          onOpenSavingsVault={() => setIsSavingsOpen(true)}
          onLoadDemoData={handleLoadDemo}
        />
      )}

      {activeTab === 'subscriptions' && (
        <SubscriptionsTab
          data={data}
          onSaveSubscription={handleSaveSubscription}
          onDeleteSubscription={handleDeleteSubscription}
          onChangeStatus={handleChangeSubStatus}
          onSettleVariableBill={handleSettleVariableBill}
          onUpdateExchangeRates={handleUpdateRates}
          onShowToast={showToast}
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
          onOpenBudgetSettings={handleOpenBudgetSettings}
        />
      )}

      {activeTab === 'settings' && (
        <SettingsTab
          data={data}
          openBudgetInitially={openBudgetInSettings}
          onConsumeBudgetInitial={() => setOpenBudgetInSettings(false)}
          onChangeTheme={handleChangeTheme}
          onUpdateBudgets={handleUpdateBudgets}
          onUpdateCategories={handleUpdateCategories}
          onUpdatePaymentMethods={handleUpdatePaymentMethods}
          onImportBackup={(restored) => setData(applyAutoSubscriptionBilling(restored))}
          onLoadDemoData={handleLoadDemo}
          onClearAllRecords={handleClearAll}
          onShowToast={showToast}
          latestRelease={latestRelease}
          checkingUpdate={checkingUpdate}
          onManualCheckUpdate={handleManualCheckUpdate}
        />
      )}

      {/* Bottom Tab Bar with Central Quick-Add Button */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 bg-[var(--bg-card)]/95 backdrop-blur-md border-t border-[var(--border-soft)]">
        <div className="max-w-md mx-auto grid grid-cols-5 items-center h-16 px-2">
          <button
            onClick={() => setActiveTab('weekly')}
            className={`flex flex-col items-center justify-center gap-0.5 py-1 ${
              activeTab === 'weekly' ? 'text-[var(--accent)] font-bold' : 'text-[var(--text-secondary)]'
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
            <span className="text-[10px]">每月订阅</span>
          </button>

          {/* Center Floating + Button */}
          <div className="flex items-center justify-center">
            <button
              onClick={() => {
                setEditingTx(null);
                setIsTxModalOpen(true);
              }}
              aria-label="记一笔"
              className="w-12 h-12 -mt-4 rounded-2xl bg-[var(--accent)] text-white shadow-lg shadow-[var(--accent)]/35 flex items-center justify-center active:scale-92 transition-transform"
            >
              <Plus className="w-6 h-6 stroke-[2.5]" />
            </button>
          </div>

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

          <button
            onClick={() => setActiveTab('settings')}
            className={`relative flex flex-col items-center justify-center gap-0.5 py-1 ${
              activeTab === 'settings'
                ? 'text-[var(--accent)] font-bold'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <div className="relative">
              <Settings className="w-5 h-5" />
              {latestRelease?.hasUpdate && (
                <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-rose-500" />
              )}
            </div>
            <span className="text-[10px]">设置备份</span>
          </button>
        </div>
      </nav>

      {/* Modals */}
      <TransactionModal
        isOpen={isTxModalOpen}
        onClose={() => setIsTxModalOpen(false)}
        categories={data.categories}
        paymentMethods={data.paymentMethods}
        editingTx={editingTx}
        onSave={handleSaveTransaction}
        onDelete={handleDeleteTransaction}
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

      <UpdateModal
        release={isUpdateModalOpen ? latestRelease : null}
        onClose={() => setIsUpdateModalOpen(false)}
      />

      <SavingsVaultModal
        isOpen={isSavingsOpen}
        onClose={() => setIsSavingsOpen(false)}
        data={data}
        weeklyUnspentBuffer={weeklyUnspentBuffer}
        onUpdateSavings={handleUpdateSavings}
        onApplyRecommendedBudgets={handleApplyRecommendedBudgets}
        onShowToast={showToast}
      />
    </div>
  );
};
