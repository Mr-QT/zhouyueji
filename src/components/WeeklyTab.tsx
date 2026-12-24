import React, { useMemo } from 'react';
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
} from 'lucide-react';
import { AppData, Category, PaymentMethod, Transaction } from '../types';
import {
  formatDateYMD,
  formatMoney,
  formatMonthYM,
  getWeekdayCN,
  getWeekRange,
} from '../utils/dateAndMoney';
import { DynamicIcon } from './DynamicIcon';

interface Props {
  data: AppData;
  weekAnchor: Date;
  onChangeWeek: (deltaWeeks: number) => void;
  onResetToday: () => void;
  onEditTx: (tx: Transaction) => void;
  onOpenAdd: () => void;
  onOpenSearch: () => void;
  onOpenBudgetSettings: () => void;
  onOpenSavingsVault: () => void;
  onLoadDemoData: () => void;
}

export const WeeklyTab: React.FC<Props> = ({
  data,
  weekAnchor,
  onChangeWeek,
  onResetToday,
  onEditTx,
  onOpenAdd,
  onOpenSearch,
  onOpenBudgetSettings,
  onOpenSavingsVault,
  onLoadDemoData,
}) => {
  const week = useMemo(() => getWeekRange(weekAnchor), [weekAnchor]);
  const todayStr = formatDateYMD(new Date());
  const isCurrentWeek = todayStr >= week.startStr && todayStr <= week.endStr;

  const catMap = useMemo(() => {
    const m = new Map<string, Category>();
    data.categories.forEach((c) => m.set(c.id, c));
    return m;
  }, [data.categories]);

  const pmMap = useMemo(() => {
    const m = new Map<string, PaymentMethod>();
    data.paymentMethods.forEach((p) => m.set(p.id, p));
    return m;
  }, [data.paymentMethods]);

  const weekTxs = useMemo(() => {
    return data.transactions
      .filter((t) => t.date >= week.startStr && t.date <= week.endStr)
      .sort((a, b) => (b.date === a.date ? b.createdAt - a.createdAt : b.date.localeCompare(a.date)));
  }, [data.transactions, week]);

  // Separate daily spending vs auto-subscription deductions this week for clarity, while also showing total
  const { totalExpense, dailyOnlyExpense, totalIncome, expByCategory } = useMemo(() => {
    let exp = 0;
    let dailyExp = 0;
    let inc = 0;
    const byCat: Record<string, number> = {};
    for (const t of weekTxs) {
      if (t.type === 'expense') {
        exp += t.amount;
        if (!t.subscriptionId && t.categoryId !== 'exp_subscription') {
          dailyExp += t.amount;
        }
        byCat[t.categoryId] = (byCat[t.categoryId] || 0) + t.amount;
      } else {
        inc += t.amount;
      }
    }
    return {
      totalExpense: Number(exp.toFixed(2)),
      dailyOnlyExpense: Number(dailyExp.toFixed(2)),
      totalIncome: Number(inc.toFixed(2)),
      expByCategory: byCat,
    };
  }, [weekTxs]);

  // Weekly budget uses daily/weekly spending (excluding monthly fixed subscriptions so monthly subs don't falsely blow up weekly food budget!)
  const weeklyBudget = data.budgets.weeklyTotal;
  const budgetUsed = dailyOnlyExpense;
  const budgetPct = weeklyBudget > 0 ? Math.min(100, (budgetUsed / weeklyBudget) * 100) : 0;
  const isOverBudget = weeklyBudget > 0 && budgetUsed > weeklyBudget;

  // Per-category weekly budgets configured by user
  const categoryBudgetItems = useMemo(() => {
    return Object.entries(data.budgets.categoryWeekly)
      .filter(([, limit]) => limit > 0)
      .map(([catId, limit]) => {
        const cat = catMap.get(catId);
        const spent = Number((expByCategory[catId] || 0).toFixed(2));
        const pct = Math.min(100, (spent / limit) * 100);
        const over = spent > limit;
        return { catId, cat, limit, spent, pct, over };
      })
      .filter((item) => item.cat);
  }, [data.budgets.categoryWeekly, catMap, expByCategory]);

  // Group transactions by date
  const groupedDays = useMemo(() => {
    const groups: { date: string; dayExpense: number; dayIncome: number; items: Transaction[] }[] = [];
    const map = new Map<string, Transaction[]>();
    for (const tx of weekTxs) {
      const arr = map.get(tx.date) || [];
      arr.push(tx);
      map.set(tx.date, arr);
    }
    for (const [date, items] of map.entries()) {
      let dExp = 0;
      let dInc = 0;
      items.forEach((i) => {
        if (i.type === 'expense') dExp += i.amount;
        else dInc += i.amount;
      });
      groups.push({
        date,
        dayExpense: Number(dExp.toFixed(2)),
        dayIncome: Number(dInc.toFixed(2)),
        items,
      });
    }
    return groups;
  }, [weekTxs]);

  const weekLabel = `${week.startStr.slice(5).replace('-', '/')} - ${week.endStr.slice(5).replace('-', '/')}`;

  const currentYM = formatMonthYM(new Date());
  const { monthSaved, totalSaved } = useMemo(() => {
    let m = 0;
    let tot = 0;
    for (const r of data.savings.records) {
      tot += r.amount;
      if (r.date.startsWith(currentYM)) m += r.amount;
    }
    return { monthSaved: Number(m.toFixed(2)), totalSaved: Number(tot.toFixed(2)) };
  }, [data.savings.records, currentYM]);

  const savingsGoal = data.savings.monthlyGoal;
  const savingsPct = savingsGoal > 0 ? Math.min(100, (monthSaved / savingsGoal) * 100) : 0;

  return (
    <div className="pb-28 px-4 pt-3 space-y-4">
      {/* Top Bar */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight">周月记</h1>
          <p className="text-xs text-[var(--text-secondary)]">每周日常清晰可控 · 每月订阅心中有数</p>
        </div>
        <button
          onClick={onOpenSearch}
          className="flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-soft)] shadow-2xs text-xs font-medium text-[var(--text-secondary)] active:scale-95 transition-transform"
        >
          <Search className="w-4 h-4 text-[var(--accent)]" />
          <span>查账筛选</span>
        </button>
      </div>

      {/* Week Switcher & Summary Hero Card */}
      <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 bg-[var(--bg-subtle)] rounded-full px-2 py-1">
            <button
              onClick={() => onChangeWeek(-1)}
              className="p-1 rounded-full hover:bg-[var(--bg-card)] transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-semibold px-1">{isCurrentWeek ? `本周 (${weekLabel})` : weekLabel}</span>
            <button
              onClick={() => onChangeWeek(1)}
              className="p-1 rounded-full hover:bg-[var(--bg-card)] transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            {!isCurrentWeek && (
              <button
                onClick={onResetToday}
                className="text-xs font-medium text-[var(--accent)] px-2.5 py-1 rounded-full bg-[var(--accent)]/10"
              >
                回到本周
              </button>
            )}
            <button
              onClick={onOpenBudgetSettings}
              className="flex items-center gap-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] px-2 py-1 rounded-lg bg-[var(--bg-subtle)]"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>周预算</span>
            </button>
          </div>
        </div>

        {/* Main Spending Numbers */}
        <div className="flex items-end justify-between">
          <div>
            <div className="text-xs text-[var(--text-secondary)] mb-1">本周日常花销</div>
            <div className="text-3xl font-extrabold tracking-tight">
              {formatMoney(dailyOnlyExpense)}
            </div>
            {totalExpense > dailyOnlyExpense && (
              <div className="text-[11px] text-[var(--text-secondary)] mt-1 flex items-center gap-1">
                <Repeat className="w-3 h-3 text-[var(--accent)]" />
                <span>另含本周入账的月度订阅 {formatMoney(totalExpense - dailyOnlyExpense)}</span>
              </div>
            )}
          </div>

          <div className="text-right space-y-1">
            {weeklyBudget > 0 && (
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

        {/* Weekly Total Budget Progress Bar */}
        {weeklyBudget > 0 && (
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
              <span>已用 {Math.round((budgetUsed / weeklyBudget) * 100)}%</span>
              <span>每周总预算 {formatMoney(weeklyBudget, 'CNY', false)}</span>
            </div>
          </div>
        )}

        {/* Per-Category Weekly Budgets */}
        {categoryBudgetItems.length > 0 && (
          <div className="pt-2 border-t border-[var(--border-soft)] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">分类独立周预算</span>
              <button
                onClick={onOpenBudgetSettings}
                className="text-[11px] text-[var(--accent)] font-medium"
              >
                调整
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {categoryBudgetItems.map(({ catId, cat, limit, spent, pct, over }) => (
                <div
                  key={catId}
                  className="p-2.5 rounded-2xl bg-[var(--bg-subtle)] space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5 truncate">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: cat!.color }}
                      />
                      <span className="font-semibold truncate">{cat!.name}</span>
                    </div>
                    <span className={`text-[11px] font-medium ${over ? 'text-rose-500' : 'text-[var(--text-secondary)]'}`}>
                      {formatMoney(spent, 'CNY', false)}/{formatMoney(limit, 'CNY', false)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: over ? '#F43F5E' : cat!.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Monthly Savings Vault Compact Card */}
      <div
        onClick={onOpenSavingsVault}
        className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4 shadow-2xs space-y-2.5 cursor-pointer active:scale-[0.99] transition-transform"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <PiggyBank className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold">本月存钱小金库</span>
                {data.savings.reminder.enabled && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-medium">
                    <Bell className="w-2.5 h-2.5" />
                    已设提醒
                  </span>
                )}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                累计总存款 <strong className="text-[var(--text-primary)]">{formatMoney(totalSaved)}</strong>
              </div>
            </div>
          </div>

          <div className="text-right">
            <div className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
              {formatMoney(monthSaved, 'CNY', false)}
              <span className="text-[11px] font-normal text-[var(--text-secondary)]">
                {' '}
                / {formatMoney(savingsGoal, 'CNY', false)}
              </span>
            </div>
            <span className="text-[11px] text-[var(--accent)] font-semibold">打卡 / 设提醒 ›</span>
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

      {/* Empty State or Daily Stream */}
      {groupedDays.length === 0 ? (
        <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[var(--accent)]/10 text-[var(--accent)] flex items-center justify-center mx-auto">
            <Sparkles className="w-6 h-6" />
          </div>
          <div className="text-sm font-semibold">这一周还没有记账记录</div>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            点击底部中间的「＋」按钮，3 秒记下一笔早午晚餐或日用开销吧。
          </p>
          <div className="pt-2 flex items-center justify-center gap-2.5">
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
        <div className="space-y-3">
          {groupedDays.map((group) => (
            <div
              key={group.date}
              className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] overflow-hidden shadow-2xs"
            >
              {/* Day Header */}
              <div className="px-4 py-2.5 bg-[var(--bg-subtle)]/60 border-b border-[var(--border-soft)] flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-[var(--text-primary)]">
                    {group.date.slice(5).replace('-', '月')}日
                  </span>
                  <span className="text-[var(--text-secondary)]">
                    {group.date === todayStr ? '今天' : getWeekdayCN(group.date)}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-[var(--text-secondary)]">
                  {group.dayIncome > 0 && (
                    <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                      收 +{formatMoney(group.dayIncome)}
                    </span>
                  )}
                  {group.dayExpense > 0 && (
                    <span>支 {formatMoney(group.dayExpense)}</span>
                  )}
                </div>
              </div>

              {/* Day Transactions */}
              <div className="divide-y divide-[var(--border-soft)]">
                {group.items.map((tx) => {
                  const cat = catMap.get(tx.categoryId);
                  const pm = tx.paymentMethodId ? pmMap.get(tx.paymentMethodId) : undefined;
                  return (
                    <button
                      key={tx.id}
                      onClick={() => onEditTx(tx)}
                      className="w-full px-4 py-3 flex items-center justify-between hover:bg-[var(--bg-subtle)]/40 active:bg-[var(--bg-subtle)] transition-colors text-left"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-10 h-10 rounded-2xl flex items-center justify-center text-white shrink-0 shadow-2xs"
                          style={{ backgroundColor: cat?.color || '#98A0AE' }}
                        >
                          <DynamicIcon name={cat?.icon || 'MoreHorizontal'} className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-semibold truncate">
                              {cat?.name || '未分类'}
                            </span>
                            {tx.subscriptionId && (
                              <span className="px-1.5 py-0.5 rounded-md bg-[var(--accent)]/12 text-[var(--accent)] text-[10px] font-semibold shrink-0">
                                自动扣费
                              </span>
                            )}
                            {pm && (
                              <span
                                className="px-1.5 py-0.5 rounded-md text-[10px] font-medium shrink-0"
                                style={{
                                  backgroundColor: `${pm.color}1F`,
                                  color: pm.color,
                                }}
                              >
                                {pm.name}
                              </span>
                            )}
                          </div>
                          {tx.note && (
                            <div className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                              {tx.note}
                            </div>
                          )}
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
              </div>
            </div>
          ))}
        </div>
      )}

      {isOverBudget && (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-500/20 px-4 py-3 flex items-center gap-2.5 text-xs text-rose-600 dark:text-rose-400">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>本周日常开销已超过周预算 {formatMoney(budgetUsed - weeklyBudget)}，注意适当节流哦。</span>
        </div>
      )}
    </div>
  );
};
