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
    } else if (wTotal > 0 && existingSum > wTotal) {
      // Scale down proportionally if previously exceeded cap
      const factor = wTotal / existingSum;
      const scaled: Record<string, number> = {};
      Object.entries(budgets.categoryWeekly).forEach(([k, v]) => {
        if (v > 0) scaled[k] = Math.floor(v * factor);
      });
      setCatBudgets(scaled);
    } else {
      setCatBudgets({ ...budgets.categoryWeekly });
    }
  }, [isOpen, budgets, categories]);

  const weeklyCap = Math.max(0, Number(parseFloat(weeklyTotalStr) || 0));

  // Sum of non-"exp_other" explicitly entered categories, plus automatic remainder into exp_other
  const sumExcludingOther = useMemo(() => {
    return Object.entries(catBudgets)
      .filter(([id]) => id !== 'exp_other')
      .reduce((s, [, val]) => s + (Number(val) || 0), 0);
  }, [catBudgets]);

  const autoOtherRemainder = Math.max(0, Number((weeklyCap - sumExcludingOther).toFixed(2)));
  const totalAllocated = Number((sumExcludingOther + autoOtherRemainder).toFixed(2));

  const handleWeeklyCapChange = (valStr: string) => {
    setWeeklyTotalStr(valStr);
    const nextCap = Math.max(0, parseFloat(valStr) || 0);
    if (nextCap > 0) {
      // Re-allocate meal-first automatically whenever user sets a new weekly total cap!
      setCatBudgets(allocateMealFirstBudgets(nextCap, categories));
    } else {
      setCatBudgets({});
    }
  };

  const handleSmartMealAllocate = () => {
    if (weeklyCap <= 0) {
      onShowToast('请先输入每周日常总预算金额');
      return;
    }
    setCatBudgets(allocateMealFirstBudgets(weeklyCap, categories));
    onShowToast('已按「三餐餐饮优先」自动分配本周预算');
  };

  const handleCatChange = (catId: string, rawStr: string) => {
    if (catId === 'exp_other') return; // exp_other automatically absorbs the remaining buffer up to weeklyCap
    const desired = Math.max(0, parseFloat(rawStr) || 0);
    const othersSum = Object.entries(catBudgets)
      .filter(([id]) => id !== catId && id !== 'exp_other')
      .reduce((s, [, v]) => s + (Number(v) || 0), 0);
    const maxAllowed = Math.max(0, Number((weeklyCap - othersSum).toFixed(2)));
    const clamped = Math.min(desired, maxAllowed);
    if (desired > maxAllowed && weeklyCap > 0) {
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
        if (k !== 'exp_other' && v > 0) {
          finalCatWeekly[k] = Number(v.toFixed(2));
        }
      });
      if (autoOtherRemainder > 0) {
        finalCatWeekly['exp_other'] = autoOtherRemainder;
      }
    }
    const nextConfig: BudgetConfig = {
      weeklyTotal: weeklyCap,
      monthlyTotal: Math.max(0, Number(parseFloat(monthlyTotalStr) || 0)),
      categoryWeekly: finalCatWeekly,
    };
    const commit = () => {
      onSaveBudgets(nextConfig);
      onClose();
      onShowToast('预算设置已保存（各分类总和已对齐周总预算）');
    };
    if (onRequestConfirm) {
      onRequestConfirm({
        title: '确认修改预算设置？',
        message: `周总预算将设为 ¥${weeklyCap}，月总预算将设为 ¥${nextConfig.monthlyTotal}。`,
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
        className="w-full max-w-md rounded-t-3xl bg-[var(--bg-card)] border-t border-[var(--border-soft)] p-5 space-y-3.5 max-h-[90vh] flex flex-col"
      >
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div>
            <h3 className="text-base font-bold">周预算与分类额度分配</h3>
            <p className="text-[11px] text-[var(--text-secondary)]">
              分类额度总和自动等于本周总预算，严控不超上限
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
        <div className="grid grid-cols-2 gap-2.5 shrink-0">
          <div>
            <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
              每周日常总预算上限 (¥)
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

        {/* Smart Meal-First Auto-Allocate Bar */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-[var(--accent)]/10 text-xs shrink-0">
          <div className="min-w-0">
            <span className="font-bold text-[var(--accent)]">
              分类合计：{formatMoney(totalAllocated, 'CNY', false)} / {formatMoney(weeklyCap, 'CNY', false)}
            </span>
            <div className="text-[10px] text-[var(--text-secondary)]">
              未单独指定的余额自动归入「其他花销」机动额度
            </div>
          </div>
          <button
            type="button"
            onClick={handleSmartMealAllocate}
            className="px-2.5 py-1.5 rounded-xl bg-[var(--accent)] text-white text-[11px] font-bold flex items-center gap-1 shrink-0 whitespace-nowrap shadow-2xs active:scale-95"
          >
            <Wand2 className="w-3 h-3 shrink-0" />
            <span>餐饮优先分配</span>
          </button>
        </div>

        {/* Category Budget Rows (ONLY this area scrolls when needed!) */}
        <SmartScroll className="flex-1" innerClassName="space-y-2 pr-0.5">
          {expenseCategories.map((cat) => {
            const isAutoOther = cat.id === 'exp_other';
            const val = isAutoOther ? autoOtherRemainder : catBudgets[cat.id] || 0;
            return (
              <div
                key={cat.id}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-[var(--bg-subtle)]/65"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="w-8 h-8 rounded-xl flex items-center justify-center text-white shrink-0"
                    style={{ backgroundColor: cat.color }}
                  >
                    <DynamicIcon name={cat.icon} className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{cat.name}</div>
                    {isAutoOther && (
                      <div className="text-[10px] text-[var(--accent)]">自动承接剩余机动额度</div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-xs text-[var(--text-secondary)]">¥</span>
                  {isAutoOther ? (
                    <span className="w-20 px-2.5 py-1.5 rounded-xl bg-[var(--bg-card)]/60 text-right text-xs font-extrabold text-[var(--accent)]">
                      {val}
                    </span>
                  ) : (
                    <input
                      type="number"
                      value={val > 0 ? val : ''}
                      onChange={(e) => handleCatChange(cat.id, e.target.value)}
                      placeholder="0"
                      className="w-20 min-w-0 px-2.5 py-1.5 rounded-xl bg-[var(--bg-card)] text-right text-xs font-bold outline-none"
                    />
                  )}
                  <span className="text-[11px] text-[var(--text-secondary)]">/周</span>
                </div>
              </div>
            );
          })}
        </SmartScroll>

        {sumExcludingOther >= weeklyCap && weeklyCap > 0 && (
          <div className="flex items-center gap-1.5 text-[11px] text-amber-600 dark:text-amber-400">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>已达本周总预算上限，如需调高某项请先调低其他项或提高周总预算</span>
          </div>
        )}

        <button
          onClick={handleSave}
          className="w-full py-3 rounded-2xl bg-[var(--accent)] text-white text-sm font-bold shadow-md shrink-0"
        >
          保存预算设置
        </button>
      </div>
    </div>
  );
};
