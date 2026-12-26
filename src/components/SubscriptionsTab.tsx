import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  RefreshCw,
  Edit3,
  X,
  Trash2,
  PauseCircle,
  PlayCircle,
  Ban,
  Clock,
  CheckCircle2,
  Sparkles,
  Globe,
  Calculator,
  ExternalLink,
  Bot,
  KeyRound,
  Settings,
} from 'lucide-react';
import {
  AppData,
  BillingCycle,
  CurrencyCode,
  ExchangeRateConfig,
  SubscriptionBillingMode,
  SubscriptionItem,
  SubscriptionStatus,
  SubscriptionTemplate,
} from '../types';
import {
  CURRENCY_META,
  MORANDI_PALETTE,
  SELECTABLE_ICONS,
  SUBSCRIPTION_TEMPLATES,
} from '../constants';
import {
  convertSubToCNY,
  convertToCNY,
  fetchLiveExchangeRates,
  formatDateYMD,
  formatMoney,
  formatMonthYM,
  getCycleLabel,
  getEffectiveSubRate,
  getMonthlyEquivalentCNY,
  getNextBillingInfo,
  getUnifiedChannels,
  openPortalUrl,
} from '../utils/dateAndMoney';
import { useBackClose } from '../utils/backStack';
import { useLongPressReorder } from '../utils/useLongPressReorder';
import { DynamicIcon } from './DynamicIcon';
import { ChannelSelectorTrigger } from './ChannelSelectorTrigger';
import { ConfirmState } from './ConfirmDialog';
import { CustomSelect } from './CustomSelect';
import { SmartScroll } from './SmartScroll';

interface ScrapedCampusData {
  balance?: number | null;
  usedHours?: number | null;
  leftHours?: number | null;
  usedFlowMB?: number | null;
  rawPreview?: string;
}

interface Props {
  data: AppData;
  onSaveSubscription: (sub: Omit<SubscriptionItem, 'id' | 'createdAt'>, existingId?: string) => void;
  onDeleteSubscription: (id: string) => void;
  onReorderSubscriptions: (orderedIds: string[]) => void;
  onChangeStatus: (id: string, status: SubscriptionStatus) => void;
  onSettleVariableBill: (sub: SubscriptionItem, actualAmountCNY: number, noteDetail: string) => void;
  onScrapedCampusBalance: (balanceCNY: number) => void;
  onSaveDeepSeekKeyAndSync: (apiKey: string) => Promise<void>;
  syncingDeepSeek: boolean;
  onUpdateExchangeRates: (cfg: ExchangeRateConfig) => void;
  onRequestConfirm: (cfg: ConfirmState) => void;
  onOpenSettings: () => void;
  onShowToast: (msg: string) => void;
}

