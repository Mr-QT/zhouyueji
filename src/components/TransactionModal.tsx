import React, { useState, useEffect } from 'react';
import { X, Trash2, Calendar, FileText, Plus } from 'lucide-react';
import {
  BalanceAccount,
  BudgetPhaseMode,
  Category,
  IncomeDestination,
  PaymentMethod,
  Transaction,
  TransactionType,
} from '../types';
import { MORANDI_PALETTE, SELECTABLE_ICONS } from '../constants';
import { formatDateYMD, triggerKeyHaptic } from '../utils/dateAndMoney';
import { useBackClose } from '../utils/backStack';
import { DynamicIcon } from './DynamicIcon';
import { ChannelSelectorTrigger } from './ChannelSelectorTrigger';
import { ConfirmState } from './ConfirmDialog';
import { SmartScroll } from './SmartScroll';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  categories: Category[];
  paymentMethods: PaymentMethod[];
  balanceAccounts: BalanceAccount[];
  lastPaymentMethodId: string;
  budgetPhase?: BudgetPhaseMode;
  editingTx: Transaction | null;
  onSave: (tx: Omit<Transaction, 'id' | 'createdAt'>, existingId?: string) => void;
  onDelete?: (id: string) => void;
  onQuickAddCategory?: (cat: Category) => void;
  onQuickAddPaymentMethod?: (pm: PaymentMethod) => void;
  onRequestConfirm?: (cfg: ConfirmState) => void;
}

