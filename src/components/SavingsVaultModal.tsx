import React, { useMemo, useState } from 'react';
import {
  X,
  PiggyBank,
  Bell,
  Calculator,
  Plus,
  Trash2,
  CheckCircle2,
  Send,
  Sparkles,
  Target,
} from 'lucide-react';
import { AppData, BudgetConfig, SavingsConfig, SavingsReminderConfig } from '../types';
import {
  allocateMealFirstBudgets,
  formatDateYMD,
  formatMoney,
  formatMonthYM,
  getMonthlyEquivalentCNY,
  getWeekRange,
  syncSavingsReminderToNative,
  triggerKeyHaptic,
  triggerNativeTestNotification,
} from '../utils/dateAndMoney';
import { useBackClose } from '../utils/backStack';
import { ConfirmState } from './ConfirmDialog';
import { CustomSelect } from './CustomSelect';
import { SmartScroll } from './SmartScroll';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  data: AppData;
  weeklyUnspentBuffer: number;
  onUpdateSavings: (next: SavingsConfig) => void;
  onApplyRecommendedBudgets: (nextSavings: SavingsConfig, nextBudgets: BudgetConfig) => void;
  onRequestConfirm: (cfg: ConfirmState) => void;
  onShowToast: (msg: string) => void;
}

const WEEKDAY_LABELS = [
  { val: 1, label: '周一' },
  { val: 2, label: '周二' },
  { val: 3, label: '周三' },
  { val: 4, label: '周四' },
  { val: 5, label: '周五' },
  { val: 6, label: '周六' },
  { val: 7, label: '周日' },
];

