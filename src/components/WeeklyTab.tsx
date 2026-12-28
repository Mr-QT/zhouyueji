import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Search,
  SlidersHorizontal,
  Sparkles,
  Repeat,
  AlertCircle,
  Plus,
  PiggyBank,
  Bell,
  CalendarClock,
  Settings,
  CalendarRange,
  X,
  Coins,
} from 'lucide-react';
import { AppData, BudgetPhaseMode, Category, PocketMoneyConfig, Transaction } from '../types';
import {
  formatDateYMD,
  formatMoney,
  formatMonthYM,
  getEffectiveWeekBudget,
  getRemainingDaysInWeek,
  getUnifiedChannels,
  getWeekRange,
} from '../utils/dateAndMoney';
import { useBackClose } from '../utils/backStack';
import { DynamicIcon } from './DynamicIcon';
import { ConfirmState } from './ConfirmDialog';
import { SmartScroll } from './SmartScroll';

interface Props {
  data: AppData;
  weekAnchor: Date;
  hasUpdateBadge?: boolean;
  onChangeWeek: (deltaWeeks: number) => void;
  onResetToday: () => void;
  onEditTx: (tx: Transaction) => void;
  onOpenAdd: () => void;
  onOpenSearch: () => void;
  onOpenBudgetModal: () => void;
  onOpenDailyAllowance: () => void;
  onOpenSavingsVault: () => void;
  onOpenSettings: () => void;
  onChangeBudgetPhase: (phase: BudgetPhaseMode) => void;
  onUpdatePocketMoney: (cfg: PocketMoneyConfig) => void;
  onRequestConfirm: (cfg: ConfirmState) => void;
  onLoadDemoData: () => void;
}

