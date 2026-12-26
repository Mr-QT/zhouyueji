import React, { useEffect, useMemo, useState } from 'react';
import { X, Wand2, AlertCircle } from 'lucide-react';
import { BudgetConfig, Category } from '../types';
import { allocateMealFirstBudgets, formatMoney } from '../utils/dateAndMoney';
import { useBackClose } from '../utils/backStack';
import { DynamicIcon } from './DynamicIcon';
import { ConfirmState } from './ConfirmDialog';
import { SmartScroll } from './SmartScroll';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  budgets: BudgetConfig;
  categories: Category[];
  onSaveBudgets: (next: BudgetConfig) => void;
  onRequestConfirm?: (cfg: ConfirmState) => void;
  onShowToast: (msg: string) => void;
}

export const BudgetModal: React.FC<Props> = ({
  isOpen,
  onClose,
  budgets,
  categories,
  onSaveBudgets,
  onRequestConfirm,
  onShowToast,
}) => {
  useBackClose(isOpen, onClose);

  const [weeklyTotalStr, setWeeklyTotalStr] = useState(String(budgets.weeklyTotal || 350));
  const [monthlyTotalStr, setMonthlyTotalStr] = useState(String(budgets.monthlyTotal || 1800));
  const [catBudgets, setCatBudgets] = useState<Record<string, number>>({});

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense' && c.id !== 'exp_subscription'),
    [categories]
  );

  useEffect(() => {
    if (!isOpen) return;
    const wTotal = budgets.weeklyTotal || 0;
    setWeeklyTotalStr(String(wTotal || ''));
    setMonthlyTotalStr(String(budgets.monthlyTotal || ''));
    const existingSum = Object.values(budgets.categoryWeekly).reduce((s, v) => s + (v || 0), 0);
    if (wTotal > 0 && existingSum === 0) {
      setCatBudgets(allocateMealFirstBudgets(wTotal, categories));
    } else {
      setCatBudgets({ ...budgets.categoryWeekly });
    }
  }, [isOpen, budgets, categories]);

  const weeklyCap = Math.max(0, Number(parseFloat(weeklyTotalStr) || 0));

  // Real-time allocated & remaining calculation across ALL categories
  const totalAllocated = useMemo(() => {
    const sum = Object.values(catBudgets).reduce((s, val) => s + (Number(val) || 0), 0);
    return Number(sum.toFixed(2));
  }, [catBudgets]);

  const remainingToAllocate = Number((weeklyCap - totalAllocated).toFixed(2));
  const isOverCap = weeklyCap > 0 && remainingToAllocate < 0;

  const handleWeeklyCapChange = (valStr: string) => {
    setWeeklyTotalStr(valStr);
  };

  const handleSmartMealAllocate = () => {
    if (weeklyCap <= 0) {
      onShowToast('请先输入每周日常总预算金额');
      return;
    }
    setCatBudgets(allocateMealFirstBudgets(weeklyCap, categories));
    onShowToast('已按「三餐优先（早:午:晚 = 1:8:8）」分配三餐预算');
  };

  const handleCatChange = (catId: string, rawStr: string) => {
    const desired = Math.max(0, parseFloat(rawStr) || 0);
    const othersSum = Object.entries(catBudgets)
      .filter(([id]) => id !== catId)
      .reduce((s, [, v]) => s + (Number(v) || 0), 0);
    const maxAllowed = Math.max(0, Number((weeklyCap - othersSum).toFixed(2)));
    const clamped = weeklyCap > 0 ? Math.min(desired, maxAllowed) : desired;
    if (weeklyCap > 0 && desired > maxAllowed) {
      onShowToast(`不可超过本周总预算上限（该项最多可设 ¥${maxAllowed}）`);
    }
    setCatBudgets((prev) => ({
      ...prev,
      [catId]: clamped,
    }));
  };

  const handleSave = () => {
    const finalCatWeekly: Record<string, number> = {};
    if (weeklyCap > 0) {
      Object.entries(catBudgets).forEach(([k, v]) => {
        if (v > 0) {
          finalCatWeekly[k] = Number(v.toFixed(2));
        }
      });
    }
    const nextConfig: BudgetConfig = {
      weeklyTotal: weeklyCap,
      monthlyTotal: Math.max(0, Number(parseFloat(monthlyTotalStr) || 0)),
      categoryWeekly: finalCatWeekly,
    };
    const commit = () => {
      onSaveBudgets(nextConfig);
      onClose();
      onShowToast('预算设置已保存');
    };
    if (onRequestConfirm) {
      onRequestConfirm({
        title: '确认修改预算设置？',
        message: `周总预算 ¥${weeklyCap}（已分配 ¥${totalAllocated}，剩余机动 ¥${Math.max(0, remainingToAllocate)}），月总预算 ¥${nextConfig.monthlyTotal}。`,
        confirmText: '确认修改',
        variant: 'primary',
        onConfirm: commit,
      });
    } else {
      commit();
    }
  };

  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/45 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl bg-[var(--bg-card)] border-t border-[var(--border-soft)] p-4 space-y-3 max-h-[90vh] flex flex-col"
      >
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div>
            <h3 className="text-base font-bold">周预算与分类快捷分配</h3>
            <p className="text-[11px] text-[var(--text-secondary)]">
              双列速览 · 实时计算待分配额度
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Weekly & Monthly Total Inputs */}
        <div className="grid grid-cols-2 gap-2 shrink-0">
          <div>
            <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
              每周总预算上限 (¥)
            </label>
            <input
              type="number"
              value={weeklyTotalStr}
              onChange={(e) => handleWeeklyCapChange(e.target.value)}
              placeholder="如 350"
              className="w-full min-w-0 px-3 py-2 rounded-2xl bg-[var(--bg-subtle)] text-sm font-extrabold outline-none"
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
              每月总预算 (¥，含订阅)
            </label>
            <input
              type="number"
              value={monthlyTotalStr}
              onChange={(e) => setMonthlyTotalStr(e.target.value)}
              placeholder="如 1800"
              className="w-full min-w-0 px-3 py-2 rounded-2xl bg-[var(--bg-subtle)] text-sm font-extrabold outline-none"
            />
          </div>
        </div>

        {/* Real-Time Allocation Live Calculator Bar */}
        <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-2xl bg-[var(--accent)]/10 text-xs shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div>
              <div className="text-[10px] text-[var(--text-secondary)]">已分配</div>
              <div className="font-extrabold text-[var(--text-primary)]">
                {formatMoney(totalAllocated, 'CNY', false)}
              </div>
            </div>
            <div className="h-6 w-px bg-[var(--border-soft)]" />
            <div>
              <div className="text-[10px] text-[var(--text-secondary)]">
                {isOverCap ? '已超上限' : '待分配余额'}
              </div>
              <div
                className={`font-extrabold ${
                  isOverCap
                    ? 'text-rose-500'
                    : remainingToAllocate === 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-[var(--accent)]'
                }`}
              >
                {isOverCap
                  ? `-${formatMoney(Math.abs(remainingToAllocate), 'CNY', false)}`
                  : formatMoney(remainingToAllocate, 'CNY', false)}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSmartMealAllocate}
            className="px-2.5 py-1.5 rounded-xl bg-[var(--accent)] text-white text-[11px] font-bold flex items-center gap-1 shrink-0 whitespace-nowrap shadow-2xs active:scale-95"
          >
            <Wand2 className="w-3 h-3 shrink-0" />
            <span>三餐优先分配</span>
          </button>
        </div>

        {/* Compact 2-Column Fast-Scan Category Grid */}
        <SmartScroll className="flex-1" innerClassName="grid grid-cols-2 gap-2 pr-0.5 pb-1">
          {expenseCategories.map((cat) => {
            const val = catBudgets[cat.id] || 0;
            return (
              <div
                key={cat.id}
                className="flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-2xl bg-[var(--bg-subtle)]/70"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <div
                    className="w-7 h-7 rounded-xl flex items-center justify-center text-white shrink-0"
                    style={{ backgroundColor: cat.color }}
                  >
                    <DynamicIcon name={cat.icon} className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-xs font-semibold truncate">{cat.name}</span>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <span className="text-[10px] text-[var(--text-secondary)]">¥</span>
                  <input
                    type="number"
                    value={val > 0 ? val : ''}
                    onChange={(e) => handleCatChange(cat.id, e.target.value)}
                    placeholder="0"
                    className="w-14 min-w-0 px-1.5 py-1 rounded-xl bg-[var(--bg-card)] text-right text-xs font-bold outline-none"
                  />
                </div>
              </div>
            );
          })}
        </SmartScroll>

        {isOverCap && (
          <div className="flex items-center gap-1.5 text-[11px] text-rose-500 shrink-0">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>当前分类总和超出周总预算，请调低部分分类或提高周总预算</span>
          </div>
        )}

        <button
          onClick={handleSave}
          disabled={isOverCap}
          className="w-full py-3 rounded-2xl bg-[var(--accent)] disabled:opacity-40 text-white text-sm font-bold shadow-md shrink-0"
        >
          保存预算设置
        </button>
      </div>
    </div>
  );
};
