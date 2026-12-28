import React, { useMemo } from 'react';
import { X, CalendarClock, SlidersHorizontal } from 'lucide-react';
import { AppData, Category } from '../types';
import {
  formatMoney,
  getEffectiveWeekBudget,
  getRemainingDaysInWeek,
  getWeekRange,
} from '../utils/dateAndMoney';
import { useBackClose } from '../utils/backStack';
import { DynamicIcon } from './DynamicIcon';
import { SmartScroll } from './SmartScroll';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  data: AppData;
  weekAnchor: Date;
  onOpenBudgetEditor: () => void;
}

export const DailyAllowanceModal: React.FC<Props> = ({
  isOpen,
  onClose,
  data,
  weekAnchor,
  onOpenBudgetEditor,
}) => {
  useBackClose(isOpen, onClose);

  const week = useMemo(() => getWeekRange(weekAnchor), [weekAnchor]);
  const remainingDays = useMemo(
    () => getRemainingDaysInWeek(week.startStr, week.endStr, new Date()),
    [week]
  );

  const catMap = useMemo(() => {
    const m = new Map<string, Category>();
    data.categories.forEach((c) => m.set(c.id, c));
    return m;
  }, [data.categories]);

  const { dailySpentTotal, spentByCat } = useMemo(() => {
    let total = 0;
    const byCat: Record<string, number> = {};
    for (const t of data.transactions) {
      if (t.type !== 'expense') continue;
      if (t.date < week.startStr || t.date > week.endStr) continue;
      if (t.subscriptionId || t.categoryId === 'exp_subscription') continue;
      total += t.amount;
      byCat[t.categoryId] = (byCat[t.categoryId] || 0) + t.amount;
    }
    return { dailySpentTotal: Number(total.toFixed(2)), spentByCat: byCat };
  }, [data.transactions, week]);

  const effectiveBudget = useMemo(
    () => getEffectiveWeekBudget(data, week.startStr, week.endStr),
    [data, week]
  );

  const weeklyTotal = effectiveBudget.weeklyTotal;
  const remainingTotal = Math.max(0, Number((weeklyTotal - dailySpentTotal).toFixed(2)));
  const dailyAvailableTotal = Number((remainingTotal / remainingDays).toFixed(2));

  const categoryBreakdown = useMemo(() => {
    const allIds = new Set([
      ...Object.keys(effectiveBudget.categoryWeekly),
      ...Object.keys(spentByCat),
    ]);
    return Array.from(allIds)
      .map((catId) => {
        const cat = catMap.get(catId);
        if (!cat || cat.id === 'exp_subscription') return null;
        const limit = effectiveBudget.categoryWeekly[catId] || 0;
        const spent = Number((spentByCat[catId] || 0).toFixed(2));
        if (limit <= 0 && spent <= 0) return null;
        const rem = Math.max(0, Number((limit - spent).toFixed(2)));
        const perDay = Number((rem / remainingDays).toFixed(1));
        const over = limit > 0 && spent > limit;
        const pct = limit > 0 ? Math.min(100, (spent / limit) * 100) : 100;
        return { cat, limit, spent, rem, perDay, over, pct };
      })
      .filter(Boolean)
      .sort((a, b) => b!.limit - a!.limit) as {
      cat: Category;
      limit: number;
      spent: number;
      rem: number;
      perDay: number;
      over: boolean;
      pct: number;
    }[];
  }, [effectiveBudget.categoryWeekly, spentByCat, catMap, remainingDays]);

  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[58] flex items-end justify-center bg-black/45 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl bg-[var(--bg-card)] border-t border-[var(--border-soft)] p-5 space-y-4 max-h-[88vh] flex flex-col"
      >
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-[var(--accent)]/12 text-[var(--accent)] flex items-center justify-center shrink-0">
              <CalendarClock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold truncate">每日预估可用额度</h3>
              <p className="text-[11px] text-[var(--text-secondary)]">
                本周还剩 <strong>{remainingDays}</strong> 天（含今天）· 动态剩余日均
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={onOpenBudgetEditor}
              className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--accent)] flex items-center gap-1"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>调预算</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-full text-[var(--text-secondary)]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Hero Daily Allowance Banner */}
        <div className="rounded-2xl bg-gradient-to-br from-[#5B6EE1] to-[#7B8CE8] text-white p-4 flex items-center justify-between shrink-0">
          <div>
            <div className="text-[11px] text-white/80">接下来每天平均还能花</div>
            <div className="text-2xl font-extrabold mt-0.5">
              {formatMoney(dailyAvailableTotal)}
              <span className="text-xs font-normal text-white/80"> / 天</span>
            </div>
          </div>
          <div className="text-right text-xs">
            <div className="text-white/80 text-[11px]">本周剩余总预算</div>
            <div className="font-bold text-sm">
              {formatMoney(remainingTotal)} / {formatMoney(weeklyTotal, 'CNY', false)}
            </div>
          </div>
        </div>

        <div className="text-xs font-bold text-[var(--text-secondary)] shrink-0">
          各部分每日可用明细（餐饮优先保障）
        </div>

        {/* Category Per-Day Allowance List */}
        <SmartScroll className="flex-1" innerClassName="space-y-2.5 pr-0.5">
          {categoryBreakdown.map(({ cat, limit, spent, rem, perDay, over, pct }) => (
            <div
              key={cat.id}
              className="p-3 rounded-2xl bg-[var(--bg-subtle)]/65 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="w-8 h-8 rounded-xl flex items-center justify-center text-white shrink-0"
                    style={{ backgroundColor: cat.color }}
                  >
                    <DynamicIcon name={cat.icon} className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{cat.name}</div>
                    <div className="text-[10px] text-[var(--text-secondary)]">
                      本周已花 {formatMoney(spent)} / 限额 {formatMoney(limit, 'CNY', false)}
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  {over ? (
                    <div className="text-xs font-bold text-rose-500">
                      已超支 {formatMoney(spent - limit)}
                    </div>
                  ) : (
                    <>
                      <div className="text-xs font-extrabold text-[var(--accent)]">
                        ¥{perDay}
                        <span className="text-[10px] font-normal text-[var(--text-secondary)]">
                          /天
                        </span>
                      </div>
                      <div className="text-[10px] text-[var(--text-secondary)]">
                        余 {formatMoney(rem)}
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="h-1.5 w-full rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: over ? '#F43F5E' : cat.color,
                  }}
                />
              </div>
            </div>
          ))}
        </SmartScroll>
      </div>
    </div>
  );
};