export const SubscriptionsTab: React.FC<Props> = ({
  data,
  onSaveSubscription,
  onDeleteSubscription,
  onReorderSubscriptions,
  onChangeStatus,
  onSettleVariableBill,
  onScrapedCampusBalance,
  onSaveDeepSeekKeyAndSync,
  syncingDeepSeek,
  onUpdateExchangeRates,
  onRequestConfirm,
  onOpenSettings,
  onShowToast,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | SubscriptionStatus>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSub, setEditingSub] = useState<SubscriptionItem | null>(null);
  const [isRateModalOpen, setIsRateModalOpen] = useState(false);
  const [settlingSub, setSettlingSub] = useState<SubscriptionItem | null>(null);
  const [isDeepSeekModalOpen, setIsDeepSeekModalOpen] = useState(false);
  const [refreshingRates, setRefreshingRates] = useState(false);

  useBackClose(isModalOpen, () => setIsModalOpen(false));
  useBackClose(isRateModalOpen, () => setIsRateModalOpen(false));
  useBackClose(Boolean(settlingSub), () => setSettlingSub(null));
  useBackClose(isDeepSeekModalOpen, () => setIsDeepSeekModalOpen(false));

  // Add/Edit Modal form state
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('Sparkles');
  const [color, setColor] = useState('#687CE8');
  const [billingMode, setBillingMode] = useState<SubscriptionBillingMode>('fixed');
  const [amountStr, setAmountStr] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('CNY');
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [billingMonth, setBillingMonth] = useState<number>(new Date().getMonth() + 1);
  const [billingDay, setBillingDay] = useState<number>(1);
  const [billingEndOfMonth, setBillingEndOfMonth] = useState<boolean>(false);
  const [startMonth, setStartMonth] = useState<string>(formatMonthYM(new Date()));
  const [startDate, setStartDate] = useState<string>(formatDateYMD(new Date()));
  const [paymentMethodId, setPaymentMethodId] = useState<string>(data.lastPaymentMethodId || 'pm_wechat');
  const [status, setStatus] = useState<SubscriptionStatus>('active');
  const [note, setNote] = useState('');
  const [portalUrl, setPortalUrl] = useState('');
  const [freeQuotaStr, setFreeQuotaStr] = useState('');
  const [unitPriceStr, setUnitPriceStr] = useState('');
  const [unitName, setUnitName] = useState('小时');

  // Variable Settlement Modal state
  const [settleUsageStr, setSettleUsageStr] = useState('');
  const [settleFreeStr, setSettleFreeStr] = useState('0');
  const [settlePriceStr, setSettlePriceStr] = useState('0');
  const [settleAmountStr, setSettleAmountStr] = useState('');
  const [scrapedSummary, setScrapedSummary] = useState<string | null>(null);

  // DeepSeek Key modal state
  const deepseekAcc = useMemo(
    () => data.balanceAccounts.find((b) => b.provider === 'deepseek_api' || b.id === 'bal_deepseek'),
    [data.balanceAccounts]
  );
  const [dsKeyDraft, setDsKeyDraft] = useState(deepseekAcc?.apiKey || '');

  const currentYM = formatMonthYM(new Date());

  const deepseekMonthSpent = useMemo(() => {
    const key = `deepseek_usage_${currentYM}`;
    const tx = data.transactions.find((t) => t.billingPeriodKey === key);
    return tx ? tx.amount : 0;
  }, [data.transactions, currentYM]);

  // Listen for Native SCU Campus Network Scraped Result (`window.__onCampusPortalScraped`)
  useEffect(() => {
    (window as any).__onCampusPortalScraped = (scraped: ScrapedCampusData) => {
      if (!scraped) return;
      if (typeof scraped.balance === 'number' && !isNaN(scraped.balance)) {
        onScrapedCampusBalance(scraped.balance);
      }
      // Find active SCU campus network variable item (or auto-target current settlingSub)
      const targetSub =
        settlingSub ||
        data.subscriptions.find(
          (s) => s.billingMode === 'variable' && (s.portalUrl?.includes('scu.edu.cn') || s.name.includes('校园网'))
        );

      const parts: string[] = [];
      if (typeof scraped.usedHours === 'number') parts.push(`已用时长 ${scraped.usedHours} 小时`);
      if (typeof scraped.leftHours === 'number') parts.push(`剩余时长 ${scraped.leftHours} 小时`);
      if (typeof scraped.usedFlowMB === 'number') parts.push(`已用流量 ${scraped.usedFlowMB} MB`);
      if (typeof scraped.balance === 'number') parts.push(`校园网余额 ¥${scraped.balance}`);

      if (targetSub) {
        const fq = targetSub.freeQuota ?? 90;
        const up = targetSub.unitPrice ?? 0.2;
        setSettlingSub(targetSub);
        setSettleFreeStr(String(fq));
        setSettlePriceStr(String(up));
        setScrapedSummary(parts.join(' · ') || '已从页面提取套餐信息');

        if (typeof scraped.usedHours === 'number') {
          setSettleUsageStr(String(scraped.usedHours));
          const over = Math.max(0, scraped.usedHours - fq);
          setSettleAmountStr(String(Number((over * up).toFixed(2))));
        } else if (typeof scraped.leftHours === 'number' && fq > 0) {
          const used = Math.max(0, Number((fq - scraped.leftHours).toFixed(2)));
          setSettleUsageStr(String(used));
          setSettleAmountStr('0');
        }
      } else if (parts.length > 0) {
        onShowToast(`已抓取川大校园网：${parts.join('，')}`);
      }
    };
    return () => {
      delete (window as any).__onCampusPortalScraped;
    };
  }, [data.subscriptions, settlingSub, onScrapedCampusBalance, onShowToast]);

  // Manual rate edit + display currency selector state
  const displayCurrency: CurrencyCode = data.exchangeRates.displayCurrency || 'USD';
  const [draftDisplayCurrency, setDraftDisplayCurrency] = useState<CurrencyCode>(displayCurrency);
  const [draftRates, setDraftRates] = useState<Record<CurrencyCode, string>>({
    CNY: '1',
    USD: String(data.exchangeRates.ratesToCNY.USD),
    HKD: String(data.exchangeRates.ratesToCNY.HKD),
    EUR: String(data.exchangeRates.ratesToCNY.EUR),
    JPY: String(data.exchangeRates.ratesToCNY.JPY),
    GBP: String(data.exchangeRates.ratesToCNY.GBP),
  });

  const rates = data.exchangeRates.ratesToCNY;

  const channelMap = useMemo(
    () => getUnifiedChannels(data.paymentMethods, data.balanceAccounts).allMap,
    [data.paymentMethods, data.balanceAccounts]
  );

  const activeSubs = useMemo(
    () => data.subscriptions.filter((s) => s.status === 'active'),
    [data.subscriptions]
  );

  const monthlyFixedTotal = useMemo(() => {
    const fixedSum = activeSubs
      .filter((s) => s.billingMode !== 'variable')
      .reduce((acc, s) => acc + getMonthlyEquivalentCNY(s, rates), 0);
    const variableSettledSum = activeSubs
      .filter((s) => s.billingMode === 'variable')
      .reduce((acc, s) => {
        const tx = data.transactions.find((t) => t.billingPeriodKey === `${s.id}_${currentYM}`);
        return acc + (tx ? tx.amount : 0);
      }, 0);
    return Number((fixedSum + variableSettledSum + deepseekMonthSpent).toFixed(2));
  }, [activeSubs, rates, data.transactions, currentYM, deepseekMonthSpent]);

  const variableCount = useMemo(
    () => activeSubs.filter((s) => s.billingMode === 'variable').length,
    [activeSubs]
  );

  const yearlyFixedTotal = useMemo(
    () =>
      Number(
        (
          activeSubs
            .filter((s) => s.billingMode !== 'variable')
            .reduce((acc, s) => acc + getMonthlyEquivalentCNY(s, rates), 0) * 12
        ).toFixed(2)
      ),
    [activeSubs, rates]
  );

  // Respect user's custom drag-and-drop order!
  const filteredSubs = useMemo(() => {
    return statusFilter === 'all'
      ? data.subscriptions
      : data.subscriptions.filter((s) => s.status === statusFilter);
  }, [data.subscriptions, statusFilter]);

  const { draggingId, dragOffsetY, getHandlers, shouldSuppressClick } = useLongPressReorder(
    filteredSubs,
    onReorderSubscriptions
  );

  const openNewModal = (tpl?: SubscriptionTemplate) => {
    setEditingSub(null);
    if (tpl) {
      setName(tpl.name);
      setIcon(tpl.icon);
      setColor(tpl.color);
      setBillingMode(tpl.billingMode || 'fixed');
      setAmountStr(tpl.defaultAmount > 0 ? String(tpl.defaultAmount) : '');
      setCurrency(tpl.currency);
      setCycle(tpl.cycle);
      setBillingMonth(new Date().getMonth() + 1);
      setBillingDay(tpl.billingMode === 'variable' ? 28 : new Date().getDate());
      setBillingEndOfMonth(tpl.billingMode === 'variable');
      setStartMonth(formatMonthYM(new Date()));
      setStartDate(formatDateYMD(new Date()));
      setPaymentMethodId(
        tpl.defaultPaymentMethodId && channelMap.has(tpl.defaultPaymentMethodId)
          ? tpl.defaultPaymentMethodId
          : tpl.currency === 'CNY'
          ? data.lastPaymentMethodId || 'pm_wechat'
          : 'pm_visa'
      );
      setStatus('active');
      setNote(tpl.note);
      setPortalUrl(tpl.portalUrl || '');
      setFreeQuotaStr(tpl.freeQuota !== undefined ? String(tpl.freeQuota) : '');
      setUnitPriceStr(tpl.unitPrice !== undefined ? String(tpl.unitPrice) : '');
      setUnitName(tpl.unitName || '小时');
    } else {
      setName('');
      setIcon('Sparkles');
      setColor('#687CE8');
      setBillingMode('fixed');
      setAmountStr('');
      setCurrency('CNY');
      setCycle('monthly');
      setBillingMonth(new Date().getMonth() + 1);
      setBillingDay(new Date().getDate());
      setBillingEndOfMonth(false);
      setStartMonth(formatMonthYM(new Date()));
      setStartDate(formatDateYMD(new Date()));
      setPaymentMethodId(data.lastPaymentMethodId || 'pm_wechat');
      setStatus('active');
      setNote('');
      setPortalUrl('');
      setFreeQuotaStr('');
      setUnitPriceStr('');
      setUnitName('小时');
    }
    setIsModalOpen(true);
  };

  const openEditModal = (sub: SubscriptionItem) => {
    setEditingSub(sub);
    setName(sub.name);
    setIcon(sub.icon);
    setColor(sub.color);
    setBillingMode(sub.billingMode || 'fixed');
    setAmountStr(sub.amount > 0 ? String(sub.amount) : '');
    setCurrency(sub.currency);
    setCycle(sub.cycle);
    setBillingMonth(sub.billingMonth || Number((sub.startMonth || formatMonthYM(new Date())).slice(5, 7)) || 1);
    setBillingDay(sub.billingDay);
    setBillingEndOfMonth(Boolean(sub.billingEndOfMonth));
    setStartMonth(sub.startMonth || formatMonthYM(new Date()));
    setStartDate(
      sub.startDate ||
        `${sub.startMonth || formatMonthYM(new Date())}-${String(sub.billingDay || 1).padStart(2, '0')}`
    );
    setPaymentMethodId(sub.paymentMethodId || data.lastPaymentMethodId || 'pm_wechat');
    setStatus(sub.status);
    setNote(sub.note || '');
    setPortalUrl(sub.portalUrl || '');
    setFreeQuotaStr(sub.freeQuota !== undefined ? String(sub.freeQuota) : '');
    setUnitPriceStr(sub.unitPrice !== undefined ? String(sub.unitPrice) : '');
    setUnitName(sub.unitName || '小时');
    setIsModalOpen(true);
  };

  const openSettleModal = (sub: SubscriptionItem) => {
    setSettlingSub(sub);
    setScrapedSummary(null);
    setSettleUsageStr('');
    setSettleFreeStr(String(sub.freeQuota ?? 0));
    setSettlePriceStr(String(sub.unitPrice ?? 0));
    setSettleAmountStr('');
  };

  const handleUsageInputChange = (usageVal: string, freeVal: string, priceVal: string) => {
    setSettleUsageStr(usageVal);
    setSettleFreeStr(freeVal);
    setSettlePriceStr(priceVal);
    const u = parseFloat(usageVal);
    const f = parseFloat(freeVal) || 0;
    const p = parseFloat(priceVal) || 0;
    if (!isNaN(u) && p > 0) {
      const overage = Math.max(0, u - f);
      const fee = Number((overage * p).toFixed(2));
      setSettleAmountStr(String(fee));
    }
  };

  const handleConfirmSettle = (zeroOverage = false) => {
    if (!settlingSub) return;
    if (zeroOverage) {
      onSettleVariableBill(settlingSub, 0, '本期未超免费额度 (0元)');
      setSettlingSub(null);
      return;
    }
    const amt = parseFloat(settleAmountStr);
    if (isNaN(amt) || amt < 0) return;
    const u = parseFloat(settleUsageStr);
    const f = parseFloat(settleFreeStr) || 0;
    const detail =
      !isNaN(u) && u > 0
        ? `总用${u}${settlingSub.unitName || ''}，超额${Math.max(0, Number((u - f).toFixed(1)))}${settlingSub.unitName || ''}`
        : '按量实付结算';
    onSettleVariableBill(settlingSub, Number(amt.toFixed(2)), detail);
    setSettlingSub(null);
  };

  const handleSaveSub = () => {
    const val = parseFloat(amountStr) || 0;
    if (!name.trim()) return;
    if (billingMode === 'fixed' && val <= 0) return;

    const effectiveDay =
      billingMode === 'fixed' && cycle === 'quarterly' && startDate
        ? Number(startDate.slice(8, 10)) || 1
        : Math.min(31, Math.max(1, Number(billingDay) || 1));
    const effectiveStartMonth =
      billingMode === 'fixed' && cycle === 'quarterly' && startDate
        ? startDate.slice(0, 7)
        : startMonth || formatMonthYM(new Date());

    const payload: Omit<SubscriptionItem, 'id' | 'createdAt'> = {
      name: name.trim(),
      icon,
      color,
      billingMode,
      amount: Number(Math.max(0, val).toFixed(2)),
      currency: billingMode === 'variable' ? 'CNY' : currency,
      cycle: billingMode === 'variable' ? 'monthly' : cycle,
      billingDay: billingEndOfMonth ? 31 : effectiveDay,
      billingMonth:
        billingMode === 'fixed' && cycle === 'yearly'
          ? Math.min(12, Math.max(1, Number(billingMonth) || 1))
          : undefined,
      billingEndOfMonth:
        billingMode === 'variable' || (billingMode === 'fixed' && cycle === 'monthly')
          ? billingEndOfMonth
          : undefined,
      startMonth: effectiveStartMonth,
      startDate: billingMode === 'fixed' && cycle === 'quarterly' ? startDate : undefined,
      lockedRate:
        editingSub && editingSub.currency === currency
          ? editingSub.lockedRate
          : currency !== 'CNY'
          ? rates[currency]
          : undefined,
      lockedRateDate:
        editingSub && editingSub.currency === currency
          ? editingSub.lockedRateDate
          : currency !== 'CNY'
          ? formatDateYMD(new Date())
          : undefined,
      paymentMethodId: paymentMethodId || undefined,
      categoryId: 'exp_subscription',
      status,
      note: note.trim(),
      portalUrl: billingMode === 'variable' && portalUrl.trim() ? portalUrl.trim() : undefined,
      freeQuota:
        billingMode === 'variable' && freeQuotaStr !== '' ? Number(freeQuotaStr) : undefined,
      unitPrice:
        billingMode === 'variable' && unitPriceStr !== '' ? Number(unitPriceStr) : undefined,
      unitName: billingMode === 'variable' ? unitName.trim() || '小时' : undefined,
    };

    if (editingSub) {
      const targetId = editingSub.id;
      onRequestConfirm({
        title: `确认修改「${payload.name}」？`,
        message: '将保存该周期项目的最新金额、扣费日与扣款渠道设置。',
        confirmText: '确认修改',
        variant: 'primary',
        onConfirm: () => {
          onSaveSubscription(payload, targetId);
          setIsModalOpen(false);
        },
      });
      return;
    }

    onSaveSubscription(payload);
    setIsModalOpen(false);
  };

  const handleRefreshLiveRates = async () => {
    setRefreshingRates(true);
    const res = await fetchLiveExchangeRates(data.exchangeRates, false);
    onUpdateExchangeRates(res.config);
    setDraftRates({
      CNY: '1',
      USD: String(res.config.ratesToCNY.USD),
      HKD: String(res.config.ratesToCNY.HKD),
      EUR: String(res.config.ratesToCNY.EUR),
      JPY: String(res.config.ratesToCNY.JPY),
      GBP: String(res.config.ratesToCNY.GBP),
    });
    setRefreshingRates(false);
    onShowToast(res.message);
  };

  const openRateEditor = () => {
    setDraftDisplayCurrency(data.exchangeRates.displayCurrency || 'USD');
    setDraftRates({
      CNY: '1',
      USD: String(rates.USD),
      HKD: String(rates.HKD),
      EUR: String(rates.EUR),
      JPY: String(rates.JPY),
      GBP: String(rates.GBP),
    });
    setIsRateModalOpen(true);
  };

  const handleSaveManualRates = () => {
    const nextRates: Record<CurrencyCode, number> = { ...rates, CNY: 1 };
    const overrides: Partial<Record<CurrencyCode, boolean>> = {
      ...data.exchangeRates.manualOverrides,
    };
    (['USD', 'HKD', 'EUR', 'JPY', 'GBP'] as CurrencyCode[]).forEach((code) => {
      const parsed = parseFloat(draftRates[code]);
      if (!isNaN(parsed) && parsed > 0) {
        if (parsed !== rates[code]) overrides[code] = true;
        nextRates[code] = parsed;
      }
    });
    onRequestConfirm({
      title: '确认保存汇率设置？',
      message: `主卡片将展示 ${CURRENCY_META[draftDisplayCurrency].label} 汇率，外币订阅将按最新汇率折算。`,
      confirmText: '确认修改',
      variant: 'primary',
      onConfirm: () => {
        onUpdateExchangeRates({
          ratesToCNY: nextRates,
          displayCurrency: draftDisplayCurrency,
          lastUpdated: `${data.exchangeRates.lastUpdated.split(' ')[0]} (含手动微调)`,
          manualOverrides: overrides,
        });
        setIsRateModalOpen(false);
        onShowToast('汇率与展示币种已保存');
      },
    });
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Fixed Header */}
      <div className="shrink-0 px-4 pt-3 pb-2.5 flex items-center justify-between gap-2 bg-[var(--bg-page)]">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight">自动扣费与用量管理</h1>
          <p className="text-xs text-[var(--text-secondary)] truncate">
            固定订阅 · 按量计费
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => openNewModal()}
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

      {/* SmartScroll Body: Zero scroll when empty/fits; auto-scrolls when items grow */}
      <SmartScroll
        className="flex-1 px-4"
        innerClassName="pb-3 space-y-3.5"
        scrollLocked={Boolean(draggingId)}
      >

      {/* Summary Hero Card */}
      <div className="rounded-3xl bg-gradient-to-br from-[#5B6EE1] to-[#7B8CE8] text-white p-5 shadow-md space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-xs text-white/80">固定订阅 + 按量计费</div>
            <div className="text-3xl font-extrabold tracking-tight mt-1">
              {formatMoney(monthlyFixedTotal)}
              <span className="text-xs font-normal text-white/80 ml-1">/ 月</span>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-white/18 text-[11px] font-medium shrink-0">
            固定 {activeSubs.length - variableCount} · 按量 {variableCount}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-white/15 text-xs">
          <div className="bg-white/12 rounded-2xl px-3 py-2">
            <div className="text-white/75 text-[11px]">年度固定订阅预估</div>
            <div className="font-bold text-sm mt-0.5">{formatMoney(yearlyFixedTotal)} / 年</div>
          </div>
          <div
            onClick={openRateEditor}
            className="bg-white/12 rounded-2xl px-3 py-2 space-y-0.5 cursor-pointer active:bg-white/20 transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="text-white/75 text-[11px]">
                {CURRENCY_META[displayCurrency].label.split(' ')[0]}汇率
              </span>
              <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                <button
                  onClick={handleRefreshLiveRates}
                  disabled={refreshingRates}
                  className="p-1 rounded-lg bg-white/15 hover:bg-white/25"
                  title="联网更新汇率"
                >
                  <RefreshCw className={`w-3 h-3 ${refreshingRates ? 'animate-spin' : ''}`} />
                </button>
                <button
                  onClick={openRateEditor}
                  className="p-1 rounded-lg bg-white/15 hover:bg-white/25"
                  title="编辑与切换展示汇率"
                >
                  <Edit3 className="w-3 h-3" />
                </button>
              </div>
            </div>
            <div className="font-bold text-sm">
              1 {displayCurrency} ≈ ¥{rates[displayCurrency]}
            </div>
          </div>
        </div>
      </div>

      {/* Status Filter Tabs (Only shown when user has items) */}
      {data.subscriptions.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {(
          [
            { key: 'all', label: `全部 (${data.subscriptions.length})` },
            { key: 'active', label: '生效中' },
            { key: 'paused', label: '已暂停' },
            { key: 'cancelled', label: '已取消' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            onClick={() => setStatusFilter(tab.key)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all ${
              statusFilter === tab.key
                ? 'bg-[var(--accent)] text-white shadow-xs'
                : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border border-[var(--border-soft)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
        </div>
      )}

      {/* Subscription Cards */}
      {filteredSubs.length === 0 ? (
        <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-7 text-center space-y-2.5">
          <div className="w-11 h-11 rounded-2xl bg-[var(--accent)]/10 text-[var(--accent)] flex items-center justify-center mx-auto">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="text-sm font-semibold">暂无周期扣费项目</div>
          <p className="text-xs text-[var(--text-secondary)]">
            点击右上角「新增」可从 14 款热门模板一键添加订阅或按量项目。
          </p>
          <button
            onClick={() => openNewModal()}
            className="mt-1 px-4 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold shadow-sm inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>新增扣费 / 按量项目</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredSubs.map((sub) => {
            const isVar = sub.billingMode === 'variable';
            const cnyFull = convertSubToCNY(sub, rates);
            const effectiveRate = getEffectiveSubRate(sub, rates);
            const monthlyEq = getMonthlyEquivalentCNY(sub, rates);
            const nextInfo = getNextBillingInfo(sub);
            const ch = sub.paymentMethodId ? channelMap.get(sub.paymentMethodId) : undefined;
            const periodKey = `${sub.id}_${currentYM}`;
            const billedThisMonth = data.processedBillingKeys.includes(periodKey);
            const settledTx = isVar
              ? data.transactions.find((t) => t.billingPeriodKey === periodKey)
              : undefined;
            const isDragging = draggingId === sub.id;

            return (
              <div
                key={sub.id}
                {...getHandlers(sub.id)}
                onClick={() => {
                  if (shouldSuppressClick()) return;
                  openEditModal(sub);
                }}
                style={
                  isDragging
                    ? { transform: `translateY(${dragOffsetY}px) scale(1.02)`, zIndex: 30 }
                    : undefined
                }
                className={`rounded-3xl bg-[var(--bg-card)] border p-4 transition-shadow cursor-pointer select-none ${
                  isDragging
                    ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/40 shadow-xl relative'
                    : 'border-[var(--border-soft)] shadow-2xs'
                } ${sub.status !== 'active' ? 'opacity-65' : ''}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-11 h-11 rounded-2xl flex items-center justify-center text-white shrink-0 shadow-xs"
                      style={{ backgroundColor: sub.color }}
                    >
                      <DynamicIcon name={sub.icon} className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-sm truncate">{sub.name}</span>
                        {isVar ? (
                          <span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-bold shrink-0">
                            按量浮动
                          </span>
                        ) : (
                          sub.status === 'active' && (
                            <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 text-[10px] font-semibold shrink-0">
                              生效中
                            </span>
                          )
                        )}
                      </div>

                      <div className="flex items-center flex-wrap gap-1.5 mt-1 text-[11px] text-[var(--text-secondary)]">
                        <span>
                          {isVar
                            ? `${sub.billingEndOfMonth ? '每月最后一天核对' : `每月 ${sub.billingDay} 号核对`}${
                                sub.freeQuota ? ` · 免${sub.freeQuota}${sub.unitName || ''}` : ''
                              }`
                            : sub.cycle === 'yearly'
                            ? `每年 · ${sub.billingMonth || Number((sub.startMonth || '2026-01').slice(5, 7))}月${sub.billingDay}日`
                            : sub.cycle === 'quarterly'
                            ? `每季 · 自 ${sub.startDate || `${sub.startMonth}-${String(sub.billingDay).padStart(2, '0')}`} 起`
                            : `${getCycleLabel(sub.cycle)} · ${sub.billingEndOfMonth ? '每月最后一天' : `每期 ${sub.billingDay} 号`}`}
                        </span>
                        {ch && (
                          <span
                            className="px-1.5 py-0.2 rounded text-[10px] font-medium"
                            style={{ backgroundColor: `${ch.color}1C`, color: ch.color }}
                          >
                            {ch.name}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right Price Column */}
                  <div className="text-right shrink-0">
                    {isVar ? (
                      <>
                        <div className="text-sm font-extrabold text-[var(--text-primary)]">
                          {settledTx
                            ? `本月 ¥${settledTx.amount}`
                            : billedThisMonth
                            ? '本月 ¥0'
                            : '按实结算'}
                        </div>
                        {sub.unitPrice ? (
                          <div className="text-[11px] text-[var(--text-secondary)]">
                            超额 ¥{sub.unitPrice}/{sub.unitName || '单位'}
                          </div>
                        ) : null}
                      </>
                    ) : (
                      <>
                        <div className="text-base font-extrabold">
                          {CURRENCY_META[sub.currency].symbol}
                          {sub.amount}
                          <span className="text-[11px] font-normal text-[var(--text-secondary)]">
                            /{getCycleLabel(sub.cycle).slice(1)}
                          </span>
                        </div>
                        {sub.currency !== 'CNY' && (
                          <div className="text-[11px] text-[var(--accent)] font-medium">
                            ≈ {formatMoney(cnyFull)}
                            <span className="text-[10px] text-[var(--text-secondary)] ml-1">
                              (锁汇 {effectiveRate})
                            </span>
                          </div>
                        )}
                        {sub.cycle !== 'monthly' && (
                          <div className="text-[11px] text-[var(--text-secondary)]">
                            月均 {formatMoney(monthlyEq)}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Bottom Status & Action Footer */}
                <div
                  className="mt-3 pt-2.5 border-t border-[var(--border-soft)] flex items-center justify-between gap-2 text-xs"
                  onClick={(e) => e.stopPropagation()}
                >
                  {isVar && sub.status === 'active' ? (
                    <>
                      <div className="flex items-center gap-1.5 text-[11px] min-w-0">
                        {billedThisMonth ? (
                          <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold whitespace-nowrap">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            {settledTx ? `本期已入账 ¥${settledTx.amount}` : '本期未超额 (¥0)'}
                          </span>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400 font-medium truncate">
                            待核对本月实际用量
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {(sub.name.toLowerCase().includes('deepseek') ||
                          sub.paymentMethodId === 'pm_bal_deepseek') && (
                          <>
                            <button
                              onClick={() => {
                                setDsKeyDraft(deepseekAcc?.apiKey || '');
                                setIsDeepSeekModalOpen(true);
                              }}
                              className="px-2 py-1 rounded-lg bg-[var(--bg-subtle)] text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                            >
                              <KeyRound className="w-3 h-3 text-[var(--accent)] shrink-0" />
                              <span className="text-[11px]">Key</span>
                            </button>
                            {deepseekAcc?.apiKey && (
                              <button
                                onClick={() => onSaveDeepSeekKeyAndSync(deepseekAcc.apiKey!)}
                                disabled={syncingDeepSeek}
                                className="px-2.5 py-1 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400 text-[11px] font-bold flex items-center gap-1 whitespace-nowrap"
                              >
                                <RefreshCw className={`w-3 h-3 shrink-0 ${syncingDeepSeek ? 'animate-spin' : ''}`} />
                                <span>同步余额</span>
                              </button>
                            )}
                          </>
                        )}
                        {sub.portalUrl && (
                          <button
                            onClick={() => openPortalUrl(sub.portalUrl!, `${sub.name}`)}
                            className="px-2.5 py-1 rounded-lg bg-[var(--accent)]/12 text-[var(--accent)] text-[11px] font-bold flex items-center gap-1 whitespace-nowrap"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" />
                            <span>查校园网(内网)</span>
                          </button>
                        )}
                        <button
                          onClick={() => openSettleModal(sub)}
                          className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white text-[11px] font-bold flex items-center gap-1 whitespace-nowrap shadow-2xs"
                        >
                          <Calculator className="w-3 h-3 shrink-0" />
                          <span>{billedThisMonth ? '重填' : '结算'}</span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center gap-2 text-[11px] text-[var(--text-secondary)] min-w-0">
                        {sub.status === 'active' ? (
                          <>
                            <span className="flex items-center gap-1 whitespace-nowrap">
                              <Clock className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                              {nextInfo.daysLeft === 0
                                ? '今天扣费'
                                : `${nextInfo.daysLeft}天后扣费 (${nextInfo.nextDateStr.slice(5)})`}
                            </span>
                            {billedThisMonth && (
                              <span className="flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400 font-medium whitespace-nowrap shrink-0">
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                已入账
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="truncate">{sub.note || '当前不计入自动扣费'}</span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {sub.status !== 'active' && (
                          <button
                            onClick={() => onChangeStatus(sub.id, 'active')}
                            className="px-2 py-1 rounded-lg bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
                          >
                            <PlayCircle className="w-3 h-3 shrink-0" />
                            恢复
                          </button>
                        )}
                        {sub.status === 'active' && (
                          <button
                            onClick={() => onChangeStatus(sub.id, 'paused')}
                            className="px-2 py-1 rounded-lg bg-[var(--bg-subtle)] text-[var(--text-secondary)] text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
                          >
                            <PauseCircle className="w-3 h-3 shrink-0" />
                            暂停
                          </button>
                        )}
                        {sub.status !== 'cancelled' && (
                          <button
                            onClick={() => onChangeStatus(sub.id, 'cancelled')}
                            className="px-2 py-1 rounded-lg bg-[var(--bg-subtle)] text-[var(--text-secondary)] text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
                          >
                            <Ban className="w-3 h-3 shrink-0" />
                            取消
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* DeepSeek API Key Configuration Modal */}
      </SmartScroll>
      {isDeepSeekModalOpen && (
        <div
          onClick={() => setIsDeepSeekModalOpen(false)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">接入 DeepSeek 开放平台</h3>
              <button
                onClick={() => setIsDeepSeekModalOpen(false)}
                className="p-1.5 rounded-full text-[var(--text-secondary)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              粘贴来自 <strong>platform.deepseek.com</strong> 的 API Key（仅存于本机）。每次同步将自动获取开放平台实时余额，并将余额消耗量自动计入本月 DeepSeek 用量支出！
            </p>
            <input
              type="password"
              value={dsKeyDraft}
              onChange={(e) => setDsKeyDraft(e.target.value)}
              placeholder="sk-..."
              className="w-full min-w-0 px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-xs font-mono outline-none"
            />
            <button
              onClick={async () => {
                await onSaveDeepSeekKeyAndSync(dsKeyDraft);
                setIsDeepSeekModalOpen(false);
              }}
              disabled={!dsKeyDraft.trim() || syncingDeepSeek}
              className="w-full py-3 rounded-2xl bg-[var(--accent)] disabled:opacity-40 text-white text-xs font-bold shadow-md flex items-center justify-center gap-1.5"
            >
              <RefreshCw className={`w-4 h-4 ${syncingDeepSeek ? 'animate-spin' : ''}`} />
              <span>连接并同步实时余额</span>
            </button>
          </div>
        </div>
      )}

      {/* Variable Usage Bill Settlement Modal */}
      {settlingSub && (
        <div
          onClick={() => setSettlingSub(null)}
          className="fixed inset-0 z-[57] flex items-end justify-center bg-black/45 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl bg-[var(--bg-card)] border-t border-[var(--border-soft)] p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base font-bold truncate">结算本月 · {settlingSub.name}</h3>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  结算月份：{currentYM}（按实际超额扣费入账）
                </p>
              </div>
              <button
                onClick={() => setSettlingSub(null)}
                className="p-1.5 rounded-full text-[var(--text-secondary)] shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {scrapedSummary && (
              <div className="px-3 py-2 rounded-xl bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 text-xs font-semibold">
                ⚡ 已自动抓取：{scrapedSummary}
              </div>
            )}

            {settlingSub.portalUrl && (
              <button
                onClick={() => openPortalUrl(settlingSub.portalUrl!, `${settlingSub.name}`)}
                className="w-full py-2.5 px-3 rounded-2xl bg-[var(--accent)]/12 text-[var(--accent)] text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span>打开川大校园网点「我的套餐」一键抓取时长与余额</span>
              </button>
            )}

            <div className="p-3.5 rounded-2xl bg-[var(--bg-subtle)]/70 space-y-2.5">
              <div className="text-xs font-bold flex items-center gap-1.5">
                <Calculator className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                <span>超额用量换算器（输入或抓取总用量自动算钱）</span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div>
                  <label className="text-[10px] text-[var(--text-secondary)] block mb-1">
                    本月总用 ({settlingSub.unitName || '小时'})
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={settleUsageStr}
                    onChange={(e) =>
                      handleUsageInputChange(e.target.value, settleFreeStr, settlePriceStr)
                    }
                    placeholder="如 125"
                    className="w-full min-w-0 px-2.5 py-2 rounded-xl bg-[var(--bg-card)] font-bold outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[var(--text-secondary)] block mb-1">
                    免费额度 ({settlingSub.unitName || '小时'})
                  </label>
                  <input
                    type="number"
                    value={settleFreeStr}
                    onChange={(e) =>
                      handleUsageInputChange(settleUsageStr, e.target.value, settlePriceStr)
                    }
                    className="w-full min-w-0 px-2.5 py-2 rounded-xl bg-[var(--bg-card)] font-semibold outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[var(--text-secondary)] block mb-1">
                    超额单价 (¥)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={settlePriceStr}
                    onChange={(e) =>
                      handleUsageInputChange(settleUsageStr, settleFreeStr, e.target.value)
                    }
                    className="w-full min-w-0 px-2.5 py-2 rounded-xl bg-[var(--bg-card)] font-semibold outline-none"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                本月实际应扣金额 (¥)
              </label>
              <input
                type="number"
                step="0.01"
                value={settleAmountStr}
                onChange={(e) => setSettleAmountStr(e.target.value)}
                placeholder="输入本月实际扣费金额"
                className="w-full min-w-0 px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-base font-extrabold outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                onClick={() => handleConfirmSettle(true)}
                className="py-3 rounded-2xl bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 text-xs font-bold"
              >
                本月未超额 (0元免扣)
              </button>
              <button
                onClick={() => handleConfirmSettle(false)}
                disabled={settleAmountStr === '' || isNaN(parseFloat(settleAmountStr))}
                className="py-3 rounded-2xl bg-[var(--accent)] disabled:opacity-40 text-white text-xs font-bold shadow-sm"
              >
                记入本月账单
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Subscription Modal */}
      {isModalOpen && (
        <div
          onClick={() => setIsModalOpen(false)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl bg-[var(--bg-card)] border-t border-[var(--border-soft)] p-5 space-y-4 max-h-[90vh] flex flex-col"
          >
            <div className="flex items-center justify-between shrink-0">
              <h3 className="text-base font-bold">{editingSub ? '编辑周期项目' : '新增订阅 / 按量费用'}</h3>
              <div className="flex items-center gap-1.5">
                {editingSub && (
                  <button
                    onClick={() => {
                      const subToDel = editingSub;
                      onRequestConfirm({
                        title: `确认删除「${subToDel.name}」？`,
                        message: '删除后将停止后续自动扣费或按量提醒（已产生的历史账单会保留）。',
                        onConfirm: () => {
                          onDeleteSubscription(subToDel.id);
                          setIsModalOpen(false);
                        },
                      });
                    }}
                    className="p-2 rounded-full text-rose-500 hover:bg-rose-500/10"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  onClick={() => setIsModalOpen(false)}
                  className="p-2 rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y space-y-4 pr-0.5">
            {/* Recommended Templates Inside Add Modal (keeps main page super clean!) */}
            {!editingSub && (
              <div className="space-y-2">
                <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  热门模板快捷填充（共 {SUBSCRIPTION_TEMPLATES.length} 款）
                </div>
                <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                  {SUBSCRIPTION_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.name}
                      type="button"
                      onClick={() => openNewModal(tpl)}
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
                          {tpl.billingMode === 'variable'
                            ? '按量计费'
                            : `${CURRENCY_META[tpl.currency].symbol}${tpl.defaultAmount}/${getCycleLabel(
                                tpl.cycle
                              ).slice(1)}`}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 rounded-2xl bg-[var(--bg-subtle)] p-1 text-xs">
              <button
                onClick={() => setBillingMode('fixed')}
                className={`py-2 rounded-xl font-bold transition-all ${
                  billingMode === 'fixed'
                    ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-2xs'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                固定金额自动扣费
              </button>
              <button
                onClick={() => setBillingMode('variable')}
                className={`py-2 rounded-xl font-bold transition-all ${
                  billingMode === 'variable'
                    ? 'bg-[var(--bg-card)] text-amber-600 dark:text-amber-400 shadow-2xs'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                按量浮动 (校园网/水电)
              </button>
            </div>

            <div className="flex items-center gap-3">
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shrink-0 shadow-sm"
                style={{ backgroundColor: color }}
              >
                <DynamicIcon name={icon} className="w-6 h-6" />
              </div>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  billingMode === 'variable'
                    ? '名称（如：川大校园网、寝室电费）'
                    : '订阅名称（如 海外云服务器、Gemini Pro）'
                }
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-sm font-semibold outline-none"
              />
            </div>

            {billingMode === 'fixed' ? (
              <>
                <div className="grid grid-cols-5 gap-2">
                  <div className="col-span-3">
                    <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
                      扣费金额
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={amountStr}
                      onChange={(e) => setAmountStr(e.target.value)}
                      placeholder="6.00"
                      className="w-full min-w-0 px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-sm font-bold outline-none"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
                      计价币种
                    </label>
                    <CustomSelect
                      title="选择计价币种"
                      value={currency}
                      onChange={(v) => setCurrency(v as CurrencyCode)}
                      options={(Object.keys(CURRENCY_META) as CurrencyCode[]).map((code) => ({
                        value: code,
                        label: `${CURRENCY_META[code].flag} ${code}`,
                        subLabel: `${CURRENCY_META[code].label} (${CURRENCY_META[code].symbol})`,
                      }))}
                    />
                  </div>
                </div>

                {currency !== 'CNY' && parseFloat(amountStr) > 0 && (
                  <div className="text-xs text-[var(--accent)] bg-[var(--accent)]/10 px-3 py-2 rounded-xl flex items-center justify-between gap-2">
                    <span>
                      折算约：
                      <strong>
                        {formatMoney(convertToCNY(parseFloat(amountStr), currency, rates))}
                      </strong>
                    </span>
                    <button onClick={openRateEditor} className="underline font-semibold shrink-0">
                      微调汇率
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
                      扣费周期
                    </label>
                    <div className="grid grid-cols-3 rounded-2xl bg-[var(--bg-subtle)] p-1">
                      {(['monthly', 'quarterly', 'yearly'] as BillingCycle[]).map((c) => (
                        <button
                          key={c}
                          onClick={() => setCycle(c)}
                          className={`py-1.5 rounded-xl text-xs font-semibold transition-all ${
                            cycle === c
                              ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-2xs'
                              : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {c === 'monthly' ? '月付' : c === 'quarterly' ? '季付' : '年付'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {cycle === 'monthly' && (
                    <div>
                      <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
                        每月扣费日 (1-31号)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={31}
                        value={billingDay}
                        onChange={(e) => setBillingDay(Number(e.target.value))}
                        className="w-full min-w-0 px-3.5 py-2 rounded-2xl bg-[var(--bg-subtle)] text-sm font-semibold outline-none"
                      />
                    </div>
                  )}

                  {cycle === 'yearly' && (
                    <div>
                      <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
                        每年扣费月日
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <div className="flex items-center gap-1 px-2.5 py-2 rounded-2xl bg-[var(--bg-subtle)]">
                          <input
                            type="number"
                            min={1}
                            max={12}
                            value={billingMonth}
                            onChange={(e) => setBillingMonth(Number(e.target.value))}
                            className="w-full min-w-0 bg-transparent text-sm font-semibold text-center outline-none"
                          />
                          <span className="text-[11px] text-[var(--text-secondary)] shrink-0">月</span>
                        </div>
                        <div className="flex items-center gap-1 px-2.5 py-2 rounded-2xl bg-[var(--bg-subtle)]">
                          <input
                            type="number"
                            min={1}
                            max={31}
                            value={billingDay}
                            onChange={(e) => setBillingDay(Number(e.target.value))}
                            className="w-full min-w-0 bg-transparent text-sm font-semibold text-center outline-none"
                          />
                          <span className="text-[11px] text-[var(--text-secondary)] shrink-0">日</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {cycle === 'quarterly' && (
                    <div>
                      <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
                        首次购买日 (每3月扣)
                      </label>
                      <input
                        type="date"
                        value={startDate}
                        onChange={(e) => e.target.value && setStartDate(e.target.value)}
                        className="w-full min-w-0 px-2.5 py-2 rounded-2xl bg-[var(--bg-subtle)] text-xs font-semibold outline-none"
                      />
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
                      免费额度
                    </label>
                    <input
                      type="number"
                      value={freeQuotaStr}
                      onChange={(e) => setFreeQuotaStr(e.target.value)}
                      placeholder="如 90"
                      className="w-full min-w-0 px-3 py-2 rounded-2xl bg-[var(--bg-subtle)] text-xs font-bold outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
                      超额单价 (¥)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={unitPriceStr}
                      onChange={(e) => setUnitPriceStr(e.target.value)}
                      placeholder="如 0.2"
                      className="w-full min-w-0 px-3 py-2 rounded-2xl bg-[var(--bg-subtle)] text-xs font-bold outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
                      计量单位
                    </label>
                    <input
                      type="text"
                      value={unitName}
                      onChange={(e) => setUnitName(e.target.value)}
                      placeholder="小时/度"
                      className="w-full min-w-0 px-3 py-2 rounded-2xl bg-[var(--bg-subtle)] text-xs font-bold outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] text-[var(--text-secondary)]">
                        每月核对日
                      </label>
                      <button
                        type="button"
                        onClick={() => setBillingEndOfMonth((v) => !v)}
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition-colors ${
                          billingEndOfMonth
                            ? 'bg-[var(--accent)] text-white'
                            : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                        }`}
                      >
                        每月最后一天
                      </button>
                    </div>
                    {billingEndOfMonth ? (
                      <div className="w-full px-3 py-2 rounded-2xl bg-[var(--accent)]/10 text-[var(--accent)] text-xs font-bold">
                        自动适配 28/29/30/31 日
                      </div>
                    ) : (
                      <input
                        type="number"
                        min={1}
                        max={31}
                        value={billingDay}
                        onChange={(e) => setBillingDay(Number(e.target.value))}
                        className="w-full min-w-0 px-3 py-2 rounded-2xl bg-[var(--bg-subtle)] text-xs font-bold outline-none"
                      />
                    )}
                  </div>
                  <div>
                    <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
                      自助查账网址 (可选)
                    </label>
                    <input
                      type="url"
                      value={portalUrl}
                      onChange={(e) => setPortalUrl(e.target.value)}
                      placeholder="https://serv.scu.edu.cn/"
                      className="w-full min-w-0 px-3 py-2 rounded-2xl bg-[var(--bg-subtle)] text-xs outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Unified Deduction Channel Selector (Includes Visa, 万事达, 日本节点余额, 校园卡...) */}
            <div>
              <label className="text-[11px] text-[var(--text-secondary)] block mb-1.5">
                扣款渠道（若选预充值余额账户，到期将自动扣减对应余额）
              </label>
              <ChannelSelectorTrigger
                selectedId={paymentMethodId}
                onSelect={setPaymentMethodId}
                directMethods={data.paymentMethods}
                balanceAccounts={data.balanceAccounts}
              />
            </div>

            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="备注说明（如：年度会员自动续费 / 账号备注）"
              className="w-full min-w-0 px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-xs outline-none"
            />

            {/* Color & Icon Picker (Multi-row Grid, Zero Horizontal Clipping!) */}
            <div className="space-y-2">
              <label className="text-[11px] text-[var(--text-secondary)] block">卡片配色与图标</label>
              <div className="flex flex-wrap gap-2">
                {MORANDI_PALETTE.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={`w-6 h-6 rounded-full transition-transform ${
                      color === c ? 'scale-115 ring-2 ring-[var(--accent)]' : ''
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
              <div className="grid grid-cols-8 gap-1.5 max-h-24 overflow-y-auto pr-0.5">
                {SELECTABLE_ICONS.slice(0, 32).map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    onClick={() => setIcon(ic)}
                    className={`h-8 rounded-xl flex items-center justify-center ${
                      icon === ic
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
              onClick={handleSaveSub}
              disabled={!name.trim() || (billingMode === 'fixed' && !parseFloat(amountStr))}
              className="w-full py-3 rounded-2xl bg-[var(--accent)] disabled:opacity-40 text-white font-bold text-sm shadow-md active:scale-98 transition-all shrink-0"
            >
              {editingSub ? '保存修改' : billingMode === 'variable' ? '添加按量浮动项目' : '添加固定订阅'}
            </button>
          </div>
        </div>
      )}

      {/* Multi-Currency Exchange Rate Modal */}
      {isRateModalOpen && (
        <div
          onClick={() => setIsRateModalOpen(false)}
          className="fixed inset-0 z-[56] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">外币汇率设置</h3>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  上次更新：{data.exchangeRates.lastUpdated}
                </p>
              </div>
              <button
                onClick={() => setIsRateModalOpen(false)}
                className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <button
              onClick={handleRefreshLiveRates}
              disabled={refreshingRates}
              className="w-full py-2.5 rounded-2xl bg-[var(--accent)]/12 text-[var(--accent)] text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingRates ? 'animate-spin' : ''}`} />
              <span>联网拉取今日实时汇率</span>
            </button>

            <div className="space-y-2">
              <div className="text-[11px] text-[var(--text-secondary)]">
                点击任意币种行即可框选为卡片展示汇率：
              </div>
              {(['USD', 'HKD', 'EUR', 'JPY', 'GBP'] as CurrencyCode[]).map((code) => {
                const isPicked = draftDisplayCurrency === code;
                return (
                  <div
                    key={code}
                    onClick={() => setDraftDisplayCurrency(code)}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-2xl border text-xs cursor-pointer transition-all ${
                      isPicked
                        ? 'border-[var(--accent)] bg-[var(--accent)]/10 ring-1 ring-[var(--accent)]'
                        : 'border-transparent bg-[var(--bg-subtle)]/55'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-semibold whitespace-nowrap">
                        {CURRENCY_META[code].flag} 1 {code} =
                      </span>
                      {isPicked && (
                        <span className="px-1.5 py-0.5 rounded-md bg-[var(--accent)] text-white text-[10px] font-bold shrink-0">
                          展示中
                        </span>
                      )}
                    </div>
                    <div
                      className="flex items-center gap-1.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="text-[var(--text-secondary)]">¥</span>
                      <input
                        type="number"
                        step="0.001"
                        value={draftRates[code]}
                        onFocus={() => setDraftDisplayCurrency(code)}
                        onChange={(e) =>
                          setDraftRates((prev) => ({ ...prev, [code]: e.target.value }))
                        }
                        className="w-24 min-w-0 px-2.5 py-1.5 rounded-xl bg-[var(--bg-card)] text-right font-bold outline-none"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              onClick={handleSaveManualRates}
              className="w-full py-2.5 rounded-2xl bg-[var(--accent)] text-white text-xs font-bold shadow-sm"
            >
              保存汇率
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
