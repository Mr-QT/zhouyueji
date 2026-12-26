import React, { useMemo, useState } from 'react';
import {
  Plus,
  RefreshCw,
  KeyRound,
  History,
  X,
  Trash2,
  ArrowUpRight,
  Sliders,
  AlertTriangle,
  Settings,
  Wallet,
} from 'lucide-react';
import { AppData, BalanceAccount, BalanceTemplate, CurrencyCode } from '../types';
import { BALANCE_TEMPLATES, CURRENCY_META, MORANDI_PALETTE, SELECTABLE_ICONS } from '../constants';
import { convertToCNY, formatMoney, getUnifiedChannels, triggerKeyHaptic } from '../utils/dateAndMoney';
import { useBackClose } from '../utils/backStack';
import { useLongPressReorder } from '../utils/useLongPressReorder';
import { DynamicIcon } from './DynamicIcon';
import { ChannelSelectorTrigger } from './ChannelSelectorTrigger';
import { ConfirmState } from './ConfirmDialog';
import { CustomSelect } from './CustomSelect';
import { SmartScroll } from './SmartScroll';

interface Props {
  data: AppData;
  onRechargeBalance: (accountId: string, nativeAmount: number, note: string, sourceChannelName: string) => void;
  onCalibrateBalance: (accountId: string, newNativeBalance: number) => void;
  onUpdateBalanceAccount: (accountId: string, patch: Omit<BalanceAccount, 'id' | 'logs'>) => void;
  onAddBalanceAccount: (acc: Omit<BalanceAccount, 'id' | 'logs'>) => void;
  onDeleteBalanceAccount: (accountId: string) => void;
  onReorderBalanceAccounts: (orderedIds: string[]) => void;
  onSaveDeepSeekKeyAndSync: (apiKey: string) => Promise<void>;
  onRequestConfirm: (cfg: ConfirmState) => void;
  onOpenSettings: () => void;
  syncingDeepSeek: boolean;
}

