import React, { useEffect, useRef, useState } from 'react';
import {
  Sun,
  Moon,
  Monitor,
  SlidersHorizontal,
  FolderKanban,
  CreditCard,
  Download,
  Upload,
  Plus,
  Trash2,
  X,
  Sparkles,
  RotateCcw,
  RefreshCw,
  ArrowUpCircle,
} from 'lucide-react';
import {
  AppData,
  BudgetConfig,
  Category,
  PaymentMethod,
  ThemeMode,
  TransactionType,
} from '../types';
import { MORANDI_PALETTE, SELECTABLE_ICONS } from '../constants';
import {
  exportBackupJSON,
  formatMoney,
  validateAndNormalizeBackup,
} from '../utils/dateAndMoney';
import { GITHUB_REPO, getCurrentAppVersion, ReleaseCheckResult } from '../utils/updater';
import { useBackClose } from '../utils/backStack';
import { DynamicIcon } from './DynamicIcon';

interface Props {
  data: AppData;
  openBudgetInitially?: boolean;
  onConsumeBudgetInitial?: () => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onUpdateBudgets: (budgets: BudgetConfig) => void;
  onUpdateCategories: (cats: Category[]) => void;
  onUpdatePaymentMethods: (pms: PaymentMethod[]) => void;
  onImportBackup: (next: AppData) => void;
  onLoadDemoData: () => void;
  onClearAllRecords: () => void;
  onShowToast: (msg: string) => void;
  latestRelease?: ReleaseCheckResult | null;
  checkingUpdate?: boolean;
  onManualCheckUpdate: () => void;
}