export const WeeklyTab: React.FC<Props> = ({
  data,
  weekAnchor,
  hasUpdateBadge,
  onChangeWeek,
  onResetToday,
  onEditTx,
  onOpenAdd,
  onOpenSearch,
  onOpenBudgetModal,
  onOpenDailyAllowance,
  onOpenSavingsVault,
  onOpenSettings,
  onChangeBudgetPhase,
  onUpdatePocketMoney,
  onRequestConfirm,
  onLoadDemoData,
}) => {
  const week = useMemo(() => getWeekRange(weekAnchor), [weekAnchor]);
  const todayStr = formatDateYMD(new Date());
  const isCurrentWeek = todayStr >= week.startStr && todayStr <= week.endStr;

  // Ephemeral custom date range (auto-resets to natural week when tab unmounts or user taps 恢复自然周!)
  const [customRange, setCustomRange] = useState<{ start: string; end: string } | null>(null);
  const [isRangePickerOpen, setIsRangePickerOpen] = useState(false);
  const [draftStart, setDraftStart] = useState(week.startStr);
  const [draftEnd, setDraftEnd] = useState(todayStr);

  useBackClose(isRangePickerOpen, () => setIsRangePickerOpen(false));

  const activeStartStr = customRange ? customRange.start : week.startStr;
  const activeEndStr = customRange ? customRange.end : week.endStr;

  const catMap = useMemo(() => {
    const m = new Map<string, Category>();
    data.categories.forEach((c) => m.set(c.id, c));
    return m;
  }, [data.categories]);

  const channelMap = useMemo(
    () => getUnifiedChannels(data.paymentMethods, data.balanceAccounts).allMap,
    [data.paymentMethods, data.balanceAccounts]
  );

  const periodTxs = useMemo(() => {
    return data.transactions
      .filter((t) => t.date >= activeStartStr && t.date <= activeEndStr)
      .sort((a, b) => (b.date === a.date ? b.createdAt - a.createdAt : b.date.localeCompare(a.date)));
  }, [data.transactions, activeStartStr, activeEndStr]);

  const { totalExpense, dailyOnlyExpense, totalIncome } = useMemo(() => {
    let exp = 0;
    let dailyExp = 0;
    let inc = 0;
    for (const t of periodTxs) {
      if (t.type === 'expense') {
        exp += t.amount;
        if (!t.subscriptionId && t.categoryId !== 'exp_subscription') {
          dailyExp += t.amount;
        }
      } else {
        inc += t.amount;
      }
    }
    return {
      totalExpense: Number(exp.toFixed(2)),
      dailyOnlyExpense: Number(dailyExp.toFixed(2)),
      totalIncome: Number(inc.toFixed(2)),
    };
  }, [periodTxs]);

  // Pocket Money editor modal state
  const [isPocketModalOpen, setIsPocketModalOpen] = useState(false);
  const [draftPocketBal, setDraftPocketBal] = useState('');
  const [draftPocketMin, setDraftPocketMin] = useState('');
  useBackClose(isPocketModalOpen, () => setIsPocketModalOpen(false));

  const isPocketMode = data.budgetPhase === 'pocket';
  const pocketBal = data.pocketMoney?.balance ?? 0;
  const pocketMin = data.pocketMoney?.minThreshold ?? 500;
  const isPocketLow = isPocketMode && pocketMin > 0 && pocketBal <= pocketMin;

  // Per-week independent budget: uses this week's manual override, else this week's budget-destined income (e.g. 生活费), else default weekly budget!
  const effectiveWeekBudget = useMemo(
    () => getEffectiveWeekBudget(data, week.startStr, week.endStr),
    [data, week]
  );
  const weeklyBudget = effectiveWeekBudget.weeklyTotal;
  const budgetUsed = dailyOnlyExpense;
  const budgetPct = weeklyBudget > 0 ? Math.min(100, (budgetUsed / weeklyBudget) * 100) : 0;
  const isOverBudget = !isPocketMode && !customRange && weeklyBudget > 0 && budgetUsed > weeklyBudget;

  const remainingDays = useMemo(
    () => getRemainingDaysInWeek(week.startStr, week.endStr, new Date()),
    [week]
  );
  const dailyAllowancePreview =
    weeklyBudget > budgetUsed
      ? Number(((weeklyBudget - budgetUsed) / remainingDays).toFixed(1))
      : 0;

  const openPocketModal = () => {
    setDraftPocketBal(String(pocketBal));
    setDraftPocketMin(String(pocketMin));
    setIsPocketModalOpen(true);
  };

  const handleSavePocketModal = () => {
    const nextBal = Number((parseFloat(draftPocketBal) || 0).toFixed(2));
    const nextMin = Math.max(0, Number((parseFloat(draftPocketMin) || 0).toFixed(2)));
    onRequestConfirm({
      title: '确认修改零钱设置？',
      message: `当前可支配零钱将设为 ¥${nextBal}，最低保有警戒线设为 ¥${nextMin}。`,
      confirmText: '确认修改',
      variant: 'primary',
      onConfirm: () => {
        onUpdatePocketMoney({ balance: nextBal, minThreshold: nextMin });
        setIsPocketModalOpen(false);
      },
    });
  };

  const weekLabel = `${week.startStr.slice(5).replace('-', '/')} - ${week.endStr.slice(5).replace('-', '/')}`;
  const customLabel = customRange
    ? `${customRange.start.slice(5).replace('-', '/')} ~ ${customRange.end.slice(5).replace('-', '/')}`
    : '';

  const currentYM = formatMonthYM(new Date());
  const curWeekNow = useMemo(() => getWeekRange(new Date()), []);
  const { monthSaved, weekSaved, totalSaved } = useMemo(() => {
    let m = 0;
    let w = 0;
    let tot = 0;
    for (const r of data.savings.records) {
      tot += r.amount;
      if (r.date.startsWith(currentYM)) m += r.amount;
      if (r.date >= curWeekNow.startStr && r.date <= curWeekNow.endStr) w += r.amount;
    }
    return {
      monthSaved: Number(m.toFixed(2)),
      weekSaved: Number(w.toFixed(2)),
      totalSaved: Number(tot.toFixed(2)),
    };
  }, [data.savings.records, currentYM, curWeekNow]);

  const isWeeklySavings = data.savings.goalPeriod === 'weekly';
  const periodSaved = isWeeklySavings ? weekSaved : monthSaved;
  const savingsGoal = isWeeklySavings ? data.savings.weeklyGoal || 120 : data.savings.monthlyGoal;
  const savingsPct = savingsGoal > 0 ? Math.min(100, (periodSaved / savingsGoal) * 100) : 0;
  const dreamTarget = data.savings.targetTotalAmount || 0;

  const openCustomRangeModal = () => {
    setDraftStart(customRange?.start || week.startStr);
    setDraftEnd(customRange?.end || todayStr);
    setIsRangePickerOpen(true);
  };

  const applyCustomRange = (s: string, e: string) => {
    const start = s <= e ? s : e;
    const end = s <= e ? e : s;
    setCustomRange({ start, end });
    setIsRangePickerOpen(false);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Fixed Top Bar with Allowance / Pocket Money Mode Switcher */}
      <div className="shrink-0 px-4 pt-3 pb-2.5 flex items-center justify-between gap-2 bg-[var(--bg-page)]">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-xl font-bold tracking-tight shrink-0">周月记</h1>
          <div className="flex items-center rounded-full bg-[var(--bg-card)] border border-[var(--border-soft)] p-0.5 text-[11px] shrink-0">
            <button
              type="button"
              onClick={() => onChangeBudgetPhase('allowance')}
              className={`px-2 py-0.5 rounded-full font-semibold transition-all ${
                !isPocketMode
                  ? 'bg-[var(--accent)] text-white shadow-2xs'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              预算模式
            </button>
            <button
              type="button"
              onClick={() => onChangeBudgetPhase('pocket')}
              className={`px-2 py-0.5 rounded-full font-semibold transition-all ${
                isPocketMode
                  ? 'bg-amber-500 text-white shadow-2xs'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              零钱模式
            </button>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={onOpenSearch}
            className="flex items-center gap-1 px-2.5 py-2 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-soft)] shadow-2xs text-xs font-medium text-[var(--text-secondary)] active:scale-95 transition-transform"
          >
            <Search className="w-4 h-4 text-[var(--accent)]" />
            <span>查账</span>
          </button>
          <button
            onClick={onOpenSettings}
            className="relative p-2 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-soft)] shadow-2xs text-[var(--text-secondary)] active:scale-95 transition-transform"
            title="设置与备份"
          >
            <Settings className="w-4 h-4" />
            {hasUpdateBadge && (
              <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-rose-500" />
            )}
          </button>
        </div>
      </div>

      {/* Fixed Non-Scrolling Home Container: Only 最近记账 inner list scrolls! */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden px-4 pb-3 space-y-3">
        {/* Minimalist Weekly / Custom Range Hero Card */}
        <div className="shrink-0 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-1.5">
            {customRange ? (
              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  onClick={openCustomRangeModal}
                  className="flex items-center gap-1 bg-[var(--accent)]/12 text-[var(--accent)] rounded-full px-2.5 py-1 text-xs font-bold truncate"
                >
                  <CalendarRange className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{customLabel}</span>
                </button>
                <button
                  onClick={() => setCustomRange(null)}
                  className="px-2 py-1 rounded-full bg-[var(--bg-subtle)] text-[11px] font-semibold text-[var(--text-secondary)] shrink-0 whitespace-nowrap"
                >
                  回自然周
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1 bg-[var(--bg-subtle)] rounded-full px-1.5 py-1">
                <button
                  onClick={() => onChangeWeek(-1)}
                  className="p-1 rounded-full hover:bg-[var(--bg-card)] transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-semibold px-1 whitespace-nowrap">
                  {isCurrentWeek ? `本周 (${weekLabel})` : weekLabel}
                </span>
                <button
                  onClick={() => onChangeWeek(1)}
                  className="p-1 rounded-full hover:bg-[var(--bg-card)] transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="flex items-center gap-1.5 shrink-0">
              {!customRange && !isCurrentWeek && (
                <button
                  onClick={onResetToday}
                  className="text-[11px] font-medium text-[var(--accent)] px-2 py-1 rounded-full bg-[var(--accent)]/10 whitespace-nowrap"
                >
                  回本周
                </button>
              )}
              <button
                onClick={openCustomRangeModal}
                className="p-1.5 rounded-xl bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--accent)]"
                title="自选时间区间"
              >
                <CalendarRange className="w-3.5 h-3.5" />
              </button>
              {isPocketMode ? (
                <button
                  onClick={openPocketModal}
                  className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400 px-2.5 py-1 rounded-xl bg-amber-500/12 font-semibold whitespace-nowrap"
                >
                  <Coins className="w-3.5 h-3.5" />
                  <span>设零钱</span>
                </button>
              ) : (
                <button
                  onClick={onOpenBudgetModal}
                  className="flex items-center gap-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] px-2.5 py-1 rounded-xl bg-[var(--bg-subtle)] whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>调预算</span>
                </button>
              )}
            </div>
          </div>

          {isPocketMode ? (
            <>
              {/* Pocket Money Mode Hero Display (No Daily Allowance!) */}
              <div className="flex items-end justify-between gap-2">
                <div onClick={openPocketModal} className="cursor-pointer">
                  <div className="text-xs text-[var(--text-secondary)] mb-1 flex items-center gap-1">
                    <span>可支配零钱余额</span>
                    <span className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold">
                      · 最低保有 ¥{pocketMin}
                    </span>
                  </div>
                  <div
                    className={`text-3xl font-extrabold tracking-tight ${
                      isPocketLow ? 'text-rose-500' : ''
                    }`}
                  >
                    {formatMoney(pocketBal)}
                  </div>
                </div>

                <div className="text-right space-y-1 shrink-0">
                  <div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {customRange ? '区间花销' : '本周花销'}
                    </div>
                    <div className="text-base font-bold text-[var(--text-primary)]">
                      {formatMoney(dailyOnlyExpense)}
                    </div>
                  </div>
                  {totalIncome > 0 && (
                    <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                      收 +{formatMoney(totalIncome)}
                    </div>
                  )}
                </div>
              </div>

              {isPocketLow && (
                <div className="rounded-2xl bg-rose-500/10 border border-rose-500/20 px-3 py-2 flex items-center gap-2 text-xs text-rose-600 dark:text-rose-400 font-medium">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>零钱已低于最低保有警戒线 ¥{pocketMin}，请注意控制花销！</span>
                </div>
              )}
            </>
          ) : (
            <>
              {/* Allowance Mode Hero Display */}
              <div className="flex items-end justify-between gap-2">
                <div>
                  <div className="text-xs text-[var(--text-secondary)] mb-1">
                    {customRange ? '所选区间日常花销' : '本周日常花销'}
                  </div>
                  <div className="text-3xl font-extrabold tracking-tight">
                    {formatMoney(dailyOnlyExpense)}
                  </div>
                  {totalExpense > dailyOnlyExpense && (
                    <div className="text-[11px] text-[var(--text-secondary)] mt-1 flex items-center gap-1">
                      <Repeat className="w-3 h-3 text-[var(--accent)] shrink-0" />
                      <span>另含自动扣费 {formatMoney(totalExpense - dailyOnlyExpense)}</span>
                    </div>
                  )}
                </div>

                <div className="text-right space-y-1 shrink-0">
                  {!customRange && weeklyBudget > 0 && (
                    <div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {isOverBudget ? '已超支' : '本周剩余预算'}
                      </div>
                      <div
                        className={`text-base font-bold ${
                          isOverBudget ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {isOverBudget
                          ? `+${formatMoney(budgetUsed - weeklyBudget)}`
                          : formatMoney(weeklyBudget - budgetUsed)}
                      </div>
                    </div>
                  )}
                  {totalIncome > 0 && (
                    <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                      本周收入 +{formatMoney(totalIncome)}
                    </div>
                  )}
                </div>
              </div>

              {!customRange && weeklyBudget > 0 && (
                <div className="space-y-1.5">
                  <div className="h-2.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isOverBudget
                          ? 'bg-rose-500'
                          : budgetPct >= 80
                          ? 'bg-amber-400'
                          : 'bg-[var(--accent)]'
                      }`}
                      style={{ width: `${budgetPct}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-[var(--text-secondary)]">
                    <span>
                      已用 {Math.round((budgetUsed / weeklyBudget) * 100)}%
                      <span className="ml-1.5 opacity-80">
                        ·{' '}
                        {effectiveWeekBudget.source === 'income'
                          ? effectiveWeekBudget.savingsDeducted > 0
                            ? `生活费已扣存钱 ¥${effectiveWeekBudget.savingsDeducted}`
                            : '来自本周生活费'
                          : effectiveWeekBudget.source === 'override'
                          ? '该周独立预算'
                          : '默认周预算'}
                      </span>
                    </span>
                    <span>
                      本周预算 {formatMoney(weeklyBudget, 'CNY', false)}
                    </span>
                  </div>
                </div>
              )}

              {!customRange && weeklyBudget > 0 && (
                <button
                  onClick={onOpenDailyAllowance}
                  className="w-full pt-2.5 border-t border-[var(--border-soft)] flex items-center justify-between text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] active:opacity-75"
                >
                  <div className="flex items-center gap-1.5">
                    <CalendarClock className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                    <span>
                      余下每天平均可用{' '}
                      <strong className="text-[var(--text-primary)]">¥{dailyAllowancePreview}/天</strong>
                    </span>
                  </div>
                  <span className="text-[var(--accent)] font-semibold whitespace-nowrap">
                    各部每日额度 ›
                  </span>
                </button>
              )}
            </>
          )}
        </div>

        {/* Compact Secondary Entry: Savings Vault */}
        <div
          onClick={onOpenSavingsVault}
          className="shrink-0 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] px-4 py-3 shadow-2xs space-y-2 cursor-pointer active:scale-[0.99] transition-transform"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <PiggyBank className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold truncate">
                    {isWeeklySavings ? '本周存钱目标' : '本月存钱目标'}
                  </span>
                  {data.savings.reminder.enabled && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-medium shrink-0">
                      <Bell className="w-2.5 h-2.5" />
                      提醒中
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] truncate">
                  {dreamTarget > 0
                    ? `${data.savings.targetDreamName || '总目标'} ${formatMoney(totalSaved, 'CNY', false)}/${formatMoney(dreamTarget, 'CNY', false)}`
                    : `累计已存 ${formatMoney(totalSaved)}`}
                </div>
              </div>
            </div>

            <div className="text-right shrink-0">
              <div className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
                {formatMoney(periodSaved, 'CNY', false)}
                <span className="text-[11px] font-normal text-[var(--text-secondary)]">
                  /{formatMoney(savingsGoal, 'CNY', false)}
                </span>
              </div>
              <span className="text-[11px] text-[var(--accent)] font-semibold">去存钱 ›</span>
            </div>
          </div>

          {savingsGoal > 0 && (
            <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${savingsPct}%` }}
              />
            </div>
          )}
        </div>

        {/* Empty State or Inner-Scrollable Recent Transactions Card */}
        {periodTxs.length === 0 ? (
          <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-6 text-center space-y-2.5 shrink-0">
            <div className="w-11 h-11 rounded-2xl bg-[var(--accent)]/10 text-[var(--accent)] flex items-center justify-center mx-auto">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="text-sm font-semibold">
              {customRange ? '该时间区间内没有记账记录' : '这一周还没有记账记录'}
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              点击底部中间的「＋」按钮，3 秒记下一笔三餐、热水或日用开销吧。
            </p>
            <div className="pt-1 flex items-center justify-center gap-2.5 flex-wrap">
              <button
                onClick={onOpenAdd}
                className="px-4 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold shadow-sm flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                立即记一笔
              </button>
              {data.transactions.length === 0 && data.subscriptions.length === 0 && (
                <button
                  onClick={onLoadDemoData}
                  className="px-3.5 py-2 rounded-xl bg-[var(--bg-subtle)] text-[var(--text-secondary)] text-xs font-medium"
                >
                  载入示例数据体验
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] overflow-hidden shadow-2xs flex flex-col">
            <div className="shrink-0 px-4 py-2.5 bg-[var(--bg-subtle)]/60 border-b border-[var(--border-soft)] flex items-center justify-between text-xs">
              <span className="font-bold text-[var(--text-primary)]">
                {customRange ? '区间明细' : '最近记账'}
              </span>
              <button
                onClick={onOpenSearch}
                className="text-[11px] font-semibold text-[var(--accent)]"
              >
                查看全部 ›
              </button>
            </div>
            <SmartScroll className="flex-1" innerClassName="divide-y divide-[var(--border-soft)]">
              {periodTxs.map((tx) => {
                const cat = catMap.get(tx.categoryId);
                const ch = tx.paymentMethodId ? channelMap.get(tx.paymentMethodId) : undefined;
                return (
                  <button
                    key={tx.id}
                    onClick={() => onEditTx(tx)}
                    className="w-full px-4 py-2.5 flex items-center justify-between hover:bg-[var(--bg-subtle)]/40 active:bg-[var(--bg-subtle)] transition-colors text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-9 h-9 rounded-2xl flex items-center justify-center text-white shrink-0 shadow-2xs"
                        style={{ backgroundColor: cat?.color || '#98A0AE' }}
                      >
                        <DynamicIcon name={cat?.icon || 'MoreHorizontal'} className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-semibold truncate">
                            {cat?.name || '未分类'}
                          </span>
                          {tx.subscriptionId && (
                            <span className="px-1.5 py-0.5 rounded-md bg-[var(--accent)]/12 text-[var(--accent)] text-[10px] font-semibold shrink-0">
                              自动扣费
                            </span>
                          )}
                          {tx.type === 'income' && (
                            <span
                              className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold shrink-0 ${
                                tx.incomeDestination === 'budget' ||
                                (!tx.incomeDestination && tx.categoryId === 'inc_allowance')
                                  ? 'bg-[var(--accent)]/12 text-[var(--accent)]'
                                  : 'bg-amber-500/12 text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {tx.incomeDestination === 'budget' ||
                              (!tx.incomeDestination && tx.categoryId === 'inc_allowance')
                                ? '入预算'
                                : '入零钱'}
                            </span>
                          )}
                          {ch && (
                            <span
                              className="px-1.5 py-0.5 rounded-md text-[10px] font-medium shrink-0"
                              style={{ backgroundColor: `${ch.color}1F`, color: ch.color }}
                            >
                              {ch.name}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                          {tx.date === todayStr ? '今天' : tx.date.slice(5)}
                          {tx.note ? ` · ${tx.note}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0 ml-3">
                      <div
                        className={`text-sm font-bold ${
                          tx.type === 'income'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : '-'}
                        {formatMoney(tx.amount)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </SmartScroll>
          </div>
        )}

        {isOverBudget && (
          <div className="shrink-0 rounded-2xl bg-rose-500/10 border border-rose-500/20 px-4 py-2 flex items-center gap-2 text-xs text-rose-600 dark:text-rose-400">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>本周日常开销已超过周预算 {formatMoney(budgetUsed - weeklyBudget)}，注意适当节流哦。</span>
          </div>
        )}
      </div>

      {/* Pocket Money Settings Modal */}
      {isPocketModalOpen && (
        <div
          onClick={() => setIsPocketModalOpen(false)}
          className="fixed inset-0 z-[58] flex items-end justify-center bg-black/45 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl bg-[var(--bg-card)] border-t border-[var(--border-soft)] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">零钱模式设置</h3>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  可支配闲钱池（非支付方式）· 记账自动扣减、收入自动增加
                </p>
              </div>
              <button
                onClick={() => setIsPocketModalOpen(false)}
                className="p-1.5 rounded-full text-[var(--text-secondary)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                  当前可支配零钱余额 (¥)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={draftPocketBal}
                  onChange={(e) => setDraftPocketBal(e.target.value)}
                  placeholder="如 4500"
                  className="w-full min-w-0 px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-base font-extrabold outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                  最低保有警戒线 (¥，低于此额首页红字提醒)
                </label>
                <input
                  type="number"
                  step="1"
                  value={draftPocketMin}
                  onChange={(e) => setDraftPocketMin(e.target.value)}
                  placeholder="如 500"
                  className="w-full min-w-0 px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-sm font-bold outline-none"
                />
              </div>
            </div>

            <button
              onClick={handleSavePocketModal}
              className="w-full py-3 rounded-2xl bg-amber-500 text-white text-sm font-bold shadow-md"
            >
              保存零钱设置
            </button>
          </div>
        </div>
      )}

      {/* Custom Date Range Picker Sheet (Ephemeral, restores to natural week automatically!) */}
      {isRangePickerOpen && (
        <div
          onClick={() => setIsRangePickerOpen(false)}
          className="fixed inset-0 z-[58] flex items-end justify-center bg-black/45 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl bg-[var(--bg-card)] border-t border-[var(--border-soft)] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">临时查看自定义时间区间</h3>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  切换页面或重新打开 APP 后会自动恢复为默认自然周
                </p>
              </div>
              <button
                onClick={() => setIsRangePickerOpen(false)}
                className="p-1.5 rounded-full text-[var(--text-secondary)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const d = new Date();
                  d.setDate(d.getDate() - 6);
                  applyCustomRange(formatDateYMD(d), todayStr);
                }}
                className="px-3 py-1.5 rounded-xl bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--accent)]"
              >
                近 7 天
              </button>
              <button
                type="button"
                onClick={() => {
                  const d = new Date();
                  d.setDate(d.getDate() - 13);
                  applyCustomRange(formatDateYMD(d), todayStr);
                }}
                className="px-3 py-1.5 rounded-xl bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--accent)]"
              >
                近 14 天
              </button>
              <button
                type="button"
                onClick={() => {
                  const d = new Date();
                  const firstDay = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
                  applyCustomRange(firstDay, todayStr);
                }}
                className="px-3 py-1.5 rounded-xl bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--accent)]"
              >
                本月至今
              </button>
              {customRange && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomRange(null);
                    setIsRangePickerOpen(false);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-emerald-500/12 text-xs font-bold text-emerald-600 dark:text-emerald-400"
                >
                  恢复默认自然周
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                  开始日期
                </label>
                <input
                  type="date"
                  value={draftStart}
                  onChange={(e) => e.target.value && setDraftStart(e.target.value)}
                  className="w-full min-w-0 px-3 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-xs font-bold outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                  结束日期
                </label>
                <input
                  type="date"
                  value={draftEnd}
                  onChange={(e) => e.target.value && setDraftEnd(e.target.value)}
                  className="w-full min-w-0 px-3 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-xs font-bold outline-none"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => applyCustomRange(draftStart, draftEnd)}
              className="w-full py-3 rounded-2xl bg-[var(--accent)] text-white text-sm font-bold shadow-md"
            >
              查看该区间花销
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
