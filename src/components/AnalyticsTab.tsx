import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  TrendingDown,
  TrendingUp,
  Award,
  Layers,
  SlidersHorizontal,
} from 'lucide-react';
import { AppData, Category, MonthlyCalcMode, Transaction } from '../types';
import {
  formatDateYMD,
  formatMoney,
  formatMonthYM,
  getDaysInMonth,
  getMonthlyEquivalentCNY,
  getWeekdayCN,
  getWeekRange,
} from '../utils/dateAndMoney';
import { DynamicIcon } from './DynamicIcon';

interface Props {
  data: AppData;
  onChangeMonthlyCalcMode: (mode: MonthlyCalcMode) => void;
  onEditTx: (tx: Transaction) => void;
  onOpenBudgetSettings: () => void;
}

export const AnalyticsTab: React.FC<Props> = ({
  data,
  onChangeMonthlyCalcMode,
  onEditTx,
  onOpenBudgetSettings,
}) => {
  const [scope, setScope] = useState<'week' | 'month'>('month');
  const [weekOffset, setWeekOffset] = useState(0);
  const [monthOffset, setMonthOffset] = useState(0);

  const catMap = useMemo(() => {
    const m = new Map<string, Category>();
    data.categories.forEach((c) => m.set(c.id, c));
    return m;
  }, [data.categories]);

  // Target Week & Previous Week
  const targetWeekDate = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + weekOffset * 7);
    return d;
  }, [weekOffset]);

  const prevWeekDate = useMemo(() => {
    const d = new Date(targetWeekDate);
    d.setDate(d.getDate() - 7);
    return d;
  }, [targetWeekDate]);

  const curWeek = useMemo(() => getWeekRange(targetWeekDate), [targetWeekDate]);
  const prevWeek = useMemo(() => getWeekRange(prevWeekDate), [prevWeekDate]);

  // Target Month & Previous Month
  const targetMonthDate = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
  }, [monthOffset]);

  const prevMonthDate = useMemo(() => {
    return new Date(targetMonthDate.getFullYear(), targetMonthDate.getMonth() - 1, 1);
  }, [targetMonthDate]);

  const curYM = formatMonthYM(targetMonthDate);
  const prevYM = formatMonthYM(prevMonthDate);

  // Active fixed subscriptions monthly amortized total
  const amortizedSubTotal = useMemo(() => {
    const sum = data.subscriptions
      .filter((s) => s.status === 'active' && s.billingMode !== 'variable')
      .reduce((acc, s) => acc + getMonthlyEquivalentCNY(s, data.exchangeRates.ratesToCNY), 0);
    return Number(sum.toFixed(2));
  }, [data.subscriptions, data.exchangeRates.ratesToCNY]);

  const monthSavedAmount = useMemo(() => {
    const sum = data.savings.records
      .filter((r) => r.date.startsWith(curYM))
      .reduce((acc, r) => acc + r.amount, 0);
    return Number(sum.toFixed(2));
  }, [data.savings.records, curYM]);

  // Compute Analytics Data
  const stats = useMemo(() => {
    if (scope === 'week') {
      const txs = data.transactions.filter(
        (t) => t.date >= curWeek.startStr && t.date <= curWeek.endStr
      );
      const prevTxs = data.transactions.filter(
        (t) => t.date >= prevWeek.startStr && t.date <= prevWeek.endStr
      );

      let dailyExp = 0;
      let subExp = 0;
      let income = 0;
      const byCat: Record<string, number> = {};

      for (const t of txs) {
        if (t.type === 'income') {
          income += t.amount;
        } else {
          const isSub = Boolean(t.subscriptionId || t.categoryId === 'exp_subscription');
          if (isSub) subExp += t.amount;
          else dailyExp += t.amount;
          byCat[t.categoryId] = (byCat[t.categoryId] || 0) + t.amount;
        }
      }

      const prevExp = prevTxs
        .filter((t) => t.type === 'expense')
        .reduce((s, t) => s + t.amount, 0);

      // 7-day bar chart (Mon -> Sun)
      const bars = curWeek.days.map((ymd) => {
        const daySum = txs
          .filter((t) => t.type === 'expense' && t.date === ymd)
          .reduce((s, t) => s + t.amount, 0);
        return {
          label: getWeekdayCN(ymd).replace('周', ''),
          subLabel: ymd.slice(8),
          value: Number(daySum.toFixed(2)),
        };
      });

      const topExpenses = txs
        .filter((t) => t.type === 'expense')
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 5);

      return {
        totalExpense: Number((dailyExp + subExp).toFixed(2)),
        dailyExpense: Number(dailyExp.toFixed(2)),
        subscriptionExpense: Number(subExp.toFixed(2)),
        totalIncome: Number(income.toFixed(2)),
        prevTotalExpense: Number(prevExp.toFixed(2)),
        byCat,
        bars,
        topExpenses,
      };
    } else {
      // MONTH VIEW
      const txs = data.transactions.filter((t) => t.date.startsWith(curYM));
      const prevTxs = data.transactions.filter((t) => t.date.startsWith(prevYM));

      let dailyExp = 0;
      let actualSubExp = 0;
      let income = 0;
      const byCat: Record<string, number> = {};

      for (const t of txs) {
        if (t.type === 'income') {
          income += t.amount;
        } else {
          const isSub = Boolean(t.subscriptionId || t.categoryId === 'exp_subscription');
          if (isSub) {
            actualSubExp += t.amount;
          } else {
            dailyExp += t.amount;
            byCat[t.categoryId] = (byCat[t.categoryId] || 0) + t.amount;
          }
        }
      }

      const effectiveSubExp =
        data.monthlyCalcMode === 'amortized' ? amortizedSubTotal : actualSubExp;

      if (effectiveSubExp > 0) {
        byCat['exp_subscription'] = Number(effectiveSubExp.toFixed(2));
      }

      // Previous month comparison using same calc mode
      let prevDaily = 0;
      let prevActualSub = 0;
      for (const t of prevTxs) {
        if (t.type === 'expense') {
          if (t.subscriptionId || t.categoryId === 'exp_subscription') prevActualSub += t.amount;
          else prevDaily += t.amount;
        }
      }
      const prevTotal =
        prevDaily + (data.monthlyCalcMode === 'amortized' ? amortizedSubTotal : prevActualSub);

      // Weekly buckets inside the month (第1周..第5周: days 1-7, 8-14, 15-21, 22-28, 29+)
      const maxDays = getDaysInMonth(targetMonthDate.getFullYear(), targetMonthDate.getMonth() + 1);
      const ranges = [
        { label: '第1周', sub: '1-7日', min: 1, max: 7 },
        { label: '第2周', sub: '8-14日', min: 8, max: 14 },
        { label: '第3周', sub: '15-21日', min: 15, max: 21 },
        { label: '第4周', sub: '22-28日', min: 22, max: 28 },
      ];
      if (maxDays > 28) {
        ranges.push({ label: '月末', sub: `29-${maxDays}日`, min: 29, max: maxDays });
      }

      const bars = ranges.map((r) => {
        const sum = txs
          .filter((t) => {
            if (t.type !== 'expense') return false;
            const dayNum = Number(t.date.slice(8));
            return dayNum >= r.min && dayNum <= r.max;
          })
          .reduce((s, t) => s + t.amount, 0);
        return {
          label: r.label,
          subLabel: r.sub,
          value: Number(sum.toFixed(2)),
        };
      });

      const topExpenses = txs
        .filter((t) => t.type === 'expense')
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 5);

      return {
        totalExpense: Number((dailyExp + effectiveSubExp).toFixed(2)),
        dailyExpense: Number(dailyExp.toFixed(2)),
        subscriptionExpense: Number(effectiveSubExp.toFixed(2)),
        totalIncome: Number(income.toFixed(2)),
        prevTotalExpense: Number(prevTotal.toFixed(2)),
        byCat,
        bars,
        topExpenses,
      };
    }
  }, [
    scope,
    data.transactions,
    data.monthlyCalcMode,
    amortizedSubTotal,
    curWeek,
    prevWeek,
    curYM,
    prevYM,
    targetMonthDate,
  ]);

  // Donut Chart Segments
  const donutItems = useMemo(() => {
    const entries = Object.entries(stats.byCat)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1]);
    const total = entries.reduce((s, [, v]) => s + v, 0);
    let cumulativePct = 0;
    return entries.map(([catId, amount]) => {
      const cat = catMap.get(catId);
      const pct = total > 0 ? (amount / total) * 100 : 0;
      const startPct = cumulativePct;
      cumulativePct += pct;
      return {
        catId,
        name: cat?.name || '其他',
        color: cat?.color || '#98A0AE',
        icon: cat?.icon || 'MoreHorizontal',
        amount: Number(amount.toFixed(2)),
        pct,
        startPct,
      };
    });
  }, [stats.byCat, catMap]);

  const diffFromPrev = Number((stats.totalExpense - stats.prevTotalExpense).toFixed(2));
  const maxBar = Math.max(...stats.bars.map((b) => b.value), 1);

  const monthlyBudget = data.budgets.monthlyTotal;
  const monthBudgetPct =
    monthlyBudget > 0 ? Math.min(100, (stats.totalExpense / monthlyBudget) * 100) : 0;
  const monthOverBudget = monthlyBudget > 0 && stats.totalExpense > monthlyBudget;

  const periodTitle =
    scope === 'week'
      ? `${curWeek.startStr.slice(5).replace('-', '/')} - ${curWeek.endStr.slice(5).replace('-', '/')}`
      : `${targetMonthDate.getFullYear()}年${targetMonthDate.getMonth() + 1}月`;

  // SVG Donut geometry
  const radius = 52;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className="pb-28 px-4 pt-3 space-y-4">
      {/* Top Header & Week/Month Scope Toggle */}
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold tracking-tight">统计看板</h1>
        <div className="flex rounded-full bg-[var(--bg-card)] border border-[var(--border-soft)] p-1 shadow-2xs">
          <button
            onClick={() => setScope('week')}
            className={`px-3.5 py-1 rounded-full text-xs font-semibold transition-all ${
              scope === 'week'
                ? 'bg-[var(--accent)] text-white shadow-xs'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            周视图
          </button>
          <button
            onClick={() => setScope('month')}
            className={`px-3.5 py-1 rounded-full text-xs font-semibold transition-all ${
              scope === 'month'
                ? 'bg-[var(--accent)] text-white shadow-xs'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            月视图
          </button>
        </div>
      </div>

      {/* Period Navigator & Actual/Amortized Mode Switcher */}
      <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-1.5 bg-[var(--bg-subtle)] rounded-full px-2 py-1">
            <button
              onClick={() =>
                scope === 'week' ? setWeekOffset((w) => w - 1) : setMonthOffset((m) => m - 1)
              }
              className="p-1 rounded-full hover:bg-[var(--bg-card)]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-bold px-1.5">{periodTitle}</span>
            <button
              onClick={() =>
                scope === 'week' ? setWeekOffset((w) => w + 1) : setMonthOffset((m) => m + 1)
              }
              className="p-1 rounded-full hover:bg-[var(--bg-card)]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {scope === 'month' && (
            <div className="flex items-center rounded-xl bg-[var(--bg-subtle)] p-0.5 text-[11px]">
              <button
                onClick={() => onChangeMonthlyCalcMode('actual')}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-all ${
                  data.monthlyCalcMode === 'actual'
                    ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-2xs'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                实付模式
              </button>
              <button
                onClick={() => onChangeMonthlyCalcMode('amortized')}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-all ${
                  data.monthlyCalcMode === 'amortized'
                    ? 'bg-[var(--bg-card)] text-[var(--accent)] shadow-2xs'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                均摊模式
              </button>
            </div>
          )}
        </div>

        {/* Big Total & Period-over-Period Comparison */}
        <div className="flex items-end justify-between">
          <div>
            <div className="text-xs text-[var(--text-secondary)]">
              {scope === 'week'
                ? '该周总支出'
                : data.monthlyCalcMode === 'actual'
                ? '本月总花销（扣费当月实付）'
                : '本月总花销（年/季订阅按月均摊）'}
            </div>
            <div className="text-3xl font-extrabold tracking-tight mt-1">
              {formatMoney(stats.totalExpense)}
            </div>
          </div>

          {/* Period-over-period badge */}
          <div className="text-right">
            <div
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                diffFromPrev <= 0
                  ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                  : 'bg-rose-500/12 text-rose-500'
              }`}
            >
              {diffFromPrev <= 0 ? (
                <TrendingDown className="w-3.5 h-3.5" />
              ) : (
                <TrendingUp className="w-3.5 h-3.5" />
              )}
              <span>
                比{scope === 'week' ? '上周' : '上月'}
                {diffFromPrev <= 0 ? '少花 ' : '多花 '}
                {formatMoney(Math.abs(diffFromPrev))}
              </span>
            </div>
            {stats.totalIncome > 0 && (
              <div className="text-[11px] text-[var(--text-secondary)] mt-1.5">
                收入 {formatMoney(stats.totalIncome)} · 结余{' '}
                <strong className="text-emerald-600 dark:text-emerald-400">
                  {formatMoney(stats.totalIncome - stats.totalExpense)}
                </strong>
              </div>
            )}
            {scope === 'month' && monthSavedAmount > 0 && (
              <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5">
                该月已存入小金库 {formatMoney(monthSavedAmount)}
              </div>
            )}
          </div>
        </div>

        {/* Dual-Color Split Bar: Daily Spending vs Fixed Subscription */}
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#DF826C]" />
              <span className="text-[var(--text-secondary)]">日常弹性花销</span>
              <span className="font-bold">{formatMoney(stats.dailyExpense)}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#6E7FE0]" />
              <span className="text-[var(--text-secondary)]">固定订阅扣费</span>
              <span className="font-bold">{formatMoney(stats.subscriptionExpense)}</span>
            </div>
          </div>

          <div className="h-3 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden flex">
            {stats.totalExpense > 0 && (
              <>
                <div
                  className="h-full bg-[#DF826C] transition-all duration-300"
                  style={{ width: `${(stats.dailyExpense / stats.totalExpense) * 100}%` }}
                />
                <div
                  className="h-full bg-[#6E7FE0] transition-all duration-300"
                  style={{ width: `${(stats.subscriptionExpense / stats.totalExpense) * 100}%` }}
                />
              </>
            )}
          </div>
        </div>

        {/* Monthly Total Budget Bar (in Month View) */}
        {scope === 'month' && monthlyBudget > 0 && (
          <div className="pt-3 border-t border-[var(--border-soft)] space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--text-secondary)] flex items-center gap-1">
                <Layers className="w-3.5 h-3.5 text-[var(--accent)]" />
                每月总预算进度
              </span>
              <button
                onClick={onOpenBudgetSettings}
                className="text-[11px] text-[var(--accent)] font-medium flex items-center gap-1"
              >
                <SlidersHorizontal className="w-3 h-3" />
                {formatMoney(stats.totalExpense, 'CNY', false)} / {formatMoney(monthlyBudget, 'CNY', false)}
              </button>
            </div>
            <div className="h-2 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  monthOverBudget
                    ? 'bg-rose-500'
                    : monthBudgetPct >= 85
                    ? 'bg-amber-400'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${monthBudgetPct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Bar Trend Chart */}
      <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-2xs space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold">
            {scope === 'week' ? '每日花销趋势' : '本月各周花销趋势'}
          </h3>
          <span className="text-[11px] text-[var(--text-secondary)]">
            峰值 {formatMoney(Math.max(...stats.bars.map((b) => b.value), 0))}
          </span>
        </div>

        <div className="grid grid-flow-col auto-cols-fr gap-2 items-end h-36 pt-5">
          {stats.bars.map((b, idx) => {
            const heightPct = b.value > 0 ? Math.max(8, (b.value / maxBar) * 100) : 4;
            return (
              <div key={idx} className="flex flex-col items-center h-full justify-end gap-1.5">
                <span className="text-[10px] font-semibold text-[var(--text-secondary)]">
                  {b.value > 0 ? `¥${Math.round(b.value)}` : ''}
                </span>
                <div className="w-full max-w-[28px] bg-[var(--bg-subtle)] rounded-t-xl rounded-b-lg h-24 flex items-end overflow-hidden">
                  <div
                    className={`w-full rounded-t-xl transition-all duration-300 ${
                      b.value > 0 ? 'bg-[var(--accent)]' : 'bg-transparent'
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                <div className="text-center leading-tight">
                  <div className="text-[11px] font-semibold">{b.label}</div>
                  <div className="text-[9px] text-[var(--text-secondary)]">{b.subLabel}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Category Donut Chart */}
      <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-2xs space-y-4">
        <h3 className="text-sm font-bold">花销分类占比</h3>

        {donutItems.length === 0 ? (
          <div className="text-xs text-[var(--text-secondary)] text-center py-6">
            当前周期暂无支出数据
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-center py-1">
              <div className="relative w-36 h-36 flex items-center justify-center">
                <svg className="w-36 h-36 -rotate-90" viewBox="0 0 140 140">
                  <circle
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="transparent"
                    stroke="var(--bg-subtle)"
                    strokeWidth="18"
                  />
                  {donutItems.map((seg) => {
                    const dash = (seg.pct / 100) * circumference;
                    const offset = -((seg.startPct / 100) * circumference);
                    return (
                      <circle
                        key={seg.catId}
                        cx="70"
                        cy="70"
                        r={radius}
                        fill="transparent"
                        stroke={seg.color}
                        strokeWidth="18"
                        strokeDasharray={`${dash} ${circumference - dash}`}
                        strokeDashoffset={offset}
                      />
                    );
                  })}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
                  <span className="text-[10px] text-[var(--text-secondary)]">总计</span>
                  <span className="text-sm font-extrabold truncate max-w-full">
                    {formatMoney(stats.totalExpense, 'CNY', false)}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              {donutItems.map((item) => (
                <div key={item.catId} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-7 h-7 rounded-xl flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: item.color }}
                    >
                      <DynamicIcon name={item.icon} className="w-3.5 h-3.5" />
                    </div>
                    <span className="font-semibold truncate">{item.name}</span>
                    <span className="text-[11px] text-[var(--text-secondary)]">
                      {item.pct.toFixed(1)}%
                    </span>
                  </div>
                  <span className="font-bold">{formatMoney(item.amount)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Top 5 Big Spending Ranking */}
      <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-2xs space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold flex items-center gap-1.5">
            <Award className="w-4 h-4 text-amber-500" />
            <span>大额消费排行榜 Top 5</span>
          </h3>
          <span className="text-[11px] text-[var(--text-secondary)]">
            {scope === 'week' ? '本周单笔最高' : '本月单笔最高'}
          </span>
        </div>

        {stats.topExpenses.length === 0 ? (
          <div className="text-xs text-[var(--text-secondary)] text-center py-4">
            暂无消费排行数据
          </div>
        ) : (
          <div className="space-y-2">
            {stats.topExpenses.map((tx, index) => {
              const cat = catMap.get(tx.categoryId);
              return (
                <button
                  key={tx.id}
                  onClick={() => onEditTx(tx)}
                  className="w-full flex items-center justify-between p-2.5 rounded-2xl bg-[var(--bg-subtle)]/65 hover:bg-[var(--bg-subtle)] transition-colors text-left"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                        index === 0
                          ? 'bg-amber-400 text-amber-950'
                          : index === 1
                          ? 'bg-slate-300 text-slate-800'
                          : index === 2
                          ? 'bg-orange-300 text-orange-950'
                          : 'bg-[var(--bg-card)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {index + 1}
                    </span>
                    <div
                      className="w-8 h-8 rounded-xl flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: cat?.color || '#98A0AE' }}
                    >
                      <DynamicIcon name={cat?.icon || 'MoreHorizontal'} className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">
                        {tx.note || cat?.name || '花销'}
                      </div>
                      <div className="text-[10px] text-[var(--text-secondary)]">
                        {tx.date} · {cat?.name}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-extrabold shrink-0 ml-2">
                    -{formatMoney(tx.amount)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