export const TransactionModal: React.FC<Props> = ({
  isOpen,
  onClose,
  categories,
  paymentMethods,
  balanceAccounts,
  lastPaymentMethodId,
  budgetPhase = 'allowance',
  editingTx,
  onSave,
  onDelete,
  onQuickAddCategory,
  onQuickAddPaymentMethod,
  onRequestConfirm,
}) => {
  const [type, setType] = useState<TransactionType>('expense');
  const [amountStr, setAmountStr] = useState<string>('');
  const [categoryId, setCategoryId] = useState<string>('exp_breakfast');
  const [date, setDate] = useState<string>(formatDateYMD(new Date()));
  const [note, setNote] = useState<string>('');
  const [paymentMethodId, setPaymentMethodId] = useState<string>(lastPaymentMethodId || 'pm_wechat');
  const [incomeDestination, setIncomeDestination] = useState<IncomeDestination>('budget');

  // Level-3 Quick-Add Category Modal state
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState(MORANDI_PALETTE[0]);
  const [newCatIcon, setNewCatIcon] = useState('Coffee');

  const filteredCats = categories.filter((c) => c.type === type);
  useBackClose(isOpen, onClose);
  useBackClose(isQuickAddOpen, () => setIsQuickAddOpen(false));

  useEffect(() => {
    if (!isOpen) return;
    if (editingTx) {
      setType(editingTx.type);
      setAmountStr(String(editingTx.amount));
      setCategoryId(editingTx.categoryId);
      setDate(editingTx.date);
      setNote(editingTx.note || '');
      setPaymentMethodId(editingTx.paymentMethodId || lastPaymentMethodId || 'pm_wechat');
      setIncomeDestination(
        editingTx.incomeDestination ||
          (budgetPhase === 'pocket'
            ? 'pocket'
            : editingTx.categoryId === 'inc_allowance'
            ? 'budget'
            : 'pocket')
      );
    } else {
      setType('expense');
      setAmountStr('');
      const defaultExp = categories.find((c) => c.type === 'expense')?.id || 'exp_breakfast';
      setCategoryId(defaultExp);
      setDate(formatDateYMD(new Date()));
      setNote('');
      setPaymentMethodId(lastPaymentMethodId || 'pm_wechat');
      setIncomeDestination(budgetPhase === 'pocket' ? 'pocket' : 'budget');
    }
  }, [isOpen, editingTx, categories, lastPaymentMethodId, budgetPhase]);

  const handleTypeSwitch = (nextType: TransactionType) => {
    triggerKeyHaptic();
    setType(nextType);
    const first = categories.find((c) => c.type === nextType);
    if (first) {
      setCategoryId(first.id);
      if (nextType === 'income') {
        setIncomeDestination(
          budgetPhase === 'pocket'
            ? 'pocket'
            : first.id === 'inc_allowance'
            ? 'budget'
            : 'pocket'
        );
      }
    }
  };

  const handleSelectCategory = (cat: Category) => {
    triggerKeyHaptic();
    setCategoryId(cat.id);
    if (!editingTx && cat.type === 'income') {
      setIncomeDestination(
        budgetPhase === 'pocket'
          ? 'pocket'
          : cat.id === 'inc_allowance'
          ? 'budget'
          : 'pocket'
      );
    }
    // Only auto-select a category's default channel if that balance/payment channel actually exists
    if (!editingTx && cat.defaultChannelId) {
      const exists =
        paymentMethods.some((p) => p.id === cat.defaultChannelId) ||
        balanceAccounts.some(
          (b) => (b.id === 'bal_campus' ? 'pm_bal_campus' : `pm_${b.id}`) === cat.defaultChannelId
        );
      if (exists) {
        setPaymentMethodId(cat.defaultChannelId);
      }
    }
  };

  const handleKeyTap = (key: string) => {
    triggerKeyHaptic();
    if (key === 'BACK') {
      setAmountStr((prev) => prev.slice(0, -1));
      return;
    }
    if (key === 'CLEAR') {
      setAmountStr('');
      return;
    }
    if (key === '.') {
      if (amountStr.includes('.')) return;
      setAmountStr((prev) => (prev === '' ? '0.' : prev + '.'));
      return;
    }
    if (amountStr.includes('.')) {
      const [, dec] = amountStr.split('.');
      if (dec && dec.length >= 2) return;
    } else if (amountStr.length >= 7) {
      return;
    }
    if (amountStr === '0') {
      setAmountStr(key);
    } else {
      setAmountStr((prev) => prev + key);
    }
  };

  const handleSubmit = () => {
    triggerKeyHaptic();
    const val = parseFloat(amountStr);
    if (isNaN(val) || val <= 0) return;
    const payload: Omit<Transaction, 'id' | 'createdAt'> = {
      type,
      amount: Number(val.toFixed(2)),
      categoryId,
      date,
      note: note.trim(),
      paymentMethodId: paymentMethodId || undefined,
      incomeDestination: type === 'income' ? incomeDestination : undefined,
      subscriptionId: editingTx?.subscriptionId,
      billingPeriodKey: editingTx?.billingPeriodKey,
      originalAmount: editingTx?.originalAmount,
      originalCurrency: editingTx?.originalCurrency,
    };

    if (editingTx && onRequestConfirm) {
      const targetId = editingTx.id;
      onRequestConfirm({
        title: '确认修改该笔账单？',
        message: `将更新为 ¥${payload.amount}（关联余额池如有变动将自动同步修正）。`,
        confirmText: '确认修改',
        variant: 'primary',
        onConfirm: () => {
          onSave(payload, targetId);
          onClose();
        },
      });
      return;
    }

    onSave(payload, editingTx?.id);
    onClose();
  };

  if (!isOpen) return null;

  const selectedCat = categories.find((c) => c.id === categoryId) || filteredCats[0];

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[55] flex items-end justify-center bg-black/45 backdrop-blur-[2px] animate-fadeIn"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl bg-[var(--bg-card)] shadow-2xl border-t border-[var(--border-soft)] flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <div className="flex rounded-full bg-[var(--bg-subtle)] p-1">
            <button
              type="button"
              onClick={() => handleTypeSwitch('expense')}
              className={`px-4 py-1.5 rounded-full text-sm font-semibold transition-all ${
                type === 'expense'
                  ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              花销
            </button>
            <button
              type="button"
              onClick={() => handleTypeSwitch('income')}
              className={`px-4 py-1.5 rounded-full text-sm font-semibold transition-all ${
                type === 'income'
                  ? 'bg-[var(--bg-card)] text-emerald-600 dark:text-emerald-400 shadow-sm'
                  : budgetPhase === 'allowance'
                  ? 'text-[var(--text-secondary)]/70'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {budgetPhase === 'allowance' ? '收入' : '收入'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            {editingTx && onDelete && (
              <button
                type="button"
                onClick={() => {
                  const txId = editingTx.id;
                  const doDel = () => {
                    onDelete(txId);
                    onClose();
                  };
                  if (onRequestConfirm) {
                    onRequestConfirm({
                      title: '确认删除该笔账单？',
                      message: `将删除金额 ¥${editingTx.amount} 的记录（若扣减了余额池将自动退回）。`,
                      onConfirm: doDel,
                    });
                  } else {
                    doDel();
                  }
                }}
                className="p-2 rounded-full text-rose-500 hover:bg-rose-500/10"
                title="删除此笔"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Amount Display Banner */}
        <div className="mx-5 my-2 px-4 py-3 rounded-2xl bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {selectedCat && (
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center text-white shadow-xs shrink-0"
                style={{ backgroundColor: selectedCat.color }}
              >
                <DynamicIcon name={selectedCat.icon} className="w-5 h-5" />
              </div>
            )}
            <span className="font-semibold text-sm truncate">{selectedCat?.name || '选择分类'}</span>
          </div>
          <div className="text-right shrink-0">
            <span className="text-xs text-[var(--text-secondary)] mr-1">¥</span>
            <span
              className={`text-2xl font-bold tracking-tight ${
                type === 'income' ? 'text-emerald-600 dark:text-emerald-400' : 'text-[var(--text-primary)]'
              }`}
            >
              {amountStr || '0.00'}
            </span>
          </div>
        </div>

        {/* Category Grid */}
        <div className="px-5 py-2 overflow-y-auto overscroll-contain touch-pan-y max-h-44 no-scrollbar">
          <div className="grid grid-cols-5 gap-y-3 gap-x-2">
            {filteredCats.map((cat) => {
              const active = cat.id === categoryId;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleSelectCategory(cat)}
                  className="flex flex-col items-center gap-1 min-w-0"
                >
                  <div
                    className={`w-11 h-11 rounded-2xl flex items-center justify-center transition-all ${
                      active ? 'text-white scale-105 shadow-md' : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                    }`}
                    style={active ? { backgroundColor: cat.color } : undefined}
                  >
                    <DynamicIcon name={cat.icon} className="w-5 h-5" />
                  </div>
                  <span
                    className={`text-[11px] truncate max-w-full ${
                      active ? 'font-semibold text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {cat.name}
                  </span>
                </button>
              );
            })}

            {/* Quick-Add New Category Tile (right after 其他花销 / 其他收入!) */}
            {onQuickAddCategory && (
              <button
                type="button"
                onClick={() => {
                  triggerKeyHaptic();
                  setNewCatName('');
                  setNewCatColor(MORANDI_PALETTE[Math.floor(Math.random() * MORANDI_PALETTE.length)]);
                  setNewCatIcon(type === 'income' ? 'Coins' : 'Coffee');
                  setIsQuickAddOpen(true);
                }}
                className="flex flex-col items-center gap-1 min-w-0"
              >
                <div className="w-11 h-11 rounded-2xl border border-dashed border-[var(--accent)]/60 bg-[var(--accent)]/8 text-[var(--accent)] flex items-center justify-center active:scale-95 transition-transform">
                  <Plus className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-semibold text-[var(--accent)] truncate max-w-full">
                  添加
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Date & Unified Channel Selector & Note */}
        <div className="px-5 py-2.5 space-y-2 border-t border-[var(--border-soft)]">
          <div className="flex items-center gap-2 min-w-0">
            {/* Date Picker */}
            <label className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--bg-subtle)] text-xs font-medium cursor-pointer shrink-0">
              <Calendar className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
              <input
                type="date"
                value={date}
                onChange={(e) => e.target.value && setDate(e.target.value)}
                className="bg-transparent outline-none text-xs text-[var(--text-primary)] w-[104px]"
              />
            </label>

            {/* Unified Channel Selector (选择渠道 + current selected channel on right) */}
            <ChannelSelectorTrigger
              compact
              selectedId={paymentMethodId}
              onSelect={(id) => {
                triggerKeyHaptic();
                setPaymentMethodId(id);
              }}
              directMethods={paymentMethods}
              balanceAccounts={balanceAccounts}
              onQuickAddPaymentMethod={onQuickAddPaymentMethod}
            />
          </div>

          {/* Income Destination Switcher (Budget Mode: 计入本周预算 vs 存入零钱池) */}
          {type === 'income' && (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[var(--bg-subtle)] text-[11px]">
              <span className="text-[var(--text-secondary)] font-medium shrink-0">收入去向</span>
              {budgetPhase === 'pocket' ? (
                <span className="font-bold text-amber-600 dark:text-amber-400">
                  自动存入零钱池
                </span>
              ) : (
                <div className="flex items-center rounded-lg bg-[var(--bg-card)] p-0.5 gap-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      triggerKeyHaptic();
                      setIncomeDestination('budget');
                    }}
                    className={`px-2.5 py-1 rounded-md font-bold transition-all ${
                      incomeDestination === 'budget'
                        ? 'bg-[var(--accent)] text-white shadow-2xs'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    计入本周预算
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerKeyHaptic();
                      setIncomeDestination('pocket');
                    }}
                    className={`px-2.5 py-1 rounded-md font-bold transition-all ${
                      incomeDestination === 'pocket'
                        ? 'bg-amber-500 text-white shadow-2xs'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    存入零钱池
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Note input */}
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--bg-subtle)]">
            <FileText className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="写点备注（如：食堂猪脚饭、寝室热水）..."
              className="w-full min-w-0 bg-transparent text-xs outline-none text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
            />
          </div>
        </div>

        {/* Fast Numpad with System Keyboard Haptics */}
        <div className="grid grid-cols-4 gap-2 px-5 pt-1 pb-6 bg-[var(--bg-card)]">
          {['7', '8', '9', 'BACK', '4', '5', '6', 'CLEAR', '1', '2', '3'].map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => handleKeyTap(k)}
              className="h-12 rounded-2xl bg-[var(--bg-subtle)] active:scale-95 text-base font-semibold text-[var(--text-primary)] flex items-center justify-center transition-transform"
            >
              {k === 'BACK' ? '⌫' : k === 'CLEAR' ? '清空' : k}
            </button>
          ))}
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!parseFloat(amountStr)}
            className="row-span-2 rounded-2xl bg-[var(--accent)] disabled:opacity-40 text-white font-bold text-sm shadow-md active:scale-95 transition-all flex flex-col items-center justify-center"
          >
            <span>{editingTx ? '保存' : '完成'}</span>
            <span className="text-[11px] font-normal opacity-85 mt-0.5">记一笔</span>
          </button>
          <button
            type="button"
            onClick={() => handleKeyTap('0')}
            className="col-span-2 h-12 rounded-2xl bg-[var(--bg-subtle)] active:scale-95 text-base font-semibold text-[var(--text-primary)]"
          >
            0
          </button>
          <button
            type="button"
            onClick={() => handleKeyTap('.')}
            className="h-12 rounded-2xl bg-[var(--bg-subtle)] active:scale-95 text-lg font-bold text-[var(--text-primary)]"
          >
            .
          </button>
        </div>
      </div>

      {/* Level-3 Quick-Add Category Modal (Isolated SmartScroll, zero scroll bleed!) */}
      {isQuickAddOpen && onQuickAddCategory && (
        <div
          onClick={() => setIsQuickAddOpen(false)}
          className="fixed inset-0 z-[68] flex items-end justify-center bg-black/50 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl bg-[var(--bg-card)] border-t border-[var(--border-soft)] p-5 space-y-3.5 max-h-[82vh] flex flex-col shadow-2xl"
          >
            <div className="flex items-center justify-between shrink-0">
              <h3 className="text-base font-bold">
                添加新{type === 'income' ? '收入' : '支出'}分类
              </h3>
              <button
                type="button"
                onClick={() => setIsQuickAddOpen(false)}
                className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <div
                className="w-11 h-11 rounded-2xl flex items-center justify-center text-white shrink-0 shadow-xs"
                style={{ backgroundColor: newCatColor }}
              >
                <DynamicIcon name={newCatIcon} className="w-5 h-5" />
              </div>
              <input
                type="text"
                autoFocus
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder={type === 'income' ? '如：奖学金、二手闲置' : '如：宵夜、快递、宠物'}
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-sm font-semibold outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-2 shrink-0">
              {MORANDI_PALETTE.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setNewCatColor(c)}
                  className={`w-6 h-6 rounded-full transition-transform ${
                    newCatColor === c ? 'scale-115 ring-2 ring-[var(--accent)]' : ''
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>

            <SmartScroll className="flex-1" innerClassName="grid grid-cols-8 gap-1.5 pr-0.5 pb-1">
              {SELECTABLE_ICONS.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  onClick={() => setNewCatIcon(ic)}
                  className={`h-9 rounded-xl flex items-center justify-center transition-colors ${
                    newCatIcon === ic
                      ? 'bg-[var(--accent)] text-white shadow-2xs'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  <DynamicIcon name={ic} className="w-4 h-4" />
                </button>
              ))}
            </SmartScroll>

            <button
              type="button"
              disabled={!newCatName.trim()}
              onClick={() => {
                const created: Category = {
                  id: `cat_custom_${Date.now().toString(36)}`,
                  name: newCatName.trim(),
                  type,
                  icon: newCatIcon,
                  color: newCatColor,
                  isSystem: false,
                };
                onQuickAddCategory(created);
                setCategoryId(created.id);
                setIsQuickAddOpen(false);
              }}
              className="w-full py-3 rounded-2xl bg-[var(--accent)] disabled:opacity-40 text-white text-sm font-bold shadow-md shrink-0"
            >
              添加并选中
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
