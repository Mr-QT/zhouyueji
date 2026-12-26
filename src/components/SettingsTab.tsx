import React, { useRef, useState } from 'react';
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
import { useLongPressReorder } from '../utils/useLongPressReorder';
import { DynamicIcon } from './DynamicIcon';
import { ConfirmState } from './ConfirmDialog';
import { SmartScroll } from './SmartScroll';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  data: AppData;
  onOpenBudgetModal: () => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onUpdateCategories: (cats: Category[]) => void;
  onUpdatePaymentMethods: (pms: PaymentMethod[]) => void;
  onImportBackup: (next: AppData) => void;
  onResetFactory: () => void;
  onClearAllRecords: () => void;
  onRequestConfirm: (cfg: ConfirmState) => void;
  onShowToast: (msg: string) => void;
  latestRelease?: ReleaseCheckResult | null;
  checkingUpdate?: boolean;
  onManualCheckUpdate: () => void;
}

export const SettingsModal: React.FC<Props> = ({
  isOpen,
  onClose,
  data,
  onOpenBudgetModal,
  onChangeTheme,
  onUpdateCategories,
  onUpdatePaymentMethods,
  onImportBackup,
  onResetFactory,
  onClearAllRecords,
  onRequestConfirm,
  onShowToast,
  latestRelease,
  checkingUpdate,
  onManualCheckUpdate,
}) => {
  const [activeSheet, setActiveSheet] = useState<'none' | 'categories' | 'payments'>('none');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useBackClose(isOpen, onClose);
  useBackClose(activeSheet !== 'none', () => setActiveSheet('none'));

  // Add / Edit Category form state (ALL categories including presets are editable!)
  const [catTabType, setCatTabType] = useState<TransactionType>('expense');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [newCatName, setNewCatName] = useState('');
  const [newCatIcon, setNewCatIcon] = useState('Coffee');
  const [newCatColor, setNewCatColor] = useState(MORANDI_PALETTE[0]);

  // Add / Edit Payment Method form state (ALL payment methods including presets are editable!)
  const [editingPmId, setEditingPmId] = useState<string | null>(null);
  const [newPmName, setNewPmName] = useState('');
  const [newPmColor, setNewPmColor] = useState(MORANDI_PALETTE[6]);

  const filteredCatsForTab = data.categories.filter((c) => c.type === catTabType);

  const handleReorderCategoriesForTab = (orderedIds: string[]) => {
    const map = new Map(filteredCatsForTab.map((c) => [c.id, c]));
    const reorderedTab = orderedIds.map((id) => map.get(id)).filter(Boolean) as Category[];
    const others = data.categories.filter((c) => c.type !== catTabType);
    onUpdateCategories(catTabType === 'expense' ? [...reorderedTab, ...others] : [...others, ...reorderedTab]);
  };

  const handleReorderPaymentMethods = (orderedIds: string[]) => {
    const map = new Map(data.paymentMethods.map((p) => [p.id, p]));
    const next = orderedIds.map((id) => map.get(id)).filter(Boolean) as PaymentMethod[];
    for (const p of data.paymentMethods) {
      if (!orderedIds.includes(p.id)) next.push(p);
    }
    onUpdatePaymentMethods(next);
  };

  const catDrag = useLongPressReorder(filteredCatsForTab, handleReorderCategoriesForTab);
  const pmDrag = useLongPressReorder(data.paymentMethods, handleReorderPaymentMethods);

  if (!isOpen) return null;

  const handleSaveCategory = () => {
    if (!newCatName.trim()) return;
    if (editingCatId) {
      const targetId = editingCatId;
      const nextName = newCatName.trim();
      onRequestConfirm({
        title: `确认修改分类「${nextName}」？`,
        message: '将更新该分类的名称、图标与配色，历史账单将同步显示新样式。',
        confirmText: '确认修改',
        variant: 'primary',
        onConfirm: () => {
          onUpdateCategories(
            data.categories.map((c) =>
              c.id === targetId
                ? { ...c, name: nextName, icon: newCatIcon, color: newCatColor }
                : c
            )
          );
          setEditingCatId(null);
          setNewCatName('');
          onShowToast(`已更新分类「${nextName}」`);
        },
      });
      return;
    }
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

  const handleSavePayment = () => {
    if (!newPmName.trim()) return;
    if (editingPmId) {
      const targetId = editingPmId;
      const nextName = newPmName.trim();
      onRequestConfirm({
        title: `确认修改渠道「${nextName}」？`,
        message: '将更新该支付渠道的名称与配色。',
        confirmText: '确认修改',
        variant: 'primary',
        onConfirm: () => {
          onUpdatePaymentMethods(
            data.paymentMethods.map((p) =>
              p.id === targetId ? { ...p, name: nextName, color: newPmColor } : p
            )
          );
          setEditingPmId(null);
          setNewPmName('');
          onShowToast(`已更新渠道「${nextName}」`);
        },
      });
      return;
    }
    const pm: PaymentMethod = {
      id: `pm_custom_${Date.now().toString(36)}`,
      name: newPmName.trim(),
      color: newPmColor,
      icon: 'CreditCard',
    };
    onUpdatePaymentMethods([...data.paymentMethods, pm]);
    setNewPmName('');
    onShowToast(`已添加直付渠道「${pm.name}」`);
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

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[var(--bg-page)] overflow-hidden">
      {/* Top Bar */}
      <div className="shrink-0 px-4 py-3.5 bg-[var(--bg-card)] border-b border-[var(--border-soft)] flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold">设置与数据备份</h2>
          <p className="text-[11px] text-[var(--text-secondary)]">
            纯本地离线存储 · 支持 1 秒免安装热更
          </p>
        </div>
        <button
          onClick={onClose}
          className="p-2 rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <SmartScroll className="flex-1 max-w-md mx-auto w-full" innerClassName="p-4 pb-6 space-y-4">
        {/* In-App Version & GitHub Cloud Update Card */}
        <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4 shadow-2xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ArrowUpCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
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
            onClick={onOpenBudgetModal}
            className="w-full p-4 flex items-center justify-between gap-3 hover:bg-[var(--bg-subtle)]/50 text-left"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-[#5B6EE1]/12 text-[#5B6EE1] flex items-center justify-center shrink-0">
                <SlidersHorizontal className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold">预算管理中心</div>
                <div className="text-xs text-[var(--text-secondary)] truncate">
                  周总预算 {formatMoney(data.budgets.weeklyTotal, 'CNY', false)} · 月总预算{' '}
                  {formatMoney(data.budgets.monthlyTotal, 'CNY', false)}
                </div>
              </div>
            </div>
            <span className="text-xs text-[var(--accent)] font-semibold shrink-0 whitespace-nowrap">
              设置
            </span>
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
                <div className="text-sm font-bold">收支分类管理（60+ 图标）</div>
                <div className="text-xs text-[var(--text-secondary)] truncate">
                  当前共 {data.categories.length} 个细分分类，支持自定义图标与配色
                </div>
              </div>
            </div>
            <span className="text-xs text-[var(--accent)] font-semibold shrink-0 whitespace-nowrap">
              管理
            </span>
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
                <div className="text-sm font-bold">常规直付渠道管理</div>
                <div className="text-xs text-[var(--text-secondary)] truncate">
                  {data.paymentMethods.map((p) => p.name).join(' / ')}
                </div>
              </div>
            </div>
            <span className="text-xs text-[var(--accent)] font-semibold shrink-0 whitespace-nowrap">
              管理
            </span>
          </button>
        </div>

        {/* Backup & Restore Card */}
        <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4 shadow-2xs space-y-3">
          <div>
            <div className="text-sm font-bold">一键备份与恢复</div>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              导出完整 JSON 备份文件，换手机或重装时一键恢复全部账单、余额、订阅与存款。
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              onClick={handleExportJSON}
              className="py-2.5 px-3 rounded-2xl bg-[var(--accent)] text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs active:scale-97 transition-transform"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>导出 JSON 备份</span>
            </button>

            <button
              onClick={() => fileInputRef.current?.click()}
              className="py-2.5 px-3 rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold flex items-center justify-center gap-1.5 active:scale-97 transition-transform"
            >
              <Upload className="w-4 h-4 text-[var(--accent)] shrink-0" />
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

        {/* Factory Reset & Clean Records */}
        <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4 shadow-2xs space-y-3">
          <div className="text-xs font-bold text-[var(--text-secondary)]">数据与重置</div>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              onClick={() =>
                onRequestConfirm({
                  title: '确认恢复初始设置？',
                  message:
                    '将恢复为最新版本的全新初始状态：清空全部记录与余额，并重置预算、分类、支付渠道、汇率与主题，此操作不可撤销（建议先导出 JSON 备份）。',
                  confirmText: '确认恢复',
                  variant: 'danger',
                  onConfirm: onResetFactory,
                })
              }
              className="py-2.5 px-3 rounded-2xl bg-[var(--bg-subtle)] text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
              <span>恢复初始设置</span>
            </button>

            <button
              onClick={() =>
                onRequestConfirm({
                  title: '确认清空全部记录？',
                  message: '仅清空历史账单、自动扣费、存款打卡与余额金额，保留你的自定义分类与设置。',
                  confirmText: '确认清空',
                  variant: 'danger',
                  onConfirm: onClearAllRecords,
                })
              }
              className="py-2.5 px-3 rounded-2xl bg-rose-500/10 text-rose-500 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>清空全部记录</span>
            </button>
          </div>
        </div>
      </SmartScroll>

      {/* Categories Management Sheet (Fixed Image 2 Right-Edge Clipping + 63 Grid Icons!) */}
      {activeSheet === 'categories' && (
        <div
          onClick={() => setActiveSheet('none')}
          className="fixed inset-0 z-[58] flex items-end justify-center bg-black/45 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl bg-[var(--bg-card)] border-t border-[var(--border-soft)] p-5 space-y-3.5 max-h-[90vh] flex flex-col"
          >
            <div className="flex items-center justify-between shrink-0">
              <h3 className="text-base font-bold">收支分类管理</h3>
              <button
                onClick={() => setActiveSheet('none')}
                className="p-1.5 rounded-full text-[var(--text-secondary)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex rounded-2xl bg-[var(--bg-subtle)] p-1 shrink-0">
              <button
                onClick={() => setCatTabType('expense')}
                className={`flex-1 py-1.5 rounded-xl text-xs font-semibold ${
                  catTabType === 'expense'
                    ? 'bg-[var(--bg-card)] shadow-2xs'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                支出分类
              </button>
              <button
                onClick={() => setCatTabType('income')}
                className={`flex-1 py-1.5 rounded-xl text-xs font-semibold ${
                  catTabType === 'income'
                    ? 'bg-[var(--bg-card)] shadow-2xs'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                收入分类
              </button>
            </div>

            {/* Add New Category Box: min-w-0 + prominent unobstructed button + 8-col scrollable icon grid */}
            <div className="p-3.5 rounded-2xl bg-[var(--bg-subtle)] space-y-2.5 shrink-0">
              <div className="flex items-center gap-2">
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 shadow-2xs"
                  style={{ backgroundColor: newCatColor }}
                >
                  <DynamicIcon name={newCatIcon} className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="新分类名称（如：宵夜、快递）"
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[var(--bg-card)] text-xs font-semibold outline-none"
                />
                <button
                  type="button"
                  onClick={handleSaveCategory}
                  disabled={!newCatName.trim()}
                  className="px-3.5 py-2 rounded-xl bg-[var(--accent)] disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1 shrink-0 whitespace-nowrap shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>{editingCatId ? '保存修改' : '保存新增'}</span>
                </button>
              </div>
              {editingCatId && (
                <div className="flex items-center justify-between text-[11px] text-[var(--accent)]">
                  <span>正在编辑选中分类（修改名称/图标/配色后点「保存修改」）</span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCatId(null);
                      setNewCatName('');
                    }}
                    className="underline font-semibold shrink-0"
                  >
                    取消编辑
                  </button>
                </div>
              )}

              {/* Color Palette Wrap Grid (no hidden horizontal clip!) */}
              <div className="flex flex-wrap gap-2 pt-0.5">
                {MORANDI_PALETTE.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewCatColor(c)}
                    className={`w-5 h-5 rounded-full transition-transform ${
                      newCatColor === c ? 'scale-115 ring-2 ring-[var(--accent)]' : ''
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>

              {/* 63 Rich Selectable Icons in 8-column Multi-row Scrollable Grid */}
              <div>
                <div className="text-[10px] text-[var(--text-secondary)] mb-1">
                  点击选择图标（共 {SELECTABLE_ICONS.length} 款，上下滑动查看更多）：
                </div>
                <div className="grid grid-cols-8 gap-1.5 max-h-28 overflow-y-auto overscroll-contain touch-pan-y pr-0.5">
                  {SELECTABLE_ICONS.map((ic) => (
                    <button
                      key={ic}
                      type="button"
                      onClick={() => setNewCatIcon(ic)}
                      className={`h-8 rounded-xl flex items-center justify-center transition-colors ${
                        newCatIcon === ic
                          ? 'bg-[var(--accent)] text-white shadow-2xs'
                          : 'bg-[var(--bg-card)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <DynamicIcon name={ic} className="w-4 h-4" />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Existing Categories List (Tap to edit, long-press 450ms to drag-reorder!) */}
            <SmartScroll
              className="flex-1"
              innerClassName="space-y-1.5 pr-0.5"
              scrollLocked={Boolean(catDrag.draggingId)}
            >
              {filteredCatsForTab.map((cat) => {
                const isDragging = catDrag.draggingId === cat.id;
                return (
                  <div
                    key={cat.id}
                    {...catDrag.getHandlers(cat.id)}
                    onClick={() => {
                      if (catDrag.shouldSuppressClick()) return;
                      setEditingCatId(cat.id);
                      setNewCatName(cat.name);
                      setNewCatIcon(cat.icon);
                      setNewCatColor(cat.color);
                    }}
                    style={
                      isDragging
                        ? { transform: `translateY(${catDrag.dragOffsetY}px) scale(1.02)`, zIndex: 30 }
                        : undefined
                    }
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-2xl cursor-pointer transition-shadow select-none ${
                      isDragging
                        ? 'bg-[var(--bg-card)] ring-2 ring-[var(--accent)] shadow-lg relative'
                        : editingCatId === cat.id
                        ? 'bg-[var(--accent)]/12 ring-1 ring-[var(--accent)]'
                        : 'bg-[var(--bg-subtle)]/50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="w-8 h-8 rounded-xl flex items-center justify-center text-white shrink-0"
                        style={{ backgroundColor: cat.color }}
                      >
                        <DynamicIcon name={cat.icon} className="w-4 h-4" />
                      </div>
                      <span className="text-xs font-semibold truncate">{cat.name}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <span className="text-[10px] text-[var(--text-secondary)] mr-1">点击编辑·长按拖动</span>
                      {cat.id !== 'exp_subscription' &&
                        filteredCatsForTab.length > 2 && (
                          <button
                            onClick={() =>
                              onRequestConfirm({
                                title: `确认删除分类「${cat.name}」？`,
                                message: '删除后该分类不再出现在新增列表里，历史账单记录仍会保留。',
                                onConfirm: () => {
                                  if (editingCatId === cat.id) {
                                    setEditingCatId(null);
                                    setNewCatName('');
                                  }
                                  onUpdateCategories(data.categories.filter((c) => c.id !== cat.id));
                                  onShowToast('已删除分类');
                                },
                              })
                            }
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                    </div>
                  </div>
                );
              })}
            </SmartScroll>
          </div>
        </div>
      )}

      {/* Direct Payment Methods Sheet */}
      {activeSheet === 'payments' && (
        <div
          onClick={() => setActiveSheet('none')}
          className="fixed inset-0 z-[58] flex items-end justify-center bg-black/45 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl bg-[var(--bg-card)] border-t border-[var(--border-soft)] p-5 space-y-4 max-h-[82vh] flex flex-col"
          >
            <div className="flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-bold">常规直付渠道管理</h3>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  储值类账户（如校园卡、云服务器）请在「余额」页管理
                </p>
              </div>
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
                placeholder="新增或点击下方编辑渠道（如：云闪付）"
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-xs font-semibold outline-none"
              />
              <button
                onClick={handleSavePayment}
                disabled={!newPmName.trim()}
                className="px-4 py-2.5 rounded-2xl bg-[var(--accent)] disabled:opacity-40 text-white text-xs font-bold shrink-0 whitespace-nowrap"
              >
                {editingPmId ? '保存修改' : '保存新增'}
              </button>
            </div>
            {editingPmId && (
              <div className="flex items-center justify-between text-[11px] text-[var(--accent)] -mt-2">
                <span>正在编辑选中渠道（可改名称和配色）</span>
                <button
                  type="button"
                  onClick={() => {
                    setEditingPmId(null);
                    setNewPmName('');
                  }}
                  className="underline font-semibold"
                >
                  取消编辑
                </button>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {MORANDI_PALETTE.map((c) => (
                <button
                  key={c}
                  onClick={() => setNewPmColor(c)}
                  className={`w-6 h-6 rounded-full ${
                    newPmColor === c ? 'ring-2 ring-[var(--accent)]' : ''
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>

            <SmartScroll
              className="flex-1"
              innerClassName="space-y-2 pr-0.5"
              scrollLocked={Boolean(pmDrag.draggingId)}
            >
              {data.paymentMethods.map((pm) => {
                const isDragging = pmDrag.draggingId === pm.id;
                return (
                  <div
                    key={pm.id}
                    {...pmDrag.getHandlers(pm.id)}
                    onClick={() => {
                      if (pmDrag.shouldSuppressClick()) return;
                      setEditingPmId(pm.id);
                      setNewPmName(pm.name);
                      setNewPmColor(pm.color);
                    }}
                    style={
                      isDragging
                        ? { transform: `translateY(${pmDrag.dragOffsetY}px) scale(1.02)`, zIndex: 30 }
                        : undefined
                    }
                    className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl cursor-pointer transition-shadow select-none ${
                      isDragging
                        ? 'bg-[var(--bg-card)] ring-2 ring-[var(--accent)] shadow-lg relative'
                        : editingPmId === pm.id
                        ? 'bg-[var(--accent)]/12 ring-1 ring-[var(--accent)]'
                        : 'bg-[var(--bg-subtle)]/60'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0"
                        style={{ backgroundColor: pm.color }}
                      />
                      <span className="text-xs font-semibold truncate">{pm.name}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <span className="text-[10px] text-[var(--text-secondary)] mr-1">点击编辑·长按拖动</span>
                      {data.paymentMethods.length > 1 && (
                        <button
                          onClick={() =>
                            onRequestConfirm({
                              title: `确认删除渠道「${pm.name}」？`,
                              message: '删除后该渠道不再出现在选择列表中，历史账单不受影响。',
                              onConfirm: () => {
                                if (editingPmId === pm.id) {
                                  setEditingPmId(null);
                                  setNewPmName('');
                                }
                                onUpdatePaymentMethods(
                                  data.paymentMethods.filter((x) => x.id !== pm.id)
                                );
                              },
                            })
                          }
                          className="p-1 rounded-lg text-rose-500 hover:bg-rose-500/10 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </SmartScroll>
          </div>
        </div>
      )}
    </div>
  );
};