export const BalancesTab: React.FC<Props> = ({
  data,
  onRechargeBalance,
  onCalibrateBalance,
  onUpdateBalanceAccount,
  onAddBalanceAccount,
  onDeleteBalanceAccount,
  onReorderBalanceAccounts,
  onSaveDeepSeekKeyAndSync,
  onRequestConfirm,
  onOpenSettings,
  syncingDeepSeek,
}) => {
  const [activeAccount, setActiveAccount] = useState<BalanceAccount | null>(null);
  const [sheetMode, setSheetMode] = useState<'recharge' | 'calibrate' | 'logs' | 'deepseek_key'>('recharge');

  // Unified Add / Edit Balance Account Modal (exact same rich form for both!)
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<BalanceAccount | null>(null);

  useBackClose(Boolean(activeAccount), () => setActiveAccount(null));
  useBackClose(isFormModalOpen, () => setIsFormModalOpen(false));

  const [amountStr, setAmountStr] = useState('');
  const [noteStr, setNoteStr] = useState('');
  const [rechargeSourceId, setRechargeSourceId] = useState<string>('pm_wechat');
  const [apiKeyDraft, setApiKeyDraft] = useState('');

  // Unified Add / Edit Balance Pool form state
  const [formName, setFormName] = useState('');
  const [formCurrency, setFormCurrency] = useState<CurrencyCode>('CNY');
  const [formBalanceStr, setFormBalanceStr] = useState('');
  const [formColor, setFormColor] = useState(MORANDI_PALETTE[7]);
  const [formIcon, setFormIcon] = useState('Server');
  const [formPinned, setFormPinned] = useState(false);
  const [formNote, setFormNote] = useState('');
  const [formProvider, setFormProvider] = useState<'standard' | 'deepseek_api' | 'scu_net'>('standard');

  const { draggingId, dragOffsetY, getHandlers, shouldSuppressClick } = useLongPressReorder(
    data.balanceAccounts,
    onReorderBalanceAccounts
  );

  const rates = data.exchangeRates.ratesToCNY;

  const channelMap = useMemo(
    () => getUnifiedChannels(data.paymentMethods, data.balanceAccounts).allMap,
    [data.paymentMethods, data.balanceAccounts]
  );

  const totalBalanceCNY = useMemo(() => {
    const sum = data.balanceAccounts.reduce(
      (acc, b) => acc + Math.max(0, convertToCNY(b.balance, b.currency, rates)),
      0
    );
    return Number(sum.toFixed(2));
  }, [data.balanceAccounts, rates]);

  const liveActive = useMemo(
    () => (activeAccount ? data.balanceAccounts.find((b) => b.id === activeAccount.id) || null : null),
    [activeAccount, data.balanceAccounts]
  );

  const openAccountAction = (
    acc: BalanceAccount,
    mode: 'recharge' | 'calibrate' | 'logs' | 'deepseek_key'
  ) => {
    setActiveAccount(acc);
    setSheetMode(mode);
    setAmountStr(mode === 'calibrate' ? String(acc.balance) : '');
    setNoteStr('');
    setRechargeSourceId(data.paymentMethods[0]?.id || 'pm_wechat');
    setApiKeyDraft(acc.apiKey || '');
  };

  const openCreateForm = (tpl?: BalanceTemplate) => {
    setEditingAccount(null);
    if (tpl) {
      setFormName(tpl.name);
      setFormCurrency(tpl.currency);
      setFormBalanceStr('');
      setFormColor(tpl.color);
      setFormIcon(tpl.icon);
      setFormPinned(Boolean(tpl.pinnedTopLevel));
      setFormNote(tpl.desc || '');
      setFormProvider(tpl.provider || 'standard');
    } else {
      setFormName('');
      setFormCurrency('CNY');
      setFormBalanceStr('');
      setFormColor(MORANDI_PALETTE[7]);
      setFormIcon('Wallet');
      setFormPinned(false);
      setFormNote('');
      setFormProvider('standard');
    }
    setIsFormModalOpen(true);
  };

  const openEditForm = (acc: BalanceAccount) => {
    setEditingAccount(acc);
    setFormName(acc.name);
    setFormCurrency(acc.currency);
    setFormBalanceStr(String(acc.balance));
    setFormColor(acc.color);
    setFormIcon(acc.icon);
    setFormPinned(Boolean(acc.pinnedTopLevel));
    setFormNote(acc.note || '');
    setFormProvider(acc.provider || 'standard');
    setIsFormModalOpen(true);
  };

  const handleSaveForm = () => {
    if (!formName.trim()) return;
    const balVal = parseFloat(formBalanceStr);
    const safeBal = isNaN(balVal) ? 0 : Number(balVal.toFixed(2));

    if (editingAccount) {
      const targetAcc = editingAccount;
      onRequestConfirm({
        title: `确认修改「${formName.trim()}」？`,
        message: '将更新该余额池的名称、余额、币种及外观设置。',
        confirmText: '确认修改',
        variant: 'primary',
        onConfirm: () => {
          onUpdateBalanceAccount(targetAcc.id, {
            name: formName.trim(),
            icon: formIcon,
            color: formColor,
            currency: formCurrency,
            balance: safeBal,
            note: formNote.trim() || undefined,
            pinnedTopLevel: formPinned,
            provider: targetAcc.provider,
            apiKey: targetAcc.apiKey,
            grantedBalance: targetAcc.grantedBalance,
            toppedUpBalance: targetAcc.toppedUpBalance,
            lastSyncedBalance: targetAcc.lastSyncedBalance,
            lastSyncTime: targetAcc.lastSyncTime,
          });
          setIsFormModalOpen(false);
        },
      });
      return;
    } else {
      onAddBalanceAccount({
        name: formName.trim(),
        icon: formIcon,
        color: formColor,
        currency: formCurrency,
        balance: safeBal,
        note: formNote.trim() || undefined,
        pinnedTopLevel: formPinned,
        provider: formProvider,
      });
    }
    setIsFormModalOpen(false);
  };

  const handleSubmitRecharge = () => {
    if (!liveActive) return;
    const val = parseFloat(amountStr);
    if (isNaN(val) || val <= 0) return;
    const srcName = channelMap.get(rechargeSourceId)?.name || '微信支付';
    onRechargeBalance(liveActive.id, Number(val.toFixed(2)), noteStr.trim(), srcName);
    setActiveAccount(null);
  };

  const handleSubmitCalibrate = () => {
    if (!liveActive) return;
    const val = parseFloat(amountStr);
    if (isNaN(val)) return;
    const accId = liveActive.id;
    const accName = liveActive.name;
    const nextVal = Number(val.toFixed(2));
    onRequestConfirm({
      title: `确认校准「${accName}」余额？`,
      message: `余额将直接调整为 ${formatMoney(nextVal, liveActive.currency)}，并记入变动流水。`,
      confirmText: '确认校准',
      variant: 'primary',
      onConfirm: () => {
        onCalibrateBalance(accId, nextVal);
        setActiveAccount(null);
      },
    });
  };

  const handleRequestDeleteAccount = (acc: BalanceAccount) => {
    onRequestConfirm({
      title: `确认删除「${acc.name}」？`,
      message: '删除后该余额账户及其充值/扣款流水将被移除（历史消费账单会保留），此操作不可恢复。',
      onConfirm: () => {
        onDeleteBalanceAccount(acc.id);
      },
    });
  };

  const lowBalanceCount = useMemo(() => {
    return data.balanceAccounts.filter((acc) => {
      const pmId = acc.id === 'bal_campus' ? 'pm_bal_campus' : `pm_${acc.id}`;
      const linkedSubs = data.subscriptions.filter(
        (s) => s.status === 'active' && s.paymentMethodId === pmId && s.billingMode !== 'variable'
      );
      const monthlyNeedNative = linkedSubs.reduce((s, sub) => s + sub.amount, 0);
      return (
        (monthlyNeedNative > 0 && acc.balance < monthlyNeedNative) ||
        (acc.id === 'bal_campus' && acc.balance < 15 && acc.balance !== 0) ||
        acc.balance < 0
      );
    }).length;
  }, [data.balanceAccounts, data.subscriptions]);

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Fixed Header (Consistent with Auto-Deduction Tab!) */}
      <div className="shrink-0 px-4 pt-3 pb-2.5 flex items-center justify-between gap-2 bg-[var(--bg-page)]">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight">余额管理</h1>
          <p className="text-xs text-[var(--text-secondary)] truncate">
            充值入池不占周预算
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => openCreateForm()}
            className="flex items-center gap-1 px-3 py-2 rounded-2xl bg-[var(--accent)] text-white text-xs font-semibold shadow-sm whitespace-nowrap active:scale-95 transition-transform"
          >
            <Plus className="w-4 h-4" />
            <span>新增</span>
          </button>
          <button
            onClick={onOpenSettings}
            className="p-2 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-soft)] text-[var(--text-secondary)]"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* SmartScroll Content Area */}
      <SmartScroll
        className="flex-1 px-4"
        innerClassName="pb-3 space-y-3.5"
        scrollLocked={Boolean(draggingId)}
      >
        {/* Redesigned Clean Hero Balance Card */}
        <div className="rounded-3xl bg-gradient-to-br from-[#3E54AC] to-[#655DBB] text-white p-5 shadow-md space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs text-white/80">可用总余额</div>
              <div className="text-3xl font-extrabold tracking-tight mt-1">
                {formatMoney(totalBalanceCNY)}
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-white/18 text-[11px] font-medium shrink-0">
              折合人民币
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-white/15 text-xs">
            <div className="bg-white/12 rounded-2xl px-3 py-2">
              <div className="text-white/75 text-[11px]">余额账户</div>
              <div className="font-bold text-sm mt-0.5">{data.balanceAccounts.length} 个</div>
            </div>
            <div className="bg-white/12 rounded-2xl px-3 py-2">
              <div className="text-white/75 text-[11px]">账户状态</div>
              <div className="font-bold text-sm mt-0.5">
                {data.balanceAccounts.length === 0
                  ? '暂未添加'
                  : lowBalanceCount > 0
                  ? `${lowBalanceCount} 个偏低`
                  : '全部充足'}
              </div>
            </div>
          </div>
        </div>

        {/* Empty State or Click-to-Edit Balance Account Cards */}
        {data.balanceAccounts.length === 0 ? (
          <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-7 text-center space-y-2.5">
            <div className="w-11 h-11 rounded-2xl bg-[var(--accent)]/10 text-[var(--accent)] flex items-center justify-center mx-auto">
              <Wallet className="w-5 h-5" />
            </div>
            <div className="text-sm font-semibold">暂无余额账户</div>
            <p className="text-xs text-[var(--text-secondary)]">
              点击右上角「新增」可一键添加校园卡、DeepSeek、云服务器等常用账户。
            </p>
            <button
              onClick={() => openCreateForm()}
              className="mt-1 px-4 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold shadow-sm inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>新增余额账户</span>
            </button>
          </div>
        ) : (
        <div className="space-y-3">
          {data.balanceAccounts.map((acc) => {
            const isDeepSeek = acc.provider === 'deepseek_api';
            const pmId = acc.id === 'bal_campus' ? 'pm_bal_campus' : `pm_${acc.id}`;
            const linkedSubs = data.subscriptions.filter(
              (s) => s.status === 'active' && s.paymentMethodId === pmId && s.billingMode !== 'variable'
            );
            const monthlyNeedNative = linkedSubs.reduce((s, sub) => s + sub.amount, 0);
            const lowBalance =
              (monthlyNeedNative > 0 && acc.balance < monthlyNeedNative) ||
              (acc.id === 'bal_campus' && acc.balance < 15 && acc.balance !== 0) ||
              acc.balance < 0;

            const isDragging = draggingId === acc.id;
            return (
              <div
                key={acc.id}
                {...getHandlers(acc.id)}
                onClick={() => {
                  if (shouldSuppressClick()) return;
                  openEditForm(acc);
                }}
                style={
                  isDragging
                    ? { transform: `translateY(${dragOffsetY}px) scale(1.02)`, zIndex: 30 }
                    : undefined
                }
                className={`rounded-3xl bg-[var(--bg-card)] border p-4 cursor-pointer transition-shadow select-none ${
                  isDragging
                    ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/40 shadow-xl relative'
                    : 'border-[var(--border-soft)] shadow-2xs active:scale-[0.99]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-11 h-11 rounded-2xl flex items-center justify-center text-white shrink-0 shadow-xs"
                      style={{ backgroundColor: acc.color }}
                    >
                      <DynamicIcon name={acc.icon} className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-sm truncate">{acc.name}</span>
                        {isDeepSeek ? (
                          <span className="px-1.5 py-0.5 rounded-md bg-sky-500/12 text-sky-600 dark:text-sky-400 text-[10px] font-bold shrink-0">
                            API 直连
                          </span>
                        ) : acc.pinnedTopLevel ? (
                          <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 text-[10px] font-semibold shrink-0">
                            一级快捷
                          </span>
                        ) : null}
                      </div>

                      <div className="flex items-center flex-wrap gap-1.5 mt-1 text-[11px] text-[var(--text-secondary)]">
                        <span className="truncate">
                          {acc.note
                            ? acc.note
                            : isDeepSeek
                            ? acc.apiKey
                              ? `上次同步 ${acc.lastSyncTime || '已连接'}`
                              : '配置 API Key 自动同步'
                            : monthlyNeedNative > 0
                            ? `月扣 ${formatMoney(monthlyNeedNative, acc.currency)} · 够扣 ${Math.max(
                                0,
                                Math.floor(acc.balance / monthlyNeedNative)
                              )} 个月`
                            : `${CURRENCY_META[acc.currency].label.split(' ')[0]}账户`}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right Balance Column (Aligned with Subscription Card visual style) */}
                  <div className="text-right shrink-0">
                    <div
                      className={`text-base font-extrabold ${
                        acc.balance < 0 ? 'text-rose-500' : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {formatMoney(acc.balance, acc.currency)}
                    </div>
                    {acc.currency !== 'CNY' && (
                      <div className="text-[11px] text-[var(--accent)] font-medium">
                        ≈ {formatMoney(convertToCNY(acc.balance, acc.currency, rates))}
                      </div>
                    )}
                    {monthlyNeedNative > 0 && (
                      <div className="text-[10px] text-[var(--text-secondary)]">
                        够扣 {Math.max(0, Math.floor(acc.balance / monthlyNeedNative))} 期
                      </div>
                    )}
                  </div>
                </div>

                {/* Clean Unified Footer (Matches Auto-Deduction Card aesthetic!) */}
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="mt-3 pt-2.5 border-t border-[var(--border-soft)] flex items-center justify-between gap-2 text-xs"
                >
                  <button
                    onClick={() => openAccountAction(acc, 'logs')}
                    className="flex items-center gap-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] min-w-0"
                  >
                    {lowBalance ? (
                      <span className="flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold whitespace-nowrap">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        余额偏低 · 流水 {acc.logs.length}
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 whitespace-nowrap">
                        <History className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                        流水记录 ({acc.logs.length})
                      </span>
                    )}
                  </button>

                  {isDeepSeek ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => openAccountAction(acc, 'deepseek_key')}
                        className="px-2.5 py-1 rounded-lg bg-[var(--bg-subtle)] text-[var(--text-secondary)] text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
                      >
                        <KeyRound className="w-3 h-3 text-[var(--accent)] shrink-0" />
                        <span>{acc.apiKey ? 'Key' : '配置 Key'}</span>
                      </button>
                      {acc.apiKey && (
                        <button
                          onClick={() => onSaveDeepSeekKeyAndSync(acc.apiKey!)}
                          disabled={syncingDeepSeek}
                          className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white text-[11px] font-bold flex items-center gap-1 whitespace-nowrap shadow-2xs"
                        >
                          <RefreshCw
                            className={`w-3 h-3 shrink-0 ${syncingDeepSeek ? 'animate-spin' : ''}`}
                          />
                          <span>同步</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => openAccountAction(acc, 'calibrate')}
                        className="px-2.5 py-1 rounded-lg bg-[var(--bg-subtle)] text-[var(--text-secondary)] text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
                      >
                        <Sliders className="w-3 h-3 shrink-0" />
                        <span>校准</span>
                      </button>
                      <button
                        onClick={() => openAccountAction(acc, 'recharge')}
                        className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white text-[11px] font-bold flex items-center gap-1 whitespace-nowrap shadow-2xs active:scale-95 transition-transform"
                      >
                        <ArrowUpRight className="w-3 h-3 shrink-0" />
                        <span>充值</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        )}
      </SmartScroll>

      {/* Account Operation Bottom Sheet (Recharge / Calibrate / Logs / DeepSeek Key) */}
      {liveActive && (
        <div
          onClick={() => setActiveAccount(null)}
          className="fixed inset-0 z-[60] flex items-end justify-center bg-black/45 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl bg-[var(--bg-card)] border-t border-[var(--border-soft)] p-5 space-y-4 max-h-[85vh] flex flex-col"
          >
            <div className="flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h3 className="text-base font-bold truncate">
                  {liveActive.name} ·{' '}
                  {sheetMode === 'recharge'
                    ? '余额充值'
                    : sheetMode === 'calibrate'
                    ? '校准真实余额'
                    : sheetMode === 'deepseek_key'
                    ? 'DeepSeek 开放平台接入'
                    : '充值与扣款流水'}
                </h3>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  当前可用余额：{formatMoney(liveActive.balance, liveActive.currency)}
                </p>
              </div>
              <button
                onClick={() => setActiveAccount(null)}
                className="p-1.5 rounded-full text-[var(--text-secondary)] shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {sheetMode === 'recharge' && (
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1.5">
                    充值金额 ({CURRENCY_META[liveActive.currency].symbol} {liveActive.currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={amountStr}
                    onChange={(e) => setAmountStr(e.target.value)}
                    placeholder="输入充值金额（不计入当周花销）"
                    className="w-full min-w-0 px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-base font-extrabold outline-none"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  {(liveActive.currency === 'USD' ? [6, 10, 20, 30, 50] : [30, 50, 100, 200, 300]).map(
                    (preset) => (
                      <button
                        key={preset}
                        onClick={() => {
                          triggerKeyHaptic();
                          setAmountStr(String(preset));
                        }}
                        className="px-3 py-1.5 rounded-xl bg-[var(--bg-subtle)] text-xs font-bold text-[var(--accent)] active:scale-95"
                      >
                        +{CURRENCY_META[liveActive.currency].symbol}
                        {preset}
                      </button>
                    )
                  )}
                </div>

                <div>
                  <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1.5">
                    本次充值的支付方式
                  </label>
                  <ChannelSelectorTrigger
                    selectedId={rechargeSourceId}
                    onSelect={setRechargeSourceId}
                    directMethods={data.paymentMethods}
                    balanceAccounts={[]}
                  />
                </div>

                <input
                  type="text"
                  value={noteStr}
                  onChange={(e) => setNoteStr(e.target.value)}
                  placeholder="备注（如：圈存机充值 / 官网充值）"
                  className="w-full min-w-0 px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-xs outline-none"
                />

                <button
                  onClick={handleSubmitRecharge}
                  disabled={!parseFloat(amountStr)}
                  className="w-full py-3 rounded-2xl bg-[var(--accent)] disabled:opacity-40 text-white text-sm font-bold shadow-md"
                >
                  确认充值入池
                </button>
              </div>
            )}

            {sheetMode === 'calibrate' && (
              <div className="space-y-3">
                <p className="text-xs text-[var(--text-secondary)]">
                  输入当前真实剩余金额进行对齐（不会产生虚假花销账单）：
                </p>
                <input
                  type="number"
                  step="0.01"
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  placeholder="输入当前真实剩余金额"
                  className="w-full min-w-0 px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-base font-extrabold outline-none"
                />
                <button
                  onClick={handleSubmitCalibrate}
                  className="w-full py-3 rounded-2xl bg-[var(--accent)] text-white text-sm font-bold shadow-md"
                >
                  保存真实余额
                </button>
              </div>
            )}

            {sheetMode === 'deepseek_key' && (
              <div className="space-y-3">
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  填入来自 <strong>platform.deepseek.com</strong> 的 API Key（仅存本机），自动获取实时余额并统计月度用量。
                </p>
                <input
                  type="password"
                  value={apiKeyDraft}
                  onChange={(e) => setApiKeyDraft(e.target.value)}
                  placeholder="sk-..."
                  className="w-full min-w-0 px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-xs font-mono outline-none"
                />
                <button
                  onClick={async () => {
                    await onSaveDeepSeekKeyAndSync(apiKeyDraft);
                    setActiveAccount(null);
                  }}
                  disabled={!apiKeyDraft.trim() || syncingDeepSeek}
                  className="w-full py-3 rounded-2xl bg-[var(--accent)] disabled:opacity-40 text-white text-xs font-bold shadow-md flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className={`w-4 h-4 ${syncingDeepSeek ? 'animate-spin' : ''}`} />
                  <span>保存 API Key 并立即同步实时余额</span>
                </button>
              </div>
            )}

            {sheetMode === 'logs' && (
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y space-y-2 pr-0.5">
                {liveActive.logs.length === 0 ? (
                  <div className="text-center py-8 text-xs text-[var(--text-secondary)]">
                    暂无充值或扣款记录
                  </div>
                ) : (
                  liveActive.logs.map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)]/60 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{log.note}</div>
                        <div className="text-[10px] text-[var(--text-secondary)]">
                          {log.date} · 余额 {formatMoney(log.balanceAfter, liveActive.currency)}
                        </div>
                      </div>
                      <span
                        className={`font-extrabold shrink-0 ${
                          log.amount >= 0 ? 'text-emerald-600 dark:text-emerald-400' : ''
                        }`}
                      >
                        {log.amount >= 0 ? '+' : ''}
                        {formatMoney(log.amount, liveActive.currency)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Unified Add / Edit Prepaid Balance Account Modal (Exact same full options!) */}
      {isFormModalOpen && (
        <div
          onClick={() => setIsFormModalOpen(false)}
          className="fixed inset-0 z-[60] flex items-end justify-center bg-black/45 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl bg-[var(--bg-card)] border-t border-[var(--border-soft)] p-5 space-y-4 max-h-[88vh] flex flex-col"
          >
            <div className="flex items-center justify-between shrink-0">
              <h3 className="text-base font-bold">
                {editingAccount ? `编辑余额账户` : '新增预充值余额账户'}
              </h3>
              <div className="flex items-center gap-1.5">
                {editingAccount && (
                  <button
                    onClick={() => {
                      const target = editingAccount;
                      onRequestConfirm({
                        title: `确认删除「${target.name}」？`,
                        message: '删除后该余额账户及其充值/扣款流水将被移除（历史消费账单会保留），此操作不可恢复。',
                        onConfirm: () => {
                          onDeleteBalanceAccount(target.id);
                          setIsFormModalOpen(false);
                        },
                      });
                    }}
                    className="p-2 rounded-full text-rose-500 hover:bg-rose-500/10"
                    title="删除账户"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  onClick={() => setIsFormModalOpen(false)}
                  className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y space-y-4 pr-0.5">
              {/* Recommended Balance Templates (shown when creating new!) */}
              {!editingAccount && (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                    推荐快捷添加（点击自动填充）
                  </div>
                  <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                    {BALANCE_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.name}
                        type="button"
                        onClick={() => {
                          setFormName(tpl.name);
                          setFormCurrency(tpl.currency);
                          setFormColor(tpl.color);
                          setFormIcon(tpl.icon);
                          setFormPinned(Boolean(tpl.pinnedTopLevel));
                          setFormNote(tpl.desc || '');
                          setFormProvider(tpl.provider || 'standard');
                        }}
                        className="flex items-center gap-2 px-2.5 py-2 rounded-2xl bg-[var(--bg-subtle)]/80 hover:bg-[var(--bg-subtle)] shrink-0 active:scale-95 transition-transform"
                      >
                        <div
                          className="w-7 h-7 rounded-xl flex items-center justify-center text-white shrink-0"
                          style={{ backgroundColor: tpl.color }}
                        >
                          <DynamicIcon name={tpl.icon} className="w-3.5 h-3.5" />
                        </div>
                        <div className="text-left">
                          <div className="text-xs font-bold leading-tight">{tpl.name}</div>
                          <div className="text-[10px] text-[var(--text-secondary)]">
                            {tpl.currency} · {tpl.provider === 'deepseek_api' ? 'API 同步' : '储值'}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2.5">
                <div
                  className="w-11 h-11 rounded-2xl flex items-center justify-center text-white shrink-0"
                  style={{ backgroundColor: formColor }}
                >
                  <DynamicIcon name={formIcon} className="w-5 h-5" />
                </div>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="账户名称（如：云服务器余额、OpenRouter余额）"
                  className="flex-1 min-w-0 px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-xs font-bold outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
                    {editingAccount ? '当前账户余额' : '当前初始余额'}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={formBalanceStr}
                    onChange={(e) => setFormBalanceStr(e.target.value)}
                    placeholder="0.00"
                    className="w-full min-w-0 px-3 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-sm font-bold outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
                    储值币种
                  </label>
                  <CustomSelect
                    title="选择储值币种"
                    value={formCurrency}
                    onChange={(v) => setFormCurrency(v as CurrencyCode)}
                    options={(Object.keys(CURRENCY_META) as CurrencyCode[]).map((c) => ({
                      value: c,
                      label: `${CURRENCY_META[c].flag} ${c}`,
                      subLabel: `${CURRENCY_META[c].label} (${CURRENCY_META[c].symbol})`,
                    }))}
                  />
                </div>
              </div>

              <input
                type="text"
                value={formNote}
                onChange={(e) => setFormNote(e.target.value)}
                placeholder="备注说明（如：食堂三餐与热水扣款 / 每月自动扣费）"
                className="w-full min-w-0 px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-xs outline-none"
              />

              <label className="flex items-center justify-between p-3 rounded-2xl bg-[var(--bg-subtle)]/60 text-xs cursor-pointer">
                <span>在选择渠道列表顶部作为一级快捷项展示</span>
                <input
                  type="checkbox"
                  checked={formPinned}
                  onChange={(e) => setFormPinned(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)]"
                />
              </label>

              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  {MORANDI_PALETTE.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setFormColor(c)}
                      className={`w-6 h-6 rounded-full ${
                        formColor === c ? 'ring-2 ring-offset-1 ring-[var(--accent)]' : ''
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
                <div className="grid grid-cols-8 gap-1.5 max-h-28 overflow-y-auto overscroll-contain touch-pan-y p-0.5">
                  {SELECTABLE_ICONS.slice(0, 40).map((ic) => (
                    <button
                      key={ic}
                      type="button"
                      onClick={() => setFormIcon(ic)}
                      className={`h-8 rounded-xl flex items-center justify-center ${
                        formIcon === ic
                          ? 'bg-[var(--accent)] text-white'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <DynamicIcon name={ic} className="w-4 h-4" />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button
              onClick={handleSaveForm}
              disabled={!formName.trim()}
              className="w-full py-3 rounded-2xl bg-[var(--accent)] disabled:opacity-40 text-white text-sm font-bold shadow-md shrink-0"
            >
              {editingAccount ? '保存修改' : '创建余额账户'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