export const SavingsVaultModal: React.FC<Props> = ({
  isOpen,
  onClose,
  data,
  weeklyUnspentBuffer,
  onUpdateSavings,
  onApplyRecommendedBudgets,
  onRequestConfirm,
  onShowToast,
}) => {
  useBackClose(isOpen, onClose);

  const [subTab, setSubTab] = useState<'deposit' | 'planner' | 'reminder'>('deposit');

  const [depositStr, setDepositStr] = useState('');
  const [depositNote, setDepositNote] = useState('');

  // Goal & Planner state
  const [goalPeriod, setGoalPeriod] = useState<'monthly' | 'weekly'>(
    data.savings.goalPeriod || 'monthly'
  );
  const [monthlyGoalStr, setMonthlyGoalStr] = useState(String(data.savings.monthlyGoal || 500));
  const [weeklyGoalStr, setWeeklyGoalStr] = useState(String(data.savings.weeklyGoal || 120));
  const [dreamName, setDreamName] = useState(data.savings.targetDreamName || '买苹果手机');
  const [targetTotalStr, setTargetTotalStr] = useState(
    String(data.savings.targetTotalAmount ?? 10000)
  );
  const [incomeStr, setIncomeStr] = useState(String(data.savings.expectedMonthlyIncome || 2000));
  const [weeklyIncomeStr, setWeeklyIncomeStr] = useState(
    String(
      data.savings.expectedWeeklyIncome ??
        Math.round((data.savings.expectedMonthlyIncome || 2000) / 4.33)
    )
  );

  const [remEnabled, setRemEnabled] = useState(data.savings.reminder.enabled);
  const [remMode, setRemMode] = useState<'monthly' | 'weekly'>(data.savings.reminder.mode);
  const [remDayOfMonth, setRemDayOfMonth] = useState(data.savings.reminder.dayOfMonth);
  const [remDayOfWeek, setRemDayOfWeek] = useState(data.savings.reminder.dayOfWeek);
  const [remTime, setRemTime] = useState(
    `${String(data.savings.reminder.hour).padStart(2, '0')}:${String(
      data.savings.reminder.minute
    ).padStart(2, '0')}`
  );

  const currentYM = formatMonthYM(new Date());
  const curWeek = useMemo(() => getWeekRange(new Date()), []);

  const { monthSaved, weekSaved, totalSaved } = useMemo(() => {
    let m = 0;
    let w = 0;
    let total = 0;
    for (const r of data.savings.records) {
      total += r.amount;
      if (r.date.startsWith(currentYM)) m += r.amount;
      if (r.date >= curWeek.startStr && r.date <= curWeek.endStr) w += r.amount;
    }
    return {
      monthSaved: Number(m.toFixed(2)),
      weekSaved: Number(w.toFixed(2)),
      totalSaved: Number(total.toFixed(2)),
    };
  }, [data.savings.records, currentYM, curWeek]);

  const fixedMonthlySubs = useMemo(() => {
    const sum = data.subscriptions
      .filter((s) => s.status === 'active' && s.billingMode !== 'variable')
      .reduce((acc, s) => acc + getMonthlyEquivalentCNY(s, data.exchangeRates.ratesToCNY), 0);
    return Number(sum.toFixed(2));
  }, [data.subscriptions, data.exchangeRates.ratesToCNY]);

  const planCalc = useMemo(() => {
    const inc = Math.max(0, parseFloat(incomeStr) || 0);
    const weeklyInc = Math.max(0, parseFloat(weeklyIncomeStr) || 0);
    const mGoal = Math.max(0, parseFloat(monthlyGoalStr) || 0);
    const wGoal = Math.max(0, parseFloat(weeklyGoalStr) || 0);
    const effectiveMonthlyGoal = goalPeriod === 'weekly' ? Math.round(wGoal * 4.33) : mGoal;
    const totalTarget = Math.max(0, parseFloat(targetTotalStr) || 0);
    const weeklyFixedSubs = Number((fixedMonthlySubs / 4.33).toFixed(2));

    let availableForMonthAllExpenses = 0;
    let rawWeekly = 0;
    if (goalPeriod === 'weekly') {
      rawWeekly = Math.max(0, weeklyInc - wGoal - weeklyFixedSubs);
      availableForMonthAllExpenses = Math.max(0, Math.round((weeklyInc - wGoal) * 4.33));
    } else {
      availableForMonthAllExpenses = Math.max(0, inc - effectiveMonthlyGoal);
      const availableForDaily = Math.max(0, inc - effectiveMonthlyGoal - fixedMonthlySubs);
      rawWeekly = availableForDaily / 4.33;
    }

    const recWeekly = rawWeekly >= 20 ? Math.floor(rawWeekly / 5) * 5 : Math.round(rawWeekly);
    const remainTotal = Math.max(0, totalTarget - totalSaved);
    const periodsNeeded =
      goalPeriod === 'weekly'
        ? wGoal > 0
          ? Math.ceil(remainTotal / wGoal)
          : 0
        : mGoal > 0
        ? Math.ceil(remainTotal / mGoal)
        : 0;
    return {
      inc,
      weeklyInc,
      mGoal,
      wGoal,
      totalTarget,
      weeklyFixedSubs,
      effectiveMonthlyGoal,
      availableForMonthAllExpenses: Math.round(availableForMonthAllExpenses),
      recWeekly,
      periodsNeeded,
    };
  }, [
    incomeStr,
    weeklyIncomeStr,
    monthlyGoalStr,
    weeklyGoalStr,
    goalPeriod,
    targetTotalStr,
    fixedMonthlySubs,
    totalSaved,
  ]);

  if (!isOpen) return null;

  const activePeriod = data.savings.goalPeriod || 'monthly';
  const periodSaved = activePeriod === 'weekly' ? weekSaved : monthSaved;
  const periodGoal =
    activePeriod === 'weekly' ? data.savings.weeklyGoal || 120 : data.savings.monthlyGoal;
  const remainingGoal = Math.max(0, Number((periodGoal - periodSaved).toFixed(2)));
  const goalPct = periodGoal > 0 ? Math.min(100, (periodSaved / periodGoal) * 100) : 0;

  const totalGoal = data.savings.targetTotalAmount || 0;
  const totalGoalPct = totalGoal > 0 ? Math.min(100, (totalSaved / totalGoal) * 100) : 0;
  const estLeftUnits =
    totalGoal > totalSaved && periodGoal > 0
      ? Math.ceil((totalGoal - totalSaved) / periodGoal)
      : 0;

  const handleAddDeposit = () => {
    triggerKeyHaptic();
    const amt = parseFloat(depositStr);
    if (isNaN(amt) || amt <= 0) {
      onShowToast('请先输入有效的存入金额');
      return;
    }
    const nextRecord = {
      id: `sav_${Date.now().toString(36)}`,
      amount: Number(amt.toFixed(2)),
      date: formatDateYMD(new Date()),
      note: depositNote.trim() || '存入小金库',
      createdAt: Date.now(),
    };
    onUpdateSavings({
      ...data.savings,
      records: [nextRecord, ...data.savings.records],
    });
    setDepositStr('');
    setDepositNote('');
    onShowToast(`已打卡存入 ${formatMoney(nextRecord.amount)}！`);
  };

  const handleDeleteRecord = (id: string, amount: number) => {
    onRequestConfirm({
      title: '确认删除存款记录？',
      message: `删除后累计存款将减少 ${formatMoney(amount)}，此操作不可撤销。`,
      onConfirm: () => {
        onUpdateSavings({
          ...data.savings,
          records: data.savings.records.filter((r) => r.id !== id),
        });
        onShowToast('已删除该笔存款记录');
      },
    });
  };

  const handleSaveGoalOnly = () => {
    const nextSav: SavingsConfig = {
      ...data.savings,
      goalPeriod,
      monthlyGoal: planCalc.mGoal,
      weeklyGoal: planCalc.wGoal,
      targetDreamName: dreamName.trim() || '心愿存钱目标',
      targetTotalAmount: planCalc.totalTarget,
      expectedMonthlyIncome: planCalc.inc,
      expectedWeeklyIncome: planCalc.weeklyInc,
    };
    onRequestConfirm({
      title: '确认修改存钱目标？',
      message: '将保存新的周期定存目标与心愿总金额。',
      confirmText: '确认修改',
      variant: 'primary',
      onConfirm: () => {
        onUpdateSavings(nextSav);
        syncSavingsReminderToNative(nextSav.reminder, nextSav.monthlyGoal);
        onShowToast('存钱目标与心愿总金额已保存');
      },
    });
  };

  const handleApplyToBudgets = () => {
    const nextSav: SavingsConfig = {
      ...data.savings,
      goalPeriod,
      monthlyGoal: planCalc.mGoal,
      weeklyGoal: planCalc.wGoal,
      targetDreamName: dreamName.trim() || '心愿存钱目标',
      targetTotalAmount: planCalc.totalTarget,
      expectedMonthlyIncome: planCalc.inc,
      expectedWeeklyIncome: planCalc.weeklyInc,
    };
    const nextBudgets: BudgetConfig = {
      weeklyTotal: planCalc.recWeekly,
      monthlyTotal: planCalc.availableForMonthAllExpenses,
      categoryWeekly: allocateMealFirstBudgets(planCalc.recWeekly, data.categories),
    };
    onRequestConfirm({
      title: '确认修改目标并更新周预算？',
      message: `将保存存钱目标，并把每周总预算调整为 ¥${planCalc.recWeekly}（按餐饮优先分配）。`,
      confirmText: '确认修改',
      variant: 'primary',
      onConfirm: () => {
        onApplyRecommendedBudgets(nextSav, nextBudgets);
        syncSavingsReminderToNative(nextSav.reminder, nextSav.monthlyGoal);
        onShowToast(`已保存目标并将周预算设为 ¥${planCalc.recWeekly}（餐饮优先）`);
      },
    });
  };

  const handleSaveReminder = () => {
    const [hStr, mStr] = remTime.split(':');
    const nextReminder: SavingsReminderConfig = {
      enabled: remEnabled,
      mode: remMode,
      dayOfMonth: Math.min(31, Math.max(1, Number(remDayOfMonth) || 1)),
      dayOfWeek: Math.min(7, Math.max(1, Number(remDayOfWeek) || 7)),
      hour: Math.min(23, Math.max(0, Number(hStr) || 10)),
      minute: Math.min(59, Math.max(0, Number(mStr) || 0)),
    };
    const nextSav: SavingsConfig = {
      ...data.savings,
      reminder: nextReminder,
    };
    onRequestConfirm({
      title: '确认修改存钱提醒设置？',
      message: remEnabled
        ? `将按设定时间（${remTime}）开启手机系统定时通知。`
        : '将关闭存钱定时系统通知。',
      confirmText: '确认修改',
      variant: 'primary',
      onConfirm: () => {
        onUpdateSavings(nextSav);
        syncSavingsReminderToNative(nextReminder, nextSav.monthlyGoal);
        onShowToast(
          remEnabled
            ? '定时存钱系统通知已开启，后台也能准时提醒'
            : '已关闭存钱定时提醒'
        );
      },
    });
  };

  const handleTestNotification = () => {
    const sentNative = triggerNativeTestNotification(data.savings.monthlyGoal);
    if (sentNative) {
      onShowToast('已发送系统通知，请查看手机顶部通知栏');
    } else {
      onShowToast(`模拟提醒：记得转存存款目标 ¥${periodGoal} 到小金库哦！`);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[58] flex items-end justify-center bg-black/45 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl bg-[var(--bg-card)] border-t border-[var(--border-soft)] p-4 space-y-3 max-h-[90vh] flex flex-col overscroll-contain"
      >
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <PiggyBank className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold truncate">存钱小金库</h3>
              <p className="text-[11px] text-[var(--text-secondary)] truncate">
                周期定存目标 · 心愿总金额追踪
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Dual Progress Summary Banner: Period Goal + Grand Dream Target */}
        <div className="rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white p-4 space-y-3 shadow-sm shrink-0">
          <div className="flex items-end justify-between gap-2">
            <div>
              <div className="text-[11px] text-white/80">
                {activePeriod === 'weekly' ? '本周已存 / 每周目标' : '本月已存 / 每月目标'}
              </div>
              <div className="text-2xl font-extrabold mt-0.5">
                {formatMoney(periodSaved)}
                <span className="text-xs font-normal text-white/80 ml-1">
                  / {formatMoney(periodGoal, 'CNY', false)}
                </span>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-white/80">历史累计存款</div>
              <div className="text-base font-bold">{formatMoney(totalSaved)}</div>
            </div>
          </div>

          {periodGoal > 0 && (
            <div className="space-y-1">
              <div className="h-1.5 w-full rounded-full bg-black/15 overflow-hidden">
                <div
                  className="h-full rounded-full bg-white transition-all duration-300"
                  style={{ width: `${goalPct}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] text-white/85">
                <span>本期达成率 {Math.round((periodSaved / periodGoal) * 100)}%</span>
                <span>
                  {periodSaved >= periodGoal ? '🎉 本期已达标' : `还差 ${formatMoney(remainingGoal)}`}
                </span>
              </div>
            </div>
          )}

          {/* Grand Dream Target Bar (e.g. iPhone ¥10,000) */}
          {totalGoal > 0 && (
            <div className="pt-2.5 border-t border-white/15 space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="flex items-center gap-1 font-semibold truncate">
                  <Target className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{data.savings.targetDreamName || '心愿总目标'}</span>
                </span>
                <span className="font-bold shrink-0">
                  {formatMoney(totalSaved, 'CNY', false)} / {formatMoney(totalGoal, 'CNY', false)} ({totalGoalPct.toFixed(0)}%)
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-black/15 overflow-hidden">
                <div
                  className="h-full rounded-full bg-amber-300 transition-all duration-300"
                  style={{ width: `${totalGoalPct}%` }}
                />
              </div>
              <div className="text-[10px] text-white/85">
                {totalSaved >= totalGoal
                  ? '🏆 恭喜！已攒够心愿总目标金额！'
                  : estLeftUnits > 0
                  ? `按当前${activePeriod === 'weekly' ? '每周' : '每月'}目标，预计还需约 ${estLeftUnits} ${
                      activePeriod === 'weekly' ? '周' : '个月'
                    }达成`
                  : '在「目标与预算」中设置定存计划'}
              </div>
            </div>
          )}
        </div>

        {/* Sub-navigation Tabs */}
        <div className="grid grid-cols-3 rounded-2xl bg-[var(--bg-subtle)] p-1 text-xs shrink-0">
          <button
            onClick={() => setSubTab('deposit')}
            className={`py-2 rounded-xl font-semibold flex items-center justify-center gap-1 transition-all ${
              subTab === 'deposit'
                ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-2xs'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <PiggyBank className="w-3.5 h-3.5" />
            <span>打卡存钱</span>
          </button>
          <button
            onClick={() => setSubTab('planner')}
            className={`py-2 rounded-xl font-semibold flex items-center justify-center gap-1 transition-all ${
              subTab === 'planner'
                ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-2xs'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <Calculator className="w-3.5 h-3.5" />
            <span>目标与预算</span>
          </button>
          <button
            onClick={() => setSubTab('reminder')}
            className={`py-2 rounded-xl font-semibold flex items-center justify-center gap-1 transition-all ${
              subTab === 'reminder'
                ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-2xs'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            <span>定时提醒</span>
          </button>
        </div>

        {/* Tab 1: Deposit Check-in */}
        {subTab === 'deposit' && (
          <SmartScroll className="flex-1" innerClassName="space-y-3 pr-0.5">
            <div className="p-3.5 rounded-2xl bg-[var(--bg-subtle)]/70 space-y-2.5">
              <div>
                <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                  本次存入金额 (¥)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={depositStr}
                  onChange={(e) => setDepositStr(e.target.value)}
                  placeholder="输入存入金额（如 500）"
                  className="w-full min-w-0 px-3.5 py-2.5 rounded-xl bg-[var(--bg-card)] text-base font-extrabold outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[100, 200, 500].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      triggerKeyHaptic();
                      setDepositStr(String(val));
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[var(--bg-card)] text-xs font-bold text-emerald-600 dark:text-emerald-400"
                  >
                    +¥{val}
                  </button>
                ))}
                {remainingGoal > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerKeyHaptic();
                      setDepositStr(String(remainingGoal));
                      setDepositNote(`补齐${activePeriod === 'weekly' ? '本周' : '本月'}存款目标`);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[11px] font-semibold"
                  >
                    补齐本期 ¥{remainingGoal}
                  </button>
                )}
                {weeklyUnspentBuffer > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerKeyHaptic();
                      setDepositStr(String(weeklyUnspentBuffer));
                      setDepositNote('周预算省下结余转存');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[var(--accent)]/12 text-[var(--accent)] text-[11px] font-semibold"
                  >
                    存本周余钱 ¥{weeklyUnspentBuffer}
                  </button>
                )}
              </div>

              <input
                type="text"
                value={depositNote}
                onChange={(e) => setDepositNote(e.target.value)}
                placeholder="备注（如：转入银行卡定期 / 余额宝）"
                className="w-full min-w-0 px-3 py-2 rounded-xl bg-[var(--bg-card)] text-xs outline-none"
              />

              <button
                type="button"
                onClick={handleAddDeposit}
                disabled={!parseFloat(depositStr) || parseFloat(depositStr) <= 0}
                className="w-full py-3 rounded-xl bg-emerald-600 disabled:opacity-40 text-white text-sm font-bold flex items-center justify-center gap-1.5 shadow-sm active:scale-98 transition-all"
              >
                <Plus className="w-4 h-4" />
                <span>确认存入小金库</span>
              </button>
            </div>

            <div className="text-xs font-bold text-[var(--text-secondary)]">存钱打卡记录</div>
            {data.savings.records.length === 0 ? (
              <div className="text-center py-3 text-xs text-[var(--text-secondary)]">
                暂无打卡记录，输入金额点击「确认存入小金库」即可记录
              </div>
            ) : (
              <div className="space-y-2">
                {data.savings.records.map((rec) => (
                  <div
                    key={rec.id}
                    className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)]/50"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{rec.note}</div>
                        <div className="text-[10px] text-[var(--text-secondary)]">{rec.date}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                        +{formatMoney(rec.amount)}
                      </span>
                      <button
                        onClick={() => handleDeleteRecord(rec.id, rec.amount)}
                        className="p-1 rounded-lg text-[var(--text-secondary)] hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SmartScroll>
        )}

        {/* Tab 2: Period Goal (Weekly/Monthly) + Grand Target + Reverse Budget */}
        {subTab === 'planner' && (
          <SmartScroll className="flex-1" innerClassName="space-y-3.5 pr-0.5">
            {/* Grand Target Box */}
            <div className="p-3.5 rounded-2xl bg-[var(--bg-subtle)]/70 space-y-2.5">
              <div className="text-xs font-bold flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <Target className="w-4 h-4 shrink-0" />
                <span>预期总目标（心愿储蓄）</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-[var(--text-secondary)] block mb-1">
                    心愿名称
                  </label>
                  <input
                    type="text"
                    value={dreamName}
                    onChange={(e) => setDreamName(e.target.value)}
                    placeholder="如：买苹果手机"
                    className="w-full min-w-0 px-3 py-2 rounded-xl bg-[var(--bg-card)] text-xs font-bold outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[var(--text-secondary)] block mb-1">
                    预期总金额 (¥)
                  </label>
                  <input
                    type="number"
                    value={targetTotalStr}
                    onChange={(e) => setTargetTotalStr(e.target.value)}
                    placeholder="如 10000"
                    className="w-full min-w-0 px-3 py-2 rounded-xl bg-[var(--bg-card)] text-xs font-extrabold outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Period Savings Goal Switcher: Monthly vs Weekly */}
            <div className="space-y-2">
              <div className="grid grid-cols-2 rounded-2xl bg-[var(--bg-subtle)] p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setGoalPeriod('monthly')}
                  className={`py-1.5 rounded-xl font-bold ${
                    goalPeriod === 'monthly'
                      ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-2xs'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  按每月定存目标
                </button>
                <button
                  type="button"
                  onClick={() => setGoalPeriod('weekly')}
                  className={`py-1.5 rounded-xl font-bold ${
                    goalPeriod === 'weekly'
                      ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-2xs'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  按每周定存目标
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {goalPeriod === 'monthly' ? (
                  <div>
                    <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                      每月生活费 / 总收入 (¥)
                    </label>
                    <input
                      type="number"
                      value={incomeStr}
                      onChange={(e) => setIncomeStr(e.target.value)}
                      className="w-full min-w-0 px-3 py-2 rounded-2xl bg-[var(--bg-subtle)] text-sm font-bold outline-none"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                      每周生活费 (¥)
                    </label>
                    <input
                      type="number"
                      value={weeklyIncomeStr}
                      onChange={(e) => setWeeklyIncomeStr(e.target.value)}
                      className="w-full min-w-0 px-3 py-2 rounded-2xl bg-[var(--bg-subtle)] text-sm font-bold outline-none"
                    />
                  </div>
                )}
                {goalPeriod === 'monthly' ? (
                  <div>
                    <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                      预计每月存款目标 (¥)
                    </label>
                    <input
                      type="number"
                      value={monthlyGoalStr}
                      onChange={(e) => setMonthlyGoalStr(e.target.value)}
                      className="w-full min-w-0 px-3 py-2 rounded-2xl bg-[var(--bg-subtle)] text-sm font-bold text-emerald-600 dark:text-emerald-400 outline-none"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                      预计每周存款目标 (¥)
                    </label>
                    <input
                      type="number"
                      value={weeklyGoalStr}
                      onChange={(e) => setWeeklyGoalStr(e.target.value)}
                      className="w-full min-w-0 px-3 py-2 rounded-2xl bg-[var(--bg-subtle)] text-sm font-bold text-emerald-600 dark:text-emerald-400 outline-none"
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-2xl bg-[var(--bg-subtle)]/75 p-4 space-y-2 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-[var(--accent)]">
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>预算与达成周期推算</span>
              </div>
              <div className="space-y-1 text-[var(--text-secondary)]">
                {goalPeriod === 'weekly' ? (
                  <>
                    <div className="flex justify-between">
                      <span>每周生活费</span>
                      <span className="font-semibold text-[var(--text-primary)]">¥{planCalc.weeklyInc}/周</span>
                    </div>
                    <div className="flex justify-between">
                      <span>减去每周定存目标</span>
                      <span className="font-semibold text-emerald-600">-¥{planCalc.wGoal}/周</span>
                    </div>
                    <div className="flex justify-between">
                      <span>减去自动扣费（折合每周）</span>
                      <span className="font-semibold text-[var(--accent)]">-¥{planCalc.weeklyFixedSubs}/周</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex justify-between">
                      <span>每月定存目标</span>
                      <span className="font-semibold text-emerald-600">¥{planCalc.effectiveMonthlyGoal}/月</span>
                    </div>
                    <div className="flex justify-between">
                      <span>减去生效中自动扣费（月均）</span>
                      <span className="font-semibold text-[var(--accent)]">-¥{fixedMonthlySubs}</span>
                    </div>
                  </>
                )}
                {planCalc.totalTarget > 0 && planCalc.periodsNeeded > 0 && (
                  <div className="flex justify-between text-[var(--text-primary)]">
                    <span>达成「{dreamName || '心愿目标'}」预计还需</span>
                    <span className="font-bold">
                      约 {planCalc.periodsNeeded} {goalPeriod === 'weekly' ? '周' : '个月'}
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-1 p-3 rounded-xl bg-[var(--bg-card)] flex items-center justify-between gap-2">
                <span className="font-bold text-xs">推荐每周日常预算上限</span>
                <span className="text-lg font-extrabold text-[var(--accent)] shrink-0">
                  ¥{planCalc.recWeekly}
                  <span className="text-[11px] font-normal text-[var(--text-secondary)]"> / 周</span>
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <button
                onClick={handleApplyToBudgets}
                className="w-full py-3 rounded-2xl bg-[var(--accent)] text-white text-xs font-bold shadow-sm"
              >
                保存目标，并一键设为周预算 (¥{planCalc.recWeekly}/周)
              </button>
              <button
                onClick={handleSaveGoalOnly}
                className="w-full py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-semibold"
              >
                仅保存存钱目标（不改现有周预算）
              </button>
            </div>
          </SmartScroll>
        )}

        {/* Tab 3: Scheduled System Notification Reminder */}
        {subTab === 'reminder' && (
          <SmartScroll className="flex-1" innerClassName="space-y-3.5 pr-0.5">
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[var(--bg-subtle)]/70">
              <div className="min-w-0">
                <div className="text-xs font-bold">开启手机系统定时通知</div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  到设定时间在手机通知栏弹窗提醒存钱
                </div>
              </div>
              <button
                onClick={() => setRemEnabled((v) => !v)}
                className={`w-12 h-7 rounded-full transition-colors p-1 flex items-center shrink-0 ${
                  remEnabled ? 'bg-emerald-500 justify-end' : 'bg-slate-300 dark:bg-slate-600 justify-start'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setRemMode('monthly')}
                  className={`py-2 rounded-xl text-xs font-semibold border ${
                    remMode === 'monthly'
                      ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                      : 'border-[var(--border-soft)] text-[var(--text-secondary)]'
                  }`}
                >
                  每月固定日提醒
                </button>
                <button
                  onClick={() => setRemMode('weekly')}
                  className={`py-2 rounded-xl text-xs font-semibold border ${
                    remMode === 'weekly'
                      ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                      : 'border-[var(--border-soft)] text-[var(--text-secondary)]'
                  }`}
                >
                  每周固定日提醒
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {remMode === 'monthly' ? (
                  <div>
                    <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                      每月几号提醒 (1-31)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      value={remDayOfMonth}
                      onChange={(e) => setRemDayOfMonth(Number(e.target.value))}
                      className="w-full min-w-0 px-3 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-xs font-bold outline-none"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                      每周星期几提醒
                    </label>
                    <CustomSelect
                      title="选择每周提醒日"
                      value={String(remDayOfWeek)}
                      onChange={(v) => setRemDayOfWeek(Number(v))}
                      options={WEEKDAY_LABELS.map((w) => ({
                        value: String(w.val),
                        label: `每${w.label}`,
                      }))}
                    />
                  </div>
                )}

                <div>
                  <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                    提醒时间
                  </label>
                  <input
                    type="time"
                    value={remTime}
                    onChange={(e) => e.target.value && setRemTime(e.target.value)}
                    className="w-full min-w-0 px-3 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-xs font-bold outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <button
                onClick={handleSaveReminder}
                className="w-full py-3 rounded-2xl bg-[var(--accent)] text-white text-xs font-bold shadow-sm"
              >
                保存提醒时间
              </button>
              <button
                onClick={handleTestNotification}
                className="w-full py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>立即发送一条测试通知</span>
              </button>
            </div>
          </SmartScroll>
        )}
      </div>
    </div>
  );
};