export const SettingsTab: React.FC<Props> = ({
  data,
  openBudgetInitially,
  onConsumeBudgetInitial,
  onChangeTheme,
  onUpdateBudgets,
  onUpdateCategories,
  onUpdatePaymentMethods,
  onImportBackup,
  onLoadDemoData,
  onClearAllRecords,
  onShowToast,
  latestRelease,
  checkingUpdate,
  onManualCheckUpdate,
}) => {
  const [activeSheet, setActiveSheet] = useState<'none' | 'budget' | 'categories' | 'payments'>(
    'none'
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (openBudgetInitially) {
      setActiveSheet('budget');
      onConsumeBudgetInitial?.();
    }
  }, [openBudgetInitially, onConsumeBudgetInitial]);

  // Budget form state
  const [weeklyTotalStr, setWeeklyTotalStr] = useState(String(data.budgets.weeklyTotal || ''));
  const [monthlyTotalStr, setMonthlyTotalStr] = useState(String(data.budgets.monthlyTotal || ''));
  const [catBudgets, setCatBudgets] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    Object.entries(data.budgets.categoryWeekly).forEach(([k, v]) => {
      if (v > 0) out[k] = String(v);
    });
    return out;
  });

  // New Category form state
  const [catTabType, setCatTabType] = useState<TransactionType>('expense');
  const [newCatName, setNewCatName] = useState('');
  const [newCatIcon, setNewCatIcon] = useState('Coffee');
  const [newCatColor, setNewCatColor] = useState(MORANDI_PALETTE[0]);

  // New Payment Method form state
  const [newPmName, setNewPmName] = useState('');
  const [newPmColor, setNewPmColor] = useState(MORANDI_PALETTE[6]);
  const [confirmReset, setConfirmReset] = useState(false);

  useBackClose(activeSheet !== 'none', () => setActiveSheet('none'));
  useBackClose(confirmReset, () => setConfirmReset(false));

  const openBudgetSheet = () => {
    setWeeklyTotalStr(String(data.budgets.weeklyTotal || ''));
    setMonthlyTotalStr(String(data.budgets.monthlyTotal || ''));
    const out: Record<string, string> = {};
    Object.entries(data.budgets.categoryWeekly).forEach(([k, v]) => {
      if (v > 0) out[k] = String(v);
    });
    setCatBudgets(out);
    setActiveSheet('budget');
  };

  const handleSaveBudgets = () => {
    const nextCatWeekly: Record<string, number> = {};
    Object.entries(catBudgets).forEach(([catId, valStr]) => {
      const num = parseFloat(valStr);
      if (!isNaN(num) && num > 0) {
        nextCatWeekly[catId] = Number(num.toFixed(2));
      }
    });
    onUpdateBudgets({
      weeklyTotal: Math.max(0, Number(parseFloat(weeklyTotalStr) || 0)),
      monthlyTotal: Math.max(0, Number(parseFloat(monthlyTotalStr) || 0)),
      categoryWeekly: nextCatWeekly,
    });
    setActiveSheet('budget');
    setActiveSheet('none');
    onShowToast('周预算、分类周预算与月预算已保存');
  };

  const handleAddCategory = () => {
    if (!newCatName.trim()) return;
    const newCat: Category = {
      id: `cat_custom_${Date.now().toString(36)}`,
      name: newCatName.trim(),
      type: catTabType,
      icon: newCatIcon,
      color: newCatColor,
      isSystem: false,
    };
    onUpdateCategories([...data.categories, newCat]);
    setNewCatName('');
    onShowToast(`已添加分类「${newCat.name}」`);
  };

  const handleDeleteCategory = (catId: string) => {
    if (catId === 'exp_subscription') {
      onShowToast('固定订阅专用分类不可删除');
      return;
    }
    const remaining = data.categories.filter((c) => c.id !== catId);
    onUpdateCategories(remaining);
    onShowToast('已删除分类');
  };

  const handleAddPayment = () => {
    if (!newPmName.trim()) return;
    const pm: PaymentMethod = {
      id: `pm_custom_${Date.now().toString(36)}`,
      name: newPmName.trim(),
      color: newPmColor,
    };
    onUpdatePaymentMethods([...data.paymentMethods, pm]);
    setNewPmName('');
    onShowToast(`已添加支付渠道「${pm.name}」`);
  };

  const handleExportJSON = async () => {
    const msg = await exportBackupJSON(data);
    onShowToast(msg);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const restored = validateAndNormalizeBackup(String(reader.result));
        onImportBackup(restored);
        onShowToast(`备份恢复成功（含 ${restored.transactions.length} 笔账单）`);
      } catch (err) {
        onShowToast(err instanceof Error ? err.message : '导入失败，请检查 JSON 文件');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const expenseCategories = data.categories.filter(
    (c) => c.type === 'expense' && c.id !== 'exp_subscription'
  );

  const configuredCatCount = Object.values(data.budgets.categoryWeekly).filter((v) => v > 0).length;

  return (
    <div className="pb-28 px-4 pt-3 space-y-4">
      <div>
        <h1 className="text-xl font-bold tracking-tight">设置与数据</h1>
        <p className="text-xs text-[var(--text-secondary)]">纯本地离线存储 · 无广告 · 支持应用内云端更新</p>
      </div>

      {/* In-App Version & GitHub Cloud Update Card */}
      <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4 shadow-2xs flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <ArrowUpCircle className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-bold">周月记 v{getCurrentAppVersion()}</span>
              {latestRelease?.hasUpdate && (
                <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                  新版本 v{latestRelease.latestVersion}
                </span>
              )}
            </div>
            <div className="text-xs text-[var(--text-secondary)] truncate">
              GitHub 在线更新 ({GITHUB_REPO})
            </div>
          </div>
        </div>
        <button
          onClick={onManualCheckUpdate}
          disabled={checkingUpdate}
          className="px-3.5 py-2 rounded-2xl bg-[var(--accent)] text-white text-xs font-bold flex items-center gap-1.5 shrink-0 whitespace-nowrap shadow-2xs active:scale-95 transition-transform disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
          <span>{latestRelease?.hasUpdate ? '立即更新' : '检查更新'}</span>
        </button>
      </div>

      {/* Theme Mode Selector */}
      <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4 shadow-2xs space-y-3">
        <div className="text-xs font-bold text-[var(--text-secondary)]">外观与深色模式</div>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { key: 'light', label: '清爽亮色', Icon: Sun },
              { key: 'dark', label: '柔和深色', Icon: Moon },
              { key: 'system', label: '跟随系统', Icon: Monitor },
            ] as const
          ).map(({ key, label, Icon }) => (
            <button
              key={key}
              onClick={() => onChangeTheme(key)}
              className={`py-2.5 rounded-2xl border text-xs font-semibold flex flex-col items-center gap-1.5 transition-all ${
                data.theme === key
                  ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                  : 'border-[var(--border-soft)] bg-[var(--bg-subtle)]/50 text-[var(--text-secondary)]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Management Entries */}
      <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] divide-y divide-[var(--border-soft)] overflow-hidden shadow-2xs">
        <button
          onClick={openBudgetSheet}
          className="w-full p-4 flex items-center justify-between gap-3 hover:bg-[var(--bg-subtle)]/50 text-left"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#5B6EE1]/12 text-[#5B6EE1] flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold">预算管理中心</div>
              <div className="text-xs text-[var(--text-secondary)]">
                周总预算 {formatMoney(data.budgets.weeklyTotal, 'CNY', false)} · 月总预算{' '}
                {formatMoney(data.budgets.monthlyTotal, 'CNY', false)} · {configuredCatCount} 个分类周预算
              </div>
            </div>
          </div>
          <span className="text-xs text-[var(--accent)] font-semibold shrink-0 whitespace-nowrap">设置</span>
        </button>

        <button
          onClick={() => setActiveSheet('categories')}
          className="w-full p-4 flex items-center justify-between gap-3 hover:bg-[var(--bg-subtle)]/50 text-left"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#DF826C]/15 text-[#DF826C] flex items-center justify-center shrink-0">
              <FolderKanban className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold">收支分类管理</div>
              <div className="text-xs text-[var(--text-secondary)]">
                当前共 {data.categories.length} 个细分分类，支持自定义新增或删减
              </div>
            </div>
          </div>
          <span className="text-xs text-[var(--accent)] font-semibold shrink-0 whitespace-nowrap">管理</span>
        </button>

        <button
          onClick={() => setActiveSheet('payments')}
          className="w-full p-4 flex items-center justify-between gap-3 hover:bg-[var(--bg-subtle)]/50 text-left"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#6AA59A]/15 text-[#6AA59A] flex items-center justify-center shrink-0">
              <CreditCard className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold">支付方式标签</div>
              <div className="text-xs text-[var(--text-secondary)]">
                {data.paymentMethods.map((p) => p.name).slice(0, 4).join(' / ')} 等
              </div>
            </div>
          </div>
          <span className="text-xs text-[var(--accent)] font-semibold shrink-0 whitespace-nowrap">管理</span>
        </button>
      </div>

      {/* Backup & Restore Card */}
      <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4 shadow-2xs space-y-3">
        <div>
          <div className="text-sm font-bold">一键备份与恢复</div>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            导出完整 JSON 备份文件，换手机或重装时一键恢复全部账单、订阅与预算。
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            onClick={handleExportJSON}
            className="py-2.5 px-3 rounded-2xl bg-[var(--accent)] text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs active:scale-97 transition-transform"
          >
            <Download className="w-4 h-4" />
            <span>导出 JSON 备份</span>
          </button>

          <button
            onClick={() => fileInputRef.current?.click()}
            className="py-2.5 px-3 rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold flex items-center justify-center gap-1.5 active:scale-97 transition-transform"
          >
            <Upload className="w-4 h-4 text-[var(--accent)]" />
            <span>导入备份恢复</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>
      </div>

      {/* Demo Data & Clean Reset */}
      <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4 shadow-2xs space-y-3">
        <div className="text-xs font-bold text-[var(--text-secondary)]">数据辅助工具</div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={onLoadDemoData}
            className="flex-1 py-2.5 px-3 rounded-2xl bg-[var(--bg-subtle)] text-xs font-semibold flex items-center justify-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>载入示例数据</span>
          </button>

          {!confirmReset ? (
            <button
              onClick={() => setConfirmReset(true)}
              className="flex-1 py-2.5 px-3 rounded-2xl bg-rose-500/10 text-rose-500 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>清空账单与订阅</span>
            </button>
          ) : (
            <button
              onClick={() => {
                onClearAllRecords();
                setConfirmReset(false);
              }}
              className="flex-1 py-2.5 px-3 rounded-2xl bg-rose-500 text-white text-xs font-bold"
            >
              确认清空全部记录
            </button>
          )}
        </div>
      </div>

      {/* Budget Settings Bottom Sheet */}
      {activeSheet === 'budget' && (
        <div
          onClick={() => setActiveSheet('none')}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl bg-[var(--bg-card)] border-t border-[var(--border-soft)] p-5 space-y-4 max-h-[88vh] flex flex-col"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">周预算 / 分类周预算 / 月预算</h3>
              <button
                onClick={() => setActiveSheet('none')}
                className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                  每周日常总预算 (¥)
                </label>
                <input
                  type="number"
                  value={weeklyTotalStr}
                  onChange={(e) => setWeeklyTotalStr(e.target.value)}
                  placeholder="如 500（0 为不限）"
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-sm font-bold outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                  每月总预算 (¥，含订阅)
                </label>
                <input
                  type="number"
                  value={monthlyTotalStr}
                  onChange={(e) => setMonthlyTotalStr(e.target.value)}
                  placeholder="如 3000（0 为不限）"
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-sm font-bold outline-none"
                />
              </div>
            </div>

            <div className="text-xs font-semibold text-[var(--text-secondary)] pt-1">
              单个分类独立每周预算（留空或 0 表示该分类不单独限额）
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {expenseCategories.map((cat) => (
                <div
                  key={cat.id}
                  className="flex items-center justify-between px-3 py-2 rounded-2xl bg-[var(--bg-subtle)]/65"
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-8 h-8 rounded-xl flex items-center justify-center text-white"
                      style={{ backgroundColor: cat.color }}
                    >
                      <DynamicIcon name={cat.icon} className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-semibold">{cat.name}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-[var(--text-secondary)]">¥</span>
                    <input
                      type="number"
                      value={catBudgets[cat.id] || ''}
                      onChange={(e) =>
                        setCatBudgets((prev) => ({ ...prev, [cat.id]: e.target.value }))
                      }
                      placeholder="不限"
                      className="w-20 px-2.5 py-1.5 rounded-xl bg-[var(--bg-card)] text-right text-xs font-bold outline-none"
                    />
                    <span className="text-[11px] text-[var(--text-secondary)]">/周</span>
                  </div>
                </div>
              ))}
            </div>

            <button
              onClick={handleSaveBudgets}
              className="w-full py-3 rounded-2xl bg-[var(--accent)] text-white text-sm font-bold shadow-md"
            >
              保存预算设置
            </button>
          </div>
        </div>
      )}

      {/* Categories Management Sheet */}
      {activeSheet === 'categories' && (
        <div
          onClick={() => setActiveSheet('none')}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl bg-[var(--bg-card)] border-t border-[var(--border-soft)] p-5 space-y-4 max-h-[88vh] flex flex-col"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">收支分类管理</h3>
              <button
                onClick={() => setActiveSheet('none')}
                className="p-1.5 rounded-full text-[var(--text-secondary)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex rounded-2xl bg-[var(--bg-subtle)] p-1">
              <button
                onClick={() => setCatTabType('expense')}
                className={`flex-1 py-1.5 rounded-xl text-xs font-semibold ${
                  catTabType === 'expense' ? 'bg-[var(--bg-card)] shadow-2xs' : 'text-[var(--text-secondary)]'
                }`}
              >
                支出分类
              </button>
              <button
                onClick={() => setCatTabType('income')}
                className={`flex-1 py-1.5 rounded-xl text-xs font-semibold ${
                  catTabType === 'income' ? 'bg-[var(--bg-card)] shadow-2xs' : 'text-[var(--text-secondary)]'
                }`}
              >
                收入分类
              </button>
            </div>

            {/* Add New Category Box */}
            <div className="p-3 rounded-2xl bg-[var(--bg-subtle)] space-y-2.5">
              <div className="flex items-center gap-2">
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0"
                  style={{ backgroundColor: newCatColor }}
                >
                  <DynamicIcon name={newCatIcon} className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="输入新分类名称（如：宵夜、宠物）"
                  className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-card)] text-xs font-semibold outline-none"
                />
                <button
                  onClick={handleAddCategory}
                  disabled={!newCatName.trim()}
                  className="px-3 py-2 rounded-xl bg-[var(--accent)] disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  新增
                </button>
              </div>
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                {MORANDI_PALETTE.map((c) => (
                  <button
                    key={c}
                    onClick={() => setNewCatColor(c)}
                    className={`w-5 h-5 rounded-full shrink-0 ${
                      newCatColor === c ? 'ring-2 ring-[var(--accent)]' : ''
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                {SELECTABLE_ICONS.slice(0, 16).map((ic) => (
                  <button
                    key={ic}
                    onClick={() => setNewCatIcon(ic)}
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      newCatIcon === ic ? 'bg-[var(--accent)] text-white' : 'bg-[var(--bg-card)]'
                    }`}
                  >
                    <DynamicIcon name={ic} className="w-4 h-4" />
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
              {data.categories
                .filter((c) => c.type === catTabType)
                .map((cat) => (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between px-3 py-2 rounded-2xl bg-[var(--bg-subtle)]/50"
                  >
                    <div className="flex items-center gap-2.5">
                      <div
                        className="w-8 h-8 rounded-xl flex items-center justify-center text-white"
                        style={{ backgroundColor: cat.color }}
                      >
                        <DynamicIcon name={cat.icon} className="w-4 h-4" />
                      </div>
                      <span className="text-xs font-semibold">{cat.name}</span>
                    </div>
                    {cat.id !== 'exp_subscription' && data.categories.filter((x) => x.type === catTabType).length > 2 && (
                      <button
                        onClick={() => handleDeleteCategory(cat.id)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Payment Methods Sheet */}
      {activeSheet === 'payments' && (
        <div
          onClick={() => setActiveSheet('none')}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl bg-[var(--bg-card)] border-t border-[var(--border-soft)] p-5 space-y-4 max-h-[80vh] flex flex-col"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">支付方式 / 扣费卡标签</h3>
              <button
                onClick={() => setActiveSheet('none')}
                className="p-1.5 rounded-full text-[var(--text-secondary)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newPmName}
                onChange={(e) => setNewPmName(e.target.value)}
                placeholder="新增标签（如：招行Visa卡、校园卡）"
                className="flex-1 px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-xs font-semibold outline-none"
              />
              <button
                onClick={handleAddPayment}
                disabled={!newPmName.trim()}
                className="px-4 py-2.5 rounded-2xl bg-[var(--accent)] disabled:opacity-40 text-white text-xs font-bold"
              >
                添加
              </button>
            </div>

            <div className="flex gap-2 overflow-x-auto no-scrollbar">
              {MORANDI_PALETTE.slice(0, 10).map((c) => (
                <button
                  key={c}
                  onClick={() => setNewPmColor(c)}
                  className={`w-6 h-6 rounded-full shrink-0 ${
                    newPmColor === c ? 'ring-2 ring-[var(--accent)]' : ''
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>

            <div className="flex-1 overflow-y-auto space-y-2">
              {data.paymentMethods.map((pm) => (
                <div
                  key={pm.id}
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)]/60"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: pm.color }}
                    />
                    <span className="text-xs font-semibold">{pm.name}</span>
                  </div>
                  {data.paymentMethods.length > 1 && (
                    <button
                      onClick={() =>
                        onUpdatePaymentMethods(data.paymentMethods.filter((x) => x.id !== pm.id))
                      }
                      className="p-1 rounded-lg text-rose-500 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
